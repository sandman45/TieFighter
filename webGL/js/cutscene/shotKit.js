import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { craft, addEngines, flickerEngines } from '../campaignMenu/backdropModels.js';
import { firstHit } from '../utils/meshRaycast.js';
import { aim, stars } from './spaceKit.js';

// What a 3D shot is set up with: its scene, light and camera, and where things are in it.

export const SUN = 0xfff4e6, COLD = 0xb4c2ff;       // the Rebels' light, the Empire's

// a scene with its light, stars and camera
export function space({ sun = [-1, 1, 1], tint = SUN, light = 2.2, shade = 0x5868a8, shadeLight = 0.25, fov = 45, starSeed = 5, near = 0.5 } = {}) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(fov, 4 / 3, near, 24000);
    const lamp = new THREE.DirectionalLight(tint, light);
    lamp.position.set(...sun);
    const sky = stars({ seed: starSeed });
    scene.add(lamp, new THREE.AmbientLight(shade, shadeLight), sky);
    const ships = [];
    return {
        scene, camera, sun,
        async ship(name, length, { engines = false, open = true, color, nozzles, glow } = {}) {
            const made = await craft(name, length, { open });
            if (engines) {
                // (their halos hide behind hulls here: a ship this close would show them through itself)
                addEngines(made, name, { color, nozzles, scale: glow }).forEach(light => { light.material.depthTest = true; });
                ships.push(made);
            }
            scene.add(made);
            return made;
        },
        // last in every draw
        done(t) {
            sky.position.copy(camera.position);
            ships.forEach((ship, i) => ship.visible && flickerEngines(ship, t, i * 1.7, camera));
        },
    };
}

// a Star Destroyer, its engines lit
export const destroyer = (set, length, glow) => set.ship('ISD', length, { engines: true, color: 0x40a8ff, glow });

// `count` craft made by `make`, one after another
export async function several(count, make) {
    const all = [];
    for (let i = 0; i < count; i++) all.push(await make(i));
    return all;
}

// Places as the camera sees them: [right, up, ahead] of it, once `from` and `to`
// (as aim's) have it where it is at `t`, as a place in the scene
export function seenFrom(from, to) {
    const eye = new THREE.PerspectiveCamera();
    return (t, [right, up, ahead]) => {
        aim(eye, from, to, t);
        eye.updateMatrixWorld(true);
        return eye.localToWorld(new THREE.Vector3(right, up, -ahead)).toArray();
    };
}

// how high a ship's hull is at x, z (it must stand still)
export function deckAt(ship, x, z) {
    ship.updateMatrixWorld(true);
    const hit = firstHit(ship, new THREE.Raycaster(new THREE.Vector3(x, 5000, z), new THREE.Vector3(0, -1, 0)));
    return hit ? 5000 - hit.distance : 0;
}

// How much faster the TIEs fly than their paths were laid out for
export const TIE_SPEED = 1.25;
// A TIE's path at that speed, the key numbered `hold` still at its own time
// (when it fires, or goes by the camera); `lead`: with more of it before the first
export function quick(path, hold = 0, lead = false) {
    const still = path[hold][0];
    const made = path.map(([t, place]) => [still + (t - still) / TIE_SPEED, place]);
    if (lead) {
        const [[t0, a], [t1, b]] = made;
        made.unshift([t0 - (t1 - t0), a.map((n, i) => 2 * n - b[i])]);
    }
    return made;
}
