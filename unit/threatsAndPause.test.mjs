// The threat warning (HUD/threatWarning.js), the pause menu's objectives
// (HUD/pauseObjectives.js, from MissionObjectives and MissionGoals) and the
// power settings on the bars (hud.js#powerRate).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, makeShip } from './support/world.mjs';
import { threatsTo, threatText } from '../webGL/js/HUD/threatWarning.js';
import { pauseObjectivesHtml } from '../webGL/js/HUD/pauseObjectives.js';
import MissionObjectives, { objectiveStatus } from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionGoals, { goalStatus } from '../webGL/js/scenes/campaign/MissionGoals.js';
import { powerRate } from '../webGL/js/HUD/hud.js';

// a TIE at the origin flying toward -Z; an X-wing placed and pointed
function duel({ at, facing, chasing = false, piloted = true }) {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1' });
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'RED_1', faction: 'REBELLION', piloted, x: at[0], y: at[1], z: at[2] });
    xwing.lookAt(new THREE.Vector3(...facing));
    // (lookAt points +Z at the point: the craft fly toward -Z)
    xwing.rotateY(Math.PI);
    if (chasing) xwing.userData.chasing = player;
    scene.updateMatrixWorld(true);
    return { scene, player, xwing };
}

test('an X-wing behind you with its nose on you is on your tail and has you in its sights', () => {
    const { scene, player } = duel({ at: [0, 0, 100], facing: [0, 0, 0] });   // (guns reach 115)
    const threats = threatsTo(scene, player);
    assert.deepEqual(threats.inSights.map(s => s.designation), ['RED_1']);
    assert.deepEqual(threats.onTail.map(s => s.designation), ['RED_1']);
    assert.match(threatText(threats), /RED 1 HAS YOU IN ITS SIGHTS/);
});

test('one ahead flying away, or out of gun range, or turned aside, is no threat', () => {
    for (const setup of [
        { at: [0, 0, -150], facing: [0, 0, -1000] },      // ahead, going away
        { at: [0, 0, 2000], facing: [0, 0, 0] },          // far behind
        { at: [0, 0, 150], facing: [500, 0, 150] },       // behind, turned aside
    ]) {
        const { scene, player } = duel(setup);
        const threats = threatsTo(scene, player);
        assert.equal(threats.inSights.length + threats.onTail.length, 0, JSON.stringify(setup));
        assert.equal(threatText(threats), '');
    }
});

test('a fighter of your own side, or a disabled one, is no threat', () => {
    const { scene, player, xwing } = duel({ at: [0, 0, 100], facing: [0, 0, 0] });
    xwing.disabled = true;
    assert.equal(threatsTo(scene, player).inSights.length, 0);
    xwing.disabled = false;
    xwing.faction = 'IMPERIAL';
    assert.equal(threatsTo(scene, player).inSights.length, 0);
});

test('an enemy locking on, and a warhead homing in, come first', () => {
    const { scene, player, xwing } = duel({ at: [0, 0, 100], facing: [0, 0, 0] });
    xwing.userData.warheadLock = { target: player, state: 'locking', at: 1000 };
    let threats = threatsTo(scene, player, { now: 1200 });
    assert.deepEqual(threats.locking.map(s => s.designation), ['RED_1']);
    assert.match(threatText(threats), /RED 1 IS ATTEMPTING MISSILE LOCK/);
    // a lock not kept up is given up
    assert.equal(threatsTo(scene, player, { now: 5000 }).locking.length, 0);
    const missile = new THREE.Object3D();
    threats = threatsTo(scene, player, { now: 1200, homing: [{ mesh: missile }] });
    assert.equal(threats.missiles[0], missile);
    assert.match(threatText(threats), /MISSILE WARNING/);
});

test('the pause menu lists the primary objectives with their progress, and the goals met, failed or still to do', () => {
    const config = {
        destroyDesignations: ['RED_1', 'RED_2', 'RED_3', 'GOLD_1'],
        inspectDesignations: ['ASBO_1'],
        protectDesignations: ['FALX'],
        secondary: [{ text: 'Destroy Gold 1', destroy: ['GOLD_1'] }],
        bonus: [{ text: 'Take no damage', noDamage: true }, { text: 'Keep Asbo 1 alive', survive: ['ASBO_1'] }],
    };
    MissionObjectives({ config, playerDesignation: 'ALPHA_1', playerUserId: 'ALPHA_1', scoreless: true });
    MissionGoals({ config, playerUserId: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'RED_1', faction: 'REBELLION', killedBy: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'GOLD_1', faction: 'REBELLION', killedBy: 'RED_9' });
    bus.post('PLAYER_DAMAGED', { shields: 0, maxShields: 0, hull: 80, maxHull: 100 });

    const status = objectiveStatus();
    assert.deepEqual(status.lines.map(line => line.text), ['Destroy Red 1/3, Gold ✓ (2 of 4)', 'Inspect Asbo', 'Protect Falx']);
    assert.ok(status.lines.every(line => !line.done));
    const goals = goalStatus();
    assert.deepEqual(goals.map(goal => goal.state), ['met', 'failed', 'holding']);

    const html = pauseObjectivesHtml({ status, goals, ending: 'RETURN TO ISD VICTORIOUS AND DOCK' });
    assert.match(html, /PRIMARY OBJECTIVES/);
    assert.match(html, /SECONDARY OBJECTIVES/);
    assert.match(html, /BONUS GOALS/);
    assert.match(html, /THEN: RETURN TO ISD VICTORIOUS AND DOCK/);
    assert.match(html, /pause-obj failed[^]*Take no damage/);
    assert.match(html, /SO FAR/);

    bus.post('SHIP_DESTROYED', { designation: 'RED_2', faction: 'REBELLION' });
    bus.post('SHIP_DESTROYED', { designation: 'RED_3', faction: 'REBELLION' });
    bus.post('TARGET_IDENTIFIED', { designation: 'ASBO_1' });
    const after = objectiveStatus();
    assert.ok(after.met && after.lines.slice(0, 2).every(line => line.done));
    assert.match(pauseObjectivesHtml({ status: after, goals: goalStatus(), ending: 'DOCK' }), /OBJECTIVES COMPLETE — DOCK/);
    assert.equal(pauseObjectivesHtml({ status: null }), '', 'nothing in multiplayer');
});

test('each power setting has its rate on the bar', () => {
    assert.deepEqual([0, 1, 2, 3, 4].map(powerRate), ['▼▼', '▼', '■', '▲', '▲▲']);
    assert.equal(powerRate(null), '', 'no shields');
});
