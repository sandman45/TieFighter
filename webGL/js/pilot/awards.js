// The pilot's service record: rank, wings, battle medals, mission pins, the
// Secret Order and craft certifications, all worked out from what the pilot
// has done (PilotStore keeps completedMissions, missionGoals and career), so
// nothing stored can drift from it.
//
// Modelled on the original game (Rea/Sources/tiefighter: TIETEXT in
// all_text.txt, the .TFR pilot record in tie-formats.md §6):
// - ranks FLT. CADET … GENERAL (record +0x02, 0–5; there is no Admiral). The
//   original's promotion rule is not traced: here a pilot is promoted on
//   graduating the academy and after battles 2, 5, 9 and 13, never by score.
// - a medal per battle (TIETEXT 243–249 and the expansions' texts), given
//   when every mission of the battle is done.
// - mission pins: a silver star for all secondary goals, a gold one for all
//   bonus goals (record +0x391 / +0x3A5, per mission).
// - the Secret Order of the Emperor (record +0x0A), reached through bonus
//   goals of the battles; the original's thresholds are not traced, these
//   are ours. The academy's don't count (the original's training was apart
//   from the campaign): every academy bonus goal makes a Distinguished
//   Graduate instead, which is ours, as the academy is.
// - per craft a training patch and Bronze, Silver and Gold Combat Medallions
//   (TIETEXT 157, 232–235); the original gave them for its Training
//   Simulator and Combat Chamber, here for missions completed in the craft.

import battles from "../campaignMenu/battles.js";
import { battleComplete, battleFinished } from "../campaignMenu/campaignProgress.js";

export const RANKS = ['FLT. CADET', 'FLT. OFFICER', 'LIEUTENANT', 'CAPTAIN', 'COMMANDER', 'GENERAL'];

// the battle (by number; 0 is the academy) whose completion gives each rank
export const PROMOTIONS = [
    { battle: 0, rank: 1 },
    { battle: 2, rank: 2 },
    { battle: 5, rank: 3 },
    { battle: 9, rank: 4 },
    { battle: 13, rank: 5 },
];

// in the original's order: battles 1–7, then Defender of the Empire (8–10)
// and Enemies of the Empire (11–13). Which medal goes with which battle is
// inferred from that order.
export const MEDALS = [
    'MEDAL OF REDEMPTION', 'MEDAL OF UNITY', 'MEDAL OF PROGRESS', 'MEDAL OF ORDER',
    'MEDAL OF LOYALTY', 'MEDAL OF DESTINY', "THE EMPEROR'S WILL",
    'MEDAL OF DIGNITY', 'MEDAL OF FUTILITY', 'MEDAL OF HORROR',
    'MEDAL OF LIBERTY', 'MEDAL OF GUILE', 'MEDAL OF VICTORY',
];

// the original's titles (TIETEXT 250–255, then the expansions'), and how many
// missions with every bonus goal done each one takes
export const SECRET_ORDER = [
    { title: 'FIRST INITIATE', bonuses: 1 },
    { title: 'SECOND CIRCLE', bonuses: 3 },
    { title: 'THIRD CIRCLE', bonuses: 6 },
    { title: 'FOURTH CIRCLE', bonuses: 10 },
    { title: 'INNER CIRCLE', bonuses: 15 },
    { title: "EMPEROR'S HAND", bonuses: 21 },
    { title: "EMPEROR'S EYES", bonuses: 28 },
    { title: "EMPEROR'S VOICE", bonuses: 36 },
    { title: "EMPEROR'S REACH", bonuses: 45 },
    { title: "EMPEROR'S ENVOY", bonuses: 55 },
    { title: "EMPEROR'S SENTINEL", bonuses: 66 },
    { title: "EMPEROR'S GUARDIAN", bonuses: 78 },
];

// the craft a pilot can be certified on, by the name battles.js gives them
export const CRAFT = [
    { name: 'TIE FIGHTER', label: 'TIE/LN', art: 'fighter' },
    { name: 'TIE INTERCEPTOR', label: 'TIE INTERCEPTOR', art: 'interceptor' },
    { name: 'TIE BOMBER', label: 'TIE BOMBER', art: 'bomber' },
    { name: 'TIE ADVANCED', label: 'TIE ADVANCED', art: 'advanced' },
    { name: 'ASSAULT GUNBOAT', label: 'ASSAULT GUNBOAT', art: 'gunboat' },
    { name: 'TIE DEFENDER', label: 'TIE DEFENDER', art: 'defender' },
    { name: 'MISSILE BOAT', label: 'MISSILE BOAT', art: 'missileboat' },
];

// completed missions in a craft for each medallion (none = training patch only)
export const MEDALLIONS = [
    { name: 'BRONZE', missions: 3 },
    { name: 'SILVER', missions: 6 },
    { name: 'GOLD', missions: 10 },
];
export const PATCH_MISSIONS = 1;

const playable = mission => !!mission.key;
const numberOf = battle => (battle.prologue ? 0 : battle.number);

function rankFor(completed, list) {
    let rank = 0;
    for (const { battle, rank: given } of PROMOTIONS) {
        const which = list.find(b => numberOf(b) === battle);
        if (which && battleFinished(which, completed)) rank = Math.max(rank, given);
    }
    return rank;
}

function secretOrderFor(bonuses) {
    let level = 0;
    SECRET_ORDER.forEach((step, i) => { if (bonuses >= step.bonuses) level = i + 1; });
    const next = SECRET_ORDER[level];
    return {
        level,
        title: level ? SECRET_ORDER[level - 1].title : null,
        bonuses,
        next: next ? { title: next.title, bonuses: next.bonuses } : null,
    };
}

function medallionFor(missions) {
    let medal = null;
    MEDALLIONS.forEach(step => { if (missions >= step.missions) medal = step.name; });
    return medal;
}

// the whole record, from the pilot as PilotStore keeps it
export function serviceRecord(pilot = {}, list = battles) {
    const completed = pilot.completedMissions || [];
    const goals = pilot.missionGoals || {};
    const rank = rankFor(completed, list);

    const academy = list.find(b => b.prologue);
    const wings = !!academy && battleComplete(academy, completed);

    const medals = list.filter(b => !b.prologue).map(battle => {
        const made = battle.missions.filter(playable);
        return {
            battle: battle.number,
            title: battle.title,
            name: MEDALS[battle.number - 1] || `BATTLE ${battle.number} MEDAL`,
            done: made.filter(m => completed.includes(m.key)).length,
            missions: battle.missions.length,
            earned: battleFinished(battle, completed),
        };
    });

    const pins = [];
    list.forEach(battle => battle.missions.forEach(mission => {
        const result = mission.key && goals[mission.key];
        if (!result || !completed.includes(mission.key)) return;
        if (result.secondary || result.bonus) {
            pins.push({ key: mission.key, title: mission.title, battle: battle.name, academy: !!battle.prologue, secondary: !!result.secondary, bonus: !!result.bonus });
        }
    }));
    // the Secret Order looks only at the battles; the academy has its own honour
    const bonuses = pins.filter(pin => pin.bonus && !pin.academy).length;
    const academyMissions = academy ? academy.missions.filter(playable) : [];
    const distinguished = wings && academyMissions.every(m => pins.some(pin => pin.key === m.key && pin.bonus));

    const certs = CRAFT.map(craft => {
        let missions = 0;
        list.forEach(battle => battle.missions.forEach(mission => {
            if (mission.craft === craft.name && completed.includes(mission.key)) missions++;
        }));
        return { ...craft, missions, patch: missions >= PATCH_MISSIONS, medallion: medallionFor(missions) };
    });

    return {
        rank,
        rankName: RANKS[rank],
        nextPromotion: PROMOTIONS.find(p => p.rank > rank) || null,
        wings,
        distinguished,
        medals,
        pins,
        secretOrder: secretOrderFor(bonuses),
        certs,
        career: { ...(pilot.career || {}) },
    };
}

export const rankName = (pilot, list) => serviceRecord(pilot, list).rankName;

// what changed between two records, for the debrief: each award with the
// original's announcement (TIETEXT 153–157, 160, 162, 251–256)
export function newAwards(before, after) {
    const awards = [];
    if (after.rank > before.rank) {
        awards.push({ kind: 'rank', rank: after.rank, name: after.rankName, text: `You advanced to ${after.rankName}.` });
    }
    if (after.wings && !before.wings) {
        awards.push({ kind: 'wings', name: 'SKYSTRIKE ACADEMY WINGS', text: 'You earned your pilot\'s wings!' });
    }
    if (after.distinguished && !before.distinguished) {
        awards.push({ kind: 'distinguished', name: 'DISTINGUISHED GRADUATE', text: 'You graduated with distinction!' });
    }
    after.medals.forEach((medal, i) => {
        if (medal.earned && !before.medals[i].earned) {
            awards.push({ kind: 'medal', battle: medal.battle, name: medal.name, text: 'You received a medal!' });
        }
    });
    after.pins.forEach(pin => {
        const was = before.pins.find(p => p.key === pin.key) || {};
        if (pin.secondary && !was.secondary) awards.push({ kind: 'pin', pin: 'secondary', name: pin.title, text: 'All Secondary goals completed' });
        if (pin.bonus && !was.bonus) awards.push({ kind: 'pin', pin: 'bonus', name: pin.title, text: 'All Bonus goals completed' });
    });
    after.certs.forEach((cert, i) => {
        const was = before.certs[i];
        if (cert.patch && !was.patch) {
            awards.push({ kind: 'patch', craft: cert.art, name: `${cert.label} TRAINING PATCH`, text: 'You received a training patch!' });
        }
        if (cert.medallion && cert.medallion !== was.medallion) {
            awards.push({
                kind: 'medallion', craft: cert.art, medallion: cert.medallion,
                name: `${cert.medallion} COMBAT MEDALLION · ${cert.label}`,
                text: was.medallion ? 'You received a new medallion!' : 'You received a medallion!',
            });
        }
    });
    if (after.secretOrder.level > before.secretOrder.level) {
        const { level, title } = after.secretOrder;
        awards.push({ kind: 'secretOrder', level, name: title, text: secretOrderLine(level, title) });
    }
    return awards;
}

// "You are a First Initiate of / You are in the Second Circle of … the Secret
// Order of the Emperor." (TIETEXT 250–256)
export function secretOrderLine(level, title) {
    const words = title.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace("'S", "'s");
    if (level === 1) return `You are a ${words} of the Secret Order of the Emperor.`;
    if (level <= 5) return `You are in the ${words} of the Secret Order of the Emperor.`;
    return `You are the ${words} in the Secret Order of the Emperor.`;
}
