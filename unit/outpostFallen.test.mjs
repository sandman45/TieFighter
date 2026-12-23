// Battle 1, Mission 4, Outpost D-34 Has Fallen (the original's B1M4IM), and the
// pieces it added: a craft that starts disabled, capturing a platform (which
// has no hyperdrive to go home with), disabling with a transport's ion cannons
// before boarding, turrets on a fighter (the Escort Shuttle's rear one),
// dogfighters that hunt named craft, and warheads that can be shot down.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, controlClock, makeShip, record, silentAudio } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import Warheads from '../webGL/js/sceneSubjects/weapons/Warheads.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import { createTurrets, GUN_RANGE } from '../webGL/js/ai/turrets.js';
import { createPointDefence, defendsAgainstWarheads } from '../webGL/js/ai/pointDefence.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionGoals from '../webGL/js/scenes/campaign/MissionGoals.js';
import { shipStats, sizeClass, hasHyperdrive } from '../webGL/js/data/shipStats.js';
import { warheadLoadout } from '../webGL/js/data/warheadStats.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { stepSeconds } from '../webGL/js/data/handling.js';

const mission = campaign.missionOutpostFallen;
const ships = [...mission.imperials, ...mission.rebels];
const config = designation => ships.find(ship => ship.designation === designation);
const count = prefix => ships.filter(ship => ship.designation.startsWith(`${prefix}_`)).length;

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
// seconds of the game's own steps, in the 60-a-second steps run() takes
const gameSeconds = seconds => seconds / stepSeconds() / 60;

test('Outpost D-34 Has Fallen as the original has it: the flight groups, their loads, times and triggers', () => {
    assert.equal(mission.player.name, 'TIE_INTERCEPTOR');
    const alpha = config('ALPHA_1');
    // "equipped with 12 concussion missiles", the wingmen too
    assert.deepEqual(warheadLoadout(alpha.name, alpha.warhead, alpha.launchers), { type: 'MISSILE', count: 12 });
    assert.equal(config('ALPHA_2').warhead, 'MISSILE');
    assert.deepEqual(
        ['ALPHA', 'IOTA', 'BETA', 'DELTA', 'GAMMA', 'THETA', 'ETA', 'OMEGA', 'POST', 'CLAF', 'GINGER', 'RED_A', 'GOLD_A', 'RED_Y', 'BLUE_X', 'RED_X', 'GOLD_Y', 'B'].map(count),
        [3, 2, 8, 8, 6, 2, 3, 3, 2, 3, 3, 2, 2, 2, 2, 2, 2, 4]);
    // the outpost: the Rebels', dead in space; the troopers come at 330 s to take it
    assert.deepEqual([config('D_34').faction, config('D_34').disabled], ['REBELLION', true]);
    assert.deepEqual(config('SIGMA').arrival.when, { at: 330 });
    assert.deepEqual(config('SIGMA').board, { target: 'D_34' });
    // the container transport loads for 36 of the original's wait units (4.72 s), then goes home
    assert.equal(config('GOPHER').waitFirst, 170);
    assert.equal(config('GOPHER').then, 'depart');
    assert.equal(config('GOPHER').name, 'CONTAINER_TRANSPORT');
    // Omega comes 10 s after it is inspected, to disable it and board it
    assert.deepEqual(config('OMEGA_1').arrival.when, { inspected: ['GOPHER'], delay: 10 });
    assert.equal(config('OMEGA_1').turrets.ion, true);
    // the rebels' times; Gold's Y-wings once Red's or Blue's X-wings are gone
    assert.deepEqual(['RED_A_1', 'GOLD_A_1', 'RED_Y_1', 'BLUE_X_1', 'RED_X_1', 'GINGER_1', 'CLAF_1'].map(d => config(d).arrival.when.at), [30, 35, 60, 80, 100, 10, 50]);   // (ours: the torpedo groups apart; the original's 40, 45, 45)
    assert.deepEqual(config('GOLD_Y_1').arrival.when, { any: [{ destroyed: ['RED_X_1', 'RED_X_2'] }, { destroyed: ['BLUE_X_1', 'BLUE_X_2'] }], delay: 35 });
    assert.ok(['RED_Y_1', 'BLUE_X_2', 'RED_X_1', 'GOLD_Y_2'].every(d => config(d).warhead === 'TORPEDO' && config(d).attackTarget[0] === 'FOGGER'));
    assert.equal(config('RED_A_1').warhead, 'ADV_MISSILE');
    // the reinforcements on a timer instead of a call: Gamma, then Theta and Eta after it
    assert.deepEqual(config('GAMMA_1').arrival.when, { at: 120 });
    assert.deepEqual(config('THETA_1').arrival.when.destroyed, ['GAMMA_1', 'GAMMA_2', 'GAMMA_3', 'GAMMA_4', 'GAMMA_5', 'GAMMA_6']);
    // the escort shuttles' rear turret
    assert.equal(config('CLAF_1').turrets.arc, 'rear');
    // every gun at the original's range (ai_states c05, medium), the turbolasers apart
    assert.equal(GUN_RANGE, 115);
    for (const ship of Object.values(campaign).flatMap(m => [...(m.imperials || []), ...(m.rebels || [])])) {
        for (const battery of [].concat(ship.turrets || [])) assert.ok(battery.heavy || battery.range === undefined, ship.designation);
    }
    // the new craft, from the original's craft table
    assert.deepEqual([shipStats('ESCORT_SHUTTLE').hull, shipStats('ESCORT_SHUTTLE').shields], [350, 600]);
    assert.deepEqual([shipStats('CONTAINER_TRANSPORT').hull, shipStats('CONTAINER_TRANSPORT').shields], [350, 250]);
    assert.deepEqual([sizeClass('ESCORT_SHUTTLE'), sizeClass('CONTAINER_TRANSPORT')], [0, 1]);
    assert.deepEqual([hasHyperdrive('PLATFORM'), hasHyperdrive('NAV_BUOY'), hasHyperdrive('CONTAINER_TRANSPORT')], [false, false, true]);
});

test('each ship gets the pilot its orders need', () => {
    for (const designation of ['FOGGER', 'SIGMA', 'OMEGA_1', 'GINGER_2', 'GOPHER']) assert.equal(pilotFor(config(designation)), 'craft', designation);
    // the escort shuttles dogfight (their turret is their own); so do the TIEs and Gold's A-wings
    for (const designation of ['POST_1', 'CLAF_3', 'BETA_1', 'DELTA_5', 'IOTA_1', 'GOLD_A_1', 'RED_A_1']) assert.equal(pilotFor(config(designation)), 'interceptor', designation);
    // X-wings and Y-wings making torpedo runs on the Fogger, and Gamma's bombers on Ginger
    for (const designation of ['BLUE_X_1', 'RED_X_2', 'RED_Y_1', 'GOLD_Y_1', 'GAMMA_1']) assert.equal(pilotFor(config(designation)), 'fighter', designation);
    for (const designation of ['D_34', 'B_17']) assert.equal(pilotFor(config(designation)), null, designation);
    assert.equal(pilotFor(config('ALPHA_2')), 'wingman');
});

test('the mission is won once D-34 is captured; the Fogger, Sigma and D-34 must survive', () => {
    const met = record('MISSION_OBJECTIVES_MET');
    const failed = record('MISSION_FAILED');
    MissionObjectives({ config: mission.objectives, playerDesignation: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'POST_1', faction: 'REBELLION' });
    assert.equal(met.length, 0);
    // (taken back by the Rebels would not count)
    bus.post('SHIP_CAPTURED', { designation: 'D_34', faction: 'REBELLION' });
    assert.equal(met.length, 0);
    bus.post('SHIP_CAPTURED', { designation: 'D_34', faction: 'IMPERIAL', by: 'SIGMA' });
    assert.equal(met.length, 1);
    assert.equal(failed.length, 0);

    MissionObjectives({ config: mission.objectives, playerDesignation: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'SIGMA', faction: 'IMPERIAL' });
    assert.deepEqual(failed.map(post => post.designation), ['SIGMA']);
});

test('the secondary goal is to inspect Gopher; the bonus goals, Claf destroyed and Gopher captured', () => {
    const goals = MissionGoals({ config: mission.objectives, playerUserId: 'ALPHA_1' });
    bus.post('TARGET_IDENTIFIED', { designation: 'GOPHER' });
    ['CLAF_1', 'CLAF_2', 'CLAF_3'].forEach(designation => bus.post('SHIP_DESTROYED', { designation, faction: 'REBELLION' }));
    const judged = goals.judge();
    assert.equal(judged.secondary, true);
    assert.deepEqual(judged.goals.map(goal => goal.met), [true, true, false]);
});

test('Sigma boards the disabled outpost and captures it; with no hyperdrive, the outpost stays', t => {
    const world = space(t);
    const d34 = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'REBELLION', size: 40, disabled: true });
    const sigma = makeShip(world.scene, { name: 'TRANSPORT', designation: 'SIGMA', faction: 'IMPERIAL', size: 6, z: 300 });
    const captured = record('SHIP_CAPTURED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: sigma, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, board: { target: 'D_34', seconds: 4 }, route: [[0, 0, 300]], then: 'hold' },
    });
    world.run(15 + gameSeconds(4), () => fsm.update());
    assert.deepEqual(captured.map(post => [post.designation, post.faction, post.by]), [['D_34', 'IMPERIAL', 'SIGMA']]);
    assert.equal(d34.faction, 'IMPERIAL');
    assert.equal(d34.disabled, false);
    assert.notEqual(d34.goHome, true);
});

test('Omega closes on Gopher with its ion cannons until it is dead in space, then boards it; Gopher goes home ours', t => {
    const world = space(t);
    const gopher = makeShip(world.scene, { name: 'CONTAINER_TRANSPORT', designation: 'GOPHER', faction: 'REBELLION', size: 12, hull: 350 });
    const omega = makeShip(world.scene, { name: 'TRANSPORT', designation: 'OMEGA_1', faction: 'IMPERIAL', size: 6, z: 800 });
    const shots = [];
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: omega, hyperspace: world.hyperspace,
        laser: { boltSpeed: 2, fireFrom: (ship, from, direction, type) => shots.push(type) },
        modelConfiguration: {
            speed: 1, turnRate: 0.05, board: { target: 'GOPHER', standoff: 90, seconds: 3 },
            turrets: { targets: ['GOPHER'], ion: true, interval: 0.4 }, route: [[0, 0, 900]], then: 'depart',
        },
    });
    // (it eases in to its waiting place, a little inside the standoff)
    world.run(16, () => fsm.update());
    assert.ok(omega.position.z < 790, 'it closes in');
    assert.ok(omega.position.distanceTo(gopher.position) > 60, 'to its standoff, no nearer');
    assert.ok(shots.length > 0 && shots.every(type => type === 'ION'), `ion fire: ${shots}`);
    // its systems knocked out (the ion hits: WeaponsCollisionManager)
    gopher.disabled = true;
    const before = shots.length;
    const captured = record('SHIP_CAPTURED');
    world.run(10 + gameSeconds(3), () => fsm.update());
    assert.equal(shots.length, before, 'a disabled craft is left alone');
    assert.deepEqual(captured.map(post => [post.designation, post.by]), [['GOPHER', 'OMEGA_1']]);
    assert.equal(gopher.goHome, true);
});

test('a rear turret fires only at what is behind; an ion battery leaves a disabled craft alone', () => {
    const scene = new THREE.Scene();
    const shuttle = makeShip(scene, { name: 'ESCORT_SHUTTLE', designation: 'CLAF_1', faction: 'REBELLION' });
    const ahead = makeShip(scene, { name: 'TIE_INTERCEPTOR', designation: 'BETA_1', faction: 'IMPERIAL', z: -100 });
    const shots = [];
    const laser = { boltSpeed: 2, fireFrom: (ship, from, direction) => shots.push(direction.clone().normalize()) };
    const turret = createTurrets({ scene, modelGroup: shuttle, config: { turrets: { arc: 'rear', range: 450, interval: 0.1 } }, laser });
    for (let i = 0; i < 30; i++) turret.fire();
    assert.equal(shots.length, 0, 'nothing behind');
    ahead.position.z = 100;
    scene.updateMatrixWorld(true);
    for (let i = 0; i < 30; i++) turret.fire();
    assert.ok(shots.length > 0 && shots.every(direction => direction.z > 0.9), 'at the one behind');

    const ion = [];
    const omega = makeShip(scene, { name: 'TRANSPORT', designation: 'OMEGA_1', faction: 'IMPERIAL', x: 200 });
    const gopher = makeShip(scene, { name: 'CONTAINER_TRANSPORT', designation: 'GOPHER', faction: 'REBELLION', x: 400, size: 10 });
    const battery = createTurrets({ scene, modelGroup: omega, config: { turrets: { targets: ['GOPHER'], ion: true, range: 350, interval: 0.1 } },
        laser: { boltSpeed: 2, fireFrom: (ship, from, direction, type) => ion.push(type) } });
    for (let i = 0; i < 30; i++) battery.fire();
    assert.ok(ion.length > 0 && ion.every(type => type === 'ION'));
    gopher.disabled = true;
    const fired = ion.length;
    for (let i = 0; i < 30; i++) battery.fire();
    assert.equal(ion.length, fired);
});

test('Beta hunts the shuttles and transports first, over a nearer fighter', t => {
    const world = space(t);
    const beta = makeShip(world.scene, { name: 'TIE_INTERCEPTOR', designation: 'BETA_1', faction: 'IMPERIAL' });
    makeShip(world.scene, { name: 'X_WING', designation: 'BLUE_X_1', faction: 'REBELLION', z: -100 });
    const ginger = makeShip(world.scene, { name: 'TRANSPORT', designation: 'GINGER_1', faction: 'REBELLION', z: -900, size: 10 });
    const fsm = InterceptorFSM({
        scene: world.scene, modelGroup: beta, hyperspace: world.hyperspace, warheads: null, audio: silentAudio,
        modelConfiguration: { ...config('BETA_1'), arrival: undefined, position: beta.position.clone() },
        collisionManager: CollisionManager([]), laser: { fire() {} }, wingsUp() {}, wingsDown() {},
    });
    world.run(1, () => fsm.update());
    assert.equal(beta.userData.chasing, ginger);
});

// warheads and lasers for WeaponsCollisionManager: a flash to see, a bolt to spend
function battlefield() {
    const scene = new THREE.Scene();
    const system = Warheads(scene, null);
    const flashes = [];
    const explosion = { name: 'EXPLOSION', trigger: at => flashes.push(at.clone()) };
    let bolts = [];
    const lasers = {
        boltSpeed: 2.2,
        liveBolts: () => bolts,
        spend: bolt => { bolts = bolts.filter(other => other !== bolt); },
        checkCollision: () => ({ collision: false }),
        shoot: (at, direction, { shooterId = 'ALPHA_1', side = 'IMPERIAL' } = {}) =>
            bolts.push({ mesh: { position: at.clone() }, direction: direction.clone().normalize(), shooterId, side }),
        get count() { return bolts.length; },
    };
    const weapons = WeaponsCollisionManager([lasers, system], 'ALPHA_1', scene, { multiPlayer: { active: false } });
    return { scene, system, lasers, flashes, step: () => weapons.checkCollision([explosion]) };
}

test('a laser bolt through a torpedo shoots it down; one of its own side does not', () => {
    const { scene, system, lasers, flashes, step } = battlefield();
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'BLUE_X_1', faction: 'REBELLION', warheadType: 'TORPEDO', warheads: 2 });
    const downed = record('WARHEAD_SHOT_DOWN');
    const torpedo = system.launch(xwing, null, 0);
    system.update(0);
    system.update(1 / 60);
    const at = torpedo.mesh.position.clone();
    lasers.shoot(at.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(1, 0, 0), { shooterId: 'BLUE_X_2', side: 'REBELLION' });
    step();
    assert.equal(system.active.length, 1, 'not by its own side');
    lasers.shoot(at.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(1, 0, 0));
    step();
    assert.equal(system.active.length, 0);
    assert.equal(torpedo.mesh.hull, 0);
    assert.equal(flashes.length, 1);
    assert.equal(lasers.count, 1, 'the bolt that got it is spent');
    assert.deepEqual(downed.map(post => post.shooterId), ['ALPHA_1']);
});

test('a missile launched at a torpedo meets it, and both are gone; the warheads are never taken for ships', () => {
    const { scene, system, flashes, step } = battlefield();
    const ywing = makeShip(scene, { name: 'Y_WING', designation: 'RED_Y_1', faction: 'REBELLION', warheadType: 'TORPEDO', warheads: 2 });
    const tie = makeShip(scene, { name: 'TIE_INTERCEPTOR', designation: 'ALPHA_1', faction: 'IMPERIAL', warheadType: 'MISSILE', warheads: 12, z: -400 });
    tie.rotation.y = Math.PI;   // facing the Y-wing
    scene.updateMatrixWorld(true);
    const gone = record('WARHEAD_GONE');
    const torpedo = system.launch(ywing, null, 0);
    // (scans of the scene's ships see no warheads)
    assert.equal(scene.children.some(child => child.isWarhead), false);
    const missile = system.launch(tie, torpedo.mesh, 5);
    for (let i = 1; i < 300 && system.active.length; i++) { system.update(i / 60); step(); }
    assert.equal(system.active.length, 0);
    assert.deepEqual(gone.map(post => post.mesh).sort(), [torpedo.mesh, missile.mesh].sort());
    assert.equal(flashes.length, 1);
});

test('point defence: a computer-flown craft with missiles fires one at a warhead homing on it, once', () => {
    const scene = new THREE.Scene();
    const system = Warheads(scene, null);
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'RED_X_1', faction: 'REBELLION', warheadType: 'TORPEDO', warheads: 2, z: -300 });
    const tie = makeShip(scene, { name: 'TIE_INTERCEPTOR', designation: 'ALPHA_2', faction: 'IMPERIAL', warheadType: 'MISSILE', warheads: 12 });
    const bomber = makeShip(scene, { name: 'TIE_BOMBER', designation: 'GAMMA_1', faction: 'IMPERIAL', warheadType: 'TORPEDO', warheads: 4, x: 100 });
    const defence = createPointDefence({ modelGroup: tie, warheads: system });
    const torpedoes = createPointDefence({ modelGroup: bomber, warheads: system });
    xwing.rotation.y = Math.PI;
    scene.updateMatrixWorld(true);
    system.launch(xwing, tie, 5);
    system.launch(xwing, bomber, 5);
    for (let i = 0; i < 120; i++) { defence.update(); torpedoes.update(); }
    assert.equal(tie.warheads, 11, 'one missile, not one a step');
    assert.equal(bomber.warheads, 4, 'torpedoes are not used so');
    assert.equal(system.active.filter(w => w.target && w.target.isWarhead).length, 1);
});

test('as in the original, fighters never shoot warheads down: only craft on a flight plan', () => {
    const defends = config => defendsAgainstWarheads(pilotFor(config), config.name);
    assert.equal(defends({ name: 'A_WING', faction: 'REBELLION', dogfight: true, warhead: 'ADV_MISSILE' }), false);
    assert.equal(defends({ name: 'GUN_BOAT', faction: 'IMPERIAL', disableTarget: 'X', warhead: 'MISSILE' }), false);
    assert.equal(defends({ name: 'Y_WING', faction: 'REBELLION', attackTarget: ['FOGGER'] }), false);
    // B-wings: dogfighting (Counter-Attack's Gold, the Lulsla's screen), on an attack run, or even on a route
    assert.equal(defends({ name: 'B_WING', faction: 'REBELLION', dogfight: true, warhead: 'MISSILE' }), false);
    assert.equal(defends({ name: 'B_WING', faction: 'REBELLION', attackTarget: ['FOGGER'], warhead: 'MISSILE' }), false);
    assert.equal(defends({ name: 'B_WING', faction: 'REBELLION', route: [[0, 0, 0]], warhead: 'MISSILE' }), false);
    assert.equal(defends({ name: 'TRANSPORT', faction: 'REBELLION', route: [[0, 0, 0]] }), true);
});

test('the battle menu row opens the mission', () => {
    const row = battles.find(battle => battle.id === 'B1').missions.find(m => m.title === 'Outpost D-34 Has Fallen');
    assert.equal(row.key, 'missionOutpostFallen');
    assert.ok(!row.comingSoon);
    assert.equal(mission.active, true);
});

test('a flight boarding one craft waits spread round it, and berths apart: no two on top of each other', t => {
    const world = space(t);
    const gopher = makeShip(world.scene, { name: 'CONTAINER_TRANSPORT', designation: 'GOPHER', faction: 'REBELLION', size: 12, hull: 350 });
    const omegas = [0, 1, 2].map(i => makeShip(world.scene, { name: 'TRANSPORT', designation: `OMEGA_${i + 1}`, faction: 'IMPERIAL', size: 6, x: (i - 1) * 30, z: 400 }));
    const fsms = omegas.map(omega => CraftFSM({
        scene: world.scene, modelGroup: omega, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, board: { target: 'GOPHER', standoff: 90, seconds: 60 }, route: [[0, 0, 900]], then: 'hold' },
    }));
    const apart = () => Math.min(...omegas.flatMap((a, i) => omegas.slice(i + 1).map(b => a.position.distanceTo(b.position))));
    world.run(14, () => fsms.forEach(fsm => fsm.update()));
    assert.ok(apart() > 40, `waiting apart: ${apart().toFixed(1)}`);
    gopher.disabled = true;
    world.run(14, () => fsms.forEach(fsm => fsm.update()));
    assert.ok(omegas.every(o => o.position.distanceTo(gopher.position) < 40), 'alongside');
    assert.ok(apart() > 6, `berthed apart: ${apart().toFixed(1)}`);
});

test('TIEs have no hyperdrive: they launch from under their mothership, where a hyperdrive craft jumps in', t => {
    controlClock(t);
    const scene = new THREE.Scene();
    const hyperspace = Hyperspace(scene, null);
    const fogger = makeShip(scene, { name: 'FRIGATE', designation: 'FOGGER', faction: 'IMPERIAL', size: 60, x: 500 });
    const tie = makeShip(scene, { name: 'TIE_INTERCEPTOR', designation: 'BETA_1', faction: 'IMPERIAL', x: -2000, z: 2000 });
    const tie2 = makeShip(scene, { name: 'TIE_INTERCEPTOR', designation: 'BETA_2', faction: 'IMPERIAL', x: -2000, z: 2000 });
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'RED_1', faction: 'REBELLION', x: -2000, z: 2000 });
    const when = { at: 0 };
    const arrived = record('SHIP_ARRIVED');
    const arrivals = MissionArrivals({
        ships: [tie, tie2, xwing], scene, hyperspace,
        configs: [{ designation: 'BETA_1', arrival: { when } }, { designation: 'BETA_2', arrival: { when } }, { designation: 'RED_1', arrival: { when } }],
        triggers: { met: () => true },
    });
    arrivals.update();
    scene.updateMatrixWorld(true);
    for (const ship of [tie, tie2]) {
        assert.equal(ship.arrived, true, 'out at once, no jump');
        assert.equal(ship.launchedFrom, 'FOGGER');
        assert.ok(ship.position.distanceTo(fogger.position) < 120, `by the frigate: ${ship.position.toArray()}`);
    }
    assert.ok(tie.position.distanceTo(tie2.position) > 10, 'side by side, not in one place');
    assert.equal(xwing.launchedFrom, undefined, 'the X-wing jumps in');
    assert.deepEqual(arrived.map(post => post.designation), ['BETA_1', 'BETA_2']);
});

test("the player's side fires its bursts twice as often as the Rebels (ours)", async () => {
    const { burstPauseFor } = await import('../webGL/js/controls/NpcControls.js');
    assert.deepEqual(burstPauseFor({ faction: 'IMPERIAL' }), [1000, 1000]);
    assert.deepEqual(burstPauseFor({ faction: 'REBELLION' }), [2000, 2000]);
});
