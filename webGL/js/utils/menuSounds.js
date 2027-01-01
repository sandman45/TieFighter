import { playEffect } from "./originalSounds.js";

// The original's menu sounds (originalSounds.js): a click for anything pressed,
// whatever screen it is on, and on the main menu its doors, which open as the
// pointer comes to one and close as it leaves.

// what was pressed: a button, or anything the page shows a hand for
export function pressed(target, styleOf = element => getComputedStyle(element)) {
    if (!target || !target.closest) return false;
    if (target.closest('input[type="range"], input[type="text"], textarea')) return false;
    const button = target.closest('button, select, input');
    if (button) return !button.disabled;
    return styleOf(target).cursor === 'pointer';
}

export default (doc = document) => {
    // (captured, as some screens stop a click from going further)
    doc.addEventListener('click', event => { if (pressed(event.target)) playEffect('BUTTON'); }, true);
    doc.querySelectorAll('#menu .menu-item').forEach(item => {
        item.addEventListener('mouseenter', () => playEffect('DOOR_OPEN'));
        item.addEventListener('mouseleave', () => playEffect('DOOR_CLOSE'));
    });
};
