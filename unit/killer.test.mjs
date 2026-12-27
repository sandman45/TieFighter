// Who destroyed a craft: SHIP_DESTROYED names the killer, and the log says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, makeShip, record, silentAudio } from './support/world.mjs';
import HitEffects from '../webGL/js/sceneSubjects/HitEffects.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import LaserCannons from '../webGL/js/sceneSubjects/weapons/LaserCannons.js';
import { lossText } from '../webGL/js/scenes/campaign/playerLoss.js';
import { killerText } from '../webGL/js/HUD/hud.js';

test('a craft shot down is posted with the weapon that did it', () => {
    ['LASER', 'TURBOLASER'].forEach(weapon => {
        const scene = new THREE.Scene();
        const red = makeShip(scene, { name: 'X_WING', designation: 'RED_2', userId: 'red-two-id', faction: 'REBELLION' });
        const alpha = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', hull: 5, maxHull: 100, z: -30 });
        const lasers = LaserCannons(scene, { speed: 2.2 }, { checkCollision: () => false }, silentAudio);
        const weapons = WeaponsCollisionManager([lasers], 'PLAYER', scene, { multiPlayer: { active: false } });
        const destroyed = record('SHIP_DESTROYED');
        lasers.fireFrom(red, red.position, new THREE.Vector3(0, 0, -1), 'REBELLION', { heavy: weapon === 'TURBOLASER' });
        const subjects = [HitEffects(scene, silentAudio, new THREE.PerspectiveCamera()), { mesh: alpha }];
        for (let step = 0; step < 20; step++) { scene.updateMatrixWorld(true); weapons.checkCollision(subjects); lasers.update(); }
        assert.deepEqual(destroyed.map(loss => [loss.killer, loss.weapon]), [['RED_2', weapon]]);
    });
});

test('what became of the player, in words', () => {
    const designation = 'ALPHA_1';
    assert.equal(lossText({ designation, killer: 'RED_X_1', weapon: 'LASER' }), 'Red X 1 shot you down with a laser.');
    assert.equal(lossText({ designation, killer: 'RED_X_1', weapon: 'ADV_MISSILE' }), 'Red X 1 shot you down with an advanced missile.');
    assert.equal(lossText({ designation, crashed: true, collidedWith: 'PROTECTOR' }), 'You collided with Protector.');
    assert.equal(lossText({ designation }), 'Your craft was destroyed.');
});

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
    assert.equal(killerText({ crashed: true, collidedWith: 'GOLD_1' }, 'ALPHA_1'), ' IN A COLLISION WITH GOLD 1');
    assert.equal(killerText({}, 'ALPHA_1'), '');
});
