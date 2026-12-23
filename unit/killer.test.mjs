// Who destroyed a craft: SHIP_DESTROYED names the killer, and the log says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, makeShip, record, silentAudio } from './support/world.mjs';
import HitEffects from '../webGL/js/sceneSubjects/HitEffects.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import { killerText } from '../webGL/js/HUD/hud.js';

test('a craft shot down is posted with its killer\'s designation, the shooter gone or not', () => {
    const scene = new THREE.Scene();
    const effects = HitEffects(scene, silentAudio, new THREE.PerspectiveCamera());
    const red = makeShip(scene, { name: 'X_WING', designation: 'RED_2', userId: 'red-two-id', faction: 'REBELLION' });
    const alpha = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', hull: 5, maxHull: 100 });
    const beta = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'BETA_1', faction: 'IMPERIAL', hull: 5, maxHull: 100 });
    const weapons = WeaponsCollisionManager([], 'PLAYER', scene, { multiPlayer: { active: false } });
    const destroyed = record('SHIP_DESTROYED');
    weapons.applyHit([effects], { mesh: alpha }, alpha.position.clone(), 50, { shooterId: red.userId });
    scene.remove(red);
    weapons.applyHit([effects], { mesh: beta }, beta.position.clone(), 50, { shooterId: 'GOLD_1' });
    assert.deepEqual(destroyed.map(({ designation, killedBy, killer }) => [designation, killedBy, killer]),
        [['ALPHA_1', 'red-two-id', 'RED_2'], ['BETA_1', 'GOLD_1', 'GOLD_1']]);
});

test('the log\'s words for who did it', () => {
    assert.equal(killerText({ killer: 'RED_2' }, 'ALPHA_1'), ' BY RED 2');
    assert.equal(killerText({ killer: 'ALPHA_1' }, 'ALPHA_1'), ' BY YOU');
    assert.equal(killerText({ crashed: true }, 'ALPHA_1'), ' IN A COLLISION');
    assert.equal(killerText({}, 'ALPHA_1'), '');
});
