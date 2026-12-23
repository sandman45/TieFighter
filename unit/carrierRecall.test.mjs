// A Star Destroyer that jumps in, launches its TIEs, calls them home and
// jumps out once they are aboard (MissionArrivals' arrival.from,
// MissionWithdrawals' recall and jumpWhenAboard).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, makeShip, record } from './support/world.mjs';
import MissionTriggers from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionArrivals from '../webGL/js/scenes/campaign/MissionArrivals.js';
import MissionWithdrawals from '../webGL/js/scenes/campaign/MissionWithdrawals.js';

// jumps out at once
const quickJumps = () => {
    const jumped = [];
    return { jumped, depart(ship, options, done) { jumped.push(ship.designation); ship.arrived = false; done(); }, arrive() {} };
};

function battle({ recallAt = 60 } = {}) {
    const scene = new THREE.Scene();
    const isd = makeShip(scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 60, x: 500, piloted: false });
    const near = makeShip(scene, { name: 'VSD', designation: 'NEAR', faction: 'IMPERIAL', size: 40, x: -50 });
    const ties = [1, 2, 3].map(n => makeShip(scene, { name: 'TIE_FIGHTER', designation: `ALPHA_${n}`, faction: 'IMPERIAL', arrived: false, visible: false }));
    const configs = [
        { designation: 'HAMMER', speed: 0.3, recall: { at: recallAt }, jumpWhenAboard: true },
        ...ties.map(tie => ({ designation: tie.designation, arrival: { when: { arrived: ['HAMMER'], delay: 5 }, from: 'HAMMER' } })),
    ];
    const ships = [isd, near, ...ties];
    const triggers = MissionTriggers({ present: ['HAMMER', 'NEAR'] });
    const hyperspace = quickJumps();
    const arrivals = MissionArrivals({ ships, configs, triggers, hyperspace, scene });
    const withdrawals = MissionWithdrawals({ ships, configs, triggers, arrivals, hyperspace });
    const at = seconds => { triggers.update(seconds); arrivals.update(); withdrawals.update(); };
    return { scene, isd, near, ties, hyperspace, at };
}

test('its fighters launch from under it, not the nearer Star Destroyer', () => {
    const { isd, ties, at } = battle();
    at(0); at(6);
    ties.forEach(tie => {
        assert.equal(tie.arrived, true);
        assert.equal(tie.launchedFrom, 'HAMMER');
        assert.ok(Math.abs(tie.position.x - isd.position.x) < 40, `${tie.designation} under the Hammer`);
    });
});

test('recalled, its fighters go home; it jumps out once the last is aboard or destroyed', () => {
    const { isd, ties, hyperspace, at } = battle();
    at(0); at(6);
    at(59);
    assert.ok(ties.every(tie => !tie.withdraw), 'not yet');
    at(60);
    assert.ok(ties.every(tie => tie.withdraw && tie.goHome), 'all called home');
    assert.deepEqual(hyperspace.jumped, []);
    // one docks, one is shot down, the last still on its way
    ties[0].arrived = false; ties[0].visible = false;
    ties[1].hull = 0;
    at(70);
    assert.deepEqual(hyperspace.jumped, [], 'it waits for the third');
    ties[2].arrived = false;
    const left = record('SHIP_DEPARTED');
    at(75);
    assert.deepEqual(hyperspace.jumped, ['HAMMER']);
    assert.ok(isd.withdraw);
    assert.deepEqual(left.map(post => post.designation), ['HAMMER']);
});

test('fighters not yet launched when it recalls them stay aboard', () => {
    const { ties, at } = battle({ recallAt: 3 });
    const left = record('SHIP_DEPARTED');
    at(0);
    at(3);   // (before the 5 s after its arrival are up)
    at(10);
    assert.deepEqual(left.filter(post => post.docked === 'HAMMER').map(post => post.designation), ['ALPHA_1', 'ALPHA_2', 'ALPHA_3']);
    assert.ok(ties.every(tie => tie.arrived === false));
});
