// The mission builder's WATCH: a mission run with nobody at the controls
// (watch/watchMission.js), the player's craft flown by a computer pilot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { watchConfig, OBSERVER } from '../webGL/js/watch/watchMission.js';
import { findPlayer } from '../webGL/js/ai/shipContact.js';
import { pilotFor } from '../webGL/js/utils/ModelLoader.js';
import { newDraft, toMission, craftTemplates } from '../webGL/js/missionBuilder/missionDraft.js';
import writer from '../webGL/js/missionBuilder/missionWriter.js';

const shipsOf = mission => [...(mission.imperials || []), ...(mission.rebels || [])];

test('watching, the player is an observer and the player\'s craft is flown by a computer pilot', () => {
    const original = campaign.missionCounterAttack;
    const watched = watchConfig(original);
    const players = shipsOf(watched).filter(ship => ship.playerName);
    assert.deepEqual(players.map(ship => ship.designation), [OBSERVER]);
    assert.equal(watched.player.designation, OBSERVER);
    assert.equal(players[0].observer, true);
    assert.equal(watched.watch, true);
    const standIn = shipsOf(watched).find(ship => ship.designation === original.player.designation);
    assert.equal(standIn.standIn, true);
    assert.notEqual(pilotFor(standIn), null);
    // a bomber at the mission's cargo craft: an attack run, its torpedoes and all
    assert.deepEqual(standIn.attackTarget, original.objectives.destroyDesignations);
    // the campaign's own mission is left as it was
    assert.equal(shipsOf(original).find(ship => ship.designation === original.player.designation).playerName, original.player.playerName);
    assert.equal(shipsOf(original).some(ship => ship.designation === OBSERVER), false);
});

test('a craft with orders keeps them; one without, with only fighters to destroy, dogfights and hunts them', () => {
    const mission = toMission(newDraft({ title: 'Watch', templates: craftTemplates(campaign) }), writer);
    const standIn = shipsOf(watchConfig(mission)).find(ship => ship.standIn);
    assert.equal(standIn.dogfight, true);
    assert.deepEqual(standIn.hunt, ['RED_1', 'RED_2', 'RED_3']);
    assert.equal(standIn.attackTarget, undefined);

    const ordered = JSON.parse(JSON.stringify(mission));
    shipsOf(ordered).find(ship => ship.playerName).patrol = [[0, 40, 0], [500, 40, 0]];
    const kept = shipsOf(watchConfig(ordered)).find(ship => ship.standIn);
    assert.equal(kept.dogfight, undefined);
    assert.deepEqual(kept.patrol, [[0, 40, 0], [500, 40, 0]]);
});

test('the computer pilots go for the craft that stands in for the player, never the observer', () => {
    const observer = { playerName: 'PLAYER1', designation: OBSERVER };
    const standIn = { standIn: true, designation: 'ALPHA_1' };
    assert.equal(findPlayer({ children: [observer, { designation: 'RED_1' }, standIn] }), standIn);
    // (flying it: the player's own craft)
    assert.equal(findPlayer({ children: [observer, { designation: 'RED_1' }] }), observer);
});
