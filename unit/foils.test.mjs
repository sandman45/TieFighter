import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import FighterFSM from '../webGL/js/ai/FighterFSM.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import createWingMover from '../webGL/js/utils/wingMover.js';
import { stepSeconds } from '../webGL/js/data/handling.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { controlClock, makeShip, silentAudio } from './support/world.mjs';

// a scene run by hand, a step at a time
function space(t) {
    const scene = new THREE.Scene(), clock = controlClock(t);
    return { scene, run(seconds, update) {
        for (let done = 0; done < seconds; done += stepSeconds()) { clock.advance(stepSeconds()); update(); scene.updateMatrixWorld(true); }
    } };
}

// an X-wing with real wings, flying at a target `away` units off; what its
// wings were doing is written down as it goes
function xWing(t, Fsm, away, config) {
    const world = space(t);
    const { scene } = world;
    const target = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'PREY', faction: 'IMPERIAL', z: -away, size: Fsm === FighterFSM ? 60 : 3 });
    const ship = makeShip(scene, { name: 'X_WING', designation: `FOILS_${Math.random()}`, faction: 'REBELLION' });
    const wings = createWingMover(new THREE.AnimationMixer(new THREE.Object3D()),
        new THREE.AnimationClip('Take 01', 8, [new THREE.NumberKeyframeTrack('.position[x]', [0, 4, 8], [0, 1, 0])]));
    const seen = { opened: [], foldedAtJump: null };
    const fsm = Fsm({
        scene, modelGroup: ship, warheads: null, audio: silentAudio, collisionManager: CollisionManager([]), laser: { fire() {} },
        modelConfiguration: { name: 'X_WING', faction: 'REBELLION', speed: 0.6, rollSpeed: 0.01, position: new THREE.Vector3(), present: true, weapons: campaign.missionRedAlert.rebels[0].weapons, ...config },
        hyperspace: { arrive() {}, depart() { seen.foldedAtJump = wings.closed(); } },
        foils: { fold: wings.close, folded: wings.closed, open: () => { seen.opened.push(ship.position.distanceTo(target.position)); wings.open(); } },
    });
    const run = seconds => world.run(seconds, () => { fsm.update(); wings.update(stepSeconds()); });
    return { world, ship, target, wings, fsm, run, seen };
}

test('X-wings cruise with their wings folded, and open them for the attack run', t => {
    const { run, wings, seen } = xWing(t, InterceptorFSM, 1600, { dogfight: true });
    run(3);
    assert.ok(wings.closed(), 'still far off: folded');
    run(25);
    assert.ok(seen.opened.length > 0 && !wings.closed(), 'open on the run');
    assert.ok(seen.opened[0] > 500 && seen.opened[0] <= 750, `opened ${seen.opened[0]} away`);
});

test('a torpedo run too', t => {
    const { run, wings, seen } = xWing(t, FighterFSM, 1600, { attackTarget: ['PREY'] });
    run(3);
    assert.ok(wings.closed());
    run(25);
    assert.ok(seen.opened.length > 0 && seen.opened[0] > 500, `opened ${seen.opened[0]} away`);
});

test('none jumps out until its wings are folded', t => {
    for (const Fsm of [InterceptorFSM, FighterFSM]) {
        // told to withdraw right where it jumps from, its wings wide open
        const { run, wings, fsm, seen } = xWing(t, Fsm, 400, Fsm === FighterFSM ? { attackTarget: ['PREY'] } : { dogfight: true });
        wings.setOpen();
        fsm.transition('withdraw');
        run(2);
        assert.equal(seen.foldedAtJump, null, 'not yet');
        run(20);
        assert.equal(seen.foldedAtJump, true);
    }
});

test('they stay open while there is any enemy in the battle, even one it is not after', t => {
    const { run, wings, target, world } = xWing(t, InterceptorFSM, 500, { dogfight: true });
    makeShip(world.scene, { name: 'ISD', designation: 'FAR_OFF', faction: 'IMPERIAL', size: 60, x: 2000 });   // (dogfighters leave it alone)
    run(5);
    target.hull = 0;
    run(20);
    assert.ok(!wings.closed());
});

test('with no enemy left they are folded again', t => {
    const { run, wings, target } = xWing(t, InterceptorFSM, 500, { dogfight: true });
    run(5);
    assert.ok(!wings.closed());
    target.hull = 0;
    run(20);
    assert.ok(wings.closed());
});
