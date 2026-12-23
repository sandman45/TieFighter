// The mission builder's inspector: the form for what is picked on the map, a
// craft or a planet. Every field writes straight into the mission (forms.js);
// RAW JSON keeps whatever the forms don't cover (a cloned mission's own
// fields), so nothing is lost by opening a mission here.

import { CRAFT, SIDES, shipsOf } from './missionDraft.js';
import { SKILLS } from '../data/pilotSkill.js';
import { CRAFT_NAMES } from '../missionBriefing/craftRoster.js';
import { text, number, degrees, bool, select, multi, json, button, section, trigger, color, esc } from './forms.js';

const WARHEADS = ['MISSILE', 'TORPEDO', 'ADV_MISSILE', 'ADV_TORPEDO', 'HEAVY_ROCKET'];
const craftOptions = CRAFT.map(name => ({ value: name, label: CRAFT_NAMES[name] || name }));

// map clicks edit a craft's patrol (a dogfighter's beat) or its route
export const pathField = ship => (ship.dogfight || ship.patrol ? 'patrol' : 'route');

export function shipForm(ship, mission) {
    const others = shipsOf(mission).map(each => each.designation).filter(name => name !== ship.designation);
    const all = shipsOf(mission).map(each => each.designation);
    const launchers = ship.launchers ? ship.launchers.launchers * ship.launchers.perLauncher : '';
    const path = pathField(ship);
    const points = (ship[path] || []).length;

    const craft = [
        `<div class="mb-row"><span class="mb-label">DESIGNATION</span><input type="text" data-rename value="${esc(ship.designation)}"></div>`,
        select('CRAFT', 'name', ship, craftOptions, { blank: null }),
        select('SIDE', 'faction', ship, SIDES, { blank: null }),
        ship.playerName ? '<div class="mb-note">THE PLAYER\'S CRAFT</div>' : button('MAKE THIS THE PLAYER\'S CRAFT', 'make-player'),
        number('X', 'position.x', ship), number('HEIGHT', 'position.y', ship), number('Z', 'position.z', ship),
        degrees('HEADING', 'heading', ship),
        `<div class="mb-row">${button('FACE…', 'face')}<select data-face>${others.map(name => `<option>${esc(name)}</option>`).join('')}</select></div>`,
        select('SKILL', 'skill', ship, Object.keys(SKILLS), { blank: 'DEFAULT' }),
        select('WARHEADS', 'warhead', ship, WARHEADS, { blank: 'CRAFT DEFAULT' }),
        `<label class="mb-row"><span class="mb-label">HOW MANY</span><input type="number" min="0" step="2" data-launchers value="${launchers}"><span class="mb-hint">blank: craft default</span></label>`,
        text('CARGO', 'cargo', ship),
        number('THROTTLE', 'throttle', ship, { step: 0.05, min: 0, max: 1 }),
        bool('DISABLED AT START', 'disabled', ship),
    ].join('');

    const orders = [
        bool('DOGFIGHT', 'dogfight', ship, 'fights the nearest enemy fighters'),
        number('ENGAGE RANGE', 'engageRange', ship, { min: 0, hint: 'patrols until an enemy is this near' }),
        multi('HUNTS FIRST', 'hunt', ship, others),
        multi('ATTACK RUNS ON', 'attackTarget', ship, others),
        select('DISABLES (ION)', 'disableTarget', ship, others, { blank: 'NONE' }),
        select('BOARDS', 'board.target', ship, others, { blank: 'NONE' }),
        select('REARMS', 'rearm.target', ship, others, { blank: 'NONE' }),
        select('WINGMAN OF', 'wingman.leader', ship, others, { blank: 'NONE' }),
        ship.wingman ? select('SLOT', 'wingman.slot', ship, [{ value: 1, label: 'LEFT' }, { value: 2, label: 'RIGHT' }], { blank: null, type: 'number' }) : '',
        bool('IN THE FIGHT AT START', 'present', ship, 'a fighter already there, not jumping in'),
        number('WAITS FIRST', 'waitFirst', ship, { min: 0, hint: 's before its route' }),
        `<div class="mb-note">${path === 'patrol' ? 'PATROL' : 'ROUTE'}: ${points} POINT${points === 1 ? '' : 'S'} · SHIFT-CLICK THE MAP TO ADD, DRAG TO MOVE, ALT-CLICK TO REMOVE</div>`,
        path === 'route' ? select('AT ROUTE END', 'then', ship, [{ value: 'loop', label: 'LOOP' }, { value: 'hold', label: 'HOLD' }, { value: 'depart', label: 'JUMP OUT' }], { blank: 'STOP' }) : '',
        points ? button('CLEAR ' + (path === 'patrol' ? 'PATROL' : 'ROUTE'), 'clear-path') : '',
        `<label class="mb-row"><span class="mb-label">GUN TURRETS</span><input type="checkbox" data-turrets${ship.turrets ? ' checked' : ''}><span class="mb-hint">batteries firing at enemy fighters</span></label>`,
        ship.turrets && !Array.isArray(ship.turrets) ? number('TURRET INTERVAL', 'turrets.interval', ship, { step: 0.1, min: 0.1, hint: 's between shots' }) : '',
    ].join('');

    const arrival = ship.playerName ? '<div class="mb-note">THE PLAYER STARTS IN THE BATTLE</div>' : [
        trigger('ARRIVES WHEN', 'arrival.when', ship, all, { none: 'THERE FROM THE START' }),
        ship.arrival ? select('FLYING TOWARD', 'arrival.toward', ship, others, { blank: 'ITS HEADING' }) : '',
        ship.arrival ? bool('JUST APPEARS', 'arrival.appear', ship, 'no hyperspace jump') : '',
        ship.arrival ? number('ARRIVAL THROTTLE', 'arrival.throttle', ship, { step: 0.05, min: 0, max: 1 }) : '',
    ].join('');

    const withdraw = ship.playerName ? '' : trigger('WITHDRAWS WHEN', 'withdraw', ship, all, { none: 'NEVER' });

    return `<div class="mb-inspector-title">${esc(ship.designation.replace(/_/g, ' '))} · ${esc(CRAFT_NAMES[ship.name] || ship.name)}</div>
        ${section('CRAFT', craft)}
        ${section('ORDERS', orders, false)}
        ${section('ARRIVAL', arrival, !!ship.arrival)}
        ${withdraw ? section('WITHDRAWAL', withdraw, !!ship.withdraw) : ''}
        ${section('RAW JSON', json('EVERY FIELD', '', ship, 12), false)}
        <div class="mb-row">${button('DUPLICATE', 'duplicate')}${button('DELETE', 'delete', ' data-danger')}</div>`;
}

export function planetForm(planet, index) {
    return `<div class="mb-inspector-title">PLANET ${index + 1}</div>
        ${color('COLOUR', 'color', planet)}
        ${color('SECOND COLOUR', 'accent', planet)}
        ${color('ATMOSPHERE', 'atmosphere', planet)}
        ${bool('RINGS', 'hasRings', { hasRings: planet.rings !== undefined })
            .replace('data-path="hasRings" data-type="bool"', 'data-rings')}
        ${planet.rings !== undefined ? color('RING COLOUR', 'rings', planet) : ''}
        ${number('RADIUS', 'radius', planet, { min: 10 })}
        ${number('X', 'at.0', planet)}${number('HEIGHT', 'at.1', planet)}${number('Z', 'at.2', planet)}
        ${bool('DISTANT', 'distant', planet, 'scenery: always that far off, never reached')}
        <div class="mb-note">${planet.distant ? 'A DISTANT PLANET HANGS AT ITS PLACE FROM WHEREVER YOU ARE.' : 'A PLANET IN REACH: THE MAP STOPS 100 SHORT OF IT. KEEP IT BELOW OR ABOVE THE BATTLE.'}</div>
        <div class="mb-row">${button('DELETE PLANET', 'delete-planet', ' data-danger')}</div>`;
}
