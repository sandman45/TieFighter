// The player's ship running into other ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element, newElement } from './support/page.mjs';
import { THREE, bus, makeShip, open, record, silentAudio } from './support/world.mjs';
import FlyControls from '../webGL/js/controls/FlyControls.js';
import HitEffects from '../webGL/js/sceneSubjects/HitEffects.js';
import ShipBreakup from '../webGL/js/sceneSubjects/ShipBreakup.js';
import ShipCollisionManager from '../webGL/js/controls/ShipCollisionManager.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import { ramDamage } from '../webGL/js/data/shipStats.js';
import { handling, PRESETS } from '../webGL/js/data/handling.js';

// these test what happens, not how the ship handles: speed and turns at once
Object.assign(handling, PRESETS.ARCADE);

// the player at the middle, nose along -z, and one other ship; each frame runs
// in the game's order: collisions, then movement, then drawing
function meet({ throttle = 0.6, spin, drift = [0, 0, 0], ...fields }) {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', faction: 'IMPERIAL', hull: 100, maxShields: 0, maxHull: 100 });
    const other = makeShip(scene, { designation: 'OTHER', hull: 1000, ...fields });
    const camera = new THREE.PerspectiveCamera();
    const controls = new FlyControls(player, camera, newElement(), open, {}, silentAudio, { speed: 0.6, rollSpeed: 0.009 }, [player, other], null);
    const effects = HitEffects(scene, silentAudio, camera);
    const subjects = [effects, controls, { mesh: player, update() {} }, { mesh: other, update() {} }];
    const weaponsCollision = WeaponsCollisionManager([], player.userId, scene, { multiPlayer: { active: false } });
    const collisions = ShipCollisionManager({ scene, player, controls, weaponsCollision, audio: silentAudio });
    let frame = 0;
    const run = frames => {
        for (let i = 0; i < frames; i++) {
            collisions.checkCollision(subjects);
            [...subjects].forEach(subject => subject.update(frame / 60));
            other.position.add(new THREE.Vector3(...drift));
            scene.updateMatrixWorld(true);
            frame++;
        }
    };
    run(1);
    controls.updateMovementVector();   // as a key press does: engines on
    controls.setThrottle(throttle);
    return { scene, player, other, controls, run };
}

test('ramming does what the original does: four times the size, less to big ships', () => {
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
    near(ramDamage('X_WING', 'TIE_FIGHTER'), 203.2);
    near(ramDamage('TIE_FIGHTER', 'X_WING'), 130);
    near(ramDamage('ISD', 'TIE_FIGHTER'), 3276.6);
    near(ramDamage('TIE_FIGHTER', 'ISD'), 8.125);
});

test('flying into a capital ship at speed destroys the player, at once and without a spin', () => {
    const destroyed = record('SHIP_DESTROYED'), spins = record('SHIP_SPINNING');
    const { scene, player, other, run } = meet({ name: 'ISD', size: 100, z: -60 });
    ShipBreakup(scene, silentAudio, new THREE.PerspectiveCamera(), { playerSpins: true });
    run(60);
    assert.deepEqual([player.hull, player.parent === null, other.hull], [0, true, 992]);
    assert.deepEqual(destroyed.map(({ designation, crashed }) => [designation, crashed]), [['ALPHA_ONE', true]]);
    assert.equal(destroyed[0].collidedWith, 'OTHER', 'and says what they hit');
    assert.equal(spins.length, 0);
    assert.ok(player.position.z > -10);   // stopped at the hull
});

test('at docking speed it is only a bump, however long the player keeps pushing', () => {
    const { player, other, run } = meet({ name: 'ISD', size: 100, z: -60, throttle: 0.1 });
    for (let i = 0; i < 1200; i++) { run(1); assert.ok(player.position.z > -9.3, `${player.position.z}`); }
    assert.ok(player.position.z < -2);
    assert.deepEqual([player.hull, other.hull], [100, 1000]);
});

test('flying close past a hull is not a collision', () => {
    const { player, other, run } = meet({ name: 'ISD', size: 100, y: 52, z: -60 });
    run(250);
    assert.ok(player.position.z < -110);
    assert.deepEqual([player.hull, other.hull], [100, 1000]);
});

test('head on, a fighter kills a TIE; the fighter loses less', () => {
    const { player, other, run } = meet({ z: -20, drift: [0, 0, 0.25], shields: 250, hull: 210 });
    run(40);
    assert.deepEqual([player.hull, other.shields, other.hull], [0, 120, 210]);
});

test('a gentle knock costs a little hull, and both ships bounce away', () => {
    const { player, other, controls, run } = meet({ z: -6, throttle: 0.2 });
    for (let i = 0; i < 200 && player.hull === 100; i++) run(1);
    const { hull } = player, gap = player.position.distanceTo(other.position);
    assert.ok(hull > 70 && hull < 100, `${hull}`);
    assert.ok(other.hull < 1000);
    controls.setThrottle(0);
    run(40);
    assert.ok(player.position.distanceTo(other.position) > gap + 4);
    assert.ok(player.position.z > 0 - 4 && other.position.z < -6);
    run(60);
    assert.equal(player.hull, hull);
    assert.ok(Math.abs(player.rotation.z) < 1e-6);   // rolled right round, and level again
    assert.equal(element('throttle-readout').textContent, '0%');
});

test('transports and the shuttle are not pushed off their paths', () => {
    for (const name of ['TRANSPORT', 'SHUTTLE']) {
        const { player, other, run } = meet({ name, z: -10, size: 4, throttle: 0.2 });
        run(60);
        assert.ok(player.hull < 100);
        assert.equal(other.position.z, -10);
    }
});

test('a fast ship cannot pass through a thin one', () => {
    const { player, controls, other, run } = meet({ z: -20, shields: 5000 });
    other.children[0].scale.set(8, 8, 0.01);
    player.children[0].scale.setScalar(0.1);
    controls.config.speed = 3;
    controls.setThrottle(3);
    run(30);
    assert.equal(player.hull, 0);
});

test('wrecks, ships in hyperspace and ships still to arrive are flown through', () => {
    for (const fields of [{ hull: 0 }, { jumping: true }, { arrived: false }, { visible: false }]) {
        const { player, run } = meet({ z: -10, ...fields });
        run(60);
        assert.equal(player.hull, 100);
        assert.ok(player.position.z < -30);
    }
});
