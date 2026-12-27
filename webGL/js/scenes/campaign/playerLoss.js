import { WARHEADS } from '../../data/warheadStats.js';
import { toDisplayName } from './MissionObjectives.js';

// What became of the player, in words, for the message over the view and the
// debrief: from SHIP_DESTROYED (killer, weapon, crashed, collidedWith) and
// PLAYER_STRANDED.

// a SHIP_DESTROYED's `weapon`: LASER, TURBOLASER or a warhead's type
export const weaponLabel = weapon => (WARHEADS[weapon] ? WARHEADS[weapon].label : weapon || '');

export function lossText({ designation, killer, weapon, crashed, collidedWith } = {}) {
    if (crashed) return collidedWith ? `You collided with ${toDisplayName(collidedWith)}.` : 'You were destroyed in a collision.';
    if (!killer || killer === designation) return 'Your craft was destroyed.';
    const label = weaponLabel(weapon).toLowerCase();
    return `${toDisplayName(killer)} shot you down${label ? ` with ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}` : ''}.`;
}

export const STRANDED_TEXT = 'With no ship left to dock with, you were stranded.';
