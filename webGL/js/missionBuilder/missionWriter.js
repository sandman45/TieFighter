// The mission builder's AUTO mode: a mission's briefing (its pages, the
// tactical map's waypoints, flight paths and timeline) and its radio, written
// from what the mission has been built to: who is where, on which side, with
// what orders, arriving when, and what the goals are. Pure functions:
// briefing(mission) and radio(mission) give what MissionBuilder puts in the
// mission while that part is on AUTO (missionDraft.js#toMission).

import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';
import { shipsOf, playerShip, namesIn } from './missionDraft.js';
import { mapSize } from '../utils/mapBounds.js';

// the original's short craft codes, as its CMD and briefings name a flight group
export const CODES = {
    TIE_FIGHTER: 'T/F', TIE_INTERCEPTOR: 'T/I', TIE_BOMBER: 'T/B', TIE_ADVANCED: 'T/A', TIE_DEFENDER: 'T/D',
    GUN_BOAT: 'GUN', X_WING: 'X-W', Y_WING: 'Y-W', A_WING: 'A-W', B_WING: 'B-W', Z_95: 'Z-95',
    SHUTTLE: 'SHU', ESCORT_SHUTTLE: 'E/S', CIVILIAN_SHUTTLE: 'SHU', TRANSPORT: 'TRN', ASSAULT_TRANSPORT: 'ATR',
    ISD: 'ISD', VSD: 'VSD', FRIGATE: 'FRG', CORVETTE: 'CRV', MOD_CORVETTE: 'M/CRV', LIGHT_CRUISER: 'CRL',
    ESCORT_CARRIER: 'ESC', CARGO_FERRY: 'CARG', CONTAINER_TRANSPORT: 'CTRNS', FREIGHTER: 'FRT', LITE_FREIGHTER: 'FRT',
    CONTAINER: 'CN/C', MINE: 'MINE', NAV_BUOY: 'NAV', PLATFORM: 'PLT', PATROL_CRAFT: 'PTL', TUG: 'CUV',
    MODULAR_CONVEYOR: 'MUTR',
};
const FIGHTERS = new Set(['TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'TIE_ADVANCED', 'TIE_DEFENDER', 'GUN_BOAT',
    'X_WING', 'Y_WING', 'A_WING', 'B_WING', 'Z_95']);
const MINUTE = 2;        // a minute of the mission is about two seconds of the briefing's plan

const words = text => String(text || '').replace(/_/g, ' ');
const hl = text => `<span class="highlight">${text}</span>`;
const p = text => `<p style="margin-top:8px;">${text}</p>`;
const item = text => `<div class="objective-item"><span class="obj-marker">►</span><span>${text}</span></div>`;
const list = names => names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

// a flight group's name: the designation without its number (RED_2 → RED)
export const groupOf = designation => String(designation || '').replace(/_\d+$/, '');
export const label = ship => `${CODES[ship.name] || words(ship.name)} ${words(groupOf(ship.designation))}`.trim();

// the craft in flight groups, in the order they were placed
export function groups(mission) {
    const byName = new Map();
    shipsOf(mission).forEach(ship => {
        const key = `${groupOf(ship.designation)}|${ship.name}|${ship.faction}`;
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(ship);
    });
    return [...byName.values()].map(ships => ({ id: groupOf(ships[0].designation).toLowerCase(), ships, lead: ships[0], label: label(ships[0]) }));
}

// how a side stands to the player's as the mission starts (its truces)
export function standingOf(mission, faction) {
    const player = playerShip(mission) || { faction: 'IMPERIAL' };
    const side = faction || 'IMPERIAL';
    if (side === player.faction) return 'friendly';
    if (side === 'NEUTRAL') return 'neutral';
    const atPeace = (mission.truces || []).some(({ sides = [] }) => sides.includes(side) && sides.includes(player.faction));
    return atPeace ? 'neutral' : 'enemy';
}

// when a craft comes in: seconds for a timed arrival, null for one on an event
export function arrivalTime(ship) {
    if (!ship.arrival) return 0;
    const when = ship.arrival.when || {};
    const keys = Object.keys(when).filter(key => key !== 'delay');
    if (keys.length === 1 && keys[0] === 'at') return when.at + (when.delay || 0);
    return null;
}

const primaryNames = o => new Set([...(o.destroyDesignations || []), ...(o.inspectDesignations || []), ...(o.captureDesignations || []),
    ...(o.escortDesignations || []), ...(o.arriveDesignations || [])]);

// ── the briefing ─────────────────────────────────────────────────────────
// the map's frame: around every craft's start and route, square, with a margin
function frame(mission) {
    const points = shipsOf(mission).flatMap(ship => [[ship.position.x, ship.position.z],
        ...[...(ship.route || []), ...(ship.patrol || [])].filter(Array.isArray).map(([x, , z]) => [x, z])]);
    if (!points.length) {
        const size = mapSize({ x: 5000, y: 5000, z: 3000 }, mission);
        return { cx: 0, cz: 0, span: size.x };
    }
    const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const span = Math.max(800, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 1.3;
    return { cx, cz, span };
}
const onMap = ({ cx, cz, span }, x, z) => ({
    x: Math.round((0.5 + (x - cx) / span) * 1000) / 1000,
    y: Math.round((0.5 + (z - cz) / span) * 1000) / 1000,
});
const centre = ships => ({
    x: ships.reduce((sum, ship) => sum + ship.position.x, 0) / ships.length,
    z: ships.reduce((sum, ship) => sum + ship.position.z, 0) / ships.length,
});

export function briefing(mission) {
    const o = mission.objectives || {};
    const player = playerShip(mission) || {};
    const all = groups(mission);
    const primary = primaryNames(o);
    const view = frame(mission);
    const typeOf = group => {
        if (group.ships.includes(player)) return 'player';
        if (group.lead.name === 'NAV_BUOY') return 'nav';
        const standing = standingOf(mission, group.lead.faction);
        if (standing === 'enemy' && group.ships.some(ship => primary.has(ship.designation))) return 'target';
        return standing;
    };
    const playerGroup = all.find(group => group.ships.includes(player));
    // the player's group is the waypoint "start"; the rest by their group name
    const idOf = group => (group === playerGroup ? 'start' : group.id);
    const mapWaypoints = all.map(group => {
        const at = centre(group.ships);
        return {
            id: idOf(group), ...onMap(view, at.x, at.z),
            label: group === playerGroup ? `${words(groupOf(player.designation))} (YOU)` : group.label,
            type: typeOf(group),
            ...(group.ships.some(ship => primary.has(ship.designation)) ? { primary: true } : {}),
        };
    });
    const groupOfShip = designation => all.find(group => group.ships.some(ship => ship.designation === designation));
    const dockGroup = o.dockDesignation && groupOfShip(o.dockDesignation);
    // the player's way: out to the primary targets, nearest first, then home
    const start = playerGroup ? centre(playerGroup.ships) : { x: 0, z: 0 };
    const targets = all.filter(group => group !== playerGroup && group.ships.some(ship => primary.has(ship.designation)))
        .sort((a, b) => Math.hypot(centre(a.ships).x - start.x, centre(a.ships).z - start.z) - Math.hypot(centre(b.ships).x - start.x, centre(b.ships).z - start.z))
        .slice(0, 3);
    const flightPath = ['start', ...targets.map(idOf), ...(dockGroup && dockGroup !== playerGroup ? [idOf(dockGroup)] : [])];
    const hostiles = all.filter(group => typeOf(group) === 'enemy' || typeOf(group) === 'target');
    const raiders = hostiles.find(group => FIGHTERS.has(group.lead.name));
    const enemyFlightPath = raiders ? [idOf(raiders), 'start'] : [];

    // the plan: who moves where, and when (an event's arrival is POSSIBLE)
    const timeline = [];
    if (playerGroup && flightPath.length > 1) {
        timeline.push({ label: words(groupOf(player.designation)), craft: player.name, side: 'player', path: flightPath.slice(0, 2), start: 0, duration: 4 });
    }
    all.forEach(group => {
        if (group === playerGroup || group.lead.name === 'NAV_BUOY') return;
        const lead = group.lead;
        const goal = [].concat(lead.attackTarget || lead.hunt || [])[0] || (lead.disableTarget) || (lead.board && lead.board.target)
            || (lead.dogfight && typeOf(group) !== 'friendly' ? player.designation : null);
        const goalGroup = goal && groupOfShip(goal);
        if (!goalGroup || goalGroup === group) return;
        const when = arrivalTime(lead);
        const side = typeOf(group) === 'target' ? 'enemy' : typeOf(group);
        timeline.push({
            label: group.label, craft: lead.name, side, path: [idOf(group), idOf(goalGroup)],
            start: when === null ? 6 : Math.round(when / 60 * MINUTE * 10) / 10, duration: 3,
            ...(when === null || when > 0 ? { possible: true } : {}),
        });
    });

    return {
        ...(mission.briefing && mission.briefing.officer ? {} : { officer: { name: 'ADM. THRAWN', rank: 'FLEET ADMIRAL · ISD CHIMAERA', image: './images/impirials/thrawn.png', speech: '"Your orders are clear, pilot. Carry them out."' } }),
        ...(mission.briefing && mission.briefing.sector ? {} : { sector: 'UNCHARTED SECTOR' }),
        mapWaypoints, flightPath, enemyFlightPath, timeline,
        topics: {
            ...((mission.briefing && mission.briefing.topics) || {}),
            situation: { header: 'SITUATION REPORT', text: situation(mission, all, typeOf, playerGroup) },
            objectives: { header: 'PRIMARY OBJECTIVES', text: objectivesText(mission) },
            craft: { header: 'FLIGHT ASSIGNMENT', text: craftText(mission, all, typeOf, playerGroup) },
            threats: { header: 'THREAT ASSESSMENT', text: threatsText(mission, hostiles) },
        },
    };
}

const named = (mission, designations) => {
    const ships = shipsOf(mission);
    const byGroup = new Map();
    designations.forEach(designation => {
        const ship = ships.find(each => each.designation === designation);
        if (!ship) return;
        const name = label(ship);
        byGroup.set(name, (byGroup.get(name) || 0) + 1);
    });
    return [...byGroup.entries()].map(([name, count]) => hl(name) + (count > 1 ? ` (${count})` : ''));
};

export function objectivesText(mission) {
    const o = mission.objectives || {};
    const lines = [];
    const destroy = o.destroyDesignations || [];
    if (destroy.length) {
        lines.push(o.destroyAllBut
            ? `Drive off ${list(named(mission, destroy))}: all but ${o.destroyAllBut} destroyed or fled`
            : `Destroy ${list(named(mission, destroy))}`);
    }
    if ((o.inspectDesignations || []).length) lines.push(`Inspect ${list(named(mission, o.inspectDesignations))}`);
    if ((o.captureDesignations || []).length) lines.push(`See ${list(named(mission, o.captureDesignations))} captured`);
    if ((o.escortDesignations || []).length) lines.push(`Escort ${list(named(mission, o.escortDesignations))} safely`);
    if ((o.arriveDesignations || []).length) lines.push(`Hold until ${list(named(mission, o.arriveDesignations))} arrive`);
    (o.keep || []).forEach(keep => lines.push(`At least ${keep.atLeast || 1} of ${list(named(mission, keep.designations))} must survive`));
    (o.boarding || []).forEach(pair => lines.push(`${list(named(mission, [pair.by]))} must board ${list(named(mission, [pair.target]))}`));
    (o.complete || []).forEach(group => lines.push(`See ${(group.atLeast || group.designations.length) < group.designations.length ? `at least ${group.atLeast} of ` : ''}${list(named(mission, group.designations))} safely away`));
    if ((o.noEscape || []).length) lines.push(`Let none of ${list(named(mission, o.noEscape))} escape`);
    if (o.surviveSeconds > 0) lines.push(`Survive for ${Math.round(o.surviveSeconds / 60 * 10) / 10} minutes`);
    (o.protectDesignations || []).forEach(designation => lines.push(`${list(named(mission, [designation]))} must survive`));
    const ending = o.hyperspaceHome ? 'Then jump to hyperspace home (G)'
        : o.dockDesignation ? `Then return to ${hl(o.dockName || words(o.dockDesignation))} and dock` : '';
    return lines.map(item).join('') + (ending ? `<p style="margin-top:10px; color: var(--text-dim); font-size:12px;">${ending}.</p>` : '');
}

function situation(mission, all, typeOf, playerGroup) {
    const hostile = all.filter(group => ['enemy', 'target'].includes(typeOf(group)) && group.ships.every(ship => !ship.arrival));
    const neutral = all.filter(group => typeOf(group) === 'neutral' && group.lead.name !== 'NAV_BUOY');
    const friends = all.filter(group => typeOf(group) === 'friendly' && group !== playerGroup);
    const buoys = all.filter(group => group.lead.name === 'NAV_BUOY').flatMap(group => group.ships);
    const parts = [];
    if (hostile.length) parts.push(p(`${list(hostile.map(group => hl(group.label)))} ${hostile.length > 1 || hostile[0].ships.length > 1 ? 'have' : 'has'} been reported in the area.`));
    if (neutral.length) parts.push(p(`Also present: ${list(neutral.map(group => hl(group.label)))}. Hold your fire unless they turn on us.`));
    if (friends.length) parts.push(p(`Imperial forces: ${list(friends.map(group => hl(group.label) + (group.ships.length > 1 ? ` (${group.ships.length})` : '')))}.`));
    if (buoys.length) parts.push(p(`Navigation buoys mark the way: ${list(buoys.map(buoy => hl(words(buoy.designation))))}.`));
    return parts.join('') || p('No enemy activity has been reported. Stay alert.');
}

function craftText(mission, all, typeOf, playerGroup) {
    const player = playerShip(mission) || {};
    const wingmen = shipsOf(mission).filter(ship => ship.wingman && ship.wingman.leader === player.designation);
    const lines = [
        `<p>ASSIGNED CRAFT: ${hl(CRAFT_NAMES[player.name] || words(player.name))}</p>`,
        `<p>DESIGNATION: ${hl(words(player.designation))}</p>`,
    ];
    if (player.warhead) {
        const count = player.launchers ? player.launchers.launchers * player.launchers.perLauncher : null;
        lines.push(`<p>WARHEADS: ${hl(`${count ? `${count} ` : ''}${words(player.warhead)}S`)}</p>`);
    }
    if (wingmen.length) lines.push(p(`Your wingmen: ${list(wingmen.map(ship => hl(words(ship.designation))))}.`));
    const others = all.filter(group => typeOf(group) === 'friendly' && group !== playerGroup && FIGHTERS.has(group.lead.name) && !group.ships.every(ship => ship.wingman));
    if (others.length) lines.push(p(`Flying with you: ${list(others.map(group => hl(group.label)))}.`));
    return lines.join('');
}

function threatsText(mission, hostiles) {
    if (!hostiles.length) return p('No hostile craft are expected.');
    const lines = hostiles.map(group => {
        const lead = group.lead;
        const notes = [];
        if (lead.turrets) notes.push('gun batteries');
        if (lead.warhead) notes.push(`${words(lead.warhead).toLowerCase()}s`);
        const when = arrivalTime(lead);
        const coming = when === null ? ' (may arrive)' : when > 0 ? ` (arriving after ${Math.round(when)} s)` : '';
        return `${hl(group.label)}${group.ships.length > 1 ? ` ×${group.ships.length}` : ''}${notes.length ? `: ${notes.join(', ')}` : ''}${coming}`;
    });
    return lines.map(item).join('');
}

// ── the radio ────────────────────────────────────────────────────────────
export function radio(mission) {
    const o = mission.objectives || {};
    const messages = [];
    const all = groups(mission);
    const player = playerShip(mission) || {};
    const destroy = o.destroyDesignations || [];
    if (destroy.length) {
        const targets = named(mission, destroy).map(text => text.replace(/<[^>]+>/g, ''));
        messages.push({ text: `${words(groupOf(player.designation))}, your targets are ${list(targets)}`, when: { at: 1 } });
    }
    all.forEach(group => {
        if (group.ships.every(ship => !ship.arrival)) return;
        const standing = standingOf(mission, group.lead.faction);
        const text = standing === 'enemy' ? `Enemy ${group.label} entering the area!` : `${group.label} has arrived`;
        messages.push({ text, when: { arrived: [group.lead.designation] } });
    });
    (o.protectDesignations || []).forEach(designation => {
        const ship = shipsOf(mission).find(each => each.designation === designation);
        if (!ship) return;
        const name = `${CODES[ship.name] || ''} ${words(designation)}`.trim();
        messages.push({ text: `${name} is under attack!`, when: { attacked: [designation] } });
        messages.push({ text: `${name} has been destroyed!`, when: { destroyed: [designation] } });
    });
    if (destroy.length >= 4) messages.push({ text: 'Enemy forces have taken 50% losses', when: { destroyed: destroy, count: Math.ceil(destroy.length / 2) } });
    (o.keep || []).forEach(keep => (keep.designations || []).length > 1 && messages.push({
        text: `${keep.name || 'Our charges'} are taking losses!`, when: { destroyed: keep.designations, count: 1 } }));
    messages.push({ text: 'Primary objectives complete', when: { objectivesMet: true } });
    if (o.hyperspaceHome) messages.push({ text: 'All craft, jump to hyperspace when ready', when: { objectivesMet: true, delay: 4 } });
    else if (o.dockDesignation) messages.push({ text: `Return to ${o.dockName || words(o.dockDesignation)} and dock`, when: { objectivesMet: true, delay: 4 } });
    return messages;
}

// every craft a message names, for the builder's checks
export const radioNames = messages => messages.flatMap(message => namesIn(message.when));

export default { briefing, radio };
