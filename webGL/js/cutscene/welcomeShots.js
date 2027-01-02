import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { person, crowd, landingGear } from '../campaignMenu/backdropModels.js';
import { glowTexture } from '../utils/glow.js';
import { keyed, aim } from './spaceKit.js';
import { space, several } from './shotKit.js';
import { hangar, ranks, SHUTTLE_STAND } from './hangars.js';
import { montross } from './academyShots.js';
import { walk, wayThrough, goneBy, blinkAt } from './peopleMoves.js';

// The end of the arrival (ownScenes.js): the cadets' shuttle sets down in Skystrike's
// landing bay, and Instructor Goran meets them at its ramp. In metres, the bay's mouth
// at -Z, the shuttle's nose and ramp toward +Z. Shot through the lens (lens.js). The two
// shots share one bay, so each puts everyone where it wants them; both are drawn from
// their own time only.

const ease = (from, to, t) => THREE.MathUtils.smoothstep(t, from, to);
const words = (t, from, to) => (t < from || t > to ? 0 : Math.min(1, (t - from) * 8, (to - t) * 8) * (0.14 + 0.5 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1))));
const GORAN = [0, 4.7], LINE = 2.1, CADETS = [-1.64, -0.82, 0, 0.82, 1.64];
const PUFFS = 26;
// The cadets come down the ramp two by two, in step, and go to their places in the line.
// The ramp runs up into the hull, which hides them until they are far enough down it.
const FILES = [-0.34, -0.34, 0, 0.34, 0.34], ROWS = [0, 1, 2, 1, 0], OUT = 2, PACE = 1.2, STEP = 0.52;       // (short steps: the ramp is steep)
const WAYS = CADETS.map((x, i) => wayThrough([[FILES[i], -5.4], [FILES[i], -2.6], [FILES[i], -0.5], [FILES[i] + (x - FILES[i]) * 0.55, 0.85], [x, LINE]]));
const rampAt = (x, z) => (z > -0.35 ? 0 : z > -0.7 ? 0.24 * (-0.35 - z) / 0.35 : 2.13 + (-4 - z) * 0.573);
const comeDown = (one, i, t) => walk(one, WAYS[i], goneBy(t - OUT - ROWS[i] * STEP * 2 / PACE, WAYS[i].length, PACE), { ground: rampAt, turned: 0, step: STEP, slope: true });

async function bay() {
    const set = space({ light: 0, shade: 0x8fa2c4, shadeLight: 0.12, near: 0.1, starSeed: 41 });
    const { scene, camera } = set;
    montross(scene, [-1500, -2300, -5600], 2900);
    await hangar(set, 'LANDING_BAY');
    // (the floor doesn't feel the lamps: shadows are laid on it, clear of the lit stand)
    const shadow = new THREE.Mesh(new THREE.PlaneBufferGeometry(30, 16), new THREE.ShadowMaterial({ opacity: 0.5, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.006, 9);
    shadow.receiveShadow = true;
    shadow.renderOrder = -1;
    scene.add(shadow);
    const lamp = (color, power, from, to = [0, 0, 3]) => {
        const light = new THREE.DirectionalLight(color, power);
        light.position.set(...from);
        light.target.position.set(...to);
        scene.add(light, light.target);
        return light;
    };
    const roof = lamp(0xeaf2ff, 0.5, [5, 18, 12]);
    roof.castShadow = true;
    roof.shadow.mapSize.set(2048, 2048);
    Object.assign(roof.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 45 });
    roof.shadow.bias = -0.0006;
    roof.shadow.normalBias = 0.02;
    roof.shadow.radius = 3;
    // a warm one on faces, set by each angle
    const key = lamp(0xfff0e2, 0, [3, 3, 0]);
    const keyed3 = (power, from, to) => { key.intensity = power; key.position.set(...from); key.target.position.set(...to); key.target.updateMatrixWorld(); };

    const shuttle = await set.ship('SHUTTLE', 22, { open: false }), gear = await landingGear(shuttle);
    shuttle.rotation.y = Math.PI;
    for (const [x, z] of [[-33, -2], [-33, 9], [33, 2], [33, 13]]) {
        const tie = await set.ship('TIE_FIGHTER', 7.4);
        tie.position.set(x, 3.7, z);
        tie.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    const block = (x0, z0, files, rows) => Array.from({ length: files * rows }, (_, i) => [x0 + (i % files) * 1.15, z0 + Math.floor(i / files) * 1.3, Math.PI]);
    await ranks(scene, crowd('pilot'), [...block(-14, 15, 8, 4), ...block(6, 15, 8, 4)]);
    const stand = async (who, x, z, turn) => {
        const one = await person(who);
        one.position.set(x, 0, z);
        one.rotation.y = turn;
        scene.add(one);
        return one;
    };
    const goran = await stand('officer', ...GORAN, Math.PI);
    const aides = [await stand('officer-a', -1.7, 5.7, Math.PI), await stand('officer-b', 2.1, 5.7, Math.PI)];
    const cadets = await several(CADETS.length, i => stand(['cadet-a', 'cadet-c', 'cadet', 'cadet-b', 'cadet-c'][i], CADETS[i], LINE, 0));

    // steam, let out as the shuttle settles and as its ramp opens: [x, y, z] it starts at, where it goes, and when
    const steam = Array.from({ length: PUFFS }, (_, i) => {
        const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x9fb0c4, transparent: true, opacity: 0, depthWrite: false })), side = i % 2 ? 1 : -1;
        scene.add(puff);
        return { puff, late: (i % 13) * 0.11, from: [side * (0.9 + (i % 3) * 0.2), 2.5 - (i % 4) * 0.35, -5 + (i % 5) * 0.95], way: [side * (1.1 + (i % 4) * 0.35), -0.55, 0.5 + (i % 3) * 0.2] };
    });
    const vent = since => steam.forEach(({ puff, late, from, way }) => {
        const age = since - late;
        puff.visible = age > 0 && age < 3;
        if (!puff.visible) return;
        const out = 1 - Math.exp(-age * 1.4);
        puff.position.set(...from.map((n, k) => n + way[k] * out * 1.6));
        puff.position.y = Math.max(0.3, puff.position.y);
        puff.scale.setScalar(0.7 + out * 2.6);
        puff.material.opacity = 0.2 * Math.min(1, age * 5) * (1 - age / 3);
    });
    const lens = { focus: 10, open: 0, haze: 0.006, glow: 0.3 };
    const look = (t, from, to, degrees, { on = to, open = 0.5 } = {}) => {
        camera.fov = degrees;
        camera.updateProjectionMatrix();
        aim(camera, from, to, t);
        lens.focus = camera.position.distanceTo(new THREE.Vector3(...keyed(on, t)));
        lens.open = open;
    };
    const settle = t => [goran, ...aides, ...cadets].forEach((one, i) => {
        one.act('salute', 0);
        one.look(Math.sin(t * 0.5 + i * 2.1) * 0.012, Math.sin(t * 1.1 + i * 1.7) * 0.01);
        one.blink(blinkAt(t, i * 3 + 1));
        if (one === goran) one.speak(0);
    });
    const down = y => shuttle.position.set(SHUTTLE_STAND[0], SHUTTLE_STAND[1] + gear.stands + y, SHUTTLE_STAND[2]);
    return { set, scene, camera, lens, look, settle, vent, keyed3, shuttle, gear, goran, aides, cadets, down };
}
let made = null;
const theBay = () => made || (made = bay());
export const clearBay = () => { made = null; };
const shotOf = play => async () => {
    const all = await theBay();
    return { scene: all.scene, camera: all.camera, lens: all.lens, draw(t) {
        all.settle(t);
        play(t, all);
        all.set.done(t);
    } };
};

// In from the stars, and down, its wings folding; Goran and his officers wait
const docking = shotOf((t, { look, vent, keyed3, shuttle, gear, cadets, down }) => {
    down(keyed([[0, 6.5], [2.2, 3.6], [4.6, 0.35], [5.3, 0]], t));
    shuttle.position.z += keyed([[0, -27], [2, -9], [3.8, 0]], t);
    shuttle.rotation.x = keyed([[0, -0.05], [2.4, 0.045], [4, 0]], t);
    if (shuttle.userData.wings) shuttle.userData.wings(0);
    gear.legs((t - 0.4) / 2.6);
    gear.ramp(0);
    cadets.forEach(one => { one.visible = false; });
    keyed3(0.2, [6, 4, 2], [0, 1.5, 5]);
    vent(t - 4.9);
    look(t, [[0, [10.5, 1.15, 12.5]], [6.5, [9.2, 1.3, 11.6]]], [[0, [-3, 6.4, -12]], [3.5, [-1, 5.0, -6]], [6.5, [-0.8, 4.4, -5]]], 42, { on: [[0, [0, 4, -6]]], open: 0.15 });
});

// The ramp comes down before him, and they down it; he tells them why they are here; and they salute
const WALK = 5.1, FACE = 10.7, LINED = 14.3;
const welcome = shotOf((t, { look, vent, keyed3, shuttle, gear, goran, cadets, down }) => {
    down(0);
    shuttle.rotation.x = 0;
    gear.legs(1);
    gear.ramp(ease(0.3, 2.9, t));
    cadets.forEach((one, i) => {
        one.visible = t > OUT;
        if (t < LINED) comeDown(one, i, t);
        else {
            one.position.set(CADETS[i], 0, LINE);
            one.rotation.set(0, 0, 0);
        }
    });
    vent(t - 0.3);
    if (t < WALK) {
        keyed3(0.15, [5, 4, -2], [0, 1.5, 4]);
        look(t, [[0, [1.25, 0.95, 9.9]], [WALK, [1.1, 1.02, 9.0]]], [[0, [0.15, 2.3, -3]]], 27, { on: [[0, [0, 1.6, 4.7]], [0.8, [0, 1.6, 4.7]], [2, [0, 1.6, 0]]], open: 0.3 });
    } else if (t < FACE) {
        keyed3(0.5, [4, 4, 5], [0, 1.4, 0]);
        look(t, [[WALK, [3.3, 1.0, 3.9]], [FACE, [3.7, 1.35, 4.3]]], [[WALK, [-0.2, 1.35, -2]], [FACE, [0, 1.2, 1.6]]], 34, { on: [[WALK, [0, 1.5, -1.5]], [FACE, [0.4, 1.5, 2.1]]], open: 0.25 });
    } else if (t < LINED) {
        keyed3(0.4, [-2.5, 3, 1], [0, 1.7, 4.7]);
        look(t, [[FACE, [0.41, 1.53, 0.55]], [LINED, [0.41, 1.54, 0.85]]], [[FACE, [0.06, 1.55, 4.7]]], 14, { on: [[0, [0, 1.6, 4.6]]], open: 0.6 });
    } else {
        keyed3(0.55, [-3, 3.2, 6], [0, 1.6, 2]);
        look(t, [[LINED, [-2.95, 1.3, 4.75]], [18, [-2.7, 1.33, 4.65]]], [[LINED, [-0.62, 1.55, 1.9]]], 24, { on: [[0, [-0.82, 1.7, 2.15]]], open: 0.4 });
    }
    goran.speak(Math.max(words(t, 3.4, 7.2), words(t, FACE + 0.3, LINED - 0.4)));
    // (not before: an act puts a walker's legs and arms back)
    if (t >= LINED) cadets.forEach((one, i) => one.act('salute', ease(LINED + 0.8, LINED + 1.25, t - (i % 3) * 0.05)));
    goran.act('salute', ease(LINED + 1.6, LINED + 2.1, t));
});

export const WELCOME_SHOTS = { docking, welcome };
