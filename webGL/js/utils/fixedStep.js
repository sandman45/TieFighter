import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// Runs the game at its own steady rate on any monitor, and smooths the picture
// between steps.

const MAX_STEPS = 10;    // per frame: a machine that can't keep up slows down rather than seizing up
const PLACED = 50;       // units in one step: put there, not flown, so not smoothed

// turns frame times into whole steps of the game
export function createStepper() {
    let owed = 0;
    return {
        // how many steps to run now (at most max: more when the game runs fast)
        steps(frameSeconds, stepSeconds, max = MAX_STEPS) {
            owed += frameSeconds;
            const due = Math.floor(owed / stepSeconds + 1e-9);
            owed = Math.max(0, owed - due * stepSeconds);
            return Math.min(due, max);
        },
        // how far the picture is from the last step but one to the last
        share: stepSeconds => Math.min(1, owed / stepSeconds),
    };
}

// draws things part way between where they were before the last step and where
// they are, then puts them back for the game to carry on from
export function createSmoothing() {
    const before = new Map();
    const shown = [];
    return {
        remember(objects) {
            before.clear();
            objects.forEach(object => before.set(object, {
                position: object.position.clone(), quaternion: object.quaternion.clone(),
            }));
        },
        show(objects, share) {
            objects.forEach(object => {
                const was = before.get(object);
                // (a backdrop, the skybox or a distant planet, is placed from the camera as drawn)
                if (!was || object.userData.backdrop || was.position.distanceTo(object.position) > PLACED) return;
                // the Euler angles are kept as they are: some ships are steered by adding to them
                shown.push({ object, position: object.position.clone(), rotation: object.rotation.clone() });
                const now = object.quaternion.clone();
                object.position.lerpVectors(was.position, object.position, share);
                THREE.Quaternion.slerp(was.quaternion, now, object.quaternion, share);
            });
        },
        restore() {
            shown.forEach(({ object, position, rotation }) => {
                object.position.copy(position);
                object.rotation.copy(rotation);
            });
            shown.length = 0;
        },
    };
}
