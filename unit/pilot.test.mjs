// Computer pilots fly the player's flight model (controls/pilot.js).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, open } from './support/world.mjs';
import { handling, PRESETS, stepSeconds, perSecond, COMPUTER_HANDLING } from '../webGL/js/data/handling.js';
import { flyToward, steerClear, flightOf } from '../webGL/js/controls/pilot.js';
import { SKILLS, skillShare } from '../webGL/js/data/pilotSkill.js';

const TOP = 0.6, TIE = 0.009, Y_WING = 0.0062;
const nose = ship => new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
const degrees = THREE.MathUtils.radToDeg;

beforeEach(() => Object.assign(handling, PRESETS.DEFAULT));

// flies at a point for some seconds; what happened on the way
function fly(point, { seconds = 10, agility = TIE, throttle = 1, ship = new THREE.Group(), manager } = {}) {
    let aligned = null, fastest = 0, last = nose(ship), nearest = Infinity;
    for (let t = stepSeconds(); t <= seconds; t += stepSeconds()) {
        flyToward(ship, point, { top: TOP, agility, throttle, collisionManager: manager });
        const now = nose(ship);
        fastest = Math.max(fastest, degrees(now.angleTo(last)) / stepSeconds());
        last = now;
        if (aligned === null && degrees(now.angleTo(point.clone().sub(ship.position))) < 3) aligned = t;
        nearest = Math.min(nearest, ship.position.distanceTo(point));
    }
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quaternion);
    return { ship, aligned, fastest, nearest, up };
}

test('a computer pilot turns no faster than its skill allows, and gets onto its line', () => {
    const left = fly(new THREE.Vector3(-3000, 0, 0));
    assert.ok(left.aligned < 2, `aligned after ${left.aligned} s`);
    // yaw and pitch together, as a player can with the stick in a corner
    const most = Math.hypot(COMPUTER_HANDLING.turn, COMPUTER_HANDLING.climb) * handling.enemySkill;
    assert.ok(left.fastest <= most + 1, `${left.fastest} deg/s`);

    handling.enemySkill = 1;
    const sharper = fly(new THREE.Vector3(-3000, 0, 0));
    assert.ok(sharper.aligned < left.aligned * 0.75);
});

test('it turns round by pulling through a loop and rolling level, and a Y-wing takes longer than a TIE', () => {
    const behind = new THREE.Vector3(0, 0, 3000);
    const tie = fly(behind), yWing = fly(behind, { agility: Y_WING });
    // half a loop at the climb rate, then a roll upright
    assert.ok(tie.aligned > 180 / (COMPUTER_HANDLING.climb * handling.enemySkill) && tie.aligned < 4, `${tie.aligned} s`);
    assert.ok(yWing.aligned > tie.aligned * 1.3, `${yWing.aligned} s`);
    assert.ok(tie.up.y > 0.95, 'wings level');
    for (const target of [[0, 900, 2000], [700, -900, 1500], [0, 0, -3000]]) {
        assert.ok(fly(new THREE.Vector3(...target)).aligned < 4, `toward ${target}`);
    }
});

test('it reaches the point it flies at, and holds a steady line on the way', () => {
    const point = new THREE.Vector3(400, -150, 900);
    const { nearest } = fly(point, { seconds: 30 });
    assert.ok(nearest < 20, `came within ${nearest}`);

    const far = new THREE.Vector3(0, 0, -10000), ship = new THREE.Group();
    fly(far, { ship, seconds: 2 });
    const before = nose(ship);
    fly(far, { ship, seconds: 2 });
    assert.ok(degrees(nose(ship).angleTo(before)) < 0.5, 'no weaving');
});

test('it starts at full speed and eases to the throttle it is given', () => {
    const ship = new THREE.Group();
    fly(new THREE.Vector3(0, 0, -10000), { ship, seconds: stepSeconds() });
    assert.equal(flightOf(ship, TOP).speed, TOP);
    fly(new THREE.Vector3(0, 0, -10000), { ship, seconds: 5, throttle: 0.75 });
    assert.ok(Math.abs(flightOf(ship, TOP).speed - TOP * 0.75) < 1e-9);
    assert.ok(Math.abs(perSecond(TOP) - TOP * 60 * handling.pace) < 1e-9);
});

test('after a bump it flies clear for a moment, then carries on, and it stops where something is in the way', () => {
    const ship = new THREE.Group(), point = new THREE.Vector3(0, 0, -10000);
    fly(point, { ship, seconds: 0.5 });
    steerClear(ship, new THREE.Vector3(1, 0, 0), TOP);
    fly(point, { ship, seconds: 1 });
    assert.ok(nose(ship).x > 0.5, 'turned away');
    fly(point, { ship, seconds: 4 });
    assert.ok(degrees(nose(ship).angleTo(point.clone().sub(ship.position))) < 3, 'back on its way');

    const blocked = new THREE.Group();
    fly(point, { ship: blocked, seconds: 1, manager: { checkCollision: () => true } });
    assert.equal(blocked.position.length(), 0);
    fly(point, { ship: blocked, seconds: 1, manager: open });
    assert.ok(blocked.position.length() > 0);
});

test('computer pilots fly by their own rates, whatever the player\'s handling is tuned to', () => {
    const before = fly(new THREE.Vector3(-3000, 0, 0)).aligned;
    Object.assign(handling, { turn: 20, climb: 20, roll: 20, accelerate: 30, ease: 2 });
    assert.equal(fly(new THREE.Vector3(-3000, 0, 0)).aligned, before);
});

test('at the map\'s edge, with its goal out past it, it turns back in rather than sticking there', () => {
    const edge = 1500;
    const border = { checkCollision: ({ position }) => Math.abs(position.x) > edge || Math.abs(position.z) > edge };
    const ship = new THREE.Group();
    ship.position.set(edge - 5, 0, 0);
    ship.lookAt(new THREE.Vector3(edge * 2, 0, 0));   // nose (-Z) away from it: turn the nose out
    ship.rotateY(Math.PI);
    const beyond = new THREE.Vector3(edge + 400, 0, 0);
    const positions = [];
    for (let t = 0; t < 12; t += stepSeconds()) {
        flyToward(ship, beyond, { top: TOP, agility: TIE, collisionManager: border });
        positions.push(ship.position.clone());
    }
    const moved = positions[positions.length - 1].distanceTo(positions[positions.length - 1 - Math.round(1 / stepSeconds())]);
    assert.ok(moved > TOP * 10, `moved ${moved.toFixed(1)} in its last second`);
    assert.ok(Math.abs(ship.position.x) <= edge && Math.abs(ship.position.z) <= edge, 'inside the map');
});

test('a pilot\'s own skill sets how sharply it turns: a novice slower than the default, an ace quicker', () => {
    const turnTime = skill => {
        const ship = new THREE.Group();
        if (skill) ship.skill = skillShare(skill);
        return fly(new THREE.Vector3(-3000, 0, 0), { ship }).aligned;
    };
    const novice = turnTime('NOVICE'), veteran = turnTime(null), ace = turnTime('ACE');
    assert.ok(novice > veteran && veteran > ace, `${novice} / ${veteran} / ${ace} s`);
    assert.equal(turnTime('VETERAN'), veteran);   // the default is a veteran's
    assert.deepEqual(Object.keys(SKILLS), ['NOVICE', 'OFFICER', 'VETERAN', 'ACE', 'TOP_ACE']);
    assert.equal(skillShare('NOBODY'), null);
});
