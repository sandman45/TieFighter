import CraftViewer from '../missionBriefing/craftViewer.js';
import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';
import { URLS, PEOPLE } from '../campaignMenu/backdropModels.js';
import { shipStats, sizeClass, hasHyperdrive, mglt, BASE_ROLL_SPEED } from '../data/shipStats.js';
import { warheadLoadout } from '../data/warheadStats.js';

// MODEL VIEWER, from the main menu: every craft in the game on the briefing's
// turntable (craftViewer.js, interactive: drag to turn, wheel to zoom), with
// its numbers from shipStats. A DOM overlay like the pilot and settings
// screens, so the menu's 3D scene keeps running behind it.

// every model, by kind (a unit test checks none of backdropModels' is left out)
export const MODEL_GROUPS = [
    { title: 'STARFIGHTERS', craft: ['TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'TIE_ADVANCED', 'TIE_DEFENDER', 'GUN_BOAT',
        'X_WING', 'Y_WING', 'A_WING', 'B_WING', 'Z_95'] },
    { title: 'SHUTTLES & TRANSPORTS', craft: ['SHUTTLE', 'ESCORT_SHUTTLE', 'CIVILIAN_SHUTTLE', 'TRANSPORT', 'ASSAULT_TRANSPORT',
        'PATROL_CRAFT', 'TUG'] },
    { title: 'FREIGHTERS & CARGO', craft: ['FREIGHTER', 'LITE_FREIGHTER', 'CARGO_FERRY', 'CONTAINER_TRANSPORT', 'MODULAR_CONVEYOR', 'CONTAINER'] },
    { title: 'CAPITAL SHIPS', craft: ['CORVETTE', 'MOD_CORVETTE', 'FRIGATE', 'ESCORT_CARRIER', 'LIGHT_CRUISER', 'VSD', 'ISD', 'EXECUTOR'] },
    { title: 'STATIONS & MINES', craft: ['PLATFORM', 'NAV_BUOY', 'MINE'] },
    { title: 'PERSONNEL', craft: PEOPLE },
];
export const ALL_MODELS = MODEL_GROUPS.flatMap(group => group.craft);

const words = name => String(name).replace(/_/g, ' ');

// the rows of the stats panel for one craft (game units, speed in MGLT)
export function craftDetails(name) {
    if (PEOPLE.includes(name)) return { title: `IMPERIAL ${words(name)}`, group: 'PERSONNEL', rows: [] };
    const stats = shipStats(name);
    const warheads = warheadLoadout(name);
    const rows = [];
    if (stats) {
        rows.push(['HULL', stats.hull]);
        rows.push(['SHIELDS', stats.shields > 0 ? stats.shields : 'NONE']);
        rows.push(['SPEED', stats.speed > 0 ? `${mglt(name)} MGLT` : 'NONE']);
        if (stats.speed > 0) rows.push(['AGILITY', (stats.rollSpeed / BASE_ROLL_SPEED).toFixed(2)]);
    }
    rows.push(['SIZE CLASS', sizeClass(name)]);
    rows.push(['HYPERDRIVE', hasHyperdrive(name) ? 'YES' : 'NO']);
    rows.push(['WARHEADS', warheads.count ? `${warheads.count} ${warheads.type === 'TORPEDO' ? 'TORPEDOES' : 'MISSILES'}` : 'NONE']);
    return { title: CRAFT_NAMES[name] || words(name), group: (MODEL_GROUPS.find(g => g.craft.includes(name)) || {}).title, rows };
}

let built = false;
let viewer = null;
let index = 0;
let keys = null;

function render() {
    const name = ALL_MODELS[index];
    const details = craftDetails(name);
    document.getElementById('modelViewerName').textContent = details.title;
    document.getElementById('modelViewerGroup').textContent = details.group || '';
    document.getElementById('modelViewerCount').textContent = `${index + 1} / ${ALL_MODELS.length}`;
    document.getElementById('modelViewerStats').innerHTML = details.rows
        .map(([label, value]) => `<div class="model-viewer-row"><span>${label}</span><span>${value}</span></div>`).join('');
    document.getElementById('modelViewerList').querySelectorAll('.model-viewer-item').forEach(item => {
        item.classList.toggle('active', item.dataset.model === name);
        if (item.dataset.model === name && item.scrollIntoView) item.scrollIntoView({ block: 'nearest' });
    });
    if (viewer) viewer.show(name, 'friendly');
}

export function select(name) {
    const at = ALL_MODELS.indexOf(name);
    if (at < 0) return;
    index = at;
    if (viewer) viewer.resetView();
    render();
}

export function step(by) {
    select(ALL_MODELS[(index + by + ALL_MODELS.length) % ALL_MODELS.length]);
}

export function current() {
    return ALL_MODELS[index];
}

export function buildScreen() {
    if (built) return;
    built = true;
    const container = document.getElementById('model-viewer-screen');
    container.innerHTML = `
        <div class="menu model-viewer">
            <div class="menu-title">MODEL VIEWER</div>
            <div class="model-viewer-body">
                <div class="panel model-viewer-list" id="modelViewerList">
                    ${MODEL_GROUPS.map(group => `
                        <div class="panel-title">${group.title}</div>
                        ${group.craft.map(name => `<div class="model-viewer-item" data-model="${name}">${CRAFT_NAMES[name] || words(name)}</div>`).join('')}
                    `).join('')}
                </div>
                <div class="model-viewer-stage">
                    <canvas id="modelViewerCanvas"></canvas>
                    <div class="model-viewer-hint">DRAG TO TURN · WHEEL TO ZOOM · ◄ ► CRAFT</div>
                </div>
                <div class="panel model-viewer-info">
                    <div class="panel-title" id="modelViewerGroup"></div>
                    <div class="model-viewer-name" id="modelViewerName"></div>
                    <div id="modelViewerStats"></div>
                </div>
            </div>
            <div class="model-viewer-nav">
                <button class="nav-btn sub-menu-item" id="modelViewerBackBtn" name="back">◄ MAIN MENU</button>
                <div class="model-viewer-arrows">
                    <button class="ship-arrow-btn" id="modelViewerPrevBtn">◄</button>
                    <span id="modelViewerCount"></span>
                    <button class="ship-arrow-btn" id="modelViewerNextBtn">►</button>
                </div>
            </div>
        </div>`;
    container.querySelectorAll('.model-viewer-item').forEach(item => item.addEventListener('click', () => select(item.dataset.model)));
    document.getElementById('modelViewerPrevBtn').addEventListener('click', () => step(-1));
    document.getElementById('modelViewerNextBtn').addEventListener('click', () => step(1));
}

export function open() {
    buildScreen();
    document.getElementById('model-viewer-screen').style.visibility = 'visible';
    // one viewer, kept (each makes a WebGL context); none where there is no WebGL
    if (!viewer) {
        try {
            viewer = CraftViewer(document.getElementById('modelViewerCanvas'), { interactive: true });
        } catch (error) {
            console.warn('model viewer: no WebGL', error);
        }
    }
    if (viewer) viewer.start();
    keys = event => {
        if (event.key === 'ArrowLeft') step(-1);
        else if (event.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', keys);
    render();
}

export function close() {
    const screen = document.getElementById('model-viewer-screen');
    if (screen) screen.style.visibility = 'hidden';
    if (viewer) viewer.stop();
    if (keys) window.removeEventListener('keydown', keys);
    keys = null;
}

export default { buildScreen, open, close, select, step, current };
