// Battle 2, The Sepan Civil War: Missions 1 and 2 (the original's B2M1FW and
// B2M2BW), and the pieces they added: sides at peace until a trigger, flight
// groups that withdraw once their side has lost enough, the "all but n"
// destroy goal and "at least one survives", and batteries ordered at a craft
// of a side at peace with theirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, makeShip, record } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import { craftRoster } from '../webGL/js/missionBriefing/craftRoster.js';
import MissionTriggers from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionWithdrawals from '../webGL/js/scenes/campaign/MissionWithdrawals.js';
import MissionTruces from '../webGL/js/scenes/campaign/MissionTruces.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import { createTurrets } from '../webGL/js/ai/turrets.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { hostile, setTruces } from '../webGL/js/data/sides.js';

const sos = campaign.missionRespondSOS;
const intercept = campaign.missionInterceptAttack;
const ships = mission => [...mission.imperials, ...mission.rebels];
const ship = (mission, designation) => ships(mission).find(s => s.designation === designation);

test('Battle 2 opens with its first two missions, flown from the VSD Protector', () => {
    const b2 = battles.find(battle => battle.id === 'B2');
    assert.deepEqual(b2.missions.slice(0, 2).map(m => m.key), ['missionRespondSOS', 'missionInterceptAttack']);
    for (const mission of [sos, intercept]) {
        assert.equal(ship(mission, 'PROTECTOR').name, 'VSD');
        assert.equal(mission.objectives.dockDesignation, 'PROTECTOR');
        assert.ok(mission.objectives.protectDesignations.includes('PROTECTOR'));
        assert.equal(mission.objectives.destroyAllBut, 1);
    }
    // the player flies Alpha 2 and Beta 2, as in the original
    assert.equal(sos.player.designation, 'ALPHA_2');
    assert.equal(sos.player.name, 'TIE_FIGHTER');
    assert.equal(intercept.player.designation, 'BETA_2');
    assert.equal(intercept.player.name, 'TIE_BOMBER');
});

test("the sides: Mission 1's Ripoblus and Mission 2's Dimok are at peace with us until their escort shuttles come", () => {
    assert.deepEqual(sos.truces.map(t => t.sides), [['IMPERIAL', 'RIPOBLUS']]);
    assert.deepEqual(sos.truces[0].until, { arrived: ['AYALAM'] });
    assert.deepEqual(intercept.truces.map(t => t.sides), [['IMPERIAL', 'DIMOK']]);
    assert.ok(ships(sos).filter(s => /^ASBO_/.test(s.designation)).every(s => s.faction === 'RIPOBLUS'));
    assert.equal(ship(sos, 'FALX').faction, 'DIMOK');
    assert.equal(ship(intercept, 'YOUST').faction, 'DIMOK');
    assert.equal(ship(intercept, 'GALLIOT').faction, 'RIPOBLUS');
    // the briefing has the convoy neutral and the raiders hostile
    const roster = craftRoster(sos);
    assert.equal(roster.find(entry => entry.name === 'MODULAR_CONVEYOR').side, 'neutral');
    assert.equal(roster.find(entry => entry.name === 'MOD_CORVETTE').side, 'enemy');
});

test('all but one destroyed or fled meets the goal, and only once', () => {
    const met = record('MISSION_OBJECTIVES_MET');
    MissionObjectives({ config: { destroyDesignations: ['A', 'B', 'C'], destroyAllBut: 1 }, playerDesignation: 'ALPHA_2' });
    bus.post('SHIP_DESTROYED', { designation: 'A', faction: 'DIMOK' });
    assert.equal(met.length, 0);
    bus.post('SHIP_DEPARTED', { designation: 'B', faction: 'DIMOK' });
    assert.equal(met.length, 1);
    bus.post('SHIP_DEPARTED', { designation: 'C', faction: 'DIMOK' });
    assert.equal(met.length, 1);
});

test('the convoy fails the mission only when the last of it is lost', () => {
    const failed = record('MISSION_FAILED');
    MissionObjectives({ config: sos.objectives, playerDesignation: 'ALPHA_2' });
    bus.post('SHIP_DESTROYED', { designation: 'ASBO_1', faction: 'RIPOBLUS' });
    bus.post('SHIP_DESTROYED', { designation: 'ASBO_2', faction: 'RIPOBLUS' });
    assert.equal(failed.length, 0);
    bus.post('SHIP_DESTROYED', { designation: 'ASBO_3', faction: 'RIPOBLUS' });
    assert.deepEqual(failed.map(post => post.reason), ['The Asbo convoy was destroyed.']);
});

test('a side that has lost enough withdraws: those in the fight leave, those still to come never do', () => {
    const scene = new THREE.Scene();
    const falx = makeShip(scene, { designation: 'FALX', faction: 'DIMOK' });
    const frank = makeShip(scene, { designation: 'FRANK_1', faction: 'DIMOK' });
    const ywing = makeShip(scene, { designation: 'ADAM_1', faction: 'DIMOK' });
    const retreat = { destroyed: ['ADAM_1'] };
    const configs = [
        { designation: 'FALX', withdraw: retreat },
        { designation: 'FRANK_1', withdraw: retreat, arrival: { when: { at: 999 } } },
    ];
    const departed = record('SHIP_DEPARTED');
    const triggers = MissionTriggers();
    const arrivals = MissionArrivals({ ships: [falx, frank, ywing], configs, triggers, scene });
    const withdrawals = MissionWithdrawals({ ships: [falx, frank, ywing], configs, triggers, arrivals });
    triggers.update(0); arrivals.update(); withdrawals.update();
    assert.ok(!falx.withdraw);
    bus.post('SHIP_DESTROYED', { designation: 'ADAM_1' });
    triggers.update(1); arrivals.update(); withdrawals.update();
    assert.ok(falx.withdraw && falx.goHome, 'the corvette goes');
    assert.ok(!frank.withdraw, 'the Z-95 still to come is called off instead');
    assert.deepEqual(departed.map(post => post.designation), ['FRANK_1']);
    assert.deepEqual(arrivals.waiting(), []);
});

test("Epsilon's ion battery fires on the freighter it is ordered at, though the Ripoblus are at peace with us", () => {
    const scene = new THREE.Scene();
    const epsilon = makeShip(scene, { name: 'TRANSPORT', designation: 'EPSILON_1', faction: 'IMPERIAL' });
    makeShip(scene, { name: 'MODULAR_CONVEYOR', designation: 'ASBO_1', faction: 'RIPOBLUS', z: -70, size: 30 });
    makeShip(scene, { name: 'SHUTTLE', designation: 'BEZIL', faction: 'RIPOBLUS', x: 60 });
    const shots = [];
    const laser = { boltSpeed: 2, fireFrom: (from, origin, direction, type) => shots.push(type) };
    MissionTruces({ truces: [{ sides: ['IMPERIAL', 'RIPOBLUS'] }] });
    const turrets = createTurrets({ scene, modelGroup: epsilon, config: ship(sos, 'EPSILON_1'), laser });
    for (let i = 0; i < 120; i++) turrets.fire();
    assert.ok(shots.includes('ION'), 'the ion guns on Asbo');
    assert.ok(!shots.includes('IMPERIAL'), 'its fighter guns leave the Ripoblus shuttle alone');
    setTruces([]);
    assert.ok(hostile('IMPERIAL', 'RIPOBLUS'));
});

test("the Ripoblus escort's shuttles dogfight; the Protector's officer flies his route", () => {
    assert.equal(pilotFor(ship(sos, 'BEZIL')), 'interceptor');
    assert.equal(pilotFor(ship(intercept, 'TOTEN')), 'craft');
    assert.equal(pilotFor(ship(sos, 'ASBO_1')), 'craft');
    assert.equal(ship(sos, 'ASBO_1').cargo, 'Imp. Arms');
    assert.equal(ship(intercept, 'LAB_1').cargo, 'Weapons');
});
