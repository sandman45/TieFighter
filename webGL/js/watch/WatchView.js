import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from '../eventBus/EventBus.js';
import events from '../eventBus/events.js';
import { SIDE_COLOURS } from '../data/sides.js';
import { sizeClass } from '../data/shipStats.js';
import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';
import { onLogMessage } from '../HUD/hud.js';
import { watchClock } from './watchClock.js';

// Watching a mission (the mission builder's WATCH): nobody at the controls,
// the battle from above as in a strategy game. MissionOne makes it in place of
// the flight controls (watchMission.js made the config).
//
//   the camera: drag to move over the map, right-drag to turn and tilt, the
//     wheel to zoom (toward the pointer); WASD or the arrows, Q/E to turn,
//     Z/X to zoom
//   every craft marked in its side's colour and named; click one to pick it
//     (or in the list), F to follow it (or double-click), N for the next
//   the battle's clock: SPACE holds it, 1-4 run it at 1x, 2x, 4x, 8x
//   the comms and what happened, the goals' state, and Esc (or the button)
//   goes back (main.js: setExitHandler)

const SPEEDS = [1, 2, 4, 8];
const PAN_SPEED = 0.9;          // of the camera's distance, a second
const TURN_SPEED = 1.6;         // radians a second
const MIN_DISTANCE = 40, MAX_DISTANCE = 14000;
const MIN_PITCH = 0.12, MAX_PITCH = Math.PI / 2 - 0.01;
const FIGHTER_LABELS = 1800;    // fighters are named nearer than this (picked ones always)
const LOG_LINES = 60;
const CLICK = 5;                // pixels: a drag shorter than this is a click
const KEY = { W: 87, A: 65, S: 83, D: 68, Q: 81, E: 69, Z: 90, X: 88, F: 70, N: 78, SPACE: 32,
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, PLUS: 187, MINUS: 189, NUM_PLUS: 107, NUM_MINUS: 109 };

let current = null;
let onExit = () => {};
// main.js: what the exit button (and Esc) do
export function setExitHandler(handler) { onExit = handler; }
export const isWatching = () => !!current;

// (EventBus has no unsubscribe: subscribed once, for whichever view is open)
const pretty = designation => String(designation || '').replace(/_/g, ' ');
EventBus.subscribe(events.SHIP_ARRIVED, ({ designation } = {}) => current && current.note(`${pretty(designation)} arrived`, designation));
EventBus.subscribe(events.SHIP_DEPARTED, ({ designation, docked } = {}) => current && current.note(`${pretty(designation)} ${docked ? `docked with ${pretty(docked)}` : 'left the battle'}`, designation));
EventBus.subscribe(events.SHIP_DISABLED, ({ designation } = {}) => current && current.note(`${pretty(designation)} disabled`, designation));
EventBus.subscribe(events.SHIP_CAPTURED, ({ designation } = {}) => current && current.note(`${pretty(designation)} captured`, designation));
EventBus.subscribe(events.SHIP_DESTROYED, ({ designation, killedBy, killer, crashed } = {}) => current && current.destroyed(designation, killedBy, killer, crashed));
EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => current && current.outcome('PRIMARY OBJECTIVES MET', 'met'));
EventBus.subscribe(events.MISSION_FAILED, ({ reason } = {}) => current && current.outcome(`MISSION FAILED: ${reason || ''}`, 'failed'));
onLogMessage(message => current && current.comms(message));

const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const percent = (now, most) => (most > 0 ? Math.max(0, Math.round(100 * now / most)) : null);
const clockText = seconds => {
    const whole = Math.max(0, Math.floor(seconds));
    return `T+${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
};

function overlay() {
    let element = document.getElementById('watch-overlay');
    if (element) return element;
    element = document.createElement('div');
    element.id = 'watch-overlay';
    element.innerHTML = `
        <canvas id="watchMarks"></canvas>
        <div class="watch-top watch-panel">
            <div class="watch-name">WATCH <b id="watchTitle"></b></div>
            <div class="watch-clock" id="watchClockText">T+00:00</div>
            <div class="watch-speeds" id="watchSpeeds">
                <button data-speed="0" title="hold (SPACE)">❚❚</button>
                ${SPEEDS.map((speed, i) => `<button data-speed="${speed}" title="${i + 1}">${speed}×</button>`).join('')}
            </div>
            <div class="watch-goals" id="watchGoals"></div>
            <button class="watch-exit" id="watchExitBtn">◄ BACK (ESC)</button>
        </div>
        <div class="watch-roster watch-panel" id="watchRoster"></div>
        <div class="watch-info watch-panel" id="watchInfo"></div>
        <div class="watch-log watch-panel" id="watchLog"></div>
        <div class="watch-help">DRAG: MOVE · RIGHT-DRAG: TURN · WHEEL: ZOOM · WASD QE ZX · CLICK: PICK · F / DOUBLE-CLICK: FOLLOW · N: NEXT · SPACE: HOLD · 1-4: SPEED</div>`;
    document.body.appendChild(element);
    return element;
}

export default function WatchView({ camera, scene, ships, config }) {
    if (current) current.dispose();
    const element = overlay();
    const $ = id => element.querySelector(`#${id}`);
    const marks = $('watchMarks');
    const context = marks.getContext('2d');
    const watched = () => ships.filter(ship => !ship.observer);
    const live = ship => ship.hull > 0 && ship.arrived !== false && ship.visible !== false;
    const objectives = config.objectives || {};
    const half = ((config.floor && config.floor.size && config.floor.size.x) || 5000) / 2;

    // ── the camera: about a point, turned (yaw), tilted (pitch) and drawn back ──
    if (camera.parent) camera.parent.remove(camera);
    camera.userData.backdrop = true;   // placed as drawn, not smoothed between steps (fixedStep.js)
    const target = new THREE.Vector3();
    let yaw = 0, pitch = 1.0, distance = 2500;
    let following = null, picked = null, hovered = null;
    const held = new Set();

    // the first view: over the middle of the battle, far enough back to see it
    (function frame() {
        const present = watched().filter(live);
        if (!present.length) return;
        const box = new THREE.Box3();
        present.forEach(ship => box.expandByPoint(ship.position));
        box.getCenter(target);
        const size = box.getSize(new THREE.Vector3());
        distance = THREE.MathUtils.clamp(Math.max(size.x, size.z) * 1.1, 800, 7000);
    })();

    function place() {
        target.x = THREE.MathUtils.clamp(target.x, -half * 1.2, half * 1.2);
        target.z = THREE.MathUtils.clamp(target.z, -half * 1.2, half * 1.2);
        pitch = THREE.MathUtils.clamp(pitch, MIN_PITCH, MAX_PITCH);
        distance = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
        const level = Math.cos(pitch) * distance;
        camera.position.set(target.x + Math.sin(yaw) * level, target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * level);
        camera.up.set(0, 1, 0);
        camera.lookAt(target);
        camera.updateMatrixWorld();
    }

    // along the ground as the camera faces it
    const forward = () => new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = () => new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    function pan(across, ahead) {
        following = null;
        target.addScaledVector(right(), across).addScaledVector(forward(), ahead);
    }
    // world units a screen pixel covers at the point looked at
    const unitsPerPixel = () => (2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, marks.clientHeight);

    // ── where each craft is on the screen ──
    const radii = new WeakMap();
    function radiusOf(ship) {
        if (!radii.has(ship)) {
            const size = new THREE.Box3().setFromObject(ship).getSize(new THREE.Vector3());
            radii.set(ship, Math.max(2, size.length() / 2) || 5);
        }
        return radii.get(ship);
    }
    let onScreen = [];
    function project() {
        const width = marks.clientWidth, height = marks.clientHeight;
        const focal = height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
        const eye = camera.position;
        onScreen = [];
        watched().filter(live).forEach(ship => {
            const point = ship.position.clone().project(camera);
            if (point.z > 1 || point.z < -1) return;
            const away = ship.position.distanceTo(eye);
            onScreen.push({ ship, x: (point.x + 1) / 2 * width, y: (1 - point.y) / 2 * height,
                r: radiusOf(ship) * focal / Math.max(1, away), away });
        });
    }
    function shipAt(x, y) {
        let best = null, bestGap = Infinity;
        onScreen.forEach(entry => {
            const gap = Math.hypot(entry.x - x, entry.y - y);
            if (gap < Math.max(14, entry.r) && gap < bestGap) { best = entry.ship; bestGap = gap; }
        });
        return best;
    }

    function draw() {
        const ratio = window.devicePixelRatio || 1;
        const width = marks.clientWidth, height = marks.clientHeight;
        if (marks.width !== Math.round(width * ratio) || marks.height !== Math.round(height * ratio)) {
            marks.width = Math.round(width * ratio);
            marks.height = Math.round(height * ratio);
        }
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.clearRect(0, 0, width, height);
        context.font = '10px "Share Tech Mono", monospace';
        context.textBaseline = 'middle';
        // the map's edge, at the level of its middle (sides with a corner behind the camera left out)
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
            const point = new THREE.Vector3(sx * half, 0, sz * half).project(camera);
            return point.z < 1 && point.z > -1 ? { x: (point.x + 1) / 2 * width, y: (1 - point.y) / 2 * height } : null;
        });
        context.setLineDash([6, 6]);
        context.strokeStyle = 'rgba(0, 204, 68, 0.35)';
        context.lineWidth = 1;
        corners.forEach((corner, i) => {
            const next = corners[(i + 1) % 4];
            if (!corner || !next) return;
            context.beginPath();
            context.moveTo(corner.x, corner.y);
            context.lineTo(next.x, next.y);
            context.stroke();
        });
        context.setLineDash([]);
        // what the picked craft is after
        const chased = picked && picked.userData && picked.userData.chasing;
        const pickedSpot = onScreen.find(entry => entry.ship === picked);
        const chasedSpot = chased && onScreen.find(entry => entry.ship === chased);
        if (pickedSpot && chasedSpot) {
            context.setLineDash([4, 4]);
            context.strokeStyle = 'rgba(255,255,255,0.45)';
            context.beginPath();
            context.moveTo(pickedSpot.x, pickedSpot.y);
            context.lineTo(chasedSpot.x, chasedSpot.y);
            context.stroke();
            context.setLineDash([]);
        }
        onScreen.forEach(({ ship, x, y, r, away }) => {
            const colour = SIDE_COLOURS[ship.faction] || '#ffffff';
            const small = sizeClass(ship.name) === 0;
            const chosen = ship === picked, over = ship === hovered;
            context.strokeStyle = colour;
            context.fillStyle = colour;
            context.globalAlpha = ship.disabled ? 0.5 : 1;
            if (r < 6) {
                // too small to see: a mark (a diamond for small craft, a square for the rest)
                const size = small ? 3 : 4.5;
                context.beginPath();
                if (small) { context.moveTo(x, y - size); context.lineTo(x + size, y); context.lineTo(x, y + size); context.lineTo(x - size, y); context.closePath(); }
                else context.rect(x - size, y - size, size * 2, size * 2);
                context.fill();
            }
            if (chosen || over || r >= 6) {
                // brackets about it
                const box = Math.max(8, Math.min(r, 400)) + 3, arm = Math.max(4, box * 0.35);
                context.lineWidth = chosen ? 2 : 1;
                context.globalAlpha = chosen ? 1 : over ? 0.9 : 0.45;
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => {
                    context.beginPath();
                    context.moveTo(x + sx * box, y + sy * (box - arm));
                    context.lineTo(x + sx * box, y + sy * box);
                    context.lineTo(x + sx * (box - arm), y + sy * box);
                    context.stroke();
                });
            }
            context.globalAlpha = 1;
            if (chosen || over || !small || away < FIGHTER_LABELS) {
                const label = `${pretty(ship.designation)}${ship.standIn ? ' ★' : ''}`;
                context.globalAlpha = chosen || over ? 1 : 0.75;
                context.fillText(label, x + Math.max(7, Math.min(r, 400)) + 5, y);
                context.globalAlpha = 1;
            }
            if (chosen && ship.maxHull > 0) {
                // its hull, under it
                const bar = 30, top = y + Math.max(8, Math.min(r, 400)) + 7;
                context.fillStyle = 'rgba(0,0,0,0.6)';
                context.fillRect(x - bar / 2, top, bar, 4);
                context.fillStyle = colour;
                context.fillRect(x - bar / 2, top, bar * Math.max(0, ship.hull / ship.maxHull), 4);
            }
        });
    }

    // ── the panels ──
    $('watchTitle').textContent = config.title || config.menuName || '';
    const log = $('watchLog');
    log.innerHTML = '';
    const line = (html, kind = '') => {
        const entry = document.createElement('div');
        entry.className = `watch-line ${kind}`;
        entry.innerHTML = `<span class="watch-time">${clockText(elapsed)}</span> ${html}`;
        log.appendChild(entry);
        while (log.children.length > LOG_LINES) log.removeChild(log.firstChild);
        log.scrollTop = log.scrollHeight;
    };
    const named = designation => {
        const ship = ships.find(each => each.designation === designation);
        const colour = ship ? SIDE_COLOURS[ship.faction] || '#fff' : '#fff';
        return `<b style="color:${colour}">${esc(pretty(designation))}</b>`;
    };

    let ending = null;
    function renderGoals() {
        const meshes = list => (list || []).map(designation => ships.find(ship => ship.designation === designation)).filter(Boolean);
        const parts = [];
        const destroy = meshes(objectives.destroyDesignations);
        if (destroy.length) parts.push(`DESTROY ${destroy.filter(ship => ship.hull <= 0).length}/${destroy.length}`);
        const protect = meshes(objectives.protectDesignations);
        if (protect.length) parts.push(`PROTECT ${protect.filter(ship => ship.hull > 0).length}/${protect.length}`);
        if (objectives.surviveSeconds) parts.push(`HOLD ${clockText(Math.max(0, objectives.surviveSeconds - elapsed)).slice(2)}`);
        const goals = $('watchGoals');
        goals.className = `watch-goals ${ending ? ending.kind : ''}`;
        goals.textContent = ending ? ending.text : parts.join(' · ');
    }

    function renderSpeeds() {
        element.querySelectorAll('#watchSpeeds button').forEach(button =>
            button.classList.toggle('active', Number(button.dataset.speed) === watchClock.scale));
    }
    function setSpeed(scale) {
        watchClock.scale = scale;
        renderSpeeds();
    }
    let speedBeforeHold = 1;
    function hold() {
        if (watchClock.scale === 0) setSpeed(speedBeforeHold);
        else { speedBeforeHold = watchClock.scale; setSpeed(0); }
    }

    // made once (the craft are all there from the start, some not yet arrived),
    // then only brought up to date: rows made again under the pointer lose clicks
    const sides = {};
    watched().forEach(ship => (sides[ship.faction] = sides[ship.faction] || []).push(ship));
    $('watchRoster').innerHTML = Object.entries(sides).map(([side, list]) =>
        `<div class="watch-side" style="color:${SIDE_COLOURS[side] || '#fff'}">${esc(side)} <span data-count="${esc(side)}"></span></div>`
        + list.map(ship => `<div class="watch-row" data-pick="${esc(ship.designation)}">
            <span>${esc(pretty(ship.designation))}${ship.standIn ? ' ★' : ''}</span>
            <i style="background:${SIDE_COLOURS[side] || '#fff'}"></i></div>`).join('')).join('');
    const rows = new Map([...element.querySelectorAll('#watchRoster [data-pick]')].map(row => [row.dataset.pick, row]));
    function renderRoster() {
        Object.entries(sides).forEach(([side, list]) => {
            const count = element.querySelector(`#watchRoster [data-count="${side}"]`);
            if (count) count.textContent = `${list.filter(live).length}/${list.length}`;
        });
        watched().forEach(ship => {
            const row = rows.get(ship.designation);
            if (!row) return;
            const gone = ship.hull <= 0, away = !gone && ship.arrived === false;
            row.classList.toggle('gone', gone);
            row.classList.toggle('away', away);
            row.classList.toggle('picked', ship === picked);
            row.querySelector('i').style.width = `${gone || away ? 0 : percent(ship.hull, ship.maxHull) || 0}%`;
        });
    }

    function renderInfo() {
        const info = $('watchInfo');
        if (!picked) { info.style.display = 'none'; return; }
        info.style.display = '';
        const ship = picked;
        const hull = percent(ship.hull, ship.maxHull), shields = percent(ship.shields, ship.maxShields);
        const chased = ship.userData && ship.userData.chasing;
        const status = ship.hull <= 0 ? 'DESTROYED' : ship.arrived === false ? 'NOT IN THE BATTLE' : ship.disabled ? 'DISABLED'
            : ship.jumping ? 'IN HYPERSPACE' : (ship.aiState || 'HOLDING').toString().toUpperCase();
        const rows = [
            ['CRAFT', CRAFT_NAMES[ship.name] || ship.name],
            ['SIDE', ship.faction],
            ['HULL', hull === null ? '—' : `${hull}%`],
            ['SHIELDS', shields === null ? 'NONE' : `${shields}%`],
            ['DOING', status],
            chased && chased.designation ? ['AFTER', pretty(chased.designation)] : null,
            ship.warheads ? ['WARHEADS', `${ship.warheads}${ship.warheadType ? ` ${ship.warheadType}` : ''}`] : null,
            ship.cargo ? ['CARGO', ship.cargo] : null,
        ].filter(Boolean);
        const html = `<div class="watch-info-name" style="color:${SIDE_COLOURS[ship.faction] || '#fff'}">${esc(pretty(ship.designation))}</div>
            ${ship.standIn ? '<div class="watch-note">★ YOUR CRAFT, FLOWN BY THE COMPUTER</div>' : ''}
            ${rows.map(([name, value]) => `<div class="watch-info-row"><span>${name}</span><b>${esc(value)}</b></div>`).join('')}
            <button data-follow>${following === ship ? 'STOP FOLLOWING' : 'FOLLOW (F)'}</button>`;
        if (info.innerHTML !== html) info.innerHTML = html;
    }

    function pick(ship) {
        picked = ship || null;
        renderInfo();
        renderRoster();
    }
    function follow(ship) {
        following = ship && live(ship) ? ship : null;
        if (following) distance = Math.min(distance, Math.max(250, radiusOf(following) * 12));
        renderInfo();
    }
    function nextShip() {
        const present = watched().filter(live);
        if (!present.length) return;
        const next = present[(present.indexOf(picked) + 1) % present.length];
        pick(next);
        follow(next);
    }

    // ── the mouse ──
    let drag = null;
    const inPanel = event => event.target.closest && event.target.closest('.watch-panel, button');
    function onPointerDown(event) {
        if (inPanel(event)) return;
        drag = { button: event.button, x: event.clientX, y: event.clientY, moved: 0 };
        event.preventDefault();
    }
    function onPointerMove(event) {
        if (!drag) {
            if (inPanel(event)) { hovered = null; return; }
            const rect = marks.getBoundingClientRect();
            hovered = shipAt(event.clientX - rect.left, event.clientY - rect.top);
            element.style.cursor = hovered ? 'pointer' : 'grab';
            return;
        }
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        drag.x = event.clientX; drag.y = event.clientY;
        drag.moved += Math.abs(dx) + Math.abs(dy);
        if (drag.moved < CLICK) return;
        element.style.cursor = 'grabbing';
        if (drag.button === 0) {
            // the ground under the pointer moves with it (more ground a pixel the flatter the view)
            const units = unitsPerPixel();
            pan(-dx * units, dy * units / Math.max(0.35, Math.sin(pitch)));
        } else {
            yaw -= dx * 0.006;
            pitch += dy * 0.005;
        }
    }
    function onPointerUp(event) {
        if (!drag) return;
        if (drag.moved < CLICK && drag.button === 0) {
            const rect = marks.getBoundingClientRect();
            pick(shipAt(event.clientX - rect.left, event.clientY - rect.top));
        }
        drag = null;
        element.style.cursor = 'grab';
    }
    function onDoubleClick(event) {
        if (inPanel(event)) return;
        const rect = marks.getBoundingClientRect();
        const ship = shipAt(event.clientX - rect.left, event.clientY - rect.top);
        if (ship) { pick(ship); follow(ship); }
    }
    function onWheel(event) {
        if (inPanel(event)) return;
        event.preventDefault();
        const factor = Math.exp(Math.sign(event.deltaY) * Math.min(Math.abs(event.deltaY), 120) * 0.0015);
        // toward the pointer: the point under it stays put (unless following)
        if (!following && factor < 1) {
            const rect = marks.getBoundingClientRect();
            const across = (event.clientX - rect.left - rect.width / 2) * unitsPerPixel();
            const ahead = -(event.clientY - rect.top - rect.height / 2) * unitsPerPixel() / Math.max(0.35, Math.sin(pitch));
            pan(across * (1 - factor), ahead * (1 - factor));
        }
        distance *= factor;
    }
    // (on the press: the panels are brought up to date four times a second)
    function onPanelClick(event) {
        if (event.button !== 0) return;
        const speed = event.target.closest('[data-speed]');
        if (speed) {
            const scale = Number(speed.dataset.speed);
            if (scale === 0) hold(); else setSpeed(scale);
            return;
        }
        if (event.target.closest('#watchExitBtn')) return onExit();
        if (event.target.closest('[data-follow]')) return follow(following === picked ? null : picked);
        const row = event.target.closest('[data-pick]');
        if (row) {
            const ship = ships.find(each => each.designation === row.dataset.pick);
            pick(ship);
            if (ship && live(ship)) { following = null; target.copy(ship.position); }
        }
    }
    const noMenu = event => event.preventDefault();
    element.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    element.addEventListener('dblclick', onDoubleClick);
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('pointerdown', onPanelClick);
    element.addEventListener('contextmenu', noMenu);

    // ── the clock ──
    let started = null, elapsed = 0, lastPanels = 0;
    element.style.display = 'block';
    element.style.cursor = 'grab';
    setSpeed(1);
    place();

    const view = {
        name: 'WATCH_VIEW',
        // (each step of the game: its clock)
        update(time) {
            if (started === null) started = time;
            elapsed = time - started;
        },
        // (each drawn frame, ships where they are drawn)
        beforeDraw(seconds) {
            const step = Math.min(0.1, seconds || 0);
            const move = distance * PAN_SPEED * step;
            if (held.has(KEY.W) || held.has(KEY.UP)) pan(0, move);
            if (held.has(KEY.S) || held.has(KEY.DOWN)) pan(0, -move);
            if (held.has(KEY.A) || held.has(KEY.LEFT)) pan(-move, 0);
            if (held.has(KEY.D) || held.has(KEY.RIGHT)) pan(move, 0);
            if (held.has(KEY.Q)) yaw += TURN_SPEED * step;
            if (held.has(KEY.E)) yaw -= TURN_SPEED * step;
            if ([KEY.Z, KEY.PLUS, KEY.NUM_PLUS].some(key => held.has(key))) distance *= Math.exp(-1.5 * step);
            if ([KEY.X, KEY.MINUS, KEY.NUM_MINUS].some(key => held.has(key))) distance *= Math.exp(1.5 * step);
            if (following) {
                if (live(following)) target.copy(following.position);
                else following = null;
            }
            place();
            project();
            draw();
            $('watchClockText').textContent = clockText(elapsed);
            const now = performance.now();
            if (now - lastPanels > 250) {
                lastPanels = now;
                renderGoals();
                renderRoster();
                renderInfo();
            }
        },
        onKeyDown(keyCode) {
            if (keyCode === KEY.SPACE) return hold();
            if (keyCode >= 49 && keyCode <= 52) return setSpeed(SPEEDS[keyCode - 49]);
            if (keyCode === KEY.F) return follow(following ? null : picked);
            if (keyCode === KEY.N) return nextShip();
            held.add(keyCode);
        },
        onKeyUp(keyCode) { held.delete(keyCode); },
        note(text, designation) {
            if (designation === undefined || !ships.some(ship => ship.designation === designation && ship.observer)) line(esc(text).replace(esc(pretty(designation)), named(designation)));
        },
        destroyed(designation, killedBy, killerName, crashed) {
            const ship = ships.find(each => each.designation === designation);
            if (!ship || ship.observer) return;
            const killer = killedBy && ships.find(each => each.userId === killedBy || each.designation === killedBy);
            const by = killer ? named(killer.designation) : killerName ? named(killerName) : null;
            line(`${named(designation)} destroyed${by ? ` by ${by}` : crashed ? ' in a collision' : ''}`, 'loss');
            if (picked === ship) renderInfo();
        },
        comms(message) {
            if (/ SHIP DESTROYED — /.test(message)) return;   // (destroyed() has it, by whom)
            line(esc(message), 'comms');
        },
        outcome(text, kind) {
            if (ending && ending.kind === 'failed') return;   // (the first failure stands)
            ending = { text, kind };
            line(`<b>${esc(text)}</b>`, kind);
            renderGoals();
        },
        dispose() {
            element.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            element.removeEventListener('dblclick', onDoubleClick);
            element.removeEventListener('wheel', onWheel);
            element.removeEventListener('pointerdown', onPanelClick);
            element.removeEventListener('contextmenu', noMenu);
            element.style.display = 'none';
            watchClock.scale = 1;
            if (current === view) current = null;
        },
    };
    current = view;
    return view;
}

// main.js: the view open now, put away (back to the builder)
export function closeWatch() {
    if (current) current.dispose();
}
