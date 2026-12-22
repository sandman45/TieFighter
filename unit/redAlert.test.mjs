// Battle 1, Mission 2 (Red Alert) and what it brought: ships that arrive on
// the original's triggers, radio messages, ion cannons that disable, boarding
// and capture, craft that fly a plan, and fighters that fight by side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element, logLines } from './support/page.mjs';
import { THREE, bus, controlClock, makeShip, record, silentAudio } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import FighterFSM from '../webGL/js/ai/FighterFSM.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import MissionTriggers, { emptyState, isMet } from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionMessages, { GAP } from '../webGL/js/scenes/campaign/MissionMessages.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionGoals from '../webGL/js/scenes/campaign/MissionGoals.js';
import { systemThreshold, shipStats, hitDamage } from '../webGL/js/data/shipStats.js';
import { warheadLoadout } from '../webGL/js/data/warheadStats.js';
import { initHUD } from '../webGL/js/HUD/hud.js';
import LaserCannons from '../webGL/js/sceneSubjects/weapons/LaserCannons.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { noseOf } from '../webGL/js/controls/flight.js';

const mission = campaign.missionRedAlert;
const config = designation => [...mission.imperials, ...mission.rebels].find(ship => ship.designation === designation);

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

test('triggers: the clock, all of a flight group, a delay from when it was met, any and all', () => {
    const state = emptyState();
    assert.equal(isMet({ at: 5 }, state), false);
    state.time = 5;
    assert.equal(isMet({ at: 5 }, state), true);

    const laire = { destroyed: ['PETDUR_1', 'PETDUR_2'], delay: 30 };
    state.destroyed.add('PETDUR_1');
    assert.equal(isMet(laire, state), false);
    state.time = 100;
    state.destroyed.add('PETDUR_2');
    assert.equal(isMet(laire, state), false);   // 30 s from now, not from the start
    state.time = 129;
    assert.equal(isMet(laire, state), false);
    state.time = 130;
    assert.equal(isMet(laire, state), true);

    const hammer = { any: [{ destroyed: ['RED_1'] }, { destroyed: ['D_34'] }] };
    assert.equal(isMet(hammer, state), false);
    state.destroyed.add('D_34');
    assert.equal(isMet(hammer, state), true);
    assert.equal(isMet({ all: [{ at: 0 }, { inspected: ['SCUTZ'] }] }, state), false);
});

test("the Hammer's bombers come in the original's waves (Eta 5, Iota 2) with missiles, each once the last is gone, none once the corvettes are", () => {
    const wave = (prefix, n) => [1, 2, 3].map(i => config(`${prefix}_${(n - 1) * 3 + i}`));
    const eta = [1, 2, 3, 4, 5].map(n => wave('ETA_B', n));
    assert.ok(eta.flat().every(ship => ship && ship.name === 'TIE_BOMBER' && ship.warhead === 'MISSILE'));
    assert.equal(config('ETA_B_16'), undefined);
    assert.ok(config('IOTA_6') && !config('IOTA_7'));
    assert.deepEqual(warheadLoadout('TIE_BOMBER', 'MISSILE'), { type: 'MISSILE', count: 8 });

    const state = emptyState();
    const second = eta[1][0].arrival.when;
    assert.equal(isMet(second, state), false);
    ['ETA_B_1', 'ETA_B_2', 'ETA_B_3'].forEach(gone => state.destroyed.add(gone));
    assert.equal(isMet(second, state), true);
    // the corvettes gone first: no third wave
    ['UBOTE_1', 'UBOTE_2', 'UBOTE_3'].forEach(gone => state.destroyed.add(gone));
    ['ETA_B_4', 'ETA_B_5', 'ETA_B_6'].forEach(gone => state.destroyed.add(gone));
    assert.equal(isMet(eta[2][0].arrival.when, state), false);
});

test('a radio call warns that the Hammer waits for Red Group', () => {
    const call = mission.messages.find(message => /Red Group/.test(message.text));
    assert.deepEqual(call.when, { arrived: ['RED_1', 'RED_2'] });
    assert.deepEqual(config('HAMMER').arrival.when.any[0], { destroyed: ['RED_1', 'RED_2'] });
});

test('triggers follow the mission: arrivals, losses and departures, inspections, hits, disabling, capture', () => {
    const triggers = MissionTriggers({ present: ['D_34'] });
    triggers.update(50);
    triggers.update(52);
    assert.equal(triggers.state.time, 2);   // from the first step
    bus.post('SHIP_DEPARTED', { designation: 'GOLD_1' });   // fled: gone, as good as destroyed
    bus.post('SHIP_ARRIVED', { designation: 'HAMMER' });
    bus.post('TARGET_IDENTIFIED', { designation: 'SCUTZ' });
    bus.post('TARGET_DAMAGED', { designation: 'HAMMER' });   // shields charging, not a hit
    assert.equal(triggers.met({ attacked: ['HAMMER'] }), false);
    bus.post('SHOT_HIT', { designation: 'HAMMER' });
    bus.post('SHIP_DISABLED', { designation: 'SCUTZ' });
    bus.post('SHIP_CAPTURED', { designation: 'SCUTZ' });
    for (const trigger of [{ arrived: ['D_34', 'HAMMER'] }, { destroyed: ['GOLD_1'] }, { inspected: ['SCUTZ'] },
        { attacked: ['HAMMER'] }, { disabled: ['SCUTZ'] }, { captured: ['SCUTZ'] }]) {
        assert.equal(triggers.met(trigger), true, JSON.stringify(trigger));
    }
});

test('ships wait out of the battle until their trigger, then come out of hyperspace together, a moment apart', t => {
    const world = space(t);
    const station = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 40 });
    const gold = [1, 2].map(i => makeShip(world.scene, { name: 'Y_WING', designation: `GOLD_${i}`, x: 900, z: -800 + i * 20 }));
    const configs = gold.map(ship => ({ designation: ship.designation, speed: 0.4, arrival: { when: { at: 15 }, toward: 'D_34' } }));
    const arrived = record('SHIP_ARRIVED');
    const triggers = MissionTriggers({ present: ['D_34'] });
    const arrivals = MissionArrivals({ ships: [station, ...gold], configs, triggers, hyperspace: world.hyperspace, scene: world.scene });
    assert.deepEqual(gold.map(ship => [ship.visible, ship.arrived]), [[false, false], [false, false]]);
    world.run(14.5, time => { triggers.update(time); arrivals.update(time); });
    assert.equal(gold[0].visible, false);
    assert.deepEqual(arrivals.waiting(), ['GOLD_1', 'GOLD_2']);
    world.run(1, time => { triggers.update(time); arrivals.update(time); });
    assert.deepEqual(arrivals.waiting(), []);
    assert.equal(gold[0].jumping, true);
    world.run(3, time => { triggers.update(time); arrivals.update(time); });
    assert.deepEqual(gold.map(ship => ship.arrived), [true, true]);
    assert.deepEqual(arrived.map(post => post.designation), ['GOLD_1', 'GOLD_2']);
    // facing the station they came for
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(gold[0].quaternion);
    assert.ok(nose.dot(station.position.clone().sub(gold[0].position).normalize()) > 0.99);
});

test('radio messages come once each, when their trigger is met, one after another', () => {
    initHUD({ shields: 0, hull: 100 });
    const triggers = MissionTriggers();
    const radio = MissionMessages({ triggers, messages: [
        { text: 'Sector alert!', when: { at: 0 } },
        { text: 'Beta and Gamma, engage', when: { arrived: ['PETDUR_1'] } },
        { text: 'Alpha, join the attack', when: { arrived: ['PETDUR_1'] } },
    ] });
    const step = time => { triggers.update(time); radio.update(time); };
    step(0);
    assert.equal(element('mission-toast').textContent, 'Sector alert!');
    step(10);
    bus.post('SHIP_ARRIVED', { designation: 'PETDUR_1' });
    step(11);
    assert.equal(element('mission-toast').textContent, 'Beta and Gamma, engage');
    step(11 + GAP - 0.5);
    assert.equal(element('mission-toast').textContent, 'Beta and Gamma, engage');
    step(11 + GAP);
    assert.equal(element('mission-toast').textContent, 'Alpha, join the attack');
    step(30);
    assert.equal(logLines().filter(line => line.includes('Sector alert!')).length, 1);
});

test('ion bolts drain shields, then disable the craft at its system threshold, and never harm the hull', () => {
    const scene = new THREE.Scene();
    const shuttle = makeShip(scene, { name: 'SHUTTLE', designation: 'SCUTZ', hull: 250, shields: 30, systemThreshold: systemThreshold('SHUTTLE') });
    assert.equal(shuttle.systemThreshold, 200);   // the original's 2000
    const disabled = record('SHIP_DISABLED');
    // one ion bolt a step, spent on its hit
    let loaded = false;
    const weapon = { checkCollision: () => {
        if (!loaded) return { collision: false };
        loaded = false;
        return { collision: true, name: 'Laser-hit', hitPoint: new THREE.Vector3(), shooterName: 'GUN_BOAT', shooterId: 'MU_1', ion: true };
    } };
    const effects = { name: 'EXPLOSION', trigger() {} };
    const collisions = WeaponsCollisionManager([weapon], 'PLAYER', scene, { multiPlayer: { active: false } });
    const manager = { checkCollision: subjects => { loaded = true; collisions.checkCollision(subjects); } };
    manager.checkCollision([effects, { mesh: shuttle }]);
    assert.deepEqual([shuttle.shields, shuttle.hull, shuttle.ionDamage], [10, 250, 0]);
    for (let i = 0; i < 20 && !shuttle.disabled; i++) manager.checkCollision([effects, { mesh: shuttle }]);
    assert.equal(shuttle.disabled, true);
    assert.equal(shuttle.hull, 250);
    assert.ok(shuttle.ionDamage >= 200);
    manager.checkCollision([effects, { mesh: shuttle }]);
    assert.deepEqual(disabled.map(post => post.designation), ['SCUTZ']);   // once
});

test('each ship gets the computer pilot its orders need: gunboats sent to disable a craft fight like interceptors', () => {
    const pilots = Object.fromEntries(['ALPHA_1', 'ALPHA_2', 'BETA_1', 'MU_1', 'EPSILON_1', 'HAMMER', 'D_34', 'GOLD_1', 'DERK_1', 'SCUTZ', 'UBOTE_1', 'ETA_B_1']
        .map(designation => [designation, pilotFor(config(designation))]));
    assert.deepEqual(pilots, {
        ALPHA_1: null, ALPHA_2: 'wingman', BETA_1: 'interceptor', MU_1: 'interceptor', EPSILON_1: 'craft', HAMMER: 'craft',
        D_34: 'craft', GOLD_1: 'fighter', DERK_1: 'interceptor', SCUTZ: 'craft', UBOTE_1: 'craft', ETA_B_1: 'fighter',
    });
    // Mission One as it was: X-wings intercept, Y-wings make their runs, the shuttle flies its own
    const one = [...campaign.missionOne.imperials, ...campaign.missionOne.rebels];
    const byName = name => [...new Set(one.filter(ship => ship.name === name).map(pilotFor))];
    assert.deepEqual([byName('X_WING'), byName('Y_WING'), byName('SHUTTLE')], [['interceptor'], ['fighter'], ['shuttle']]);
});

test('Mu\'s gunboats disable Scutz on its way in, long before it can get away', t => {
    t.mock.timers.enable({ apis: ['setInterval'] });   // burst fire's timer, on the steps
    t.mock.method(console, 'log', () => {});
    const world = space(t);
    // (copies: burst fire keeps its state on the config)
    const scutzConfig = structuredClone(config('SCUTZ'));
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', size: 6, ...scutzConfig.position,
        shields: scutzConfig.shields, maxShields: scutzConfig.shields, hull: scutzConfig.hull, systemThreshold: systemThreshold('SHUTTLE') });
    const laser = LaserCannons(world.scene, { speed: 2.2 }, { checkCollision: () => false }, silentAudio);
    const craft = CraftFSM({ scene: world.scene, modelGroup: scutz, modelConfiguration: { ...scutzConfig, arrival: undefined }, hyperspace: world.hyperspace, laser });
    const collisions = WeaponsCollisionManager([laser], 'ALPHA_1', world.scene, { multiPlayer: { active: false } });
    const effects = { name: 'EXPLOSION', trigger() {} };
    const step = (fsms = []) => {
        t.mock.timers.tick(1000 / 60);
        collisions.checkCollision([effects, { mesh: scutz }]);
        craft.update(); fsms.forEach(fsm => fsm.update()); laser.update();
    };
    world.run(25, () => step());   // found some way in: Mu arrives 5 s after
    const gunboats = ['MU_1', 'MU_2', 'MU_3'].map(designation => {
        const { arrival, ...gunboat } = structuredClone(config(designation));
        const ship = makeShip(world.scene, { name: 'GUN_BOAT', designation, faction: 'IMPERIAL', size: 4, ...gunboat.position, hull: 300 });
        ship.lookAt(scutz.position);
        ship.rotateY(Math.PI);
        return InterceptorFSM({ scene: world.scene, modelGroup: ship, modelConfiguration: gunboat, hyperspace: world.hyperspace, laser,
            warheads: null, audio: silentAudio, collisionManager: CollisionManager([]), wingsUp() {}, wingsDown() {} });
    });
    const disabled = record('SHIP_DISABLED');
    world.run(50, () => { if (!disabled.length) step(gunboats); });
    assert.deepEqual(disabled.map(post => post.designation), ['SCUTZ'], `ion ${scutz.ionDamage}, shields ${scutz.shields}`);
    assert.equal(craft.state, 'route');   // still on its way in
    assert.equal(scutz.hull, scutzConfig.hull);
});

test('a craft flies its route, waits, and leaves by hyperspace', t => {
    const world = space(t);
    const shuttle = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', z: -300 });
    const departed = record('SHIP_DEPARTED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: shuttle, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, route: [[0, 0, 0], [200, 0, 0]], wait: 3, then: 'depart' },
    });
    world.run(5, () => fsm.update());
    assert.equal(fsm.state, 'route');
    world.run(4.5, () => fsm.update());   // 500 along the route at 60 a second
    assert.equal(fsm.state, 'afterRoute');
    assert.ok(shuttle.position.distanceTo(new THREE.Vector3(200, 0, 0)) < 40, `at ${shuttle.position.toArray()}`);
    world.run(1.5, () => fsm.update());
    assert.equal(fsm.state, 'afterRoute');   // still waiting
    world.run(4, () => fsm.update());
    assert.equal(fsm.state, 'departed');
    assert.deepEqual(departed.map(post => post.designation), ['SCUTZ']);
});

test('ion fire through the shields cripples a craft: its engines lose power and its hyperdrive is gone', t => {
    const world = space(t);
    const fly = ionDamage => {
        const shuttle = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', z: -300, systemThreshold: 200, ionDamage });
        const fsm = CraftFSM({
            scene: world.scene, modelGroup: shuttle, hyperspace: world.hyperspace, laser: {},
            modelConfiguration: { speed: 1, turnRate: 0.05, route: [[0, 0, -300 - 600]], wait: 1, then: 'depart' },
        });
        world.run(22, () => fsm.update());
        return fsm;
    };
    const whole = fly(0), hit = fly(100);
    assert.equal(whole.state, 'departed');
    assert.equal(hit.state, 'hold');   // no hyperdrive: it waits where it is
    const early = ionDamage => {
        const shuttle = makeShip(world.scene, { name: 'SHUTTLE', designation: 'S2', z: 0, systemThreshold: 200, ionDamage });
        const fsm = CraftFSM({ scene: world.scene, modelGroup: shuttle, hyperspace: world.hyperspace, laser: {},
            modelConfiguration: { speed: 1, turnRate: 0.05, route: [[0, 0, -5000]] } });
        world.run(1, () => fsm.update());
        return -shuttle.position.z;
    };
    assert.ok(Math.abs(early(100) / early(0) - 0.5) < 0.05, 'half its systems gone: half speed');
    assert.ok(Math.abs(early(190) / early(0) - 0.2) < 0.05, 'never below a fifth until disabled');
});

test('a transport boards a disabled shuttle and captures it, then goes on its way', t => {
    const world = space(t);
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', size: 6, z: -200 });
    const epsilon = makeShip(world.scene, { name: 'TRANSPORT', designation: 'EPSILON_1', faction: 'IMPERIAL', size: 20 });
    const captured = record('SHIP_CAPTURED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: epsilon, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, board: { target: 'SCUTZ', seconds: 5 }, route: [[0, 0, 500]], then: 'hold' },
    });
    world.run(3, () => fsm.update());
    assert.equal(fsm.state, 'board');
    assert.equal(epsilon.position.length(), 0, 'waits until it is dead in space');
    scutz.disabled = true;
    world.run(12, () => fsm.update());
    assert.equal(fsm.state, 'board');
    assert.ok(epsilon.position.distanceTo(scutz.position) < 30, 'alongside');
    world.run(8, () => fsm.update());
    assert.deepEqual([scutz.faction, scutz.captured], ['IMPERIAL', true]);
    assert.deepEqual(captured.map(post => [post.designation, post.by]), [['SCUTZ', 'EPSILON_1']]);
    assert.equal(fsm.state, 'route');
});

test('a captured shuttle gets its systems back and goes home, as in the original', t => {
    const world = space(t);
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', size: 6, z: -200 });
    const epsilon = makeShip(world.scene, { name: 'TRANSPORT', designation: 'EPSILON_1', faction: 'IMPERIAL', size: 20 });
    const departed = record('SHIP_DEPARTED');
    const boarder = CraftFSM({
        scene: world.scene, modelGroup: epsilon, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, board: { target: 'SCUTZ', seconds: 2 } },
    });
    const shuttle = CraftFSM({
        scene: world.scene, modelGroup: scutz, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 0.5, route: [[0, 0, -1000]], wait: 14, then: 'depart' },
    });
    scutz.disabled = true;
    scutz.ionDamage = 250;
    // as ModelLoader runs it: no pilot while it is disabled
    const step = () => { boarder.update(); if (!scutz.disabled) shuttle.update(); };
    for (let s = 0; s < 30 && !scutz.captured; s++) world.run(1, step);
    assert.equal(scutz.captured, true);
    assert.deepEqual([scutz.faction, scutz.disabled, scutz.ionDamage], ['IMPERIAL', false, 0], 'ours, its systems restored');
    world.run(1, step);
    assert.equal(departed.length, 0, 'not while its boarders back off');
    world.run(10, step);
    assert.deepEqual(departed.map(post => post.designation), ['SCUTZ'], 'then home by hyperspace');
});

test('the gunboats leave the shuttle alone once it is captured', t => {
    const world = space(t);
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'IMPERIAL', z: -300 });
    scutz.captured = true;
    const mu = dogfighter(world, 'MU_1');
    world.run(5, () => mu.fsm.update());
    assert.equal(mu.ship.ionCannons, false);
    assert.equal(mu.shots.length, 0);
});

test('two transports boarding one shuttle come alongside on opposite sides, not in each other', t => {
    const world = space(t);
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', size: 6, z: -200 });
    scutz.disabled = true;
    const make = (designation, x) => {
        const ship = makeShip(world.scene, { name: 'TRANSPORT', designation, faction: 'IMPERIAL', size: 20, x });
        const fsm = CraftFSM({
            scene: world.scene, modelGroup: ship, hyperspace: world.hyperspace, laser: {},
            modelConfiguration: { speed: 0.5, throttle: 0.5, turnRate: 0.015, board: { target: 'SCUTZ', seconds: 60 } },
        });
        return { ship, fsm };
    };
    // both start on the same side, close together
    const one = make('EPSILON_1', 30), two = make('EPSILON_2', 60);
    world.run(90, () => { one.fsm.update(); two.fsm.update(); });
    const gap = one.ship.position.distanceTo(two.ship.position);
    assert.ok(gap > 30, `${gap} apart: each its own side`);
    for (const { ship } of [one, two]) assert.ok(ship.position.distanceTo(scutz.position) < 30, `${ship.designation} alongside`);
    assert.ok(one.ship.position.x < scutz.position.x && two.ship.position.x > scutz.position.x, 'odd on the left, even on the right');
});

test('corvette turrets fire on the nearest enemy fighter in range, not on shuttles or their own side', t => {
    const world = space(t);
    const corvette = makeShip(world.scene, { name: 'CORVETTE', designation: 'UBOTE_1', faction: 'REBELLION', size: 40 });
    makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'IMPERIAL', x: 50 });
    makeShip(world.scene, { name: 'X_WING', designation: 'BLUE_1', faction: 'REBELLION', x: 60 });
    const tie = makeShip(world.scene, { name: 'TIE_FIGHTER', designation: 'BETA_1', faction: 'IMPERIAL', z: 400 });
    const shots = [];
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: corvette, hyperspace: world.hyperspace,
        laser: { boltSpeed: 2, fireFrom: (...shot) => shots.push(shot) },
        modelConfiguration: { speed: 0, turrets: { range: 700, interval: 0.5 } },
    });
    world.run(2, () => fsm.update());
    assert.ok(shots.length >= 3 && shots.length <= 5, `${shots.length} shots`);
    const [, , direction, side] = shots[0];
    assert.ok(direction.clone().normalize().dot(tie.position.clone().normalize()) > 0.95);
    assert.equal(side, 'REBELLION');
    tie.position.set(0, 0, 900);   // out of range
    shots.length = 0;
    world.run(2, () => fsm.update());
    assert.equal(shots.length, 0);
});

test('turrets lead a crossing fighter by its motion per step, though they fire an interval apart; D-34 has them', t => {
    assert.ok(config('D_34').turrets, 'the outpost fires back');
    const world = space(t);
    const station = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 60 });
    const y = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_1', faction: 'REBELLION', x: -200, z: 400 });
    const shots = [];
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: station, hyperspace: world.hyperspace,
        laser: { boltSpeed: 2, fireFrom: (ship, from, direction) => shots.push({ from: from.clone(), direction: direction.clone().normalize(), at: y.position.clone() }) },
        modelConfiguration: { speed: 0, turrets: { range: 600, interval: 1 } },
    });
    const velocity = new THREE.Vector3(0.4, 0, 0);   // per step, across its line of sight
    world.run(2.5, () => { y.position.add(velocity); fsm.update(); });
    assert.ok(shots.length >= 2);
    const { from, direction, at } = shots[shots.length - 1];
    const flight = at.distanceTo(from) / 2;   // steps for the bolt to get there
    const intercept = at.clone().addScaledVector(velocity, flight).sub(from).normalize();
    assert.ok(direction.dot(intercept) > 0.995, `aimed ${Math.acos(Math.min(1, direction.dot(intercept))) * 180 / Math.PI}° off the intercept`);
});

test('the Hammer\'s turbolasers fire on the corvettes, its lighter guns on fighters; a turbolaser bolt does the original\'s double damage', t => {
    // 400 a bolt (TIE lasers 200), a quarter of it on a corvette, a sixteenth on a Star Destroyer
    assert.deepEqual([hitDamage('ISD', 'CORVETTE', 'TURBOLASER'), hitDamage('ISD', 'CORVETTE'), hitDamage('CORVETTE', 'ISD', 'TURBOLASER')],
        [10, 25 / 4, 50 / 16]);
    const world = space(t);
    const hammer = makeShip(world.scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 100 });
    makeShip(world.scene, { name: 'CORVETTE', designation: 'UBOTE_1', faction: 'REBELLION', size: 30, z: 1200 });
    // (90 off its hull: inside the original's gun range, turrets.js)
    makeShip(world.scene, { name: 'X_WING', designation: 'BLUE_1', faction: 'REBELLION', x: 140 });
    const shots = [];
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: hammer, hyperspace: world.hyperspace,
        laser: { boltSpeed: 2, fireFrom: (ship, from, direction, side, { heavy } = {}) => shots.push({ direction: direction.clone().normalize(), heavy }) },
        modelConfiguration: { ...config('HAMMER'), arrival: undefined },
    });
    world.run(3, () => fsm.update());
    const heavy = shots.filter(shot => shot.heavy), light = shots.filter(shot => !shot.heavy);
    assert.ok(heavy.length >= 6 && light.length >= 3, `${heavy.length} turbolaser, ${light.length} laser`);
    assert.ok(heavy.every(shot => shot.direction.z > 0.99), 'turbolasers at the corvette');
    assert.ok(light.every(shot => shot.direction.x > 0.99), 'lasers at the X-wing');
});

test('the corvettes\' turbolasers fire on the Hammer only, never the nearer outpost (its first hit brings Eta\'s bombers out)', t => {
    assert.deepEqual(config('ETA_B_1').arrival.when, { attacked: ['HAMMER'] });
    const world = space(t);
    const corvette = makeShip(world.scene, { name: 'CORVETTE', designation: 'UBOTE_1', faction: 'REBELLION', size: 30 });
    makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 60, x: 300 });
    makeShip(world.scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 100, z: 1200 });
    const shots = [];
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: corvette, hyperspace: world.hyperspace,
        laser: { boltSpeed: 2, fireFrom: (ship, from, direction, side, { heavy } = {}) => shots.push({ direction: direction.clone().normalize(), heavy }) },
        modelConfiguration: { ...config('UBOTE_1'), route: undefined, arrival: undefined },
    });
    world.run(4, () => fsm.update());
    assert.ok(shots.length >= 2, `${shots.length} shots`);
    assert.ok(shots.every(shot => shot.heavy && shot.direction.z > 0.99), 'every one a turbolaser at the Hammer');
});

function dogfighter(world, designation, overrides = {}) {
    const base = config(designation);
    const ship = makeShip(world.scene, { name: base.name, designation, faction: base.faction, ...overrides.at });
    const modelConfiguration = { ...base, position: ship.position.clone(), arrival: undefined, ...overrides.config };
    const shots = [];
    const fsm = InterceptorFSM({
        scene: world.scene, modelGroup: ship, modelConfiguration, hyperspace: world.hyperspace, warheads: null, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) }, wingsUp() {}, wingsDown() {},
    });
    return { ship, fsm, shots };
}

test('Imperial squadrons go after the nearest rebel fighter, leave the stolen shuttle alone, and patrol when there is none', t => {
    const world = space(t);
    makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', z: -60 });
    makeShip(world.scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1', z: -30 });
    const beta = dogfighter(world, 'BETA_1', { at: { z: 0 } });
    world.run(4, () => beta.fsm.update());
    assert.equal(beta.shots.length, 0);
    const patrolStart = config('BETA_1').patrol[0];
    assert.ok(beta.ship.position.length() > 30, 'patrolling, not sat still');

    const y = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_1', faction: 'REBELLION', x: beta.ship.position.x, z: beta.ship.position.z - 300 });
    let closest = Infinity;
    world.run(20, () => { beta.fsm.update(); closest = Math.min(closest, beta.ship.position.distanceTo(y.position)); });
    assert.ok(closest < 150, `came within ${closest}`);
    assert.ok(beta.shots.length > 0, 'and fired on it');
    assert.ok(Array.isArray(patrolStart));
});

test('a TIE squadron shares its rebels out, one each, rather than all after the nearest', t => {
    t.mock.method(console, 'log', () => {});
    const world = space(t);
    const betas = [dogfighter(world, 'BETA_1', { at: { x: -20 } }), dogfighter(world, 'BETA_2', { at: { x: 20 } })];
    // both nearer the first; the second not much further
    const first = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_1', faction: 'REBELLION', z: -300 });
    const second = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_2', faction: 'REBELLION', x: 150, z: -380 });
    world.run(1, () => betas.forEach(beta => beta.fsm.update()));
    assert.deepEqual(new Set(betas.map(beta => beta.ship.userData.chasing)), new Set([first, second]));
});

test('fighters of one side after the same rebel never fly into each other', t => {
    t.mock.method(console, 'log', () => {});
    const world = space(t);
    // two TIEs after one weaving Y-wing
    const betas = [dogfighter(world, 'BETA_1', { at: { x: -10 } }), dogfighter(world, 'BETA_2', { at: { x: 10 } })];
    const y = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_3', faction: 'REBELLION', z: -400 });
    let closest = Infinity;
    world.run(40, time => {
        y.position.x += 0.3 * Math.sin(time * 0.4);
        y.position.z -= 0.1;
        betas.forEach(beta => beta.fsm.update());
        closest = Math.min(closest, betas[0].ship.position.distanceTo(betas[1].ship.position));
    });
    assert.ok(closest > 10, `TIEs came within ${closest.toFixed(1)} of each other`);
});

test('a flight making the same run on a capital ship keeps apart', t => {
    t.mock.method(console, 'log', () => {});
    const world = space(t);
    let closest = Infinity;
    // two Y-wings starting side by side on a run at the outpost
    const station = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 60, x: 3000 });
    const yWing = (designation, x) => {
        const start = new THREE.Vector3(x, 0, 700);
        const ship = makeShip(world.scene, { name: 'Y_WING', designation, faction: 'REBELLION', x, z: start.z });
        const fsm = FighterFSM({
            scene: world.scene, modelGroup: ship, modelConfiguration: { ...config('GOLD_1'), designation, arrival: undefined, position: start.clone() },
            hyperspace: world.hyperspace, warheads: null, audio: silentAudio, collisionManager: CollisionManager([]), laser: { fire() {} },
        });
        return { ship, fsm };
    };
    // starting nearly on top of each other
    const golds = [yWing('GOLD_4', 2998), yWing('GOLD_5', 3002)];
    world.run(40, time => {
        golds.forEach(gold => gold.fsm.update());
        // (once they have had time to open out)
        if (time > 20) closest = Math.min(closest, golds[0].ship.position.distanceTo(golds[1].ship.position));
    });
    assert.deepEqual(golds.map(gold => gold.fsm.state), ['attack', 'attack'], 'on their runs');
    assert.ok(golds.every(gold => gold.ship.position.distanceTo(station.position) < 700));
    assert.ok(closest > 17, `Y-wings came within ${closest.toFixed(1)} of each other`);
});

test('the TIE squadrons go first for the Y-wings still carrying torpedoes, then for the nearest', t => {
    const world = space(t);
    assert.equal(config('BETA_1').interceptWarheads, true);
    const beta = dogfighter(world, 'BETA_1', { at: { z: 0 } });
    const petdur = makeShip(world.scene, { name: 'Y_WING', designation: 'PETDUR_1', faction: 'REBELLION', z: -80 });
    const gold = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_1', faction: 'REBELLION', x: 500, z: -500 });
    gold.warheads = 6;
    const startToGold = beta.ship.position.distanceTo(gold.position);
    world.run(6, () => beta.fsm.update());
    assert.ok(beta.ship.position.distanceTo(gold.position) < startToGold - 150, 'flew out to the torpedo carrier, past the nearer Y-wing');
    // its torpedoes spent, the nearest is the target again
    gold.warheads = 0;
    gold.position.set(1500, 0, -1500);
    world.scene.updateMatrixWorld(true);
    let closest = Infinity;
    world.run(25, () => { beta.fsm.update(); closest = Math.min(closest, beta.ship.position.distanceTo(petdur.position)); });
    assert.ok(closest < 150, `came within ${closest} of the nearer one`);
});

test('dogfighters break away after the original\'s hits a pass (an X-wing 4, a TIE 2), then come back in', t => {
    const world = space(t);
    const tie = makeShip(world.scene, { name: 'TIE_FIGHTER', designation: 'GAMMA_1', faction: 'IMPERIAL', z: -700 });
    const blue = dogfighter(world, 'BLUE_1', { at: { z: 0 } });
    const hits = (designation, n) => { for (let i = 0; i < n; i++) bus.post('SHOT_HIT', { shooterId: 'X', designation }); };
    const range = () => blue.ship.position.distanceTo(tie.position);
    world.run(3, () => blue.fsm.update());
    assert.equal(blue.fsm.state, 'attack');
    hits('BLUE_1', 3);
    let before = range();
    world.run(1, () => blue.fsm.update());
    assert.ok(range() < before, 'still closing after three');
    hits('BLUE_1', 1);
    world.run(1 / 30, () => blue.fsm.update());
    assert.equal(blue.fsm.state, 'egress');
    // turning away while it breaks: its nose comes well off the TIE (the
    // heading is random, at worst side-on, so measured over the whole break)
    const facing = () => noseOf(blue.ship).dot(tie.position.clone().sub(blue.ship.position).normalize());
    before = facing();
    let furthest = before;
    world.run(5.5, () => { blue.fsm.update(); if (blue.fsm.state === 'egress') furthest = Math.min(furthest, facing()); });
    assert.ok(furthest < before - 0.5, `nose on the TIE ${before.toFixed(2)} -> ${furthest.toFixed(2)}`);
    assert.equal(blue.fsm.state, 'attack', 'and back in within the original\'s 2-5 units');

    // a TIE gives up its pass after two
    const y = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_9', faction: 'REBELLION', x: 2000, z: -700 });
    const gamma = dogfighter(world, 'BETA_1', { at: { x: 2000, z: 0 } });
    world.run(2, () => gamma.fsm.update());
    assert.equal(gamma.fsm.state, 'attack');
    hits('BETA_1', 1);
    world.run(1 / 30, () => gamma.fsm.update());
    assert.equal(gamma.fsm.state, 'attack');
    hits('BETA_1', 1);
    world.run(1 / 30, () => gamma.fsm.update());
    assert.equal(gamma.fsm.state, 'egress');
    assert.ok(y);
});

test('Assault Gunboats use ion cannons on the shuttle they are sent to disable, then fight on', t => {
    const world = space(t);
    const scutz = makeShip(world.scene, { name: 'SHUTTLE', designation: 'SCUTZ', faction: 'REBELLION', z: -400 });
    const mu = dogfighter(world, 'MU_1');
    assert.equal(mu.fsm.state, 'attack');
    let ion = false;
    world.run(15, () => { mu.fsm.update(); ion = ion || mu.ship.ionCannons; });
    assert.equal(ion, true);
    assert.ok(mu.shots.length > 0, 'fired on it');
    scutz.disabled = true;
    world.run(1, () => mu.fsm.update());
    assert.equal(mu.ship.ionCannons, false);
    assert.equal(mu.fsm.state === 'withdraw', false);
});

test('Y-wings make their runs on the outpost, not on a Star Destroyer', t => {
    const world = space(t);
    const station = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 60 });
    makeShip(world.scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 60, x: 900, z: 900 });
    const gold = config('GOLD_1');
    const start = new THREE.Vector3(800, 0, -700);
    const ship = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_1', x: start.x, z: start.z });
    const fsm = FighterFSM({
        scene: world.scene, modelGroup: ship, modelConfiguration: { ...gold, arrival: undefined, position: start.clone() }, hyperspace: world.hyperspace,
        warheads: null, audio: silentAudio, collisionManager: CollisionManager([]), laser: { fire() {} },
    });
    world.run(40, () => fsm.update());
    assert.ok(ship.position.distanceTo(station.position) < 400, `${ship.position.distanceTo(station.position)} from the outpost`);
    // and they jump out if it is lost
    station.hull = 0;
    world.scene.remove(station);
    world.run(1, () => fsm.update());
    assert.ok(['withdraw', 'jumping'].includes(fsm.state), fsm.state);   // withdrawing, or already jumping out
});

test('a Y-wing hit four times on its torpedo run breaks off without launching, as in the original', t => {
    const world = space(t);
    const station = makeShip(world.scene, { name: 'PLATFORM', designation: 'D_34', faction: 'IMPERIAL', size: 60 });
    const yWing = (designation, x) => {
        const start = new THREE.Vector3(x, 0, 700);
        const ship = makeShip(world.scene, { name: 'Y_WING', designation, x, z: start.z, warheads: 6, warheadType: 'TORPEDO' });
        const launched = [];
        const fsm = FighterFSM({
            scene: world.scene, modelGroup: ship, modelConfiguration: { ...config('GOLD_1'), designation, arrival: undefined, position: start.clone() },
            hyperspace: world.hyperspace, warheads: { launch: () => launched.push(1) }, audio: silentAudio,
            collisionManager: CollisionManager([]), laser: { fire() {} },
        });
        return { ship, fsm, launched, range: () => ship.position.distanceTo(station.position) };
    };
    const hit = yWing('GOLD_1', -80), clear = yWing('GOLD_2', 80);
    const both = seconds => world.run(seconds, () => { hit.fsm.update(); clear.fsm.update(); });
    for (let s = 0; s < 20 && !(hit.fsm.state === 'attack' && clear.fsm.state === 'attack'); s += 0.5) both(0.5);
    assert.deepEqual([hit.fsm.state, clear.fsm.state], ['attack', 'attack']);
    assert.equal(hit.launched.length, 0, 'not locked yet');
    // three hits are not enough to spoil the run
    for (let n = 0; n < 3; n++) bus.post('SHOT_HIT', { shooterId: 'BETA_1', designation: 'GOLD_1' });
    both(1);
    const before = hit.range();
    both(1);
    assert.ok(hit.range() < before, 'still closing after three hits');
    // the fourth is: it turns away and launches nothing on the way out
    bus.post('SHOT_HIT', { shooterId: 'BETA_1', designation: 'GOLD_1' });
    const atHit = hit.range();
    both(12);
    assert.ok(hit.range() > atHit, `broke away: ${atHit.toFixed(0)} -> ${hit.range().toFixed(0)}`);
    assert.equal(hit.launched.length, 0);
    assert.ok(clear.launched.length > 0, 'the one left alone launched');
});

test('Red Alert is won by holding out until the Hammer arrives; capturing the officers is a bonus', () => {
    const met = record('MISSION_OBJECTIVES_MET');
    MissionObjectives({ config: mission.objectives, playerDesignation: 'ALPHA_1' });
    const goals = MissionGoals({ config: mission.objectives, playerUserId: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'GOLD_1', faction: 'REBELLION' });
    assert.equal(met.length, 0);
    bus.post('SHIP_ARRIVED', { designation: 'HAMMER' });
    assert.equal(met.length, 1);
    bus.post('TARGET_IDENTIFIED', { designation: 'SCUTZ' });
    bus.post('SHIP_CAPTURED', { designation: 'SCUTZ' });
    const judged = goals.judge();
    assert.equal(judged.secondary, true);
    assert.deepEqual(judged.goals.map(goal => goal.met), [true, true, false]);   // the corvettes still about
});

test('Red Alert as the original has it: the flight groups, their loadouts and triggers', () => {
    assert.equal(mission.player.designation, 'ALPHA_1');
    const alpha = config('ALPHA_1');
    assert.deepEqual(warheadLoadout(alpha.name, alpha.warhead, alpha.launchers), { type: 'MISSILE', count: 4 });
    const count = prefix => [...mission.imperials, ...mission.rebels].filter(ship => ship.designation.startsWith(`${prefix}_`)).length;
    assert.deepEqual(['GOLD', 'PETDUR', 'LAIRE', 'DERK', 'BLUE', 'RED', 'BETA', 'GAMMA', 'MU', 'EPSILON', 'UBOTE'].map(count),
        [5, 3, 3, 3, 3, 2, 3, 3, 3, 2, 3]);
    // every ship starts on the mission's own, bigger map (a start past its edge is a permanent floor-border collision)
    const edge = mission.floor.size.x / 2;
    assert.ok(edge > 1500);
    for (const ship of [...mission.imperials, ...mission.rebels]) {
        assert.ok(Math.abs(ship.position.x) < edge && Math.abs(ship.position.z) < edge, `${ship.designation} at ${ship.position.x}, ${ship.position.z}`);
    }
    // the torpedo Y-wings start far out, for the TIEs to meet them before they lock on
    const fromStation = designation => Math.hypot(config(designation).position.x, config(designation).position.z);
    for (const designation of ['GOLD_1', 'RED_1']) assert.ok(fromStation(designation) > 2400, `${designation} ${fromStation(designation)} out`);
    assert.deepEqual(config('GOLD_1').arrival.when, { at: 50 });   // the original's 15, spaced out from Petdur
    assert.deepEqual(config('BLUE_1').arrival.when, { at: 245 });
    assert.deepEqual(config('SCUTZ').arrival.when, { at: 300 });
    assert.deepEqual(config('RED_1').arrival.when, { at: 430 });
    assert.deepEqual(config('MU_1').arrival.when, { inspected: ['SCUTZ'], delay: 5 });
    assert.equal(config('SCUTZ').cargo, 'Rebel Officers');
    // the Mugaari Y-wings carry no warheads, Gold and Red torpedoes
    assert.equal(config('PETDUR_1').warhead, 'NONE');
    assert.equal(config('GOLD_1').warhead, 'TORPEDO');
    // the gunboat and corvette from the original's craft table
    assert.deepEqual([shipStats('GUN_BOAT').hull, shipStats('GUN_BOAT').shields], [300, 500]);
    assert.deepEqual([shipStats('CORVETTE').hull, shipStats('CORVETTE').shields], [500, 500]);
});
