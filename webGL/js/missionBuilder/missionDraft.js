// The mission builder's document: a mission config, the same shape as the
// hand-written ones in campaignMenu/ (battle1.js and the rest), with a little
// `builder` metadata the game ignores (which parts AUTO writes, where it came
// from). So whatever the builder saves flies through MissionOne unchanged.
//
// Pure functions, no DOM: newDraft, fromMission (clone any mission), shipsOf /
// withShips (one list of craft, split by side into imperials and rebels),
// toMission (what is saved and flown) and validate.

import { mapSize } from '../utils/mapBounds.js';
import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';

// Custom missions' keys: main.js and SceneManager tell a mission by "mission"
// in its key, and the service record leaves these out (isCustomKey)
export const CUSTOM_PREFIX = 'missionCustom_';
export const isCustomKey = key => typeof key === 'string' && key.startsWith(CUSTOM_PREFIX);
export const slug = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'untitled';
export const keyFor = title => CUSTOM_PREFIX + slug(title);

export const EDGE_ROOM = 500;                 // as files.test.mjs keeps every mission
export const BASE_FLOOR = { x: 5000, y: 5000, z: 3000 };   // sceneConfig.js's floor
export const HEIGHT = 40;                     // the height battles are fought at
export const CRAFT = Object.keys(CRAFT_NAMES);
export const SIDES = ['IMPERIAL', 'REBELLION', 'DIMOK', 'RIPOBLUS', 'REFUGEES', 'NEUTRAL'];

export const LASERS = [
    { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
];
const FACING = { x: 0, y: 3.15, z: 0 };       // the models' noses turned to -Z

export const clone = value => JSON.parse(JSON.stringify(value));

// ── craft ────────────────────────────────────────────────────────────────
// What a new craft of a type starts with: learned from the hand-made missions
// (the most common scale and model turn each type is given there), so a VSD
// the builder adds is the size the campaign's are.
const LEARNED = ['scale', 'rotation', 'speed', 'rollSpeed', 'turnRate'];
export function craftTemplates(missions = {}) {
    const seen = {};
    Object.values(missions).forEach(mission => shipsOf(mission).forEach(ship => {
        if (!ship.name) return;
        const kinds = seen[ship.name] = seen[ship.name] || {};
        LEARNED.forEach(field => {
            if (ship[field] === undefined) return;
            const counts = kinds[field] = kinds[field] || new Map();
            const key = JSON.stringify(ship[field]);
            counts.set(key, (counts.get(key) || 0) + 1);
        });
    }));
    const templates = {};
    Object.entries(seen).forEach(([name, kinds]) => {
        templates[name] = {};
        Object.entries(kinds).forEach(([field, counts]) => {
            const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
            templates[name][field] = JSON.parse(best);
        });
    });
    return templates;
}

// a new craft of a type, on a side, at a point
export function newCraft(name, { designation, faction = 'IMPERIAL', position = { x: 0, y: HEIGHT, z: 0 }, templates = {} } = {}) {
    const learned = templates[name] || {};
    return {
        designation: designation || name,
        name,
        position: { ...position },
        rotation: { ...(learned.rotation || FACING) },
        ...(learned.scale !== undefined ? { scale: learned.scale } : {}),
        ...(learned.speed !== undefined ? { speed: learned.speed } : {}),
        ...(learned.rollSpeed !== undefined ? { rollSpeed: learned.rollSpeed } : {}),
        autoForward: false,
        faction,
        weapons: { firing: false },
    };
}

// the next free designation for a flight group: NAME_1, NAME_2...
export function freeDesignation(ships, prefix) {
    const base = slug(prefix).toUpperCase();
    const taken = new Set(ships.map(ship => ship.designation));
    for (let n = 1; ; n++) if (!taken.has(`${base}_${n}`)) return `${base}_${n}`;
}

// ── the document ─────────────────────────────────────────────────────────
// every craft of the mission, in one list (the player first if it is in one)
export const shipsOf = mission => [...((mission && mission.imperials) || []), ...((mission && mission.rebels) || [])];

// the list split as the engine wants it: the Empire's craft, then everyone else's
export function withShips(mission, ships) {
    return {
        ...mission,
        imperials: ships.filter(ship => (ship.faction || 'IMPERIAL') === 'IMPERIAL'),
        rebels: ships.filter(ship => (ship.faction || 'IMPERIAL') !== 'IMPERIAL'),
    };
}

export const playerShip = mission => shipsOf(mission).find(ship => ship.playerName);

// A new mission: the player's TIE in front of a Star Destroyer to dock with,
// a nav buoy ahead and a flight of X-wings past it, to destroy. AUTO writes
// its briefing and radio until they are edited.
export function newDraft({ title = 'New Mission', templates = {} } = {}) {
    const craft = (name, designation, faction, x, z, extra = {}) =>
        ({ ...newCraft(name, { designation, faction, position: { x, y: HEIGHT, z }, templates }), ...extra });
    const ships = [
        craft('TIE_FIGHTER', 'ALPHA_1', 'IMPERIAL', 0, 1200, { playerName: 'PLAYER1' }),
        craft('VSD', 'PROTECTOR', 'IMPERIAL', 0, 1700, { turrets: { targets: 'fighters', interval: 0.5 } }),
        craft('NAV_BUOY', 'NAV_1', 'NEUTRAL', 0, 0),
        craft('X_WING', 'RED_1', 'REBELLION', -40, -1200, { dogfight: true }),
        craft('X_WING', 'RED_2', 'REBELLION', 0, -1200, { dogfight: true }),
        craft('X_WING', 'RED_3', 'REBELLION', 40, -1200, { dogfight: true }),
    ];
    const mission = withShips({
        key: keyFor(title),
        active: true,
        type: 'CAMPAIGN',
        menuName: title,
        title,
        tagline: '',
        prelude: '',
        aftermath: '',
        backdrop: { sun: { color: 0xfff2dc, direction: [0.7, 0.45, -0.55] }, planets: [] },
        floor: { size: { x: 7000, y: 7000 } },
        briefing: {
            officer: { name: 'ADM. THRAWN', rank: 'FLEET ADMIRAL · ISD CHIMAERA', image: './images/impirials/thrawn.png', speech: '"Your orders are clear, pilot. Carry them out."' },
            sector: 'UNCHARTED SECTOR',
        },
        objectives: {
            destroyDesignations: ['RED_1', 'RED_2', 'RED_3'],
            protectDesignations: ['PROTECTOR'],
            dockDesignation: 'PROTECTOR',
            dockName: 'VSD PROTECTOR',
            dockReach: 50,
            secondary: [],
            bonus: [],
        },
        messages: [],
        truces: [],
        weapons: clone(LASERS),
        builder: { version: 1, auto: { briefing: true, radio: true }, radio: [] },
    }, ships);
    return syncPlayer(mission);
}

// any mission as a new one to edit: its own briefing and radio kept (AUTO off)
export function fromMission(mission, { title, key } = {}) {
    const copy = clone(mission);
    copy.title = title || copy.title || 'Untitled';
    copy.menuName = copy.menuName || copy.title;
    copy.key = key || keyFor(copy.title);
    copy.builder = { version: 1, auto: { briefing: false, radio: false }, radio: [], ...(copy.builder || {}) };
    return copy;
}

// the player's own entry (`player`), kept in step with its craft in the lists
// (its warheads are read from the craft in the lists, as Red Alert's are)
const PLAYER_FIELDS = ['designation', 'playerName', 'name', 'position', 'rotation', 'heading', 'faction'];
export function syncPlayer(mission) {
    const ship = playerShip(mission);
    if (!ship) return mission;
    const player = { ...(mission.player || { autoForward: false }) };
    PLAYER_FIELDS.forEach(field => {
        if (ship[field] === undefined) delete player[field];
        else player[field] = clone(ship[field]);
    });
    return { ...mission, player };
}

// what a briefing needs to show at all
const ESSENTIAL = ['officer', 'sector', 'topics', 'mapWaypoints', 'flightPath'];

// What is saved and flown: the player kept in step, and the AUTO parts
// written (writer: missionWriter.js, passed in so this stays without it)
export function toMission(draft, writer = null) {
    let mission = syncPlayer(clone(draft));
    if (!writer) return mission;
    const auto = (mission.builder && mission.builder.auto) || {};
    const written = writer.briefing(mission);
    const briefing = mission.briefing || {};
    // on AUTO the writer's; else only what the briefing screen can't do without
    mission.briefing = auto.briefing ? { ...briefing, ...written }
        : { ...briefing, ...Object.fromEntries(ESSENTIAL.filter(field => briefing[field] === undefined).map(field => [field, written[field]])) };
    if (auto.radio) mission.messages = [...writer.radio(mission), ...((mission.builder.radio) || [])];
    return mission;
}

// ── checks ───────────────────────────────────────────────────────────────
const TRIGGER_LISTS = ['arrived', 'destroyed', 'inspected', 'attacked', 'disabled', 'captured', 'outOfWarheads', 'boarding', 'boarded', 'droppedOff', 'badlyDamaged', 'shieldsDown', 'reached'];
export const TRIGGER_KINDS = TRIGGER_LISTS;

// every designation a trigger names
export function namesIn(trigger) {
    if (!trigger || typeof trigger !== 'object') return [];
    return [
        ...TRIGGER_LISTS.flatMap(kind => trigger[kind] || []),
        ...(trigger.nav ? [trigger.nav] : []),
        ...(trigger.any || []).flatMap(namesIn),
        ...(trigger.all || []).flatMap(namesIn),
        ...namesIn(trigger.not),
    ];
}

// a trigger with an empty list ({ destroyed: [] }: all of none) is met at once,
// as when every craft it named was deleted
function hasEmptyList(trigger) {
    if (!trigger || typeof trigger !== 'object') return false;
    return TRIGGER_LISTS.some(kind => Array.isArray(trigger[kind]) && trigger[kind].length === 0)
        || ['any', 'all'].some(kind => Array.isArray(trigger[kind]) && (trigger[kind].length === 0 || trigger[kind].some(hasEmptyList)))
        || hasEmptyList(trigger.not);
}

// every trigger in the mission, with where it is
function triggersOf(mission) {
    return [
        ...(mission.messages || []).map(message => [`radio "${message.text}"`, message.when]),
        ...(mission.truces || []).map(truce => ['a truce', truce.until]),
        ...shipsOf(mission).flatMap(ship => [[`${ship.designation}'s arrival`, ship.arrival && ship.arrival.when], [`${ship.designation}'s withdrawal`, ship.withdraw],
            [`${ship.designation}'s recall`, ship.recall]]),
    ].filter(([, trigger]) => trigger);
}

// every designation the mission names, with where it is named
export function namedCraft(mission) {
    const named = [];
    const add = (where, list) => [].concat(list || []).filter(Boolean).forEach(name => named.push({ name, where }));
    const o = mission.objectives || {};
    ['destroyDesignations', 'protectDesignations', 'inspectDesignations', 'escortDesignations', 'arriveDesignations',
        'captureDesignations', 'noEscape'].forEach(field => add(`objectives.${field}`, o[field]));
    add('objectives.dockDesignation', o.dockDesignation);
    add('objectives.fallbackDock', o.fallbackDock && o.fallbackDock.designation);
    (o.keep || []).forEach(keep => add('objectives.keep', keep.designations));
    (o.complete || []).forEach(group => add('objectives.complete', group.designations));
    (o.boarding || []).forEach(pair => add('objectives.boarding', [pair.by, pair.target]));
    [...(o.secondary || []), ...(o.bonus || [])].forEach(goal =>
        ['destroy', 'inspect', 'captured', 'aboard', 'disable', 'killedByPlayer', 'survive'].forEach(field => add(`goal: ${goal.text || field}`, goal[field])));
    (mission.messages || []).forEach(message => add(`radio: ${message.text}`, namesIn(message.when)));
    (mission.truces || []).forEach(truce => add('truce', namesIn(truce.until)));
    shipsOf(mission).forEach(ship => {
        const where = ship.designation;
        add(`${where} arrival`, ship.arrival && namesIn(ship.arrival.when));
        add(`${where} arrival toward`, ship.arrival && typeof ship.arrival.toward === 'string' && ship.arrival.toward);
        add(`${where} arrival near`, ship.arrival && ship.arrival.near && ship.arrival.near.target);
        add(`${where} withdraw`, namesIn(ship.withdraw));
        add(`${where} docks at`, ship.dockAt);
        add(`${where} recall`, namesIn(ship.recall));
        add(`${where} launches from`, ship.arrival && ship.arrival.from);
        add(`${where} attack`, ship.attackTarget);
        add(`${where} hunt`, ship.hunt);
        add(`${where} disable`, ship.disableTarget);
        add(`${where} board`, ship.board && ship.board.target);
        add(`${where} escort`, ship.escort && [ship.escort.target, ship.escort.holdOff && ship.escort.holdOff.from]);
        add(`${where} rearm`, ship.rearm && ship.rearm.target);
        add(`${where} wingman`, ship.wingman && ship.wingman.leader);
    });
    return named;
}

const hasPrimary = o => ['destroyDesignations', 'inspectDesignations', 'escortDesignations', 'arriveDesignations', 'captureDesignations']
    .some(field => (o[field] || []).length) || o.surviveSeconds > 0 || (o.keep || []).length > 0
    || (o.complete || []).length > 0 || (o.boarding || []).length > 0;

// what keeps a mission from being flown (errors) or may not be meant (warnings)
export function validate(mission) {
    const errors = [], warnings = [];
    const ships = shipsOf(mission);
    const players = ships.filter(ship => ship.playerName);
    if (!mission.title) errors.push('The mission has no title.');
    if (!mission.key || !/^mission[A-Za-z0-9_]+$/.test(mission.key)) errors.push('The mission key must start with "mission" and use only letters, numbers and _.');
    if (players.length !== 1) errors.push(players.length ? 'More than one craft is the player\'s.' : 'No craft is the player\'s: pick one and set it as the player.');
    const seen = new Set();
    ships.forEach(ship => {
        if (!ship.designation) errors.push(`A ${ship.name} has no designation.`);
        else if (seen.has(ship.designation)) errors.push(`Two craft are called ${ship.designation}.`);
        seen.add(ship.designation);
        if (!CRAFT_NAMES[ship.name]) errors.push(`${ship.designation}: unknown craft type ${ship.name}.`);
    });
    namedCraft(mission).forEach(({ name, where }) => {
        if (!seen.has(name)) errors.push(`${where} names ${name}, which isn't in the mission.`);
    });
    const o = mission.objectives || {};
    if (!hasPrimary(o)) errors.push('There is no primary objective (destroy, inspect, capture, escort, arrive, keep or survive).');
    if (!o.dockDesignation && !o.hyperspaceHome) errors.push('The mission has no ending: a ship to dock with, or a jump home.');
    if (o.dockDesignation && !(o.protectDesignations || []).includes(o.dockDesignation)) warnings.push(`The dock ship ${o.dockDesignation} isn't protected: losing it won't fail the mission.`);
    if (players[0] && players[0].arrival) errors.push('The player\'s craft can\'t wait to arrive.');
    triggersOf(mission).forEach(([where, trigger]) => {
        if (hasEmptyList(trigger)) warnings.push(`${where} waits on an empty list of craft, so it happens at once.`);
    });

    const size = mapSize(BASE_FLOOR, mission);
    const room = ([x, y = 0, z]) => Math.min(size.x / 2 - Math.abs(x), size.y / 2 - Math.abs(z), size.z / 2 - Math.abs(y));
    ships.forEach(({ designation, position = {}, route = [], patrol = [] }) => {
        if (room([position.x || 0, position.y || 0, position.z || 0]) < EDGE_ROOM) errors.push(`${designation} is less than ${EDGE_ROOM} from the map's edge.`);
        const points = [...route, ...patrol];
        if (points.filter(p => typeof p !== 'string').some(p => room(Array.isArray(p) ? p : [p.x, p.y, p.z]) < EDGE_ROOM)) errors.push(`${designation}'s route goes within ${EDGE_ROOM} of the map's edge.`);
        points.filter(p => typeof p === 'string' && !seen.has(p)).forEach(p => errors.push(`${designation}'s route flies to ${p}, which isn't in the mission.`));
    });
    return { ok: errors.length === 0, errors, warnings };
}

// ── renaming and removing a craft everywhere it is named ─────────────────
// (a designation is a whole string: in lists, triggers, orders and goals)
export function renameCraft(mission, from, to) {
    if (!from || !to || from === to) return mission;
    const walk = value => {
        if (Array.isArray(value)) return value.map(walk);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, walk(each)]));
        return value === from ? to : value;
    };
    return walk(mission);
}

export function removeCraft(mission, designation) {
    const walk = (value, key) => {
        if (Array.isArray(value)) return value.filter(each => each !== designation).map(each => walk(each));
        if (value && typeof value === 'object') {
            const out = {};
            Object.entries(value).forEach(([field, each]) => {
                // the craft itself, from the lists
                if (each && typeof each === 'object' && each.designation === designation && (key === 'imperials' || key === 'rebels')) return;
                if (each === designation) return;
                out[field] = walk(each, field);
            });
            return out;
        }
        return value;
    };
    const cleaned = walk(mission);
    cleaned.imperials = (mission.imperials || []).filter(ship => ship.designation !== designation).map(ship => walk(ship));
    cleaned.rebels = (mission.rebels || []).filter(ship => ship.designation !== designation).map(ship => walk(ship));
    return cleaned;
}
