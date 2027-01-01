import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import createWingMover from '../webGL/js/utils/wingMover.js';

// a wing that goes from 0 to 90 (open) and back over an 8 second clip
function craft() {
    const wing = new THREE.Object3D();
    const clip = new THREE.AnimationClip('Take 01', 8, [new THREE.NumberKeyframeTrack('.position[x]', [0, 4, 8], [0, 90, 0])]);
    return { wing, wings: createWingMover(new THREE.AnimationMixer(wing), clip) };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a}, not ${b}`);

test('wings open all the way and stay there, however fast or slow the game runs', () => {
    for (const step of [1 / 90, 0.1, 0.7, 20]) {
        const { wing, wings } = craft();
        wings.open();
        for (let t = 0; t < 30; t += step) wings.update(step);
        near(wing.position.x, 90);
        wings.close();
        for (let t = 0; t < 30; t += step) wings.update(step);
        near(wing.position.x, 0);
        wings.open();
        for (let t = 0; t < 30; t += step) wings.update(step);
        near(wing.position.x, 90);
    }
});

test('a shuttle met in flight has its wings down already, and told again keeps them so', () => {
    const { wing, wings } = craft();
    wings.setOpen();
    near(wing.position.x, 90);
    wings.open();
    wings.update(0.5);
    near(wing.position.x, 90);
    wings.close();
    wings.update(2);
    near(wing.position.x, 45);
});

test('a pause part way does not leave them there', async () => {
    const { wing, wings } = craft();
    wings.open();
    wings.update(1);
    await new Promise(done => { setTimeout(done, 50).ref(); });
    near(wing.position.x, 22.5);
    for (let t = 0; t < 4; t += 0.1) wings.update(0.1);
    near(wing.position.x, 90);
});
