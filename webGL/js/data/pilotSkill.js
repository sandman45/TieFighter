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
