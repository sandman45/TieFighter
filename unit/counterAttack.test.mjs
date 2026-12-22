// Battle 1, Mission 3, Counter-Attack (the original's B1M3BM), and the pieces
// it added: trigger counts and spent warheads, cargo that must not escape, a
// second dock ship, the loading wait, rearming, arrivals near a moving craft,
// and guards that keep their patrol until a TIE comes near.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE, bus, controlClock, makeShip, record, silentAudio } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import DockingManager from '../webGL/js/controls/DockingManager.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import Warheads from '../webGL/js/sceneSubjects/weapons/Warheads.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import WingmanFSM from '../webGL/js/ai/WingmanFSM.js';
import MissionTriggers, { emptyState, isMet } from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionGoals from '../webGL/js/scenes/campaign/MissionGoals.js';
import { shipStats, sizeClass, hitDamage } from '../webGL/js/data/shipStats.js';
import { warheadLoadout } from '../webGL/js/data/warheadStats.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { stepSeconds } from '../webGL/js/data/handling.js';

const mission = campaign.missionCounterAttack;
const ships = [...mission.imperials, ...mission.rebels];
const config = designation => ships.find(ship => ship.designation === designation);

// a scene with hyperspace and a mission clock, run by hand at 60 steps a second
function space(t) {
    const scene = new THREE.Scene();
    const hyperspace = Hyperspace(scene, null);
    const clock = controlClock(t);
    let time = 0;
    const run = (seconds, update = () => {}) => {
        for (const end = time + seconds; time < end; time += 1 / 60) {
            clock.advance(1 / 60);
            update(time);
            hyperspace.update(time);
            scene.updateMatrixWorld(true);
        }
    };
    return { scene, hyperspace, run };
}

test('triggers: some of a list (the original\'s amounts), and a craft that has spent its warheads', () => {
    const state = emptyState();
    const half = { destroyed: ['A', 'B', 'C', 'D'], count: 2 };
    const any = { attacked: ['A', 'B'], count: 1 };
    assert.equal(isMet(half, state), false);
    state.destroyed.add('C');
    state.attacked.add('B');
    assert.deepEqual([isMet(half, state), isMet(any, state)], [false, true]);
    state.destroyed.add('A');
    assert.equal(isMet(half, state), true);
    // more than there are: all of them
    assert.equal(isMet({ destroyed: ['A'], count: 5 }, state), true);

    const triggers = MissionTriggers({ present: ['ALPHA_1'] });
    const empty = { outOfWarheads: ['ALPHA_1'] };
    assert.equal(triggers.met(empty), false);
    bus.post('WARHEADS_EMPTY', { designation: 'ALPHA_1' });
    assert.equal(triggers.met(empty), true);
});

test('launching the last warhead posts WARHEADS_EMPTY, and only the last', () => {
    const scene = new THREE.Scene();
    const bomber = makeShip(scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', warheadType: 'TORPEDO', warheads: 2 });
    const empty = record('WARHEADS_EMPTY');
    const system = Warheads(scene, null);
    system.launch(bomber, null, 0);
    assert.equal(empty.length, 0);
    system.launch(bomber, null, 0);
    assert.deepEqual(empty.map(post => post.designation), ['ALPHA_1']);
    assert.equal(system.launch(bomber, null, 0), null);
    assert.equal(empty.length, 1);
});

test('a cargo ferry that gets away fails the mission; another craft that jumps out is only off the list', () => {
    const failed = record('MISSION_FAILED');
    const met = record('MISSION_OBJECTIVES_MET');
    MissionObjectives({ config: { destroyDesignations: ['GALLON', 'XESRE'], noEscape: ['GALLON'] }, playerDesignation: 'ALPHA_1' });
    bus.post('SHIP_DEPARTED', { designation: 'XESRE' });
    assert.equal(failed.length, 0);
    bus.post('SHIP_DEPARTED', { designation: 'GALLON' });
    assert.deepEqual(failed.map(post => [post.designation, post.reason]), [['GALLON', 'Gallon escaped.']]);
    assert.equal(met.length, 0);
});

test('with Fogger lost, the player docks at the Hammer once it has come', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { z: 100 });
    const fogger = makeShip(scene, { name: 'FRIGATE', designation: 'FOGGER', z: 2000 });
    const hammer = makeShip(scene, { name: 'ISD', designation: 'HAMMER', arrived: false });
    let switched = 0;
    const complete = record('MISSION_COMPLETE');
    const docking = DockingManager({
        playerMesh: player, targetMesh: fogger, flyControls: { speed: 0 }, isdDesignation: 'FOGGER',
        fallback: { mesh: hammer, designation: 'HAMMER', onSwitch: () => switched++ },
    });
    bus.post('MISSION_OBJECTIVES_MET');
    docking.update();
    assert.equal(element('dock-prompt').style.visibility, 'hidden');   // Fogger is far off
    // the Hammer arriving while Fogger is still there changes nothing
    bus.post('SHIP_ARRIVED', { designation: 'HAMMER' });
    assert.equal(switched, 0);
    fogger.hull = 0;
    hammer.arrived = true;
    bus.post('SHIP_ARRIVED', { designation: 'HAMMER' });
    assert.equal(switched, 1);
    docking.update();
    assert.equal(element('dock-prompt').style.visibility, 'visible');
    docking.attemptDock();
    assert.equal(complete.length, 1);
});

test('losing Fogger after a failure leaves the Hammer to come: no second failure', () => {
    const failed = record('MISSION_FAILED');
    MissionObjectives({ config: mission.objectives, playerDesignation: 'ALPHA_1' });
    bus.post('SHIP_DEPARTED', { designation: 'ROMOLD' });
    bus.post('SHIP_DESTROYED', { designation: 'FOGGER', faction: 'IMPERIAL' });
    assert.deepEqual(failed.map(post => post.designation), ['ROMOLD']);
});

test('a ferry loads for its wait where it is, then flies its route and jumps out', t => {
    const world = space(t);
    const ferry = makeShip(world.scene, { name: 'CARGO_FERRY', designation: 'GALLON', size: 10 });
    const departed = record('SHIP_DEPARTED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: ferry, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, waitFirst: 6, route: [[0, 0, -200]], then: 'depart' },
    });
    // (6 s of the game's steps: at its pace, more than 6 here at 60 steps)
    const steps = 6 / stepSeconds() / 60;
    world.run(steps - 0.5, () => fsm.update());
    assert.equal(fsm.state, 'waitFirst');
    assert.equal(ferry.position.length(), 0);
    world.run(1, () => fsm.update());
    assert.equal(fsm.state, 'route');
    world.run(8, () => fsm.update());
    assert.equal(fsm.state, 'departed');
    assert.deepEqual(departed.map(post => post.designation), ['GALLON']);
});

test('Thor comes alongside, and rearms the bomber once it holds still there; not while it flies on', t => {
    const world = space(t);
    const bomber = makeShip(world.scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1',
        size: 3, z: -300, warheads: 0, maxWarheads: 12, warheadType: 'TORPEDO' });
    const thor = makeShip(world.scene, { name: 'TRANSPORT', designation: 'THOR', faction: 'IMPERIAL', size: 20 });
    const reloaded = record('WARHEADS_RELOADED');
    const hud = record('WARHEADS_CHANGED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: thor, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, rearm: { target: 'ALPHA_1', seconds: 5 }, route: [[0, 0, 500]], then: 'depart' },
    });
    // the bomber flies on: Thor keeps after it, but rearms nothing
    world.run(20, () => { bomber.position.x += 0.5; fsm.update(); });
    assert.equal(fsm.state, 'rearm');
    assert.equal(bomber.warheads, 0);
    // it stops: alongside, then 5 s still (of the game's steps)
    world.run(5 + 5 / stepSeconds() / 60, () => fsm.update());
    assert.equal(bomber.warheads, 12);
    assert.deepEqual(reloaded.map(post => [post.designation, post.by, post.count]), [['ALPHA_1', 'THOR', 12]]);
    assert.deepEqual(hud.at(-1), { count: 12, type: 'TORPEDO' });
    assert.equal(fsm.state, 'route');   // and away it goes
});

test('a ship can come out of hyperspace near a craft that moves about, on its own side of it', t => {
    const world = space(t);
    const bomber = makeShip(world.scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', x: 1000, z: -1000 });
    const thor = makeShip(world.scene, { name: 'TRANSPORT', designation: 'THOR', faction: 'IMPERIAL', x: -2000, z: 0 });
    const triggers = MissionTriggers({ present: ['ALPHA_1'] });
    const arrivals = MissionArrivals({
        ships: [bomber, thor], triggers, hyperspace: world.hyperspace, scene: world.scene,
        configs: [{ designation: 'THOR', speed: 0.3, arrival: { when: { at: 1 }, toward: 'ALPHA_1', near: { target: 'ALPHA_1', distance: 400 } } }],
    });
    world.run(5, time => { triggers.update(time); arrivals.update(time); });
    assert.equal(thor.arrived, true);
    const range = thor.position.distanceTo(bomber.position);
    assert.ok(range > 300 && range < 500, `${range} away`);
    assert.ok(thor.position.x < bomber.position.x, 'on the side it came from');
});

function guard(world, designation, at) {
    const base = config(designation);
    const ship = makeShip(world.scene, { name: base.name, designation, faction: base.faction, ...at });
    const modelConfiguration = { ...base, position: ship.position.clone() };
    const shots = [];
    const fsm = InterceptorFSM({
        scene: world.scene, modelGroup: ship, modelConfiguration, hyperspace: world.hyperspace, warheads: null, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) }, wingsUp() {}, wingsDown() {},
    });
    return { ship, fsm, shots };
}

test('the Mugaari Y-wings keep to their patrol until a TIE comes within reach, then go for it', t => {
    const world = space(t);
    const { x, z } = config('RED_2').position;
    const tie = makeShip(world.scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1', x: x - 1500, z });
    const red = guard(world, 'RED_2', { x, z });
    world.run(6, () => red.fsm.update());
    assert.equal(red.shots.length, 0);
    assert.ok(red.ship.position.distanceTo(tie.position) > 1300, 'still on patrol');
    tie.position.x = red.ship.position.x - 600;
    tie.position.z = red.ship.position.z;
    let closest = Infinity;
    world.run(20, () => { red.fsm.update(); closest = Math.min(closest, red.ship.position.distanceTo(tie.position)); });
    assert.ok(closest < 150, `came within ${closest}`);
});

test('each ship gets the pilot its orders need: the cargo craft and Thor fly plans, the Y-wings dogfight', () => {
    for (const designation of ['GALLON', 'PRINCE', 'XESRE', 'FOGGER', 'THOR', 'HAMMER']) assert.equal(pilotFor(config(designation)), 'craft', designation);
    for (const designation of ['BLUE_2', 'GOLD_1', 'RED_X_1', 'GAMMA_1']) assert.equal(pilotFor(config(designation)), 'interceptor', designation);
    assert.equal(pilotFor(config('BETA_1')), 'fighter');
    assert.equal(pilotFor(config('ALPHA_2')), 'wingman');
});

test('Counter-Attack is won by destroying every cargo craft; the original\'s bonus goals, and no secondary', () => {
    const met = record('MISSION_OBJECTIVES_MET');
    MissionObjectives({ config: mission.objectives, playerDesignation: 'ALPHA_1' });
    const goals = MissionGoals({ config: mission.objectives, playerUserId: 'ALPHA_1' });
    const cargo = ['GALLON', 'ROMOLD', 'KANN', 'WESS', 'PRINCE', 'DAWN', 'DESTION', 'XESRE', 'DUNNS'];
    assert.deepEqual(mission.objectives.destroyDesignations, cargo);
    cargo.slice(0, -1).forEach(designation => bus.post('SHIP_DESTROYED', { designation, faction: 'REBELLION' }));
    assert.equal(met.length, 0);
    bus.post('SHIP_DESTROYED', { designation: 'DUNNS', faction: 'REBELLION' });
    assert.equal(met.length, 1);
    bus.post('TARGET_IDENTIFIED', { designation: 'DAWN' });
    const judged = goals.judge();
    assert.equal(judged.secondary, null);
    assert.deepEqual(judged.goals.map(goal => goal.met), [true, false, false]);
});

test('Counter-Attack as the original has it: the flight groups, their loads, waits and triggers', () => {
    assert.equal(mission.player.name, 'TIE_BOMBER');
    const alpha = config('ALPHA_1');
    // "an extra heavy load of 12 proton torpedoes"
    assert.deepEqual(warheadLoadout(alpha.name, alpha.warhead, alpha.launchers), { type: 'TORPEDO', count: 12 });
    const count = prefix => ships.filter(ship => ship.designation.startsWith(`${prefix}_`)).length;
    assert.deepEqual(['ALPHA', 'BETA', 'THETA', 'GAMMA', 'DELTA', 'GOLD', 'RED_X', 'ETA'].map(count), [3, 2, 2, 2, 2, 3, 3, 1]);
    // the loading waits: the original's wait orders, units of 0x49C ticks (4.72 s)
    assert.deepEqual(['GALLON', 'ROMOLD', 'KANN', 'WESS'].map(d => config(d).waitFirst), [113, 57, 61, 80]);
    assert.deepEqual(['PRINCE', 'DAWN', 'DESTION', 'XESRE', 'DUNNS'].map(d => config(d).waitFirst), [57, 61, 66, 28, 9]);
    assert.deepEqual(mission.objectives.noEscape, ['GALLON', 'ROMOLD', 'KANN', 'WESS']);
    assert.ok(['GALLON', 'ROMOLD', 'KANN', 'WESS'].every(d => config(d).then === 'depart'));
    assert.equal(config('DAWN').cargo, 'Advisors');
    // B-wings after the Y-wings (craft type 1), X-wings after the B-wings (type 3)
    assert.deepEqual(config('GOLD_1').arrival.when, { destroyed: ['BLUE_2', 'BLUE_4', 'BLUE_6', 'RED_1', 'RED_2', 'RED_3'], delay: 10 });
    assert.deepEqual(config('RED_X_1').arrival.when, { destroyed: ['GOLD_1', 'GOLD_2', 'GOLD_3'], delay: 30 });
    assert.deepEqual(config('HAMMER').arrival.when, { destroyed: ['FOGGER'] });
    assert.deepEqual(config('THOR').arrival.when, { outOfWarheads: ['ALPHA_1'], delay: 5 });
    assert.equal(config('BLUE_2').warhead, 'TORPEDO');
    assert.equal(config('GOLD_1').warhead, 'MISSILE');
    // the frigate and the cargo ferry from the original's craft table
    assert.deepEqual([shipStats('FRIGATE').hull, shipStats('FRIGATE').shields], [1000, 800]);
    assert.deepEqual([shipStats('CARGO_FERRY').hull, shipStats('CARGO_FERRY').shields], [350, 300]);
    assert.deepEqual([sizeClass('FRIGATE'), sizeClass('CARGO_FERRY')], [3, 1]);
    assert.equal(hitDamage('TIE_BOMBER', 'FRIGATE'), 5);
    // Beta and Theta go for the Rebels' own craft (the original's "attack IFF
    // Rebel"), and are there from the start
    // the original's orders: their targets, then any Rebel craft, then hold
    assert.deepEqual(config('BETA_1').attackTarget, ['KANN', 'WESS', 'DAWN', 'GOLD_1', 'GOLD_2', 'GOLD_3', 'RED_X_1', 'RED_X_2', 'RED_X_3']);
    assert.ok(['BETA_1', 'THETA_2'].every(d => config(d).present));
});

test('Alpha starts with the cargo area dead ahead', () => {
    const alpha = config('ALPHA_1');
    // a craft flies along its own -Z: heading h points it along (-sin h, -cos h)
    const nose = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), alpha.heading);
    const site = new THREE.Vector3(config('ROMOLD').position.x - alpha.position.x, 0, config('ROMOLD').position.z - alpha.position.z).normalize();
    assert.ok(nose.angleTo(site) < 0.2, `${nose.angleTo(site)}`);
    assert.ok(['ALPHA_2', 'ALPHA_3'].every(d => config(d).heading === alpha.heading));
});

test('the bombers can catch the first ferry to leave, and one left alone gets away', () => {
    const toSite = Math.hypot(config('ROMOLD').position.x - mission.player.position.x, config('ROMOLD').position.z - mission.player.position.z);
    // (speeds are per step; the game takes 1 / stepSeconds() steps a second)
    const perSecond = speed => speed / stepSeconds();
    const bomberRun = toSite / perSecond(shipStats('TIE_BOMBER').speed);
    // Romold's run from the site to its hyperspace point, after its wait
    const romold = config('ROMOLD');
    let at = new THREE.Vector3(romold.position.x, romold.position.y, romold.position.z), flown = 0;
    for (const point of romold.route) { const next = new THREE.Vector3(...point); flown += at.distanceTo(next); at = next; }
    const escape = romold.waitFirst + flown / perSecond(shipStats('CARGO_FERRY').speed);    assert.ok(bomberRun < romold.waitFirst + 30, `the bombers are there in ${bomberRun.toFixed(0)} s`);
    assert.ok(escape > bomberRun + 60, `Romold jumps at ${escape.toFixed(0)} s`);
    assert.ok(escape < 400, `but does jump, at ${escape.toFixed(0)} s`);
});

test('Alpha\'s wingmen go for the cargo, ferries first, with torpedoes; a Y-wing only once the cargo is gone', t => {
    t.mock.method(console, 'log', () => {});
    const world = space(t);
    const { scene } = world;
    const wing = JSON.parse(JSON.stringify(config('ALPHA_2')));
    assert.deepEqual(wing.wingman.strike, [['GALLON', 'ROMOLD', 'KANN', 'WESS'], ['PRINCE', 'DAWN', 'DESTION'], ['XESRE', 'DUNNS']]);
    makeShip(scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1' });
    const bomber = makeShip(scene, { name: 'TIE_BOMBER', designation: 'ALPHA_2', faction: 'IMPERIAL', x: -22, z: 22,
        warheadType: 'TORPEDO', warheads: 16 });
    const ywing = makeShip(scene, { name: 'Y_WING', designation: 'RED_1', faction: 'REBELLION', x: 150 });
    const prince = makeShip(scene, { name: 'TRANSPORT', designation: 'PRINCE', faction: 'REBELLION', size: 12, z: -500 });
    const gallon = makeShip(scene, { name: 'CARGO_FERRY', designation: 'GALLON', faction: 'REBELLION', size: 12, z: -1200 });
    const torpedoes = Warheads(scene, null);
    const fsm = WingmanFSM({
        scene, modelGroup: bomber, modelConfiguration: wing, audio: silentAudio, warheads: torpedoes,
        collisionManager: CollisionManager([]), laser: { fire() {} },
    });
    world.run(1, () => fsm.update());
    assert.equal(bomber.userData.chasing, gallon, 'the ferry, past a nearer transport and Y-wing');
    world.run(40, () => { fsm.update(); torpedoes.update(performance.now() / 1000); });
    assert.ok(bomber.warheads < 16, 'torpedoes away');
    gallon.hull = 0;
    world.run(1, () => fsm.update());
    assert.equal(bomber.userData.chasing, prince);
    prince.hull = 0;
    world.run(1, () => fsm.update());
    assert.equal(bomber.userData.chasing, ywing);
});
