// A computer pilot's skill: the share of the computer pilots' turn, climb and
// roll rates (COMPUTER_HANDLING, controls/pilot.js) it flies with, before its
// craft's agility. The names are the original's AI ranks (a flight group's
// byte +0x38); what that byte changes in the original's code is not traced,
// so the shares are this game's own. A ship config's `skill` picks one; left
// out, a pilot flies at handling.enemySkill (0.6 by default, a veteran).
export const SKILLS = {
    NOVICE: 0.4,
    OFFICER: 0.5,
    VETERAN: 0.6,
    ACE: 0.75,
    TOP_ACE: 0.9,
};

// the share for a skill name, or null (then handling.enemySkill)
export function skillShare(name) {
    return name && SKILLS[name] !== undefined ? SKILLS[name] : null;
}

// What skill does in a fight besides turning (ours, as the original's use of
// the rank is not traced), scaled from NOVICE to TOP_ACE with VETERAN, every
// pilot's default, as the computer pilots have always fought:
//   burst   shots in a burst
//   pause   the pause between bursts, times the side's own (NpcControls)
//   aim     fires while the lead point is within aim × the target's size
//           (1: only when its bolts would strike, gunnery.js#onTarget)
//   spread  degrees: each volley thrown off the nose at random within this
//           cone (LaserCannons#fire), its accuracy
//   nerve   hits more (or fewer) than its craft's own before it breaks off a
//           run (hitsToBreakOff; never fewer than 1)
//   evade   how hard it jinks while an enemy fighter on its tail has its
//           guns on it (ai/evasion.js); 0: it doesn't
// Computer pilots fire only on a strike, so a fighter flying straight with an
// enemy on its tail is hit with nearly every bolt: jinking is what saves an
// ace, and a novice's spread is what makes it one. (Spraying, aim far above
// 1, put more bolts out and fewer hits.)
export const COMBAT = {
    NOVICE:  { burst: 2, pause: 1.5,  aim: 1,    spread: 1.5, nerve: -1, evade: 0 },
    OFFICER: { burst: 3, pause: 1.25, aim: 1,    spread: 0.8, nerve: 0,  evade: 0 },
    VETERAN: { burst: 3, pause: 1,    aim: 1,    spread: 0,   nerve: 0,  evade: 0 },
    ACE:     { burst: 5, pause: 0.4,  aim: 1,    spread: 0,   nerve: 2,  evade: 0.6 },
    TOP_ACE: { burst: 8, pause: 0.2,  aim: 1.25, spread: 0,   nerve: 4,  evade: 1 },
};
const RANKS = Object.keys(SKILLS).map(name => [SKILLS[name], COMBAT[name]]);
const ROUNDED = ['burst', 'nerve'];

// for a skill share (ship.skill, else handling.enemySkill), between the ranks
// in proportion, held at the ends: { burst, pause, aim, spread, nerve, evade }
export function combatFor(share) {
    if (typeof share !== 'number' || Number.isNaN(share)) return { ...COMBAT.VETERAN };
    const i = RANKS.findIndex(([at]) => share <= at);
    if (i < 0) return { ...RANKS[RANKS.length - 1][1] };
    if (i === 0) return { ...RANKS[0][1] };
    const [[a, low], [b, high]] = [RANKS[i - 1], RANKS[i]];
    const f = (share - a) / (b - a);
    return Object.fromEntries(Object.keys(low).map(key => {
        const value = low[key] + (high[key] - low[key]) * f;
        return [key, ROUNDED.includes(key) ? Math.round(value) : value];
    }));
}
