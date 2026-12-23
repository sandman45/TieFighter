// Flying to nav points, and triggers on reaching them: a route or patrol
// point may name a craft (a nav buoy), and { reached, nav } is met once the
// craft named come near it (or fly a route point naming it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, controlClock, makeShip, record } from './support/world.mjs';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import CraftFSM from '../webGL/js/ai/CraftFSM.js';
import { routePoint } from '../webGL/js/ai/routePoints.js';
import MissionTriggers, { NAV_RANGE } from '../webGL/js/scenes/campaign/missionTriggers.js';
import { stepSeconds } from '../webGL/js/data/handling.js';
import { newDraft, validate, removeCraft, renameCraft } from '../webGL/js/missionBuilder/missionDraft.js';
import { triggerKind } from '../webGL/js/missionBuilder/forms.js';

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

test('a route point naming a nav buoy is wherever the buoy is; gone, it is nothing', () => {
    const scene = new THREE.Scene();
    const buoy = makeShip(scene, { name: 'NAV_BUOY', designation: 'NAV_1', x: 300, z: -400 });
    assert.deepEqual(routePoint(scene, 'NAV_1').toArray(), [300, 0, -400]);
    assert.deepEqual(routePoint(scene, [1, 2, 3]).toArray(), [1, 2, 3]);
    buoy.hull = 0;
    assert.equal(routePoint(scene, 'NAV_1'), null);
});

test('a craft flies its route to a nav buoy and posts reaching it, then its route\'s end', t => {
    const world = space(t);
    makeShip(world.scene, { name: 'NAV_BUOY', designation: 'NAV_1', x: 0, z: -150 });
    const ship = makeShip(world.scene, { name: 'TRANSPORT', designation: 'OMEGA_1' });
    const reached = record('SHIP_REACHED');
    const fsm = CraftFSM({
        scene: world.scene, modelGroup: ship, hyperspace: world.hyperspace, laser: {},
        modelConfiguration: { speed: 1, turnRate: 0.05, route: ['NAV_1', [0, 0, -300], 'NAV_GONE'], then: 'hold' },
    });
    world.run(gameSeconds(1), () => fsm.update());
    assert.equal(reached.length, 0);
    world.run(gameSeconds(6), () => fsm.update());
    // NAV_GONE isn't in the battle: skipped, and never posted as reached
    assert.deepEqual(reached.map(({ designation, nav }) => [designation, nav]), [['OMEGA_1', 'NAV_1'], ['OMEGA_1', undefined]]);
    assert.ok(ship.position.z < -250, 'it went on to the next point');
    assert.equal(fsm.state, 'hold');
});

test('reached: met once the craft come within range of the nav point, and stays met', () => {
    const scene = new THREE.Scene();
    makeShip(scene, { name: 'NAV_BUOY', designation: 'NAV_2', x: 1000, z: 0 });
    const alpha = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL' });
    const beta = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'BETA_1', faction: 'IMPERIAL' });
    const triggers = MissionTriggers({ scene, present: ['NAV_2', 'ALPHA_1', 'BETA_1'] });
    const both = { reached: ['ALPHA_1', 'BETA_1'], nav: 'NAV_2' };
    const any = { reached: ['ALPHA_1', 'BETA_1'], nav: 'NAV_2', count: 1 };
    const close = { reached: ['ALPHA_1'], nav: 'NAV_2', range: 20 };
    assert.equal(triggers.met(any), false);
    alpha.position.set(1000 - NAV_RANGE + 10, 0, 0);
    assert.equal(triggers.met(any), true);
    assert.equal(triggers.met(both), false);
    assert.equal(triggers.met(close), false, 'its own range is closer');
    // gone again: still reached
    alpha.position.set(0, 0, 0);
    beta.position.set(1000, 0, 50);
    assert.equal(triggers.met(both), true);
});

test('reached with no nav point: the end of the craft\'s route', () => {
    const triggers = MissionTriggers({ present: [] });
    const done = { reached: ['MODD'] };
    assert.equal(triggers.met(done), false);
    bus.post('SHIP_REACHED', { designation: 'MODD', nav: 'NAV_1' });
    assert.equal(triggers.met(done), false, 'a point on the way is not the end');
    assert.equal(triggers.met({ reached: ['MODD'], nav: 'NAV_1' }), true);
    bus.post('SHIP_REACHED', { designation: 'MODD' });
    assert.equal(triggers.met(done), true);
});

test('the builder: a reached trigger is its own kind, and routes to nav points are checked, renamed and removed', () => {
    assert.equal(triggerKind({ reached: ['ALPHA_1'], nav: 'NAV_1', range: 100, delay: 2 }), 'reached');
    assert.equal(triggerKind({ destroyed: ['A'], nav: 'NAV_1' }), 'advanced');
    const draft = newDraft();
    const ships = [...draft.imperials, ...draft.rebels];
    const nav = ships.find(ship => ship.name === 'NAV_BUOY');
    const rebel = ships.find(ship => ship.faction === 'REBELLION');
    rebel.route = [nav.designation, [0, 0, 0]];
    assert.ok(validate(draft).ok, validate(draft).errors.join('; '));
    rebel.route = ['NAV_99'];
    assert.ok(validate(draft).errors.some(error => /NAV_99/.test(error)));
    rebel.route = [nav.designation];
    rebel.arrival = { when: { reached: [draft.imperials[0].designation], nav: nav.designation } };
    const renamed = renameCraft(draft, nav.designation, 'NAV_7');
    const after = mission => [...mission.imperials, ...mission.rebels].find(ship => ship.designation === rebel.designation);
    assert.deepEqual(after(renamed).route, ['NAV_7']);
    assert.equal(after(renamed).arrival.when.nav, 'NAV_7');
    assert.deepEqual(after(removeCraft(draft, nav.designation)).route, []);
});
