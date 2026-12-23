// Battle 2's three-way war (data/sides.js): the Dimok and the Ripoblus are
// sides of their own, at war with each other and, unless a mission's truce
// says otherwise, with the Empire; a truce ends on its trigger.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bus } from './support/world.mjs';
import { hostile, standing, setTruces, atPeace, SIDE_COLOURS } from '../webGL/js/data/sides.js';
import { isEnemy } from '../webGL/js/ai/shipContact.js';
import { AimReticle } from '../webGL/js/HUD/aimReticle.js';
import MissionTriggers from '../webGL/js/scenes/campaign/missionTriggers.js';
import MissionTruces from '../webGL/js/scenes/campaign/MissionTruces.js';
import { craftRoster } from '../webGL/js/missionBriefing/craftRoster.js';

test('any two different sides fight, unless one is neutral', () => {
    setTruces([]);
    assert.ok(hostile('IMPERIAL', 'REBELLION'));
    assert.ok(hostile('IMPERIAL', 'DIMOK'));
    assert.ok(hostile('DIMOK', 'RIPOBLUS'));
    assert.ok(!hostile('DIMOK', 'DIMOK'));
    assert.ok(!hostile('DIMOK', 'NEUTRAL'));
    assert.ok(!hostile('IMPERIAL', undefined));
    assert.equal(standing('IMPERIAL'), 'friendly');
    assert.equal(standing('RIPOBLUS'), 'hostile');
    assert.equal(standing('NEUTRAL'), 'neutral');
    assert.ok(SIDE_COLOURS.DIMOK && SIDE_COLOURS.RIPOBLUS);
});

test('a truce keeps two sides apart, and only those two', () => {
    setTruces([['IMPERIAL', 'RIPOBLUS']]);
    assert.ok(atPeace('RIPOBLUS', 'IMPERIAL'));
    assert.ok(!hostile('IMPERIAL', 'RIPOBLUS'));
    assert.equal(standing('RIPOBLUS'), 'neutral');
    assert.ok(hostile('DIMOK', 'RIPOBLUS'), 'the Dimok still raid the convoy');
    assert.ok(!isEnemy('IMPERIAL', { faction: 'RIPOBLUS' }));
    assert.ok(isEnemy('DIMOK', { faction: 'RIPOBLUS' }));
    assert.ok(!AimReticle.isHostile({ faction: 'IMPERIAL' }, { faction: 'RIPOBLUS' }));
    assert.ok(AimReticle.isHostile({ faction: 'IMPERIAL' }, { faction: 'DIMOK' }));
    setTruces([]);
});

test('a truce ends when its trigger is met, and the next mission starts with none', () => {
    const triggers = MissionTriggers();
    const truces = MissionTruces({ truces: [{ sides: ['IMPERIAL', 'RIPOBLUS'], until: { captured: ['ASBO_1'] } }], triggers });
    triggers.update(0); truces.update();
    assert.ok(atPeace('IMPERIAL', 'RIPOBLUS'));
    bus.post('SHIP_CAPTURED', { designation: 'ASBO_1', faction: 'IMPERIAL' });
    triggers.update(1); truces.update();
    assert.ok(hostile('IMPERIAL', 'RIPOBLUS'));

    MissionTruces({ truces: [{ sides: ['IMPERIAL', 'DIMOK'] }] });
    MissionTruces({ truces: [] });
    assert.ok(hostile('IMPERIAL', 'DIMOK'));
});

test("the briefing's roster puts a side at peace with us among the neutrals", () => {
    const roster = craftRoster({
        player: { name: 'TIE_FIGHTER', designation: 'ALPHA_2' },
        imperials: [{ name: 'VSD', designation: 'PROTECTOR', faction: 'IMPERIAL' }],
        rebels: [
            { name: 'Y_WING', designation: 'ADAM_1', faction: 'DIMOK' },
            { name: 'MODULAR_CONVEYOR', designation: 'ASBO_1', faction: 'RIPOBLUS' },
        ],
        truces: [{ sides: ['IMPERIAL', 'RIPOBLUS'] }],
    });
    const side = name => roster.find(entry => entry.name === name).side;
    assert.equal(side('VSD'), 'friendly');
    assert.equal(side('MODULAR_CONVEYOR'), 'neutral');
    assert.equal(side('Y_WING'), 'enemy');
    assert.deepEqual(roster.map(entry => entry.side), ['player', 'friendly', 'neutral', 'enemy']);
});
