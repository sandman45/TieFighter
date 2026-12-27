// Battle 2's Missions 3 to 5 (the original's B2M3IW, B2M4GW and B2M5FW), and
// the pieces they added: a friend coming alongside to hand over what it
// carries, boarding for the cargo only, repairs, escorts, docking aboard, the
// `boarding` and `complete` objectives, and craft that never start or come out
// on top of each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, controlClock, makeShip, record } from './support/world.mjs';
import { overlap } from './support/hulls.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import MissionTriggers from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionGoals from '../webGL/js/scenes/campaign/MissionGoals.js';
import { hostile, setTruces } from '../webGL/js/data/sides.js';
import { fighterInFight } from '../webGL/js/ai/shipContact.js';

const { missionRescueRefugees: rescue, missionCaptureEnemies: capture, missionGuardResupply: resupply } = campaign;
const ships = mission => [...mission.imperials, ...mission.rebels];
const ship = (mission, designation) => ships(mission).find(s => s.designation === designation);
const count = (mission, pattern) => ships(mission).filter(s => pattern.test(s.designation)).length;

// a scene with hyperspace and a mission clock, run by hand at 60 steps a second
function space(t) {
    const scene = new THREE.Scene();
    const hyperspace = Hyperspace(scene, null);
    const clock = controlClock(t);
    return { scene, hyperspace, run(seconds, step) {
        for (let i = 0; i < seconds * 60; i++) { clock.advance(1 / 60); step(); hyperspace.update(); scene.updateMatrixWorld(true); }
    } };
}
const pilot = (world, modelGroup, modelConfiguration) => CraftFSM({
    scene: world.scene, modelGroup, hyperspace: world.hyperspace, laser: {}, modelConfiguration: { speed: 1, turnRate: 0.05, ...modelConfiguration },
});

test("Battle 2's five missions are all built, in the original's order and craft", () => {
    const b2 = battles.find(battle => battle.id === 'B2');
    assert.deepEqual(b2.missions.map(m => m.key),
        ['missionRespondSOS', 'missionInterceptAttack', 'missionRescueRefugees', 'missionCaptureEnemies', 'missionGuardResupply']);
    assert.deepEqual([rescue, capture, resupply].map(m => [m.player.designation, m.player.name]),
        [['GAMMA_2', 'TIE_INTERCEPTOR'], ['NU_2', 'GUN_BOAT'], ['ALPHA_2', 'TIE_FIGHTER']]);
});

test("Rescue War Refugees: the original's groups, and its goals", () => {
    assert.deepEqual(rescue.objectives.boarding, [{ by: 'GLAS', target: 'PROTECTOR' }]);
    assert.deepEqual([/^LAMBDA/, /^ABLE/, /^TYPHON/, /^SIGMA/, /^BAKER/, /^NAZAAR/, /^RHO/].map(p => count(rescue, p)), [5, 4, 4, 3, 4, 2, 12]);
    assert.equal(ship(rescue, 'GLAS').name, 'PATROL_CRAFT');
    assert.equal(rescue.objectives.secondary, undefined);
    // the refugees are no enemies of ours, and everybody else's
    setTruces(rescue.truces.map(t => t.sides));
    assert.deepEqual([hostile('IMPERIAL', 'REFUGEES'), hostile('RIPOBLUS', 'REFUGEES'), hostile('DIMOK', 'REFUGEES')], [false, true, true]);
    setTruces([]);
});

test('Capture Enemies: both transports must take their leaders and get away; no mothership', () => {
    assert.deepEqual(capture.objectives.boarding, [{ by: 'OMEGA_1', target: 'KEYDON' }, { by: 'OMEGA_2', target: 'PHANTELE' }]);
    assert.deepEqual(capture.objectives.complete.map(group => group.designations), [['OMEGA_1'], ['OMEGA_2']]);
    assert.equal(capture.objectives.hyperspaceHome, true);
    assert.deepEqual(['GLAIVE', 'GODENDAG', 'RUNKA'].map(name => ship(capture, name).cargo), ['Imp Gds', 'Imp Gds', 'Imp Gds']);
    // each shuttle is bound for the other side's frigate
    assert.deepEqual([ship(capture, 'KEYDON').dockAt, ship(capture, 'PHANTELE').dockAt], ['SHEMSHER', 'MANUS_FERRE']);
    assert.equal(ship(capture, 'SHEMSHER').faction, ship(capture, 'PHANTELE').faction);
    assert.equal(count(capture, /^(ADAM|BAKER|CHARLIE)_/), 12);
});

test('Guard Resupply: twelve TIE Advanced, three at a time, unarmed; nine must get there', () => {
    const [advanced, carrier] = resupply.objectives.complete;
    assert.equal(advanced.designations.length, 12);
    assert.equal(advanced.atLeast, 9);
    assert.deepEqual(carrier.designations, ['TROPSOBOR']);
    advanced.designations.forEach(name => {
        const tie = ship(resupply, name);
        assert.deepEqual([tie.name, tie.arrival.from, tie.dockAt, tie.warhead], ['TIE_ADVANCED', 'TROPSOBOR', 'PROTECTOR', 'NONE']);
    });
    assert.equal(count(resupply, /^(ABO|ELBA|FUZZUM|INGO|JENET|KILLAM)_/), 24);
    assert.equal(count(resupply, /^(BORDOK|CHUBB|GIVIN|LARKMA|FARSI|HURCHA)_/), 12);
    assert.equal(count(resupply, /^(RAVEN|SEAKYTE)_/), 12);
    assert.equal(ship(resupply, 'OMLAUT').cargo, 'Rebel Ldr');
    assert.deepEqual(resupply.objectives.secondary[0].inspect, ['OMLAUT']);
});

test('no two craft of Battle 2 start, or are to come in together, in each other', () => {
    battles.find(battle => battle.id === 'B2').missions.forEach(({ key }) => {
        // (the player's craft is in the list once; a craft that launches is placed under its carrier)
        const mission = campaign[key];
        const groups = new Map();
        ships(mission).forEach(s => {
            const when = s.arrival ? JSON.stringify(s.arrival.when) : 'start';
            groups.set(when, [...(groups.get(when) || []), s]);
        });
        groups.forEach((group, when) => group.forEach((a, i) => group.slice(i + 1).forEach(b =>
            assert.ok(!overlap(a, b, 4), `${key}: ${a.designation} and ${b.designation} (${when})`))));
    });
});

test('a craft launched or jumping in where another already is comes out beside it', t => {
    const { scene } = space(t);
    const parked = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'PARKED', faction: 'IMPERIAL', x: 0, z: 500 });
    const late = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'LATE', faction: 'IMPERIAL', x: 0, z: 500 });
    const hyperspace = { arrive: (group, options, done) => done && done() };
    const triggers = MissionTriggers();
    const arrivals = MissionArrivals({ ships: [parked, late], configs: [{ designation: 'LATE', arrival: { when: { at: 1 }, toward: [0, 0, 0] } }], triggers, scene, hyperspace });
    triggers.update(0); triggers.update(2); arrivals.update();
    assert.ok(late.position.distanceTo(parked.position) > 6, `${late.position.distanceTo(parked.position)} apart`);
    assert.ok(late.position.distanceTo(parked.position) < 60);
});

test('a friend comes alongside to hand over its people: nobody need be disabled, nobody is captured', t => {
    const world = space(t);
    const protector = makeShip(world.scene, { name: 'VSD', designation: 'PROTECTOR', faction: 'IMPERIAL', size: 40, z: -300 });
    const glas = makeShip(world.scene, { name: 'PATROL_CRAFT', designation: 'GLAS', faction: 'REFUGEES', size: 10 });
    const boarded = record('SHIP_BOARDED'), captured = record('SHIP_CAPTURED');
    const fsm = pilot(world, glas, { board: { target: 'PROTECTOR', transfer: true, seconds: 5 }, route: [[0, 0, 400]] });
    for (let s = 0; s < 60 && !boarded.length; s++) world.run(1, () => fsm.update());
    assert.deepEqual(boarded.map(p => [p.designation, p.target]), [['GLAS', 'PROTECTOR']]);
    assert.deepEqual([protector.faction, protector.captured, captured.length], ['IMPERIAL', undefined, 0]);
    assert.equal(fsm.state, 'route');
});

test('boarding for the cargo alone leaves the shuttle disabled, on its own side', t => {
    const world = space(t);
    const keydon = makeShip(world.scene, { name: 'SHUTTLE', designation: 'KEYDON', faction: 'DIMOK', size: 6, z: -120, disabled: true });
    const omega = makeShip(world.scene, { name: 'TRANSPORT', designation: 'OMEGA_1', faction: 'IMPERIAL', size: 20 });
    const boarded = record('SHIP_BOARDED');
    const fsm = pilot(world, omega, { board: { target: 'KEYDON', capture: false, seconds: 4 } });
    for (let s = 0; s < 40 && !boarded.length; s++) world.run(1, () => fsm.update());
    assert.equal(boarded.length, 1);
    assert.deepEqual([keydon.faction, keydon.disabled, keydon.captured], ['DIMOK', true, undefined]);
});

test('a repair crew gives a disabled craft its systems back, and stands by until it is done', t => {
    const world = space(t);
    const glas = makeShip(world.scene, { name: 'PATROL_CRAFT', designation: 'GLAS', faction: 'REFUGEES', size: 10, z: -120, disabled: true, ionDamage: 90 });
    const epsilon = makeShip(world.scene, { name: 'TRANSPORT', designation: 'EPSILON_1', faction: 'IMPERIAL', size: 20 });
    const repaired = record('SHIP_REPAIRED');
    const fsm = pilot(world, epsilon, { board: { target: 'GLAS', repair: true, seconds: 4 } });
    for (let s = 0; s < 40 && !repaired.length; s++) world.run(1, () => fsm.update());
    assert.deepEqual([repaired.length, glas.disabled, glas.ionDamage, glas.faction], [1, false, 0, 'REFUGEES']);
    world.run(1, () => fsm.update());
    assert.equal(fsm.state, 'board');
    glas.disabled = true;
    for (let s = 0; s < 20 && repaired.length < 2; s++) world.run(1, () => fsm.update());
    assert.equal(repaired.length, 2, 'and again');
    glas.boardingDone = true;
    world.run(0.1, () => fsm.update());
    assert.notEqual(fsm.state, 'board');
});

test('oneAtATime: only one of a flight goes in to board; the next once it is lost', t => {
    const world = space(t);
    makeShip(world.scene, { name: 'PATROL_CRAFT', designation: 'GLAS', faction: 'REFUGEES', size: 10, disabled: true });
    const flight = [1, 2, 3].map(n => {
        const group = makeShip(world.scene, { name: 'SHUTTLE', designation: `LAMBDA_${n}`, faction: 'RIPOBLUS', size: 5, x: n * 40, z: -300 });
        return { group, fsm: pilot(world, group, { board: { target: 'GLAS', standoff: 100, seconds: 60, oneAtATime: true } }) };
    });
    const range = i => flight[i].group.position.length();
    const step = () => flight.forEach(({ fsm }) => fsm.update());
    world.run(20, step);
    assert.ok(range(0) < 40, `the first alongside: ${range(0)}`);
    assert.ok(range(1) > 70 && range(2) > 70, `the others wait: ${range(1)}, ${range(2)}`);
    flight[0].group.hull = 0;
    world.run(20, step);
    assert.ok(range(1) < 40 && range(2) > 70, `then the second: ${range(1)}, ${range(2)}`);
});

test('an escort keeps its place beside its charge, holds off, and docks aboard when told to go', t => {
    const world = space(t);
    const glas = makeShip(world.scene, { name: 'PATROL_CRAFT', designation: 'GLAS', faction: 'REFUGEES', size: 10 });
    const protector = makeShip(world.scene, { name: 'VSD', designation: 'PROTECTOR', faction: 'IMPERIAL', size: 40, z: -600 });
    const nazaar = makeShip(world.scene, { name: 'SHUTTLE', designation: 'NAZAAR_1', faction: 'REFUGEES', size: 5, x: 50 });
    setTruces([['IMPERIAL', 'REFUGEES']]);
    const departed = record('SHIP_DEPARTED');
    const fsm = pilot(world, nazaar, { escort: { target: 'GLAS', offset: [50, 0, 20], holdOff: { from: 'PROTECTOR', range: 200 } }, dockAt: 'PROTECTOR' });
    world.run(9, () => { if (glas.position.z > -330) glas.position.z -= 0.6; fsm.update(); });
    assert.ok(nazaar.position.distanceTo(glas.position.clone().add(new THREE.Vector3(50, 0, 20))) < 40, 'beside it');
    for (let i = 0; i < 20; i++) world.run(1, () => { glas.position.z = -560; fsm.update(); });
    assert.ok(nazaar.position.z > -400, 'holds off from the Protector');
    nazaar.goHome = true;
    for (let s = 0; s < 40 && !departed.length; s++) world.run(1, () => fsm.update());
    assert.deepEqual(departed.map(p => [p.designation, p.docked]), [['NAZAAR_1', protector.designation]]);
    setTruces([]);
});

test('the boarding objective: met when it is done, failed if either is lost or gets away first', () => {
    const config = { boarding: [{ by: 'OMEGA_1', target: 'KEYDON' }], complete: [{ designations: ['OMEGA_1'] }] };
    const met = record('MISSION_OBJECTIVES_MET'), failed = record('MISSION_FAILED');
    MissionObjectives({ config, playerDesignation: 'NU_2' });
    bus.post('SHIP_DESTROYED', { designation: 'KEYDON', faction: 'DIMOK' });
    assert.deepEqual(failed.map(p => p.reason), ['Keydon was destroyed.']);
    MissionObjectives({ config, playerDesignation: 'NU_2' });
    bus.post('SHIP_DEPARTED', { designation: 'KEYDON', faction: 'DIMOK', docked: 'SHEMSHER' });
    assert.equal(failed.length, 2);
    assert.match(failed[1].reason, /^Keydon got away/);
    MissionObjectives({ config, playerDesignation: 'NU_2' });
    bus.post('SHIP_BOARDED', { designation: 'OMEGA_1', target: 'KEYDON' });
    assert.equal(met.length, 0, 'the transport still has to get away');
    bus.post('SHIP_DESTROYED', { designation: 'KEYDON', faction: 'DIMOK' });   // may be shot now
    bus.post('SHIP_DEPARTED', { designation: 'OMEGA_1', faction: 'IMPERIAL' });
    assert.deepEqual([met.length, failed.length], [1, 2]);
});

test('the complete objective: nine of twelve aboard will do, and it fails on the fourth lost', () => {
    const { complete } = resupply.objectives;
    const [{ designations }] = complete;
    const met = record('MISSION_OBJECTIVES_MET'), failed = record('MISSION_FAILED');
    const aboard = name => bus.post('SHIP_DEPARTED', { designation: name, faction: 'IMPERIAL', docked: 'PROTECTOR' });
    const lost = name => bus.post('SHIP_DESTROYED', { designation: name, faction: 'IMPERIAL' });
    MissionObjectives({ config: { complete }, playerDesignation: 'ALPHA_2' });
    designations.slice(0, 3).forEach(lost);
    designations.slice(3).forEach(aboard);
    assert.equal(met.length, 0, 'the carrier still has to get away');
    bus.post('SHIP_DEPARTED', { designation: 'TROPSOBOR', faction: 'IMPERIAL' });
    assert.deepEqual([met.length, failed.length], [1, 0]);
    MissionObjectives({ config: { complete }, playerDesignation: 'ALPHA_2' });
    designations.slice(0, 3).forEach(lost);
    assert.equal(failed.length, 0);
    lost(designations[3]);
    assert.deepEqual(failed.map(p => p.reason), ['Too many of the TIE Advanced were destroyed.']);
});

test('shieldsDown fires when a craft has no shields left; a nav buoy is nobody\'s dogfight', () => {
    const triggers = MissionTriggers({ scene: new THREE.Scene() });
    const when = { shieldsDown: ['BEN_HET'] };
    bus.post('TARGET_DAMAGED', { designation: 'BEN_HET', shields: 200, maxShields: 475, hull: 475, maxHull: 475 });
    triggers.update(1);
    assert.equal(triggers.met(when), false);
    bus.post('TARGET_DAMAGED', { designation: 'BEN_HET', shields: 0, maxShields: 475, hull: 475, maxHull: 475 });
    triggers.update(2);
    assert.equal(triggers.met(when), true);
    assert.equal(fighterInFight({ name: 'NAV_BUOY', hull: 50, visible: true }), false);
});
