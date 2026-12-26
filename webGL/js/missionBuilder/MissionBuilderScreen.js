// The MISSION BUILDER (Settings → DEVELOPER): lay a mission out on a map and
// save it as a new mission. A DOM overlay like the model viewer, made once and
// kept. Left: the mission's tabs (MISSION, ENVIRONMENT, CRAFT, OBJECTIVES,
// EVENTS, BRIEFING); middle: the tactical map (builderMap.js) and the height
// bar; right: the inspector for the picked craft or planet (inspector.js) and
// the 3D preview (builderPreview.js).
//
// The document is a mission config (missionDraft.js): SAVE keeps it in this
// browser and, through the local server, in the repo (customMissions.js);
// TEST FLY saves it and flies it (main.js comes back here after the debrief).
// The working copy is kept in localStorage, so nothing is lost by flying it.

import campaign from '../campaignMenu/campaign.js';
import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';
import { goalsBriefing } from '../scenes/campaign/MissionGoals.js';
import { SIDE_COLOURS } from '../data/sides.js';
import { planetsOf } from '../utils/mapBounds.js';
import {
    newDraft, fromMission, toMission, validate, shipsOf, withShips, craftTemplates, newCraft, freeDesignation,
    renameCraft, removeCraft, isCustomKey, keyFor, clone, CRAFT, SIDES, HEIGHT,
} from './missionDraft.js';
import writer from './missionWriter.js';
import customMissions from './customMissions.js';
import BuilderMap, { HeightStrip } from './builderMap.js';
import BuilderPreview from './builderPreview.js';
import { shipForm, planetForm, pathField } from './inspector.js';
import {
    esc, bind, text, area, number, bool, select as selectField, multi, button, section, trigger, color, spin, set as setPath,
} from './forms.js';

const WORKING = 'missionBuilderDraft';
const TABS = ['MISSION', 'ENVIRONMENT', 'CRAFT', 'OBJECTIVES', 'EVENTS', 'BRIEFING'];
const FIGHTERS = new Set(['TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'TIE_ADVANCED', 'TIE_DEFENDER', 'GUN_BOAT',
    'X_WING', 'Y_WING', 'A_WING', 'B_WING', 'Z_95']);
const CAPITAL = new Set(['ISD', 'VSD', 'FRIGATE', 'LIGHT_CRUISER', 'ESCORT_CARRIER', 'CORVETTE', 'MOD_CORVETTE', 'PLATFORM']);
const OFFICERS = [
    { name: 'ADM. THRAWN', rank: 'FLEET ADMIRAL · ISD CHIMAERA', image: './images/impirials/thrawn.png' },
    { name: 'ADM. HARKOV', rank: 'ADMIRAL · VSD PROTECTOR', image: './images/impirials/harkov.png' },
    { name: 'ADM. PIETT', rank: 'ADMIRAL · SSD EXECUTOR', image: './images/impirials/admiral-piett.png' },
    { name: 'FLIGHT OFFICER', rank: 'IMPERIAL NAVY', image: './images/impirials/flight-officer.png' },
    { name: 'SECRET ORDER', rank: 'ENVOY OF THE EMPEROR', image: './images/impirials/secret-order.png' },
];
const LIST_GOALS = ['destroy', 'inspect', 'captured', 'disable', 'killedByPlayer', 'survive'];
const NUMBER_GOALS = ['within', 'accuracy', 'warheadAccuracy'];
const GOAL_LABELS = {
    destroy: 'DESTROY', inspect: 'INSPECT', captured: 'CAPTURED', disable: 'DISABLE', killedByPlayer: 'YOU DESTROY',
    survive: 'SURVIVES', within: 'PRIMARY WITHIN (S)', accuracy: 'LASER ACCURACY %', warheadAccuracy: 'WARHEAD ACCURACY %', noDamage: 'NO DAMAGE TAKEN',
};
const PRIMARY = [
    ['destroyDesignations', 'DESTROY'], ['protectDesignations', 'PROTECT (FAIL IF LOST)'], ['inspectDesignations', 'INSPECT'],
    ['captureDesignations', 'SEE CAPTURED'], ['escortDesignations', 'ESCORT HOME'], ['arriveDesignations', 'HOLD UNTIL THESE ARRIVE'],
    ['noEscape', 'NONE MAY ESCAPE'],
];

let built = false;
let draft = null;
let selection = null;
let tab = 'MISSION';
let templates = {};
let history = [];
let map = null, strip = null, preview = null;
let keys = null;
let onTestFly = () => {};
let onWatch = () => {};
let onClose = () => {};
let allowed = () => true;

const $ = id => document.getElementById(id);
const words = name => String(name || '').replace(/_/g, ' ');
const designations = () => shipsOf(draft).map(ship => ship.designation);
const selectedShip = () => (selection && selection.kind === 'ship' ? shipsOf(draft).find(ship => ship.designation === selection.designation) || null : null);
const selectedPlanet = () => (selection && selection.kind === 'planet' ? planetsOf(draft.backdrop)[selection.index] || null : null);
const compiled = () => toMission(draft, writer);

// ── the document ─────────────────────────────────────────────────────────
function load(mission) {
    draft = mission;
    draft.backdrop = draft.backdrop || {};
    selection = null;
    history = [JSON.stringify(draft)];
    if (preview) preview.reframe();
    refresh(true);
    if (map) map.fit();
}

function keepWorking() {
    try { localStorage.setItem(WORKING, JSON.stringify(draft)); } catch (error) { /* full: the saves still work */ }
}

// after any change: keep it, redraw, and (rerender) build the forms again
function changed({ live = false, rerender = false } = {}) {
    if (!live) {
        tidy(selectedShip());
        const now = JSON.stringify(draft);
        if (history[history.length - 1] !== now) history.push(now);
        if (history.length > 80) history.shift();
        keepWorking();
    }
    if (map) map.draw();
    if (strip) strip.draw();
    if (!live) {
        if (preview) preview.refresh(draft, selection);
        if (rerender) renderPanels();
        status();
    }
}

function undo() {
    if (history.length < 2) return;
    history.pop();
    draft = JSON.parse(history[history.length - 1]);
    if (selection && selection.kind === 'ship' && !selectedShip()) selection = null;
    keepWorking();
    refresh(true);
}

// a craft's config kept tidy: empty orders taken out, a wingman given a slot
function tidy(ship) {
    if (!ship) return;
    if (ship.arrival && !ship.arrival.when) delete ship.arrival;
    ['board', 'rearm'].forEach(field => { if (ship[field] && !ship[field].target) delete ship[field]; });
    if (ship.wingman && !ship.wingman.leader) delete ship.wingman;
    if (ship.wingman && !ship.wingman.slot) ship.wingman.slot = 1;
    ['route', 'patrol', 'hunt', 'attackTarget'].forEach(field => { if (Array.isArray(ship[field]) && !ship[field].length) delete ship[field]; });
}

function refresh(rerender) {
    renderPanels(rerender);
    if (map) map.draw();
    if (strip) strip.draw();
    if (preview) preview.refresh(draft, selection);
    status();
}

function setShips(ships) {
    draft = withShips(draft, ships);
}

function select(next) {
    selection = next;
    renderInspector();
    if (map) map.draw();
    if (strip) strip.draw();
    if (preview) preview.refresh(draft, selection);
    if (tab === 'CRAFT' || tab === 'ENVIRONMENT') renderTab();
}

// ── panels ───────────────────────────────────────────────────────────────
function renderPanels() {
    renderTabs();
    renderTab();
    renderInspector();
    $('mbTitleText').textContent = draft.title || 'UNTITLED';
    $('mbKeyText').textContent = draft.key || '';
}

function renderTabs() {
    $('mbTabs').innerHTML = TABS.map(name => `<button type="button" class="mb-tab${name === tab ? ' active' : ''}" data-tab="${name}">${name}</button>`).join('');
}

function renderTab() {
    const panel = $('mbTabBody');
    const body = {
        MISSION: missionTab, ENVIRONMENT: environmentTab, CRAFT: craftTab,
        OBJECTIVES: objectivesTab, EVENTS: eventsTab, BRIEFING: briefingTab,
    }[tab]();
    panel.innerHTML = `<div data-root="mission">${body}</div>`;
    keepSections(panel);
}

// a section opened or closed stays so when its form is drawn again (every
// change that alters the form redraws it), by its panel and title
const sectionsOpen = new Map();
function keepSections(box) {
    const keyOf = details => `${box.id}:${details.querySelector('summary') ? details.querySelector('summary').textContent : ''}`;
    if (!box.dataset.keepsSections) {
        box.dataset.keepsSections = '1';
        // (toggle doesn't bubble: caught on the way down)
        box.addEventListener('toggle', event => {
            if (event.target.tagName === 'DETAILS') sectionsOpen.set(keyOf(event.target), event.target.open);
        }, true);
    }
    box.querySelectorAll('details').forEach(details => {
        const key = keyOf(details);
        if (sectionsOpen.has(key)) details.open = sectionsOpen.get(key);
    });
}

function renderInspector() {
    const ship = selectedShip(), planet = selectedPlanet();
    const box = $('mbInspector');
    if (ship) box.innerHTML = `<div data-root="ship">${shipForm(ship, draft)}</div>`;
    else if (planet) box.innerHTML = `<div data-root="planet">${planetForm(planet, selection.index)}</div>`;
    else box.innerHTML = '<div class="mb-note">PICK A CRAFT OR PLANET ON THE MAP, OR IN THE CRAFT TAB.<br><br>DRAG THE MAP TO PAN · WHEEL TO ZOOM<br>DRAG A CRAFT TO MOVE IT · THE BAR BESIDE THE MAP SETS ITS HEIGHT<br>SHIFT-CLICK: ADD A WAYPOINT (ON A NAV BUOY: FLY TO IT) · DEL: DELETE · CTRL+Z: UNDO</div>';
    keepSections(box);
}

function missionTab() {
    const o = draft.objectives || {};
    const ships = designations();
    const size = (draft.floor && draft.floor.size && draft.floor.size.x) || 5000;
    return [
        text('TITLE', 'title', draft),
        `<div class="mb-row"><span class="mb-label">KEY</span><span class="mb-mono">${esc(draft.key)}</span>${button('KEY FROM TITLE', 'rekey')}</div>`,
        text('TAGLINE', 'tagline', draft),
        area('PRELUDE (BEFORE THE BRIEFING)', 'prelude', draft, 3),
        area('AFTERMATH (THE DEBRIEF, ON SUCCESS)', 'aftermath', draft, 3),
        `<label class="mb-row"><span class="mb-label">MAP SIZE</span>${spin(`<input type="number" step="500" min="3000" max="16000" data-mapsize value="${size}">`)}<span class="mb-hint">across, each way</span></label>`,
        section('ENDING', [
            selectField('DOCK WITH', 'objectives.dockDesignation', draft, ships, { blank: 'NONE' }),
            o.dockDesignation ? text('DOCK NAME (HUD)', 'objectives.dockName', draft) : '',
            o.dockDesignation ? number('DOCK REACH', 'objectives.dockReach', draft, { min: 0, hint: 'from its hull (blank: from its middle)' }) : '',
            o.dockDesignation ? selectField('ELSE DOCK WITH', 'objectives.fallbackDock.designation', draft, ships, { blank: 'NONE' }) : '',
            bool('JUMP HOME (G) INSTEAD', 'objectives.hyperspaceHome', draft, 'no mothership'),
        ].join('')),
    ].join('');
}

function environmentTab() {
    const sun = (draft.backdrop && draft.backdrop.sun) || { direction: [0.7, 0.45, -0.55] };
    const [dx, dy, dz] = sun.direction || [0.7, 0.45, -0.55];
    const azimuth = Math.round(Math.atan2(dx, -dz) * 180 / Math.PI);
    const elevation = Math.round(Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI);
    const planets = planetsOf(draft.backdrop);
    return [
        section('SUN', [
            color('COLOUR', 'backdrop.sun.color', draft),
            `<label class="mb-row"><span class="mb-label">BEARING</span><input type="range" min="-180" max="180" data-sun="azimuth" value="${azimuth}"><span class="mb-hint">${azimuth}°</span></label>`,
            `<label class="mb-row"><span class="mb-label">ELEVATION</span><input type="range" min="-80" max="85" data-sun="elevation" value="${elevation}"><span class="mb-hint">${elevation}°</span></label>`,
            '<div class="mb-note">BEARING: 0° NORTH (THE MAP\'S TOP), 90° EAST. OR DRAG THE ☀ ROUND THE MAP\'S RIM. ELEVATION: ABOVE (+) OR BELOW (−) THE BATTLE.</div>',
        ].join('')),
        section('PLANETS', [
            planets.length ? planets.map((planet, index) => `<div class="mb-list-row${selection && selection.kind === 'planet' && selection.index === index ? ' active' : ''}" data-pick-planet="${index}">
                <span class="mb-swatch" style="background:#${(planet.color || 0).toString(16).padStart(6, '0')}"></span>
                PLANET ${index + 1} · R ${planet.radius}${planet.distant ? ' · DISTANT' : ''}</div>`).join('') : '<div class="mb-note">NO PLANETS</div>',
            `<div class="mb-row">${button('ADD A DISTANT PLANET', 'add-planet-distant')}${button('ADD ONE BELOW', 'add-planet-below')}</div>`,
        ].join('')),
    ].join('');
}

function craftTab() {
    const ships = shipsOf(draft);
    const bySide = SIDES.map(side => ({ side, ships: ships.filter(ship => (ship.faction || 'IMPERIAL') === side) })).filter(group => group.ships.length);
    return [
        section('ADD CRAFT', [
            `<label class="mb-row"><span class="mb-label">CRAFT</span><select id="mbAddType">${CRAFT.map(name => `<option value="${name}">${esc(CRAFT_NAMES[name] || name)}</option>`).join('')}</select></label>`,
            `<label class="mb-row"><span class="mb-label">SIDE</span><select id="mbAddSide">${SIDES.map(side => `<option>${side}</option>`).join('')}</select></label>`,
            `<label class="mb-row"><span class="mb-label">FLIGHT GROUP</span><input type="text" id="mbAddGroup" placeholder="e.g. RED"></label>`,
            `<label class="mb-row"><span class="mb-label">HOW MANY</span>${spin('<input type="number" id="mbAddCount" min="1" max="12" value="3">')}</label>`,
            `<div class="mb-row">${button('ADD TO THE MIDDLE OF THE MAP', 'add-craft')}${button('ADD A NAV BUOY', 'add-buoy')}</div>`,
        ].join('')),
        ...bySide.map(({ side, ships: list }) => section(`${side} · ${list.length}`, list.map(ship => `<div class="mb-list-row${selectedShip() === ship ? ' active' : ''}" data-pick="${esc(ship.designation)}">
            <span class="mb-swatch" style="background:${SIDE_COLOURS[side] || '#888'}"></span>${esc(words(ship.designation))}<span class="mb-dim"> ${esc(CRAFT_NAMES[ship.name] || ship.name)}${ship.playerName ? ' · YOU' : ''}${ship.arrival ? ' · ARRIVES' : ''}</span></div>`).join(''))),
    ].join('');
}

function goalRows(kind) {
    const goals = (draft.objectives && draft.objectives[kind]) || [];
    const ships = designations();
    return goals.map((goal, index) => {
        const path = `objectives.${kind}.${index}`;
        const type = [...LIST_GOALS, ...NUMBER_GOALS, 'noDamage'].find(field => goal[field] !== undefined) || 'destroy';
        const value = LIST_GOALS.includes(type) ? multi('CRAFT', `${path}.${type}`, draft, ships, 4)
            : NUMBER_GOALS.includes(type) ? number('VALUE', `${path}.${type}`, draft, { min: 0 }) : '';
        return `<div class="mb-card">
            <label class="mb-row"><span class="mb-label">GOAL</span><select data-goal="${path}">${Object.entries(GOAL_LABELS).map(([field, name]) =>
                `<option value="${field}"${field === type ? ' selected' : ''}>${name}</option>`).join('')}</select></label>
            ${value}${text('TEXT', `${path}.text`, draft)}
            <div class="mb-row">${button('WRITE THE TEXT', 'goal-text', ` data-goal-path="${path}"`)}${button('REMOVE', 'remove-row', ` data-list="objectives.${kind}" data-index="${index}" data-danger`)}</div></div>`;
    }).join('') + `<div class="mb-row">${button(`ADD A ${kind === 'bonus' ? 'BONUS' : 'SECONDARY'} GOAL`, 'add-goal', ` data-kind="${kind}"`)}</div>`;
}

function objectivesTab() {
    const ships = designations();
    const o = draft.objectives || {};
    return [
        section('PRIMARY', [
            ...PRIMARY.map(([field, name]) => multi(name, `objectives.${field}`, draft, ships, 4)),
            number('DESTROY ALL BUT', 'objectives.destroyAllBut', draft, { min: 0, hint: 'of the destroy list may get away' }),
            number('SURVIVE FOR', 'objectives.surviveSeconds', draft, { min: 0, hint: 's (a primary goal)' }),
        ].join('')),
        section('KEEP AT LEAST', (o.keep || []).map((keep, index) => `<div class="mb-card">
            ${text('NAME', `objectives.keep.${index}.name`, draft)}
            ${multi('OF', `objectives.keep.${index}.designations`, draft, ships, 4)}
            ${number('AT LEAST', `objectives.keep.${index}.atLeast`, draft, { min: 1 })}
            <div class="mb-row">${button('REMOVE', 'remove-row', ` data-list="objectives.keep" data-index="${index}" data-danger`)}</div></div>`).join('')
            + `<div class="mb-row">${button('ADD A GROUP TO KEEP', 'add-keep')}</div>`, !!(o.keep || []).length),
        section('SECONDARY GOALS', goalRows('secondary'), false),
        section('BONUS GOALS', goalRows('bonus'), false),
    ].join('');
}

function messageRows(path, list) {
    return list.map((message, index) => `<div class="mb-card">
        ${text('SAYS', `${path}.${index}.text`, draft)}
        ${trigger('WHEN', `${path}.${index}.when`, draft, designations(), { none: 'NEVER' })}
        <div class="mb-row">${button('REMOVE', 'remove-row', ` data-list="${path}" data-index="${index}" data-danger`)}</div></div>`).join('')
        + `<div class="mb-row">${button('ADD A MESSAGE', 'add-message', ` data-list="${path}"`)}</div>`;
}

function eventsTab() {
    const auto = draft.builder && draft.builder.auto && draft.builder.auto.radio;
    const generated = auto ? writer.radio(draft) : [];
    const describe = when => esc(JSON.stringify(when).replace(/"/g, '').replace(/[{}[\]]/g, ' ').trim());
    return [
        section('TRUCES (SIDES AT PEACE AT FIRST)', (draft.truces || []).map((truce, index) => `<div class="mb-card">
            ${selectField('SIDE', `truces.${index}.sides.0`, draft, SIDES, { blank: null })}
            ${selectField('AND SIDE', `truces.${index}.sides.1`, draft, SIDES, { blank: null })}
            ${trigger('UNTIL', `truces.${index}.until`, draft, designations(), { none: 'THE WHOLE MISSION' })}
            ${text('THEN THE HUD SAYS', `truces.${index}.say`, draft)}
            <div class="mb-row">${button('REMOVE', 'remove-row', ` data-list="truces" data-index="${index}" data-danger`)}</div></div>`).join('')
            + `<div class="mb-row">${button('ADD A TRUCE', 'add-truce')}</div>`, !!(draft.truces || []).length),
        section('RADIO', [
            bool('AUTO: WRITTEN FROM THE MISSION', 'builder.auto.radio', draft),
            auto ? `<div class="mb-generated">${generated.map(message => `<div><span class="mb-dim">${describe(message.when)}</span> ${esc(message.text)}</div>`).join('')}</div>
                <div class="mb-label" style="margin-top:8px">YOUR OWN LINES, AFTER THOSE</div>${messageRows('builder.radio', (draft.builder && draft.builder.radio) || [])}`
                : messageRows('messages', draft.messages || []),
        ].join('')),
    ].join('');
}

function briefingTab() {
    const auto = draft.builder && draft.builder.auto && draft.builder.auto.briefing;
    const briefing = auto ? { ...(draft.briefing || {}), ...writer.briefing(draft) } : (draft.briefing || {});
    const topics = briefing.topics || {};
    const officer = (draft.briefing && draft.briefing.officer) || {};
    return [
        bool('AUTO: WRITTEN FROM THE MISSION', 'builder.auto.briefing', draft, 'pages, map, plan'),
        section('OFFICER', [
            `<label class="mb-row"><span class="mb-label">WHO</span><select data-officer>${OFFICERS.map((each, i) => `<option value="${i}"${each.name === officer.name ? ' selected' : ''}>${each.name}</option>`).join('')}<option value=""${OFFICERS.some(each => each.name === officer.name) ? '' : ' selected'}>SOMEONE ELSE</option></select></label>`,
            text('NAME', 'briefing.officer.name', draft), text('RANK', 'briefing.officer.rank', draft),
            text('SAYS', 'briefing.officer.speech', draft),
            text('SECTOR', 'briefing.sector', draft),
            area('ABOVE THE SECONDARY GOALS', 'briefing.goalsIntro', draft, 2),
        ].join('')),
        ...['situation', 'objectives', 'craft', 'threats'].map(key => section((topics[key] && topics[key].header) || key.toUpperCase(),
            auto ? `<div class="mb-generated mb-html">${(topics[key] && topics[key].text) || ''}</div>`
                : area('TEXT (HTML)', `briefing.topics.${key}.text`, draft, 6), false)),
        ((draft.objectives || {}).secondary || []).length || ((draft.objectives || {}).bonus || []).length
            ? section('SECONDARY OBJECTIVES (FROM THE GOALS)', `<div class="mb-generated mb-html">${goalsBriefing(draft.objectives, (draft.briefing || {}).goalsIntro || '')}</div>`, false) : '',
        auto ? `<div class="mb-row">${button('EDIT BY HAND FROM HERE', 'briefing-manual')}</div>` : '',
    ].join('');
}

// ── the status line: the checks ──────────────────────────────────────────
function status(message) {
    const { errors, warnings } = validate(compiled());
    const box = $('mbStatus');
    box.innerHTML = `${message ? `<div class="mb-message">${esc(message)}</div>` : ''}`
        + (errors.length ? errors.map(error => `<div class="mb-error">✖ ${esc(error)}</div>`).join('') : '<div class="mb-ok">✔ READY TO FLY</div>')
        + warnings.map(warning => `<div class="mb-warning">! ${esc(warning)}</div>`).join('');
}

// ── actions ──────────────────────────────────────────────────────────────
// (setup(craft, i): anything more for each; at: where, else the map's middle)
function addCraft(name, side, group, count, { setup, at: where, keepSelection } = {}) {
    const ships = shipsOf(draft);
    const at = where || (map ? map.centre() : { x: 0, z: 0 });
    const big = CAPITAL.has(name);
    const added = [];
    for (let i = 0; i < count; i++) {
        const designation = freeDesignation([...ships, ...added], group || CRAFT_NAMES[name] || name);
        const craft = newCraft(name, { designation, faction: side, templates,
            position: { x: at.x + Math.round((i - (count - 1) / 2) * (big ? 400 : 30)), y: HEIGHT, z: at.z } });
        if (FIGHTERS.has(name)) craft.dogfight = true;
        if (big) craft.turrets = { targets: 'fighters', interval: 0.6 };
        if (setup) setup(craft, i);
        added.push(craft);
    }
    setShips([...ships, ...added]);
    if (!keepSelection) selection = { kind: 'ship', designation: added[0].designation };
    changed({ rerender: true });
}

function onAction(action, target) {
    const ship = selectedShip();
    switch (action) {
    case 'add-craft': {
        const count = Math.max(1, Math.min(12, Number($('mbAddCount').value) || 1));
        addCraft($('mbAddType').value, $('mbAddSide').value, $('mbAddGroup').value.trim(), count);
        return;
    }
    case 'add-buoy':
        return addCraft('NAV_BUOY', 'NEUTRAL', 'NAV', 1);
    // a flight that launches from the picked carrier once it is there
    case 'deploy-flight': {
        const box = $('mbInspector');
        const type = box.querySelector('[data-deploy-type]').value;
        const count = Math.max(1, Math.min(12, Number(box.querySelector('[data-deploy-count]').value) || 1));
        return addCraft(type, ship.faction, '', count, {
            at: { x: ship.position.x, z: ship.position.z + 150 },
            keepSelection: true,
            setup: craft => { craft.arrival = { when: { arrived: [ship.designation], delay: 5 }, from: ship.designation }; },
        });
    }
    case 'make-player':
        shipsOf(draft).forEach(each => { delete each.playerName; });
        ship.playerName = 'PLAYER1';
        delete ship.arrival;
        return changed({ rerender: true });
    case 'duplicate': {
        const copy = clone(ship);
        copy.designation = freeDesignation(shipsOf(draft), ship.designation.replace(/_\d+$/, ''));
        delete copy.playerName;
        copy.position.x += 40;
        setShips([...shipsOf(draft), copy]);
        selection = { kind: 'ship', designation: copy.designation };
        return changed({ rerender: true });
    }
    case 'delete':
        draft = removeCraft(draft, ship.designation);
        selection = null;
        return changed({ rerender: true });
    case 'face': {
        const other = shipsOf(draft).find(each => each.designation === $('mbInspector').querySelector('[data-face]').value);
        if (!other) return;
        ship.heading = Math.round(Math.atan2(-(other.position.x - ship.position.x), -(other.position.z - ship.position.z)) * 1000) / 1000;
        return changed({ rerender: true });
    }
    case 'clear-path':
        delete ship[pathField(ship)];
        return changed({ rerender: true });
    // a nav point (or any craft) as the route's next point: flown to wherever it is
    case 'fly-to': {
        const name = $('mbInspector').querySelector('[data-fly-to]').value;
        if (!name) return;
        const field = pathField(ship);
        ship[field] = [...(ship[field] || []), name];
        return changed({ rerender: true });
    }
    case 'rekey':
        draft.key = keyFor(draft.title);
        return changed({ rerender: true });
    case 'add-planet-distant':
    case 'add-planet-below': {
        draft.backdrop.planets = draft.backdrop.planets || [];
        draft.backdrop.planets.push(action === 'add-planet-distant'
            ? { color: 0x9fb4c8, accent: 0xe6eef6, radius: 750, at: [-2200, -1500, -3200], atmosphere: 0x88bbff, distant: true }
            : { color: 0xc2703a, accent: 0xe8b070, radius: 2500, at: [0, -4200, 0], atmosphere: 0xffb070 });
        selection = { kind: 'planet', index: planetsOf(draft.backdrop).length - 1 };
        return changed({ rerender: true });
    }
    case 'delete-planet': {
        const planet = selectedPlanet();
        if (draft.backdrop.planet === planet) delete draft.backdrop.planet;
        else draft.backdrop.planets = (draft.backdrop.planets || []).filter(each => each !== planet);
        selection = null;
        return changed({ rerender: true });
    }
    case 'add-goal': {
        const kind = target.dataset.kind;
        draft.objectives[kind] = draft.objectives[kind] || [];
        draft.objectives[kind].push({ text: '', destroy: [] });
        return changed({ rerender: true });
    }
    case 'goal-text': {
        const path = target.dataset.goalPath;
        const goal = path.split('.').reduce((node, key) => node[key], draft);
        goal.text = goalText(goal);
        return changed({ rerender: true });
    }
    case 'add-keep':
        draft.objectives.keep = [...(draft.objectives.keep || []), { name: '', designations: [], atLeast: 1 }];
        return changed({ rerender: true });
    case 'add-truce':
        draft.truces = [...(draft.truces || []), { sides: ['IMPERIAL', 'NEUTRAL'], say: 'WARNING: THEY ARE NOW HOSTILE' }];
        return changed({ rerender: true });
    case 'add-message': {
        const path = target.dataset.list;
        const list = path.split('.').reduce((node, key) => (node[key] = node[key] || (key === path.split('.').pop() ? [] : {})), draft);
        list.push({ text: '', when: { at: 10 } });
        return changed({ rerender: true });
    }
    case 'remove-row': {
        const list = target.dataset.list.split('.').reduce((node, key) => node[key], draft);
        list.splice(Number(target.dataset.index), 1);
        return changed({ rerender: true });
    }
    case 'briefing-manual':
        draft.briefing = { ...(draft.briefing || {}), ...writer.briefing(draft) };
        draft.builder.auto.briefing = false;
        return changed({ rerender: true });
    default:
    }
}

function goalText(goal) {
    const names = list => list.map(name => `<span class="highlight">${words(name)}</span>`).join(', ');
    if (goal.destroy) return `Destroy ${names(goal.destroy)}`;
    if (goal.inspect) return `Inspect ${names(goal.inspect)}`;
    if (goal.captured) return `See ${names(goal.captured)} captured`;
    if (goal.disable) return `Disable ${names(goal.disable)}`;
    if (goal.killedByPlayer) return `Destroy ${names(goal.killedByPlayer)} yourself`;
    if (goal.survive) return `${names(goal.survive)} must survive`;
    if (goal.within !== undefined) return `Complete the primary goals within ${Math.round(goal.within / 60 * 10) / 10} minutes`;
    if (goal.accuracy !== undefined) return `Hit with ${goal.accuracy}% of your laser shots`;
    if (goal.warheadAccuracy !== undefined) return `Hit with ${goal.warheadAccuracy}% of your warheads`;
    if (goal.noDamage) return 'Take no damage';
    return '';
}

async function save({ quiet = false } = {}) {
    const mission = compiled();
    customMissions.saveInBrowser(mission);
    const inRepo = await customMissions.saveInRepo(mission);
    const where = inRepo ? `SAVED IN THIS BROWSER AND IN THE REPO (webGL/missions/${mission.key}.json)`
        : 'SAVED IN THIS BROWSER ONLY (the server writes repo files when its .env has MISSION_FILES=1)';
    if (!quiet) status(where);
    fillMenus();
    return mission;
}

// run it with nobody at the controls, seen from above (watch/WatchView.js)
async function watch() {
    const { ok, errors } = validate(compiled());
    if (!ok) return status(`CAN'T RUN YET: ${errors[0]}`);
    const mission = await save({ quiet: true });
    close({ toSettings: false });
    onWatch(mission.key);
}

async function testFly() {
    const { ok, errors } = validate(compiled());
    if (!ok) return status(`CAN'T FLY YET: ${errors[0]}`);
    const mission = await save({ quiet: true });
    close({ toSettings: false });
    onTestFly(mission.key);
}

function exportFile() {
    const mission = compiled();
    const blob = new Blob([JSON.stringify(mission, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${mission.key}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function importFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const mission = JSON.parse(reader.result);
            if (!mission.imperials && !mission.rebels) throw new Error('not a mission');
            load(fromMission(mission, { title: mission.title, key: isCustomKey(mission.key) ? mission.key : undefined }));
            status(`IMPORTED ${file.name}`);
        } catch (error) {
            status(`COULDN'T READ ${file.name}: ${error.message}`);
        }
    };
    reader.readAsText(file);
}

function fillMenus() {
    const handMade = Object.keys(campaign).filter(key => !isCustomKey(key));
    $('mbClone').innerHTML = '<option value="">CLONE A MISSION…</option>'
        + handMade.map(key => `<option value="${key}">${esc(campaign[key].title || key)}</option>`).join('')
        + customMissions.list().map(entry => `<option value="${entry.key}">${esc(entry.title)} (CUSTOM)</option>`).join('');
    $('mbOpen').innerHTML = '<option value="">OPEN…</option>'
        + customMissions.list().map(entry => `<option value="${entry.key}">${esc(entry.title)}${entry.repo ? ' · REPO' : ''}${entry.browser ? ' · BROWSER' : ''}</option>`).join('');
}

// ── the screen ───────────────────────────────────────────────────────────
export function buildScreen() {
    if (built) return;
    built = true;
    templates = craftTemplates(Object.fromEntries(Object.entries(campaign).filter(([key]) => !isCustomKey(key))));
    const container = $('mission-builder-screen');
    container.innerHTML = `
        <div class="mb">
            <div class="mb-top">
                <div class="mb-heading"><span class="menu-title mb-name">MISSION BUILDER</span>
                    <span class="mb-current"><span id="mbTitleText"></span> <span class="mb-dim" id="mbKeyText"></span></span></div>
                <div class="mb-actions">
                    ${button('NEW', 'new')}
                    <select id="mbClone"></select>
                    <select id="mbOpen"></select>
                    ${button('SAVE', 'save')}
                    ${button('EXPORT', 'export')}
                    ${button('IMPORT', 'import')}<input type="file" id="mbImportFile" accept=".json,application/json" hidden>
                    ${button('DELETE SAVED', 'delete-saved', ' data-danger')}
                    ${button('WATCH ◉', 'watch', ' id="mbWatchBtn" title="run it with nobody flying, and watch from above"')}
                    ${button('TEST FLY ►', 'test-fly', ' id="mbTestFlyBtn"')}
                    <button type="button" class="nav-btn" id="mbBackBtn">◄ BACK</button>
                </div>
            </div>
            <div class="mb-body">
                <div class="panel mb-left"><div class="mb-tabs" id="mbTabs"></div><div class="mb-tab-body" id="mbTabBody"></div></div>
                <div class="mb-split mb-split-x" data-split="left" title="drag to resize · double-click: as it was"></div>
                <div class="mb-centre">
                    <canvas id="mbMap"></canvas>
                    <canvas id="mbHeight"></canvas>
                </div>
                <div class="mb-split mb-split-x" data-split="right" title="drag to resize · double-click: as it was"></div>
                <div class="mb-right">
                    <div class="panel mb-inspector" id="mbInspector"></div>
                    <div class="mb-split mb-split-y" data-split="preview" title="drag to resize · double-click: as it was"></div>
                    <div class="mb-preview"><canvas id="mbPreview"></canvas><div class="mb-preview-hint">3D PREVIEW · DRAG · WHEEL</div></div>
                </div>
            </div>
            <div class="mb-status" id="mbStatus"></div>
        </div>`;

    const hooks = {
        getDraft: () => draft,
        isSelected: item => !!selection && item.kind === selection.kind && (item.kind === 'ship' ? item.designation === selection.designation : item.index === selection.index),
        selectedShip,
        select,
        pathField,
        moveShip(ship, x, z, { live }) { ship.position.x = x; ship.position.z = z; changed({ live }); if (!live) renderInspector(); },
        moveHeight(ship, y, { live }) { ship.position.y = y; changed({ live }); },
        // a point, or (named) a nav buoy to fly to wherever it is
        addWaypoint(ship, x, z, named) {
            const field = pathField(ship);
            ship[field] = [...(ship[field] || []), named || [x, ship.position.y, z]];
            changed({ rerender: true });
        },
        moveWaypoint(ship, index, x, z, { live }) {
            const points = ship[pathField(ship)];
            // (a nav point dragged off its buoy becomes a plain point)
            if (!Array.isArray(points[index])) {
                const craft = shipsOf(draft).find(each => each.designation === points[index]);
                points[index] = [x, craft ? craft.position.y : ship.position.y, z];
            }
            points[index][0] = x; points[index][2] = z;
            changed({ live });
        },
        removeWaypoint(ship, index) { ship[pathField(ship)].splice(index, 1); changed({ rerender: true }); },
        // the sun dragged round the map's rim: its bearing, the elevation kept
        moveSun(azimuth, { live }) {
            draft.backdrop = draft.backdrop || {};
            const sun = draft.backdrop.sun = { color: 0xfff2dc, direction: [0.7, 0.45, -0.55], ...(draft.backdrop.sun || {}) };
            const [dx, dy, dz] = sun.direction;
            const elevation = Math.atan2(dy, Math.hypot(dx, dz));
            sun.direction = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation)]
                .map(value => Math.round(value * 1000) / 1000);
            changed({ live });
            if (!live && tab === 'ENVIRONMENT') renderTab();
        },
        changed: ({ live }) => { changed({ live }); if (!live) renderInspector(); },
    };
    map = BuilderMap($('mbMap'), hooks);
    splitters();
    strip = HeightStrip($('mbHeight'), { ...hooks, changed: ({ live }) => { changed({ live }); if (!live) renderInspector(); } });

    // forms: write into the mission, the picked craft or the picked planet
    bind(container, input => {
        const root = input.closest('[data-root]');
        if (!root) return null;
        return { mission: draft, ship: selectedShip(), planet: selectedPlanet() }[root.dataset.root];
    }, rerender => changed({ rerender }));
    container.addEventListener('change', event => {
        const input = event.target;
        if (input.dataset.rename !== undefined) {
            const ship = selectedShip();
            const to = input.value.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_');
            if (!ship || !to || designations().includes(to)) { input.value = ship ? ship.designation : ''; return status(`${to} IS TAKEN`); }
            draft = renameCraft(draft, ship.designation, to);
            selection = { kind: 'ship', designation: to };
            changed({ rerender: true });
        } else if (input.dataset.launchers !== undefined) {
            const ship = selectedShip();
            const count = Number(input.value);
            if (!input.value || !count) delete ship.launchers;
            else ship.launchers = { launchers: 2, perLauncher: Math.ceil(count / 2) };
            changed({});
        } else if (input.dataset.turrets !== undefined) {
            const ship = selectedShip();
            if (input.checked) ship.turrets = { targets: 'fighters', interval: 0.6 };
            else delete ship.turrets;
            changed({ rerender: true });
        } else if (input.dataset.rings !== undefined) {
            const planet = selectedPlanet();
            if (input.checked) planet.rings = 0xc8b89a;
            else delete planet.rings;
            changed({ rerender: true });
        } else if (input.dataset.mapsize !== undefined) {
            const size = Math.max(3000, Math.min(16000, Number(input.value) || 5000));
            draft.floor = { size: { ...((draft.floor && draft.floor.size) || {}), x: size, y: size } };
            changed({});
            map.fit();
        } else if (input.dataset.officer !== undefined) {
            const officer = OFFICERS[Number(input.value)];
            if (officer) setPath(draft, 'briefing.officer', { ...officer, speech: ((draft.briefing || {}).officer || {}).speech || '"Do not fail me, pilot."' });
            changed({ rerender: true });
        } else if (input.dataset.goal !== undefined) {
            const goal = input.dataset.goal.split('.').reduce((node, key) => node[key], draft);
            const fresh = { text: goal.text || '' };
            const type = input.value;
            fresh[type] = LIST_GOALS.includes(type) ? [] : NUMBER_GOALS.includes(type) ? (type === 'within' ? 300 : 50) : true;
            Object.keys(goal).forEach(key => delete goal[key]);
            Object.assign(goal, fresh);
            changed({ rerender: true });
        } else if (input.id === 'mbClone' && input.value) {
            // a custom one as saved (the campaign's copy is filled in from the craft table)
            const source = customMissions.get(input.value) || campaign[input.value];
            load(fromMission(source, { title: `${source.title} (copy)` }));
            status(`CLONED ${source.title}`);
        } else if (input.id === 'mbOpen' && input.value) {
            const mission = customMissions.get(input.value);
            if (mission) load(fromMission(mission, { title: mission.title, key: mission.key }));
            status(`OPENED ${mission && mission.title}`);
        } else if (input.id === 'mbImportFile' && input.files[0]) {
            importFile(input.files[0]);
            input.value = '';
        }
    });
    // the sun's bearing and elevation, live
    container.addEventListener('input', event => {
        const which = event.target.dataset.sun;
        if (!which) return;
        const azimuth = Number(container.querySelector('[data-sun="azimuth"]').value) * Math.PI / 180;
        const elevation = Number(container.querySelector('[data-sun="elevation"]').value) * Math.PI / 180;
        draft.backdrop.sun = { color: 0xfff2dc, ...(draft.backdrop.sun || {}) };
        draft.backdrop.sun.direction = [Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation)]
            .map(value => Math.round(value * 1000) / 1000);
        event.target.nextElementSibling.textContent = `${event.target.value}°`;
        changed({ live: true });
    });
    container.addEventListener('click', event => {
        const tabButton = event.target.closest('[data-tab]');
        if (tabButton) { tab = tabButton.dataset.tab; renderTabs(); renderTab(); return; }
        const pick = event.target.closest('[data-pick]');
        if (pick) return select({ kind: 'ship', designation: pick.dataset.pick });
        const pickPlanet = event.target.closest('[data-pick-planet]');
        if (pickPlanet) return select({ kind: 'planet', index: Number(pickPlanet.dataset.pickPlanet) });
        const actionButton = event.target.closest('[data-action]');
        if (!actionButton) return;
        const action = actionButton.dataset.action;
        if (action === 'new') { load(newDraft({ templates })); return status('A NEW MISSION'); }
        if (action === 'save') return void save();
        if (action === 'export') return exportFile();
        if (action === 'import') return $('mbImportFile').click();
        if (action === 'test-fly') return void testFly();
        if (action === 'watch') return void watch();
        if (action === 'delete-saved') return void deleteSaved();
        onAction(action, actionButton);
    });
    $('mbBackBtn').addEventListener('click', () => close());
    fillMenus();
}

async function deleteSaved() {
    const key = draft.key;
    const entry = customMissions.list().find(each => each.key === key);
    if (!entry) return status('THIS MISSION ISN\'T SAVED');
    customMissions.removeFromBrowser(key);
    const fromRepo = entry.repo ? await customMissions.removeFromRepo(key) : false;
    fillMenus();
    status(`DELETED ${draft.title} FROM THIS BROWSER${fromRepo ? ' AND THE REPO' : ''} (STILL OPEN HERE: SAVE TO KEEP IT)`);
}

function startViews() {
    map.resize();
    map.fit();
    strip.resize();
    if (preview === null) {
        try {
            preview = BuilderPreview($('mbPreview'));
        } catch (error) {
            console.warn('mission builder: no WebGL for the preview', error);
            preview = false;
        }
    }
    if (preview) { preview.start(); preview.refresh(draft, selection); }
}

// set by main.js: fly a saved mission (its key), and go back to the settings
// and whether it may open now (not from the pause menu in a mission)
export function setHandlers({ testFly, watch: watchIt, back, canOpen }) {
    if (testFly) onTestFly = testFly;
    if (watchIt) onWatch = watchIt;
    if (back) onClose = back;
    if (canOpen) allowed = canOpen;
}
export const canOpen = () => allowed();

export function open() {
    buildScreen();
    $('mission-builder-screen').style.visibility = 'visible';
    if (!draft) {
        let working = null;
        try { working = JSON.parse(localStorage.getItem(WORKING)); } catch (error) { working = null; }
        load(working && working.imperials ? working : newDraft({ templates }));
    } else refresh(true);
    fillMenus();
    startViews();
    window.addEventListener('resize', onResize);
    keys = event => {
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
        else if (event.key === 'Delete' && selectedShip()) onAction('delete');
        else if (event.key === 'Escape') select(null);
    };
    window.addEventListener('keydown', keys);
}

// ── the panels' sizes: the edges between them dragged, kept for next time ──
const LAYOUT_KEY = 'missionBuilderLayout';
const LAYOUT = { left: 330, right: 320, preview: 230 };
let layout = { ...LAYOUT };
try { layout = { ...LAYOUT, ...JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') }; } catch (error) { /* as it was */ }

const screen = () => $('mission-builder-screen');

function applyLayout() {
    const container = screen();
    const body = container.querySelector('.mb-body'), right = container.querySelector('.mb-right');
    if (!body || !right) return;
    const width = body.clientWidth || window.innerWidth;
    const MAP = 300, SPLITS = 20;
    layout.left = Math.round(Math.max(220, Math.min(layout.left, width - layout.right - MAP - SPLITS)));
    layout.right = Math.round(Math.max(240, Math.min(layout.right, width - layout.left - MAP - SPLITS)));
    const height = right.clientHeight || window.innerHeight * 0.8;
    layout.preview = Math.round(Math.max(120, Math.min(layout.preview, height - 120)));
    container.querySelector('.mb-left').style.flexBasis = `${layout.left}px`;
    right.style.flexBasis = `${layout.right}px`;
    container.querySelector('.mb-preview').style.flexBasis = `${layout.preview}px`;
}

function splitters() {
    applyLayout();
    let drag = null;
    screen().querySelectorAll('[data-split]').forEach(split => {
        split.addEventListener('pointerdown', event => {
            event.preventDefault();
            split.setPointerCapture(event.pointerId);
            drag = { which: split.dataset.split, x: event.clientX, y: event.clientY, start: { ...layout } };
            split.classList.add('dragging');
        });
        split.addEventListener('pointermove', event => {
            if (!drag) return;
            const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
            if (drag.which === 'left') layout.left = drag.start.left + dx;
            else if (drag.which === 'right') layout.right = drag.start.right - dx;
            else layout.preview = drag.start.preview - dy;
            applyLayout();
            onResize();
        });
        const end = () => {
            if (!drag) return;
            drag = null;
            split.classList.remove('dragging');
            localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
        };
        split.addEventListener('pointerup', end);
        split.addEventListener('pointercancel', end);
        split.addEventListener('dblclick', () => {
            layout[split.dataset.split] = LAYOUT[split.dataset.split];
            applyLayout();
            onResize();
            localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
        });
    });
}

function onResize() {
    applyLayout();
    map.resize();
    strip.resize();
    if (preview) preview.resize();
}

export function close({ toSettings = true } = {}) {
    const screen = $('mission-builder-screen');
    if (!screen || screen.style.visibility !== 'visible') return;
    screen.style.visibility = 'hidden';
    if (preview) preview.stop();
    window.removeEventListener('resize', onResize);
    if (keys) window.removeEventListener('keydown', keys);
    keys = null;
    if (toSettings) onClose();
}

export const isOpen = () => !!$('mission-builder-screen') && $('mission-builder-screen').style.visibility === 'visible';
export const current = () => draft;

export default { buildScreen, open, close, isOpen, setHandlers, canOpen, current };
