import { battleOfMission } from "./battles.js";
import { hostile } from "../data/sides.js";

// How good the enemy pilots are, battle by battle (ours: the original sets a
// rank per flight group, and its later battles field more veterans and aces).
// For each battle, the rank of an enemy pilot that has none of its own, and of
// a flight's leader (designation ending _1). The prologue and Battle 1 are the
// easiest; the ranks rise through the campaign. A mission's own `skill` on a
// ship always wins (the academy's exam, Battle 1's Rebels and Mugaari).
export const BATTLE_RANKS = {
    0:  { pilots: 'NOVICE',  leads: 'OFFICER' },   // the prologue: Skystrike Academy
    1:  { pilots: 'NOVICE',  leads: 'OFFICER' },
    2:  { pilots: 'OFFICER', leads: 'VETERAN' },
    3:  { pilots: 'OFFICER', leads: 'VETERAN' },
    4:  { pilots: 'VETERAN', leads: 'VETERAN' },
    5:  { pilots: 'VETERAN', leads: 'ACE' },
    6:  { pilots: 'VETERAN', leads: 'ACE' },
    7:  { pilots: 'VETERAN', leads: 'ACE' },
    8:  { pilots: 'ACE',     leads: 'ACE' },
    9:  { pilots: 'ACE',     leads: 'TOP_ACE' },
    10: { pilots: 'ACE',     leads: 'TOP_ACE' },
    11: { pilots: 'ACE',     leads: 'TOP_ACE' },
    12: { pilots: 'TOP_ACE', leads: 'TOP_ACE' },
    13: { pilots: 'TOP_ACE', leads: 'TOP_ACE' },
};

// the ranks for a mission (by its campaign.js key), or null: not a battle's
export function ranksFor(key) {
    const battle = battleOfMission(key);
    if (!battle) return null;
    return BATTLE_RANKS[battle.prologue ? 0 : battle.number] || null;
}

const isLead = designation => /_1$/.test(designation || '');

// gives each enemy craft of a mission without a skill its battle's rank (the
// player flies for the Empire: an enemy is any side at war with it)
export function applyBattleRanks(key, mission) {
    const ranks = ranksFor(key);
    if (!ranks || !mission) return mission;
    [...(mission.imperials || []), ...(mission.rebels || [])].forEach(ship => {
        if (!ship || ship.skill || ship.playerName || !hostile('IMPERIAL', ship.faction)) return;
        ship.skill = isLead(ship.designation) ? ranks.leads : ranks.pilots;
    });
    return mission;
}
