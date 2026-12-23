// Everything that happened to every craft in a mission, for the debrief: who
// destroyed whom, the hits each landed, and how each one's battle ended
// (destroyed, fled, docked, captured, disabled, or still there). The original's
// debrief gave "Ships destroyed (by player): %d (%d)", "Ships lost: %d" and
// "Ships captured: %d" (TIETEXT 166-168); ours adds the craft behind them.
//
// A scene subject (for the mission clock), made by MissionOne with every craft
// of the mission (hudShips: those still to arrive too). EventBus has no
// unsubscribe, so only the latest mission's subscriptions count.

import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { standing } from "../../data/sides.js";
import { CRAFT_NAMES } from "../../missionBriefing/craftRoster.js";

let latestRunId = 0;
let latest = null;

const label = designation => String(designation || '').replace(/_/g, ' ');

export default ({ ships = [], player = null } = {}) => {
    const runId = ++latestRunId;
    const mine = () => runId === latestRunId;
    // a record per craft, by designation
    const craft = new Map();
    const byUserId = new Map();
    ships.forEach(ship => {
        if (!ship || !ship.designation || craft.has(ship.designation)) return;
        craft.set(ship.designation, {
            designation: ship.designation,
            name: ship.name,
            faction: ship.faction,
            player: ship === player || !!ship.playerName,
            kills: [],
            hits: 0,
            fate: null,          // destroyed | fled | docked | captured | disabled
            by: null,            // who destroyed it (a designation), or 'COLLISION'
            dockedWith: null,
            mesh: ship,
        });
        if (ship.userId !== undefined) byUserId.set(ship.userId, ship.designation);
    });
    let startedAt = null;
    let now = 0;

    const record = designation => craft.get(designation);
    const shooterOf = (killer, killedBy) => (record(killer) ? killer : byUserId.get(killedBy) || killer || null);

    EventBus.subscribe(events.SHOT_HIT, ({ shooterId } = {}) => {
        if (!mine()) return;
        const shooter = record(byUserId.get(shooterId));
        if (shooter) shooter.hits++;
    });
    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation, killer, killedBy, crashed } = {}) => {
        if (!mine()) return;
        const lost = record(designation);
        if (!lost || lost.fate === 'destroyed') return;
        lost.fate = 'destroyed';
        const by = shooterOf(killer, killedBy);
        lost.by = by && by !== designation ? by : (crashed ? 'COLLISION' : null);
        const shooter = record(lost.by);
        if (shooter) shooter.kills.push(designation);
    });
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation, docked } = {}) => {
        if (!mine()) return;
        const gone = record(designation);
        if (!gone || gone.fate === 'destroyed') return;
        gone.fate = docked ? 'docked' : 'fled';
        gone.dockedWith = docked || null;
    });
    EventBus.subscribe(events.SHIP_CAPTURED, ({ designation, faction } = {}) => {
        if (!mine()) return;
        const taken = record(designation);
        if (!taken) return;
        taken.fate = 'captured';
        taken.capturedBy = faction || null;
    });
    EventBus.subscribe(events.SHIP_DISABLED, ({ designation } = {}) => {
        if (!mine()) return;
        const dead = record(designation);
        if (dead && !dead.fate) dead.fate = 'disabled';
    });

    // the tally as it stands (the debrief asks once the mission is over)
    function summary() {
        const list = [...craft.values()].map(entry => {
            const { mesh, ...rest } = entry;
            // never in the battle: still waiting to arrive at the end
            const absent = !entry.fate && mesh && mesh.arrived === false && !(mesh.hull > 0 && mesh.visible !== false);
            return {
                ...rest,
                craftName: CRAFT_NAMES[entry.name] || label(entry.name),
                side: entry.player ? 'friendly' : standing(entry.faction),
                fate: entry.fate || (absent ? 'absent' : 'survived'),
                hull: mesh && mesh.maxHull ? Math.max(0, Math.round(100 * mesh.hull / mesh.maxHull)) : null,
            };
        });
        const of = side => list.filter(entry => entry.side === side && entry.fate !== 'absent');
        const count = (entries, fate) => entries.filter(entry => entry.fate === fate).length;
        const playerEntry = list.find(entry => entry.player);
        const enemies = of('hostile');
        const allies = of('friendly').filter(entry => !entry.player);
        const neutrals = of('neutral');
        return {
            seconds: startedAt === null ? 0 : now - startedAt,
            enemy: {
                total: enemies.length,
                destroyed: count(enemies, 'destroyed'),
                byPlayer: playerEntry ? enemies.filter(entry => entry.by === playerEntry.designation).length : 0,
                fled: count(enemies, 'fled') + count(enemies, 'docked'),
                captured: count(enemies, 'captured'),
                disabled: count(enemies, 'disabled'),
            },
            allies: {
                total: allies.length,
                lost: count(allies, 'destroyed'),
                lostNames: allies.filter(entry => entry.fate === 'destroyed').map(entry => entry.designation),
            },
            neutral: { total: neutrals.length, destroyed: count(neutrals, 'destroyed') },
            player: playerEntry || null,
            craft: list,
        };
    }

    latest = summary;

    return {
        name: 'MISSION_STATS',
        update(time) {
            now = time;
            if (startedAt === null) startedAt = time;
        },
        summary,
    };
};

// the latest mission's tally (null before any)
export function missionStats() {
    return latest ? latest() : null;
}
