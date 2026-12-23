// Fighters going home to their carrier (ai/dockHome.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, makeShip, record } from './support/world.mjs';
import { carrierFor, createDockHome, hangarOf } from '../webGL/js/ai/dockHome.js';

// a pilot that flies straight at the point, 3 units a step
const straight = ship => point => {
    const way = point.clone().sub(ship.position);
    ship.position.add(way.clampLength(0, 3));
    ship.updateMatrixWorld(true);
};

test('the carrier: the one named, else the one it launched from, else the nearest of its side', () => {
    const scene = new THREE.Scene();
    const tie = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL' });
    const near = makeShip(scene, { name: 'VSD', designation: 'NEAR', faction: 'IMPERIAL', size: 40, x: 300 });
    const far = makeShip(scene, { name: 'ISD', designation: 'FAR', faction: 'IMPERIAL', size: 60, x: 2000 });
    makeShip(scene, { name: 'FRIGATE', designation: 'REBEL_SHIP', faction: 'REBELLION', size: 40, x: 50 });
    assert.equal(carrierFor(scene, tie), near, 'the nearest of its own side');
    tie.launchedFrom = 'FAR';
    assert.equal(carrierFor(scene, tie), far);
    assert.equal(carrierFor(scene, tie, { dockAt: 'NEAR' }), near);
    far.hull = 0;
    assert.equal(carrierFor(scene, tie), near, 'its own gone: another');
});

test('a fighter flies to the hangar under its carrier, makes for another if it is destroyed, and docks', () => {
    const scene = new THREE.Scene();
    const tie = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_2', faction: 'IMPERIAL', launchedFrom: 'PROTECTOR' });
    const protector = makeShip(scene, { name: 'VSD', designation: 'PROTECTOR', faction: 'IMPERIAL', size: 40, x: 400 });
    const hammer = makeShip(scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 60, x: -400 });
    const left = record('SHIP_DEPARTED');
    const home = createDockHome({ scene, ship: tie, fly: straight(tie) });
    for (let i = 0; i < 40; i++) home.update();
    assert.equal(home.carrier(), protector);
    assert.ok(tie.position.x > 100, 'on its way to the Protector');
    protector.hull = 0;
    for (let i = 0; i < 400 && !home.docked; i++) home.update();
    assert.equal(home.carrier(), hammer);
    assert.ok(home.docked);
    assert.ok(tie.position.distanceTo(hangarOf(hammer)) < 12);
    assert.deepEqual([tie.visible, tie.arrived, tie.dockedWith], [false, false, 'HAMMER']);
    assert.deepEqual(left.map(({ designation, docked }) => [designation, docked]), [['ALPHA_2', 'HAMMER']]);
});

test('with no carrier of its side, it has nowhere to dock', () => {
    const scene = new THREE.Scene();
    const tie = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'BETA_1', faction: 'IMPERIAL' });
    const home = createDockHome({ scene, ship: tie, fly: straight(tie) });
    assert.equal(home.update(), false);
});
