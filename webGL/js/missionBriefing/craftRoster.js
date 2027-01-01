import { shipStats, mglt } from '../data/shipStats.js';

// The craft a briefing shows (craftViewer.js): the pilot's own, then who is on
// their side, then who they will meet. A mission lists them in briefing.craft:
//   { name, label, count, side: player|friendly|enemy|neutral, status, threat }
// or leaves them out, and they are read from its ship lists (craftRoster).

export const CRAFT_NAMES = {
    TIE_FIGHTER: 'TIE/LN FIGHTER', TIE_INTERCEPTOR: 'TIE INTERCEPTOR', TIE_BOMBER: 'TIE BOMBER',
    TIE_ADVANCED: 'TIE ADVANCED', TIE_DEFENDER: 'TIE DEFENDER', GUN_BOAT: 'ASSAULT GUNBOAT',
    SHUTTLE: 'LAMBDA SHUTTLE', ISD: 'IMPERIAL STAR DESTROYER',
    X_WING: 'T-65 X-WING', Y_WING: 'BTL Y-WING', A_WING: 'RZ-1 A-WING', B_WING: 'B-WING',
    TRANSPORT: 'GR-75 TRANSPORT', FREIGHTER: 'BULK FREIGHTER', LITE_FREIGHTER: 'LIGHT FREIGHTER',
    FRIGATE: 'NEBULON-B FRIGATE', CORVETTE: 'CR90 CORVETTE', PLATFORM: 'XQ6 PLATFORM',
    CARGO_FERRY: 'CARGO FERRY', ESCORT_SHUTTLE: 'ESCORT SHUTTLE', CONTAINER_TRANSPORT: 'CONTAINER TRANSPORT',
    NAV_BUOY: 'NAV BUOY', LIGHT_CRUISER: 'LT CALAMARI CRUISER', ASSAULT_TRANSPORT: 'ASSAULT TRANSPORT',
    CONTAINER: 'CONTAINER C', MINE: 'CONTACT MINE',
    VSD: 'VICTORY STAR DESTROYER', Z_95: 'Z-95 HEADHUNTER', MOD_CORVETTE: 'MOD. CORVETTE',
    MODULAR_CONVEYOR: 'MODULAR CONVEYOR', CIVILIAN_SHUTTLE: 'SHUTTLE', PATROL_CRAFT: 'SYSTEM PATROL CRAFT',
    ESCORT_CARRIER: 'ESCORT CARRIER', TUG: 'TUG', EXECUTOR: 'SUPER STAR DESTROYER',
};

const SIDE_ORDER = { player: 0, friendly: 1, neutral: 2, enemy: 3 };
const words = designation => String(designation || '').replace(/_/g, ' ');

// from a mission's ships: one entry per craft type on each side; rebels that
// only come when something happens (spawnTrigger) are POSSIBLE
export function craftRoster(config) {
    if (config.briefing && config.briefing.craft) return config.briefing.craft;
    const roster = [];
    const player = config.player || {};
    if (player.name) roster.push({ name: player.name, label: words(player.designation), side: 'player', status: 'YOUR CRAFT' });

    const group = (ships, side, status) => {
        const byType = new Map();
        ships.forEach(ship => {
            if (ship.designation === player.designation) return;
            const key = `${ship.name}:${status(ship)}`;
            if (!byType.has(key)) byType.set(key, { name: ship.name, label: words(ship.designation), count: 0, side, status: status(ship) });
            byType.get(key).count++;
        });
        byType.forEach(entry => roster.push(entry));
    };
    // a ship's side stands to the Empire as the mission starts (its truces):
    // Battle 2's Ripoblus convoy, say, is neutral in Mission 1
    const startTruces = (config.truces || []).map(({ sides }) => sides);
    const sideOf = (ship, fallback) => {
        if (!ship.faction) return fallback;
        if (ship.faction === 'IMPERIAL') return 'friendly';
        if (ship.faction === 'NEUTRAL' || startTruces.some(pair => pair.includes(ship.faction) && pair.includes('IMPERIAL'))) return 'neutral';
        return 'enemy';
    };
    const bySide = (ships, fallback) => {
        const sorted = { friendly: [], neutral: [], enemy: [] };
        ships.forEach(ship => sorted[sideOf(ship, fallback)].push(ship));
        return sorted;
    };
    const imperials = bySide(config.imperials || [], 'friendly');
    const rebels = bySide(config.rebels || [], 'enemy');
    const status = { friendly: () => 'FRIENDLY', neutral: () => 'NEUTRAL', enemy: ship => (ship.spawnTrigger ? 'POSSIBLE' : 'CONFIRMED') };
    ['friendly', 'neutral', 'enemy'].forEach(side => group([...imperials[side], ...rebels[side]], side, status[side]));
    return roster.sort((a, b) => SIDE_ORDER[a.side] - SIDE_ORDER[b.side]);
}

// what the viewer prints under a craft: its class, and its numbers from the
// original's table (speed in MGLT; hull and shields in this game's units)
export function craftFacts(entry) {
    const stats = shipStats(entry.name);
    return {
        title: CRAFT_NAMES[entry.name] || words(entry.name),
        speed: stats ? mglt(entry.name) : null,
        hull: stats ? stats.hull : null,
        shields: stats ? stats.shields : null,
    };
}
