// What skill adds in a fight above a veteran (pilotSkill.js#combatFor):
// longer bursts, shorter pauses, more nerve, and jinking with an enemy on
// its tail (ai/evasion.js); below it, wider shots and less nerve.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, makeShip } from './support/world.mjs';
import { combatFor, SKILLS } from '../webGL/js/data/pilotSkill.js';
import { jinked, tailThreat } from '../webGL/js/ai/evasion.js';

test('a veteran fights as every computer pilot did; below it worse, above it better, in proportion', () => {
    const plain = { burst: 3, pause: 1, aim: 1, spread: 0, nerve: 0, evade: 0 };
    [SKILLS.VETERAN, undefined].forEach(share => assert.deepEqual(combatFor(share), plain));
    const novice = combatFor(SKILLS.NOVICE), officer = combatFor(SKILLS.OFFICER);
    assert.ok(novice.spread > officer.spread && officer.spread > 0, 'the lower, the wilder');
    assert.ok(novice.pause > officer.pause && officer.pause > 1);
    assert.ok(novice.burst < 3 && novice.nerve < 0);
    // held at the ends
    assert.deepEqual(combatFor(0.1), novice);
    assert.deepEqual(combatFor(1.2), combatFor(SKILLS.TOP_ACE));
    const ace = combatFor(SKILLS.ACE), top = combatFor(SKILLS.TOP_ACE);
    assert.ok(ace.burst > 3 && top.burst > ace.burst);
    assert.ok(ace.pause < 1 && top.pause < ace.pause);
    assert.ok(ace.nerve > 0 && top.nerve > ace.nerve);
    assert.ok(ace.evade > 0 && top.evade >= ace.evade);
    // between the ranks, in proportion
    const between = combatFor((SKILLS.VETERAN + SKILLS.ACE) / 2);
    assert.ok(between.pause < 1 && between.pause > ace.pause);
});

test('an ace with an X-wing on its tail, guns on it, weaves; with none, it flies straight on', () => {
    const scene = new THREE.Scene();
    const tie = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', skill: SKILLS.TOP_ACE });
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'RED_1', faction: 'REBELLION', z: 100 });
    const point = new THREE.Vector3(0, 0, -300);
    // (the X-wing faces -Z, its nose on the TIE ahead of it)
    assert.equal(tailThreat(scene, tie), xwing);
    // (the weave starts anywhere at random, now and then near the middle: start it at its widest)
    tie.userData.jink = 30;
    const flown = jinked(scene, tie, point);
    assert.ok(flown.distanceTo(point) > 50, 'off to a side');
    // a veteran doesn't
    tie.skill = SKILLS.VETERAN;
    assert.equal(jinked(scene, tie, point), point);
    // nor an ace whose pursuer looks away
    tie.skill = SKILLS.ACE;
    xwing.rotation.y = Math.PI / 2;
    xwing.updateMatrixWorld(true);
    assert.equal(tailThreat(scene, tie), null);
    assert.equal(jinked(scene, tie, point), point);
});
