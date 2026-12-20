// The player's power settings, flight controls and what they can do with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element, logLines, newElement } from './support/page.mjs';
import { THREE, bus, controlClock, makeShip, open, record } from './support/world.mjs';
import PowerSystem, { SHIELD_PER_STEP } from '../webGL/js/controls/PowerSystem.js';
import WeaponsEnergy from '../webGL/js/controls/WeaponsEnergy.js';
import FlyControls from '../webGL/js/controls/FlyControls.js';
import InspectionManager from '../webGL/js/controls/InspectionManager.js';
import DockingManager from '../webGL/js/controls/DockingManager.js';
import { handling, PRESETS } from '../webGL/js/data/handling.js';
import HUD from '../webGL/js/HUD/hud.js';

// these test what happens, not how the ship handles: speed and turns at once
Object.assign(handling, PRESETS.ARCADE);

const close = (actual, expected, within = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

test('power settings step 2, 3, 4, 0, 1 and cost or give an eighth of top speed each', () => {
    const power = PowerSystem({ hasShields: true });
    assert.equal(power.speedFactor(), 1);
    assert.deepEqual([1, 2, 3, 4].map(() => power.cycleLaser()), [3, 4, 0, 1]);
    assert.equal(power.speedFactor(), 1 + 1 / 8);
    power.cycleShield();
    assert.equal(power.speedFactor(), 1);
    const advanced = PowerSystem({ hasShields: true, name: 'TIE_ADVANCED' });
    advanced.cycleLaser();
    assert.equal(advanced.speedFactor(), 1 - 1 / 16);
});

test('lasers drain with each shot, hold at 2, recharge above it and drain below', () => {
    const power = PowerSystem({ cannons: 2 });
    const full = power.getMaxLaserCharge();
    let shots = 0;
    while (power.trySpendLaser()) shots++;
    assert.equal(shots, Math.floor(full / 8));
    const empty = power.getLaserCharge();
    power.update(10);
    assert.equal(power.getLaserCharge(), empty);
    power.cycleLaser();
    power.update(1);
    close(power.getLaserCharge(), empty + 4 / 0.944);
    power.update(1000);
    assert.equal(power.getLaserCharge(), full);
    power.cycleLaser(); power.cycleLaser();   // 0
    power.update(1000);
    assert.equal(power.getLaserCharge(), 0);
});

test('shields charge from the power setting up to their cap; none without a generator', () => {
    const ship = { hull: 100, shields: 50, shieldCap: 60 };
    const power = PowerSystem({ hasShields: true });
    power.cycleShield();
    power.update(1, ship);
    close(ship.shields, 50 + SHIELD_PER_STEP);
    power.update(100, ship);
    assert.equal(ship.shields, 60);
    const wreck = { hull: 0, shields: 0, shieldCap: 60 };
    power.update(1, wreck);
    assert.equal(wreck.shields, 0);
    assert.equal(PowerSystem({ hasShields: false }).cycleShield(), null);
});

test('the simple weapon charge refuses a shot it cannot pay for, and refills', () => {
    const energy = WeaponsEnergy({ maxEnergy: 100, rechargeRate: 20, costPerShot: 40 });
    assert.deepEqual([energy.trySpend(), energy.trySpend(), energy.trySpend()], [true, true, false]);
    assert.equal(energy.update(1), true);
    assert.equal(energy.getEnergy(), 40);
    energy.update(100);
    assert.equal(energy.getEnergy(), 100);
});

function cockpit({ others = [], ...player } = {}) {
    const scene = new THREE.Scene();
    const ship = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', faction: 'IMPERIAL', maxShields: 0, maxHull: 100, speed: 0.6, ...player });
    const ships = [ship, ...others.map(other => makeShip(scene, other))];
    let target = null;
    const hud = { getCurrentTarget: () => target, acquireNewTarget: ship => { target = ship; }, clearTarget: () => { target = null; } };
    const shots = [];
    const controls = new FlyControls(ship, new THREE.PerspectiveCamera(), newElement(), open,
        { fire: (...shot) => shots.push(shot) }, null, { speed: ship.speed, rollSpeed: 0.009 }, ships, hud);
    const click = button => {
        const event = { button, preventDefault() {}, stopPropagation() {} };
        controls.mousedown(event);
        controls.mouseup(event);
    };
    // fly for some frames, as the game does: the matrix is refreshed by drawing
    const fly = frames => { for (let i = 0; i < frames; i++) { controls.update(i / 60); scene.updateMatrixWorld(true); } };
    return { scene, ship, ships, hud, controls, shots, click, fly };
}
const KEY = { W: 87, S: 83, Q: 81, R: 82, T: 84, Y: 89, F9: 120, F10: 121 };

test('F9 steps laser power, and F10 reports no shields on a TIE Fighter', () => {
    const { controls } = cockpit();
    assert.equal(element('laser-power-readout').textContent, 2);
    assert.equal(element('shield-power-readout').textContent, '--');
    for (const expected of [3, 4, 0]) {
        controls.onKeyDown(KEY.F9);
        assert.equal(element('laser-power-readout').textContent, expected);
    }
    assert.equal(logLines().at(-1), 'LASER RECHARGE 0 OF 4');
    controls.onKeyDown(KEY.F10);
    assert.equal(element('shield-power-readout').textContent, '--');
    assert.equal(logLines().at(-1), 'NO SHIELD GENERATOR');
});

test('the throttle runs from nothing to top speed, and keeps its percentage when power moves', () => {
    const { controls } = cockpit();
    controls.onKeyDown(KEY.S);
    assert.equal(element('throttle-readout').textContent, '0%');
    for (let i = 0; i < 20; i++) controls.onKeyDown(KEY.W);
    assert.equal(element('throttle-readout').textContent, '100%');
    close(parseFloat(controls.throttle), 0.6);
    controls.onKeyDown(KEY.F9);   // an eighth slower
    assert.equal(element('throttle-readout').textContent, '100%');
    close(controls.throttle, 0.525);
    controls.onKeyDown(KEY.W);   // already at the top
    assert.equal(element('throttle-readout').textContent, '100%');
    close(controls.throttle, 0.525);
});

test('the ship flies along its nose and rolls on Q; a wreck does neither', () => {
    const { controls, ship, fly } = cockpit();
    fly(1);   // the engines engage on the first frame
    for (let i = 0; i < 20; i++) controls.onKeyDown(KEY.W);
    fly(10);
    close(ship.position.z, -6, 1e-4);
    controls.onKeyDown(KEY.Q);
    fly(5);
    assert.ok(Math.abs(ship.rotation.z) > 0.01);
    controls.onKeyUp(KEY.Q);
    ship.hull = 0;
    const at = ship.position.clone();
    fly(5);
    assert.equal(ship.position.distanceTo(at), 0);
});

test('left mouse fires both cannons until the charge is gone', () => {
    const { controls, ship, shots, click } = cockpit();
    click(0);
    assert.deepEqual(shots, [[ship, 2, 'IMPERIAL']]);
    while (controls.power.trySpendLaser());
    click(0);
    assert.equal(shots.length, 1);
});

test('right mouse launches a warhead, half a second apart, if the ship has any', t => {
    const clock = controlClock(t);
    const launched = [];
    const system = { launch: ship => { ship.warheads--; launched.push(ship); return { type: 'MISSILE', quality: 0 }; } };
    const { controls, click, shots } = cockpit({ name: 'TIE_ADVANCED', warheads: 2, warheadType: 'MISSILE' });
    controls.setWarheadSystem(system);
    click(2); click(2);
    assert.equal(launched.length, 1);
    clock.advance(0.6); click(2);
    assert.equal(launched.length, 2);
    clock.advance(3); click(2);
    assert.equal(launched.length, 2);
    assert.equal(element('mission-toast').textContent, 'WARHEADS EXPENDED');
    assert.equal(shots.length, 0);
    const tie = cockpit();
    tie.controls.setWarheadSystem(system);
    clock.advance(3); tie.click(2);
    assert.equal(element('mission-toast').textContent, 'NO WARHEADS FITTED');
});

test('the player cannot launch at a target too close, and is told so', t => {
    const clock = controlClock(t);
    const launched = [];
    const system = { launch: ship => { ship.warheads--; launched.push(ship); return { type: 'MISSILE', quality: 0 }; } };
    const { controls, click, hud, ships, fly, scene } = cockpit({ name: 'TIE_ADVANCED', warheads: 4, warheadType: 'MISSILE',
        others: [{ designation: 'NEAR', z: -50 }] });
    controls.setWarheadSystem(system);
    hud.acquireNewTarget(ships[1]);
    fly(1);
    element('mission-toast').textContent = '';
    click(2);
    assert.equal(launched.length, 0);
    assert.equal(element('mission-toast').textContent, 'TOO CLOSE TO LAUNCH');
    ships[1].position.z = -300;
    scene.updateMatrixWorld(true);
    clock.advance(0.1); fly(1); click(2);
    assert.equal(launched.length, 1);
});

test('the target computer holds a moving target steady, whatever the frame times, and shows it turning', () => {
    const scene = new THREE.Scene();
    const target = makeShip(scene, { designation: 'GOLD_TWO', size: 3, z: -100 });
    target.scale.setScalar(0.25);
    const camera = new THREE.PerspectiveCamera(60, 1, 1, 3000);
    const hud = new HUD(null, camera);
    hud.acquireNewTarget(target);
    const centre = () => target.localToWorld(new THREE.Vector3());
    const offAxis = () => new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).angleTo(centre().sub(camera.position));
    hud.beforeDraw(0);
    const distance = camera.position.distanceTo(centre());
    assert.ok(distance > 1 && distance < 5, `${distance} off`);   // the whole ship in view, past the near plane

    // flying fast, frames short and long
    [0.004, 0.016, 0.006, 0.03, 0.011, 0.004, 0.02].forEach((seconds, i) => {
        target.position.z -= 0.9 + i * 0.2;
        hud.beforeDraw(seconds);
        assert.ok(Math.abs(camera.position.distanceTo(centre()) - distance) < 1e-6);
        assert.ok(offAxis() < 1e-6);
    });

    // a hard turn: the camera trails it round, then settles behind it again
    target.rotation.y += Math.PI / 2;
    hud.beforeDraw(1 / 60);
    const behind = () => target.localToWorld(new THREE.Vector3(0, 0, 1)).sub(centre()).angleTo(camera.position.clone().sub(centre()));
    assert.ok(behind() > 0.5, 'shows the turn');
    for (let i = 0; i < 60; i++) hud.beforeDraw(1 / 60);
    assert.ok(behind() < 0.3);
    assert.ok(offAxis() < 1e-6);
});

test('T cycles through ships on the scope, and a lost target is replaced', t => {
    t.mock.method(console, 'log', () => {});
    const { controls, hud, ships } = cockpit({ others: [
        { designation: 'RED_ONE' }, { designation: 'RED_TWO' }, { designation: 'HIDDEN', arrived: false }] });
    const [, one, two] = ships;
    controls.onKeyDown(KEY.T);
    assert.equal(hud.getCurrentTarget(), two);
    controls.onKeyDown(KEY.T);
    assert.equal(hud.getCurrentTarget(), one);
    controls.onKeyDown(KEY.T);
    assert.equal(hud.getCurrentTarget(), two);   // round again, never to the player's own ship
    controls.onKeyDown(KEY.T);
    bus.post('SHIP_DESTROYED', { userId: 'RED_ONE', designation: 'RED_ONE' });
    assert.equal(hud.getCurrentTarget(), two);
    bus.post('SHIP_DEPARTED', { designation: 'RED_TWO' });
    assert.equal(hud.getCurrentTarget(), null);   // not the hidden ship, nor the player
});

test('Y cycles the other way from T, round at the end, and starts from the first ship', () => {
    const { controls, hud, ships } = cockpit({ others: [
        { designation: 'RED_ONE' }, { designation: 'RED_TWO' }, { designation: 'RED_THREE' }] });
    const [, one, two, three] = ships;
    controls.onKeyDown(KEY.Y);
    assert.equal(hud.getCurrentTarget(), one);
    controls.onKeyDown(KEY.Y);
    assert.equal(hud.getCurrentTarget(), two);
    controls.onKeyDown(KEY.T);
    assert.equal(hud.getCurrentTarget(), one);   // T goes back the way Y came
    controls.onKeyDown(KEY.T);
    assert.equal(hud.getCurrentTarget(), three);
    controls.onKeyDown(KEY.Y);
    assert.equal(hud.getCurrentTarget(), one);   // round again, never to the player's own ship
});

test('R targets the ship nearest the nose, a big hull by its size, and nothing outside the cone', () => {
    const changes = record('TARGET_CHANGED');
    const { controls, hud, ships } = cockpit({ others: [
        { designation: 'NEAR_OFF_AXIS', x: 30, z: -60 },          // nearer, but 27° off
        { designation: 'AHEAD', x: 5, z: -400 },                   // under 1° off
        { designation: 'BEHIND', z: 100 },
        { designation: 'HIDDEN', z: -200, arrived: false }] });
    const [, , ahead] = ships;
    controls.onKeyDown(KEY.R);
    assert.equal(hud.getCurrentTarget(), ahead);
    assert.equal(changes.at(-1).designation, 'AHEAD');
    // a Star Destroyer filling the view off to the side counts as ahead
    const isd = makeShip(ships[0].parent, { designation: 'ISD', x: 300, z: -500, size: 600 });
    ships.push(isd);
    controls.onKeyDown(KEY.R);
    assert.equal(hud.getCurrentTarget(), isd);
    // turned away from all of them: the target stays as it was
    ships.splice(ships.indexOf(isd), 1);
    controls.object.rotation.y = Math.PI / 2;   // nose to -X
    controls.object.parent.updateMatrixWorld(true);
    controls.onKeyDown(KEY.R);
    assert.equal(hud.getCurrentTarget(), isd);
    assert.equal(logLines().at(-1), 'NO TARGET AHEAD');
});

test('the player is warned of a warhead homing on them, and only them', () => {
    cockpit({ designation: 'WARNED' });
    element('mission-toast').textContent = '';
    bus.post('WARHEAD_INCOMING', { targetUserId: 'SOMEONE', type: 'TORPEDO' });
    assert.equal(element('mission-toast').textContent, '');
    bus.post('WARHEAD_INCOMING', { targetUserId: 'WARNED', type: 'TORPEDO' });
    assert.equal(element('mission-toast').textContent, 'WARNING: INCOMING PROTON TORPEDO');
});

test('flying close to the locked target identifies it, once', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { designation: 'ALPHA_ONE' });
    const target = makeShip(scene, { designation: 'TRANSPORT_A', faction: 'NEUTRAL', cargo: 'Rebels', z: -500 });
    const identified = record('TARGET_IDENTIFIED');
    const { update } = InspectionManager({ playerMesh: player, hud: { getCurrentTarget: () => target } });
    element('target-name').dataset.targetUserId = '';
    update();
    assert.equal(element('target-distance-readout').textContent, '--');
    element('target-name').dataset.targetUserId = 'TRANSPORT_A';
    update();
    assert.equal(element('target-distance-readout').textContent, 500);
    assert.equal(identified.length, 0);
    target.position.z = -150;
    update(); update();
    assert.deepEqual(identified, [{ userId: 'TRANSPORT_A', designation: 'TRANSPORT_A', faction: 'NEUTRAL', cargo: 'Rebels' }]);
});

test('docking needs the objectives met, the ship close and slow, and happens once', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { z: 300 });
    const isd = makeShip(scene, { name: 'ISD' });
    const flyControls = { speed: 0 };
    const complete = record('MISSION_COMPLETE');
    const { update, attemptDock } = DockingManager({ playerMesh: player, targetMesh: isd, flyControls, isdDesignation: 'VICTORIOUS' });
    const prompted = () => { update(); attemptDock(); return element('dock-prompt').style.visibility; };
    player.position.z = 100;
    assert.equal(prompted(), 'hidden');   // mission not done
    bus.post('MISSION_OBJECTIVES_MET');
    player.position.z = 300;
    prompted();                           // too far
    player.position.z = 100;
    flyControls.speed = 0.5;
    prompted();                           // too fast
    assert.equal(complete.length, 0);
    flyControls.speed = 0.1;
    update();
    assert.equal(element('dock-prompt').style.visibility, 'visible');
    attemptDock(); attemptDock();
    assert.equal(complete.length, 1);
});

test('after a failure the player docks to a failed mission, unless the Star Destroyer is what was lost', () => {
    const setup = () => {
        const scene = new THREE.Scene();
        return DockingManager({ playerMesh: makeShip(scene), targetMesh: makeShip(scene, { name: 'ISD' }), flyControls: { speed: 0 }, isdDesignation: 'VICTORIOUS' });
    };
    const returned = record('MISSION_FAILED_RETURNED');
    const docking = setup();
    bus.post('MISSION_FAILED', { designation: 'VICTORIOUS' });
    docking.attemptDock();
    assert.equal(returned.length, 0);
    bus.post('MISSION_FAILED', { designation: 'TYDERIAN' });
    docking.attemptDock();
    assert.equal(returned.length, 1);
});

test('a mission\'s controls let go of the canvas when the next mission starts (dispose)', () => {
    const { controls } = cockpit();
    const canvas = controls.domElement;
    ['mousedown', 'mouseup', 'mousemove', 'contextmenu'].forEach(type => assert.equal(canvas.listeners[type].length, 1, type));
    controls.dispose();
    ['mousedown', 'mouseup', 'mousemove', 'contextmenu'].forEach(type => assert.equal(canvas.listeners[type].length, 0, type));
});
