import PilotStore from "../pilot/PilotStore.js";
import SettingsStore from "../settings/SettingsStore.js";
import { paintStarfield } from "../utils/StarfieldRenderer.js";
import { craftRoster, craftFacts, CRAFT_NAMES } from "./craftRoster.js";
import CraftViewer from "./craftViewer.js";
import { timelineAt, clockText, iconNear, loopLength } from "./tacticalMap.js";
import { goalsBriefing } from "../scenes/campaign/MissionGoals.js";

// ── MISSION DATA ──────────────────────────────────────────────────────────────
// MISSION is now set dynamically from campaign config — see initBriefing
let MISSION = null;

// ── BRIEFING TEXT ─────────────────────────────────────────────────────────────
export function showTopic(topicKey) {
    if(!MISSION) return;
    const topic = MISSION.topics[topicKey];
    if (!topic) return;

    document.getElementById('briefingHeader').textContent = topic.header;
    showOfficer((topicKey === 'secondary' && MISSION.agent) || MISSION.officer);

    const el = document.getElementById('briefingText');
    el.style.opacity = '0';
    setTimeout(() => {
        el.innerHTML = topic.text;
        el.style.transition = 'opacity 0.2s ease';
        el.style.opacity = '1';
    }, 100);

    document.querySelectorAll('.question-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.topic === topicKey);
    });
}

// who is speaking: the briefing's officer, or on the secondary objectives its
// `agent` of the Secret Order, when it has one (campaignMenu/officers.js)
function showOfficer({ name, rank, image, speech }) {
    document.getElementById('briefing-officer-name').textContent = name;
    document.getElementById('briefing-officer-rank').textContent = rank;
    document.getElementById('briefing-officer-speech').innerHTML =
        // the speech may carry its own quotation marks
        `"${speech.replace(/^"|"$/g, '')}"<span class="cursor">_</span>`;
    const portrait = document.querySelector('.officer-portrait img');
    if (portrait) {
        portrait.src = image;
        portrait.alt = name;
    }
}

// ── STAR MAP ──────────────────────────────────────────────────────────────────
const mapCanvas = document.getElementById('starMap');
const ctx = mapCanvas.getContext('2d');
let animFrame = 0;

const COLORS = {
    nav:      '#00aaff',
    target:   '#cc7700',
    friendly: '#00cc44',
    enemy:    '#cc2200',
    player:   '#ffffff',
    neutral:  '#cc9900',
};

// ── CRAFT ─────────────────────────────────────────────────────────────────────
// the craft of the mission (craftRoster.js), one shown at a time in 3D
// (craftViewer.js); the tactical map's icons pick them too
let roster = [];
let selectedCraft = 0;
let viewer;   // made on first briefing; undefined until then, null without WebGL
let planStart = 0;
let icons = [];

const SIDE_TEXT = { player: 'YOUR CRAFT', friendly: 'FRIENDLY', neutral: 'NEUTRAL', enemy: 'HOSTILE' };

function ensureViewer() {
    if (viewer !== undefined) return viewer;
    try {
        viewer = CraftViewer(document.getElementById('briefingCraft'));
    } catch (error) {
        console.warn('craft viewer unavailable', error);
        viewer = null;
    }
    return viewer;
}

export function selectCraft(index) {
    if (!roster.length) return;
    selectedCraft = (index + roster.length) % roster.length;
    const entry = roster[selectedCraft];
    const facts = craftFacts(entry);
    const side = document.getElementById('craftSide');
    side.textContent = [SIDE_TEXT[entry.side] || '', entry.side === 'player' ? '' : entry.status].filter(Boolean).join(' · ');
    side.className = `craft-side side-${entry.side}`;
    document.getElementById('craftTitle').textContent = facts.title;
    document.getElementById('craftLabel').textContent = (entry.label || '') + (entry.count > 1 ? ` · ×${entry.count}` : '');
    document.getElementById('craftStats').innerHTML = [
        facts.speed !== null ? `<span>SPEED</span><b>${facts.speed} MGLT</b>` : '',
        facts.shields !== null ? `<span>SHIELDS</span><b>${facts.shields || 'NONE'}</b>` : '',
        facts.hull !== null ? `<span>HULL</span><b>${facts.hull}</b>` : '',
        entry.threat ? `<span>THREAT</span><b>${entry.threat}</b>` : '',
    ].join('');
    document.getElementById('craftIndex').textContent = `${selectedCraft + 1} / ${roster.length}`;
    if (viewer) viewer.show(entry.name, entry.side);
}

export function resizeMap() {
    const container = mapCanvas.parentElement;
    mapCanvas.width  = container.offsetWidth;
    mapCanvas.height = container.offsetHeight;
}

function drawStars() {
    paintStarfield(ctx, mapCanvas.width, mapCanvas.height, animFrame);
}

function wp(waypoint) {
    return {
        x: waypoint.x * mapCanvas.width,
        y: waypoint.y * mapCanvas.height,
    };
}

function drawPath(path, wpMap, strokeStyle) {
    if(!path || !path.length) return;
    for (let i = 0; i < path.length - 1; i++) {
        const a = wpMap[path[i]];
        const b = wpMap[path[i + 1]];
        if (!a || !b) continue;
        const pa = wp(a), pb = wp(b);
        ctx.lineDashOffset = -(animFrame * 0.3) % 20;
        ctx.strokeStyle = strokeStyle;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
    }
}

function drawFlightPath() {
    if(!MISSION) return;
    const wpMap = {};
    MISSION.mapWaypoints.forEach(w => { wpMap[w.id] = w; });

    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;

    drawPath(MISSION.flightPath, wpMap, 'rgba(0, 170, 255, 0.35)');
    // enemy attack run — same dash style, red to match the enemy waypoint color
    drawPath(MISSION.enemyFlightPath, wpMap, 'rgba(204, 34, 0, 0.4)');

    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
}

function drawWaypoints() {
    if(!MISSION) return;
    MISSION.mapWaypoints.forEach(waypoint => {
        if (waypoint.hidden) return;   // only a place on a craft's path (briefing.timeline)
        const { x, y } = wp(waypoint);
        const color = COLORS[waypoint.type] || '#ffffff';
        const pulse = Math.sin(animFrame * 0.05 + waypoint.x * 10) * 0.5 + 0.5;

        if (waypoint.type === 'player') {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(Math.PI / 4);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(-5, -5, 10, 10);
            ctx.restore();
        } else if (waypoint.type === 'enemy') {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.globalAlpha = 0.6 + pulse * 0.4;
            ctx.beginPath();
            ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6);
            ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6);
            ctx.stroke();
            ctx.globalAlpha = 1;
        } else {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.3 + pulse * 0.15;
            ctx.beginPath();
            ctx.arc(x, y, 10, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 1;

            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(x, y, 3, 0, Math.PI * 2);
            ctx.fill();

            if (waypoint.primary) {
                ctx.strokeStyle = color;
                ctx.lineWidth = 1;
                const s = 8;
                ctx.beginPath();
                ctx.moveTo(x - s, y - s + 3); ctx.lineTo(x - s, y - s); ctx.lineTo(x - s + 3, y - s);
                ctx.moveTo(x + s - 3, y - s); ctx.lineTo(x + s, y - s); ctx.lineTo(x + s, y - s + 3);
                ctx.moveTo(x + s, y + s - 3); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s - 3, y + s);
                ctx.moveTo(x - s + 3, y + s); ctx.lineTo(x - s, y + s); ctx.lineTo(x - s, y + s - 3);
                ctx.stroke();
            }
        }

        ctx.fillStyle = color;
        ctx.globalAlpha = 0.8;
        ctx.font = '11px "Share Tech Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(waypoint.label, x + 12, y + 4);
        ctx.globalAlpha = 1;
    });
}

function drawGridLines() {
    ctx.strokeStyle = 'rgba(0, 80, 20, 0.25)';
    ctx.lineWidth = 0.5;
    const cols = 8, rows = 6;

    for (let i = 1; i < cols; i++) {
        const x = (mapCanvas.width / cols) * i;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, mapCanvas.height); ctx.stroke();
    }
    for (let i = 1; i < rows; i++) {
        const y = (mapCanvas.height / rows) * i;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(mapCanvas.width, y); ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0, 80, 20, 0.5)';
    ctx.font = '9px "Share Tech Mono", monospace';
    const colLabels = ['A','B','C','D','E','F','G','H'];
    colLabels.forEach((l, i) => {
        ctx.fillText(l, (mapCanvas.width / cols) * i + 4, 10);
    });
    for (let i = 0; i < rows; i++) {
        ctx.fillText(i + 1, 4, (mapCanvas.height / rows) * i + 14);
    }
}

// the plan played out: each craft's icon along its path (tacticalMap.js)
function drawTimeline() {
    if (!MISSION || !MISSION.timeline) return;
    const seconds = (performance.now() - planStart) / 1000;
    icons = timelineAt(MISSION.timeline, MISSION.mapWaypoints, seconds);
    const shown = roster[selectedCraft] && roster[selectedCraft].name;
    icons.forEach(({ entry, x: mx, y: my, angle, alpha }) => {
        const x = mx * mapCanvas.width, y = my * mapCanvas.height;
        const color = COLORS[entry.side] || '#ffffff';
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ctx.fillStyle = color;
        ctx.lineWidth = 1.5;
        if (entry.possible) ctx.setLineDash([2, 2]);
        // a pointed icon for the way it is heading
        ctx.translate(x, y);
        // (the heading is in map units, 0 to 1 each way: on screen the
        // canvas is wider than it is tall)
        ctx.rotate(Math.atan2(Math.sin(angle) * mapCanvas.height, Math.cos(angle) * mapCanvas.width));
        ctx.beginPath();
        ctx.moveTo(7, 0); ctx.lineTo(-5, -5); ctx.lineTo(-2, 0); ctx.lineTo(-5, 5); ctx.closePath();
        if (entry.side === 'player') ctx.fill(); else ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = color;
        ctx.font = '11px "Share Tech Mono", monospace';
        ctx.fillText(entry.label + (entry.possible ? ' ?' : ''), x + 10, y - 8);
        // the craft on show gets brackets
        if (entry.craft === shown) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            const s = 11;
            ctx.beginPath();
            ctx.moveTo(x - s, y - s + 4); ctx.lineTo(x - s, y - s); ctx.lineTo(x - s + 4, y - s);
            ctx.moveTo(x + s - 4, y + s); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s, y + s - 4);
            ctx.stroke();
        }
        ctx.restore();
    });

    ctx.fillStyle = 'rgba(0, 204, 68, 0.8)';
    ctx.font = '13px "Share Tech Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(clockText(seconds % (MISSION.timelineLoop || Infinity)), mapCanvas.width - 10, 17);
    ctx.textAlign = 'left';
}

function renderMap() {
    ctx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
    drawStars();
    drawGridLines();
    drawFlightPath();
    drawWaypoints();
    drawTimeline();
    animFrame++;
    mapAnimationId = requestAnimationFrame(renderMap);
}

// ── LAUNCH ────────────────────────────────────────────────────────────────────
let mapAnimationId = null;

// the layout chosen in Settings → BRIEFING: WIDE (.layout-wide, a wider right
// column fitting the whole briefing text) or CLASSIC (the bigger map)
function applyLayout() {
    const screen = document.querySelector('#mission-briefing .briefing-screen');
    if (screen) screen.classList.toggle('layout-wide', SettingsStore.getSettings().briefingLayout !== 'classic');
}

export function initBriefing(campaignConfig, onLaunch, onBack) {
    applyLayout();
    // set mission data from campaign config
    MISSION = campaignConfig.briefing;
    // a mission with tracked secondary and bonus goals briefs them from its
    // objectives (MissionGoals), the same lists it is judged by
    const objectives = campaignConfig.objectives || {};
    if ((objectives.secondary || []).length || (objectives.bonus || []).length) {
        MISSION = { ...MISSION, topics: { ...MISSION.topics,
            secondary: { header: 'SECONDARY OBJECTIVES', text: goalsBriefing(objectives, campaignConfig.briefing.goalsIntro) } } };
    }
    MISSION.flightPath  = campaignConfig.briefing.flightPath;
    MISSION.mapWaypoints = campaignConfig.briefing.mapWaypoints;
    MISSION.enemyFlightPath = campaignConfig.briefing.enemyFlightPath || [];
    MISSION.timelineLoop = MISSION.timeline ? loopLength(MISSION.timeline) : null;
    planStart = performance.now();

    // the craft, from the pilot's own
    roster = craftRoster(campaignConfig);
    const flown = campaignConfig.player && campaignConfig.player.name;
    document.getElementById('pilotCraft').textContent = (CRAFT_NAMES[flown] || 'TIE/LN').replace(/ FIGHTER$/, '');
    const shownViewer = ensureViewer();
    document.getElementById('craftPrevBtn').onclick = () => selectCraft(selectedCraft - 1);
    document.getElementById('craftNextBtn').onclick = () => selectCraft(selectedCraft + 1);
    mapCanvas.onclick = event => {
        const rect = mapCanvas.getBoundingClientRect();
        const icon = iconNear(icons, event.clientX - rect.left, event.clientY - rect.top, mapCanvas.width, mapCanvas.height);
        const index = icon ? roster.findIndex(entry => entry.name === icon.entry.craft) : -1;
        if (index >= 0) selectCraft(index);
    };
    if (shownViewer) shownViewer.start();
    selectCraft(0);

    // populate header fields from campaign config
    document.getElementById('pilotName').textContent = PilotStore.getActivePilot().name;
    document.getElementById('pilotCallsign').textContent = (campaignConfig.player.designation || '').replace(/_/g, ' ');
    document.getElementById('briefing-mission-title').textContent = campaignConfig.title;
    document.getElementById('briefing-sector-label').textContent  = campaignConfig.briefing.sector;
    showOfficer(campaignConfig.briefing.officer);

    // cancel any previous map animation loop
    if (mapAnimationId !== null) {
        cancelAnimationFrame(mapAnimationId);
        mapAnimationId = null;
    }

    // remove old listeners by replacing buttons with clones
    const launchBtn = document.getElementById('launchBtn');
    const backBtn   = document.getElementById('briefingBackBtn');
    launchBtn.replaceWith(launchBtn.cloneNode(true));
    backBtn.replaceWith(backBtn.cloneNode(true));

    document.querySelectorAll('.question-btn').forEach(btn => {
        btn.replaceWith(btn.cloneNode(true));
    });
    document.querySelectorAll('.question-btn').forEach(btn => {
        btn.addEventListener('click', () => showTopic(btn.dataset.topic));
    });

    showTopic('situation');

    window.removeEventListener('resize', resizeMap);
    window.addEventListener('resize', resizeMap);
    resizeMap();
    renderMap();

    document.getElementById('briefingBackBtn').addEventListener('click', () => {
        cancelAnimationFrame(mapAnimationId);
        mapAnimationId = null;
        if (viewer) viewer.stop();
        document.getElementById('mission-briefing').style.display    = 'none';
        document.getElementById('mission-briefing').style.visibility = 'hidden';
        if (typeof onBack === 'function') onBack();
        else document.getElementById('campaign-menu').style.visibility = 'visible';
    });

    document.getElementById('launchBtn').addEventListener('click', () => {
        cancelAnimationFrame(mapAnimationId);
        mapAnimationId = null;
        if (viewer) viewer.stop();
        if (typeof onLaunch === 'function') onLaunch();
    });
}