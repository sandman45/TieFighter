// Battle 1, Missions 5 and 6, the Lulsla (the original's B1M5GM and B1M6GM),
// and the pieces they added: the player in an Assault Gunboat with ion
// cannons, a jump home in place of docking, the Rebel light cruiser, contact
// mines (Type C firing back), Container C, the Assault Transport, heavy
// rockets, transports laying mines, and the triggers the original uses for
// them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, controlClock, makeShip, record } from './support/world.mjs';
import { element } from './support/page.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import { createTurrets } from '../webGL/js/ai/turrets.js';
import { createRetaliation } from '../webGL/js/ai/retaliate.js';
import { fighterInFight } from '../webGL/js/ai/shipContact.js';
import MissionTriggers from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionGoals, { missionGoalResults } from '../webGL/js/scenes/campaign/MissionGoals.js';
import HyperspaceHome from '../webGL/js/controls/HyperspaceHome.js';
import { ION_CRAFT } from '../webGL/js/controls/FlyControls.js';
import { returnOrder, setHyperspaceHome, setDockName } from '../webGL/js/HUD/hud.js';
import { shipStats, sizeClass, sizeClassDivisor, hasHyperdrive } from '../webGL/js/data/shipStats.js';
import { warheadLoadout, warheadDamage, WARHEADS } from '../webGL/js/data/warheadStats.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { stepSeconds } from '../webGL/js/data/handling.js';

const cruiser = campaign.missionAttackCruiser;
const lulsla = campaign.missionDestroyLulsla;
const shipsOf = mission => [...mission.imperials, ...mission.rebels];
const configIn = mission => designation => shipsOf(mission).find(ship => ship.designation === designation);
const countIn = mission => prefix => shipsOf(mission).filter(ship => ship.designation.startsWith(`${prefix}_`)).length;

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
const gameSeconds = seconds => seconds / stepSeconds() / 60;

test('the new craft, from the original\'s craft table', () => {
    // the Lt Calamari Cruiser (CRL): 8000 / 8000, 13.3 MGLT, a cruiser's size class
    assert.deepEqual([shipStats('LIGHT_CRUISER').shields, shipStats('LIGHT_CRUISER').hull], [800, 800]);
    assert.equal(sizeClassDivisor('LIGHT_CRUISER'), 16);
    // the Assault Transport (ATR) 10000 / 10000; Container C 500 / 500
    assert.deepEqual([shipStats('ASSAULT_TRANSPORT').shields, shipStats('ASSAULT_TRANSPORT').hull], [1000, 1000]);
    assert.deepEqual([shipStats('CONTAINER').shields, shipStats('CONTAINER').hull, sizeClass('CONTAINER')], [50, 50, 1]);
    // a mine: no shields, a small hull, never jumps out, not a fighter to chase
    assert.deepEqual([shipStats('MINE').shields, shipStats('MINE').hull], [0, 50]);
    assert.deepEqual([hasHyperdrive('MINE'), hasHyperdrive('CONTAINER'), hasHyperdrive('LIGHT_CRUISER')], [false, false, true]);
    const scene = new THREE.Scene();
    assert.equal(fighterInFight(makeShip(scene, { name: 'MINE' })), false);
    assert.equal(fighterInFight(makeShip(scene, { name: 'X_WING' })), true);
    // the heavy rocket (0x97): 35000, speed 175, half a launcher's count
    assert.deepEqual([WARHEADS.HEAVY_ROCKET.damage, WARHEADS.HEAVY_ROCKET.speed], [35000, 175]);
    assert.equal(warheadDamage('HEAVY_ROCKET', 'LIGHT_CRUISER'), 218.75);
    assert.deepEqual(warheadLoadout('TRANSPORT', 'HEAVY_ROCKET', { launchers: 2, perLauncher: 4 }), { type: 'HEAVY_ROCKET', count: 4 });
    // the gunboat: 16 concussion missiles, and ion cannons beside its lasers
    assert.deepEqual(warheadLoadout('GUN_BOAT'), { type: 'MISSILE', count: 16 });
    assert.ok(ION_CRAFT.includes('GUN_BOAT'));
});

test('triggers: a craft that has dropped its load, one badly damaged, and the primary goals met', () => {
    const triggers = MissionTriggers({ present: [] });
    assert.equal(triggers.met({ droppedOff: ['MODD'] }), false);
    bus.post('SHIP_DROPPED_OFF', { designation: 'MODD' });
    assert.equal(triggers.met({ droppedOff: ['MODD'] }), true);
    // half the hull gone (shields alone don't count)
    const damaged = { badlyDamaged: ['LULSLA'] };
    bus.post('TARGET_DAMAGED', { designation: 'LULSLA', shields: 0, hull: 500, maxHull: 800 });
    assert.equal(triggers.met(damaged), false);
    bus.post('TARGET_DAMAGED', { designation: 'LULSLA', shields: 0, hull: 400, maxHull: 800 });
    assert.equal(triggers.met(damaged), true);
    assert.equal(triggers.met({ objectivesMet: true }), false);
    bus.post('MISSION_OBJECTIVES_MET');
    assert.equal(triggers.met({ objectivesMet: true }), true);
});

test('a transport lays its load at the end of its run, then goes on', t => {
    const world = space(t);
    const modd = makeShip(world.scene, { name: 'TRANSPORT', designation: 'MODD' });
    const dropped = record('SHIP_DROPPED_OFF');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: modd, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, route: [[0, 0, -100], [0, 0, -200]], dropOff: true, then: 'hold' },
    });
    world.run(gameSeconds(1), () => fsm.update());
    assert.equal(dropped.length, 0);
    world.run(gameSeconds(5), () => fsm.update());
    assert.deepEqual(dropped.map(post => post.designation), ['MODD']);
    world.run(gameSeconds(2), () => fsm.update());
    assert.equal(dropped.length, 1);
});

test('a mine is simply there when laid: no jump', t => {
    const world = space(t);
    const mine = makeShip(world.scene, { name: 'MINE', designation: 'MINE_A_1' });
    const triggers = MissionTriggers({ present: [] });
    const arrived = record('SHIP_ARRIVED');
    const arrivals = MissionArrivals({
        ships: [mine], triggers, hyperspace: world.hyperspace, scene: world.scene,
        configs: [{ designation: 'MINE_A_1', arrival: { when: { droppedOff: ['MODD'] }, appear: true } }],
    });
    world.run(0.5, time => { triggers.update(time); arrivals.update(time); });
    assert.deepEqual([mine.visible, mine.arrived], [false, false]);
    bus.post('SHIP_DROPPED_OFF', { designation: 'MODD' });
    arrivals.update();
    assert.deepEqual([mine.visible, mine.arrived, mine.jumping], [true, true, undefined]);
    assert.deepEqual(arrived.map(post => post.designation), ['MINE_A_1']);
});

test('a mine\'s gun fires at fighters and transports alike; a battery for named ships fires at mines', () => {
    const scene = new THREE.Scene();
    const mine = makeShip(scene, { name: 'MINE', designation: 'MX_A_1', faction: 'REBELLION' });
    makeShip(scene, { name: 'TRANSPORT', designation: 'SIGMA_1', faction: 'IMPERIAL', z: 60 });
    const shots = [];
    const laser = { fireFrom: (from, at, direction) => shots.push(from), boltSpeed: 2 };
    createTurrets({ scene, modelGroup: mine, config: { turrets: { targets: 'any' } }, laser }).fire();
    assert.equal(shots.length, 1);
    // the assault transports' guns for the mines (size class 0, no fighter)
    const charity = makeShip(scene, { name: 'ASSAULT_TRANSPORT', designation: 'CHARITY_1', faction: 'IMPERIAL', x: 60 });
    createTurrets({ scene, modelGroup: charity, config: { turrets: { targets: ['MX_A_1'] } }, laser }).fire();
    assert.equal(shots.length, 2);
    // and a fighters' battery leaves the mine alone
    createTurrets({ scene, modelGroup: charity, config: { turrets: { targets: 'fighters' } }, laser }).fire();
    assert.equal(shots.length, 2);
});

test('a Type C mine launches its one warhead at whoever shoots it', () => {
    const scene = new THREE.Scene();
    const mine = makeShip(scene, { name: 'MINE', designation: 'RQ_A_1', faction: 'REBELLION', warheads: 1, warheadType: 'MISSILE' });
    const tau = makeShip(scene, { name: 'GUN_BOAT', designation: 'TAU_1', faction: 'IMPERIAL', z: 200 });
    const launched = [];
    const warheads = { launch: (shooter, target) => { launched.push(target.designation); shooter.warheads--; return {}; } };
    const retaliation = createRetaliation({ scene, modelGroup: mine, warheads });
    retaliation.update();
    assert.deepEqual(launched, []);
    bus.post('SHOT_HIT', { shooterId: 'TAU_1', designation: 'RQ_A_1' });
    retaliation.update();
    assert.deepEqual(launched, ['TAU_1']);
    // spent: a second hit brings nothing
    for (let i = 0; i < 100; i++) retaliation.update();
    bus.post('SHOT_HIT', { shooterId: 'TAU_1', designation: 'RQ_A_1' });
    for (let i = 0; i < 100; i++) retaliation.update();
    assert.equal(launched.length, 1);
});

test('with no mothership, G jumps the player home once the goals are met', t => {
    const world = space(t);
    const player = makeShip(world.scene, { name: 'GUN_BOAT', designation: 'TAU_1', faction: 'IMPERIAL', arrived: true });
    const complete = record('MISSION_COMPLETE');
    const home = HyperspaceHome({ playerMesh: player, flyControls: { speed: 0.3 }, hyperspace: world.hyperspace });
    home.update();
    assert.equal(element('dock-prompt').style.visibility, 'hidden');
    home.attemptDock();
    world.run(3);
    assert.equal(complete.length, 0);
    bus.post('MISSION_OBJECTIVES_MET');
    home.update();
    assert.equal(element('dock-prompt').style.visibility, 'visible');
    assert.match(element('dock-prompt').innerHTML, /HYPERSPACE HOME/);
    home.attemptDock();
    assert.equal(player.jumping, true);
    world.run(3);
    assert.equal(complete.length, 1);
    // the HUD's orders say so
    setHyperspaceHome(true);
    assert.equal(returnOrder(), 'HYPERSPACE HOME');
    setHyperspaceHome(false);
    setDockName('FRG FOGGER');
    assert.equal(returnOrder(), 'RETURN TO FRG FOGGER AND DOCK');
    setDockName();
});

test('a disable goal is met by the craft being disabled, or captured since', () => {
    const goals = MissionGoals({ config: { secondary: [{ text: 'disable', disable: ['DERRIS_2'] }] }, playerUserId: 'TAU_1' });
    assert.equal(missionGoalResults().secondary, false);
    bus.post('SHIP_DISABLED', { designation: 'DERRIS_2' });
    assert.equal(missionGoalResults().secondary, true);
    MissionGoals({ config: { secondary: [{ text: 'disable', disable: ['DERRIS_2'] }] }, playerUserId: 'TAU_1' });
    bus.post('SHIP_CAPTURED', { designation: 'DERRIS_2' });
    assert.equal(missionGoalResults().secondary, true);
    assert.ok(goals);
});

test('Attack Rebel Lt. Cruiser as the original has it: the screen, the waves, the goals', () => {
    const config = configIn(cruiser), count = countIn(cruiser);
    assert.equal(cruiser.player.name, 'GUN_BOAT');
    assert.equal(cruiser.objectives.hyperspaceHome, true);
    assert.equal(config('TAU_2').wingman.leader, 'TAU_1');
    // the starfighter screen: 3 X-wings, 6 B-wings, 5 A-wings, all to be destroyed
    assert.deepEqual(['RED_X', 'GOLD_B', 'BLUE_A', 'RED_A'].map(count), [3, 6, 2, 3]);
    assert.equal(cruiser.objectives.destroyDesignations.length, 14);
    // Blue's X-wings: four waves of five once the screen is down (the bonus goal)
    assert.equal(count('BLUE_X'), 20);
    assert.deepEqual(config('BLUE_X_1').arrival.when, { objectivesMet: true, delay: 20 });
    assert.deepEqual(cruiser.objectives.bonus[0].destroy.length, 20);
    // the Emperor's goal: inspect the three containers
    assert.deepEqual(cruiser.objectives.secondary[0].inspect, ['C440_1', 'C440_2', 'C440_3']);
    // the second wave at +300 s: Psi and Epsilon with Sigma's torpedo transports
    ['PSI_1', 'EPSILON_1', 'SIGMA_1'].forEach(d => assert.deepEqual(config(d).arrival.when, { at: 300 }, d));
    assert.deepEqual(config('SIGMA_1').attackTarget, ['LULSLA']);
    assert.equal(pilotFor(config('SIGMA_1')), 'fighter');
    // the supply transports lay mines: Type A from Modd, Type C from Leven
    assert.equal(config('MODD').dropOff, true);
    assert.deepEqual(config('MINE_A_1').arrival.when, { droppedOff: ['MODD'] });
    assert.equal(config('MINE_C_1').retaliate, true);
    assert.equal(config('MINE_A_1').retaliate, undefined);
    assert.equal(pilotFor(config('MINE_A_1')), 'craft');
    // the cruiser holds; the shuttles leave her if she is crippled
    assert.equal(pilotFor(config('LULSLA')), 'craft');
    assert.deepEqual(config('ESCAPE_1').arrival.when, { badlyDamaged: ['LULSLA'], delay: 10 });
});

test('Destroy the Lulsla as the original has it: the minefield, the rockets, the evacuation', () => {
    const config = configIn(lulsla), count = countIn(lulsla);
    assert.equal(lulsla.player.name, 'GUN_BOAT');
    assert.deepEqual(lulsla.objectives.destroyDesignations, ['LULSLA']);
    assert.deepEqual(lulsla.objectives.noEscape, ['LULSLA']);
    // 26 mines, thirteen pairs; Type C at MX-C and RQ-A, B and F
    const mines = shipsOf(lulsla).filter(ship => ship.name === 'MINE');
    assert.equal(mines.length, 26);
    assert.deepEqual(mines.filter(m => m.retaliate).map(m => m.designation),
        ['MX_C_1', 'MX_C_2', 'RQ_A_1', 'RQ_A_2', 'RQ_B_1', 'RQ_B_2', 'RQ_F_1', 'RQ_F_2']);
    // every mine clear of the cruiser's hull
    const centre = config('LULSLA').position;
    mines.forEach(m => assert.ok(Math.hypot(m.position.x - centre.x, m.position.z - centre.z) >= 119, m.designation));
    // the rocket transports, three waves each
    assert.deepEqual([count('SIGMA'), count('OMEGA')], [3, 3]);
    assert.equal(config('SIGMA_1').warhead, 'HEAVY_ROCKET');
    assert.deepEqual(config('SIGMA_2').arrival.when.all[0].destroyed, ['SIGMA_1']);
    // she waits the original's 55 units, then gets under way and jumps out
    assert.equal(config('LULSLA').waitFirst, Math.round(55 * 4.72));
    assert.equal(config('LULSLA').then, 'depart');
    // the goals: the fleeing transports destroyed, the commander's shuttle
    // disabled (secondary), every mine and the shuttle captured (bonus)
    assert.deepEqual(lulsla.objectives.secondary.map(g => g.destroy || g.disable),
        [['STARWAY_1', 'STARWAY_2', 'GARGON_1', 'GARGON_2'], ['DERRIS_2']]);
    assert.equal(lulsla.objectives.bonus[0].destroy.length, 26);
    assert.deepEqual(lulsla.objectives.bonus[1].captured, ['DERRIS_2']);
    assert.equal(config('DERRIS_2').cargo, 'Commander');
    // Zack comes to board the shuttle once it is disabled
    assert.deepEqual(config('ZACK_1').arrival.when, { disabled: ['DERRIS_2'] });
    assert.equal(config('ZACK_1').board.target, 'DERRIS_2');
    // Charity's assault transports turn their guns on the mines
    assert.equal(config('CHARITY_1').turrets[0].targets.length, 26);
});

test('both missions are open in Battle 1, flown in the Assault Gunboat', () => {
    const rows = battles[1].missions.filter(m => ['missionAttackCruiser', 'missionDestroyLulsla'].includes(m.key));
    assert.deepEqual(rows.map(m => m.craft), ['ASSAULT GUNBOAT', 'ASSAULT GUNBOAT']);
    assert.equal(cruiser.active && lulsla.active, true);
});
