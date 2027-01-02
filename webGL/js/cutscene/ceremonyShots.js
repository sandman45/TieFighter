import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { person, crowd } from '../campaignMenu/backdropModels.js';
import { keyed, aim } from './spaceKit.js';
import { blinkAt } from './peopleMoves.js';
import { space, several } from './shotKit.js';
import { hangar } from './hangars.js';
import { montross, wingsBadge } from './academyShots.js';

// The graduation's ceremony (ownScenes.js), in Skystrike's hangar: Goran gives the
// graduate their wings before the ranks. In metres, the hangar's mouth at -Z. Each
// shot is drawn from its own time only, as all are; they share one hangar, so each
// puts everyone where it wants them.

const FLOOR = 0.24;                     // the dais they stand on
const APART = 0.75;                     // Goran from the graduate, as his hands are made for (imperial-people.py#PIN)
const WIDE = 17, TALL = 13, MOUTH = -17, BACK = 25;
// where a cadet's wings go, from their feet, and which way the cloth faces there (the tool prints them)
const BREAST = [0.085, 1.3555, 0.1502], CLOTH = [0.073, 0.395, 0.916];
const TURNED = Math.PI;

// Skystrike's hangar (hangars.js, its light baked), with what the bake can't have: the
// Empire's wheel on the far wall, the field over the mouth, and everyone's shadows
async function room(set) {
    const { scene } = set;
    await hangar(set, 'CEREMONY_HALL');
    // (colours as they should look: this renderer puts the gamma back)
    const looks = color => new THREE.Color(color).convertSRGBToLinear();
    const wheel = new THREE.Group(), pale = new THREE.MeshBasicMaterial({ color: looks(0x9aa6b4), side: THREE.DoubleSide });
    const arc = (near, far, a, b) => wheel.add(new THREE.Mesh(new THREE.RingBufferGeometry(near, far, 40, 1, a, b), pale));
    arc(1.85, 2.1, 0, Math.PI * 2);
    arc(0, 0.42, 0, Math.PI * 2);
    for (let i = 0; i < 6; i++) { arc(1.08, 1.6, i * Math.PI / 3 + 0.13, Math.PI / 3 - 0.26); arc(0.84, 1.09, i * Math.PI / 3 + 0.27, Math.PI / 3 - 0.54); }
    wheel.position.set(0, 9.1, BACK - 0.46);
    wheel.rotation.y = Math.PI;
    // (the field takes the glare off Montross)
    const field = new THREE.Mesh(new THREE.PlaneBufferGeometry(WIDE * 2, TALL), new THREE.MeshBasicMaterial({ color: looks(0x0a1422), transparent: true, opacity: 0.5, depthWrite: false }));
    field.position.set(0, TALL / 2, MOUTH - 0.1);
    scene.add(wheel, field);
    // the floor doesn't feel the scene's lamps, so shadows are laid on it, under its shine
    const fall = (w, d, y, z, opacity) => {
        const shadow = new THREE.Mesh(new THREE.PlaneBufferGeometry(w, d), new THREE.ShadowMaterial({ opacity, depthWrite: false }));
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.set(0, y, z);
        shadow.receiveShadow = true;
        shadow.renderOrder = -1;
        scene.add(shadow);
    };
    fall(22, 22, 0.002, 2, 0.5);
    fall(7.2, 4.6, FLOOR + 0.004, -1.7, 0.45);
}

// Who is there: Goran, the graduate, two pilots on guard, and the ranks
const FILES = [1.75, 2.85, 3.95], ROWS = [3.1, 4.3, 5.5, 6.7];
async function gathered(gold) {
    const set = space({ sun: [0.3, 1, 0.5], light: 0.12, shade: 0x8fa2c4, shadeLight: 0.15, near: 0.08, starSeed: 41 });
    const { scene, camera } = set;
    montross(scene, [-1100, -1900, -5600], 2900);
    await room(set);
    const lamp = (color, power, from, to = [0, 0, 2]) => {
        const light = new THREE.DirectionalLight(color, power);
        light.position.set(...from);
        light.target.position.set(...to);
        scene.add(light, light.target);
        return light;
    };
    // the roof's, which throws the shadows; what comes off the far wall; and Montross
    const roof = lamp(0xeaf2ff, 0.85, [3.5, 15, 7]);
    roof.castShadow = true;
    roof.shadow.mapSize.set(2048, 2048);
    Object.assign(roof.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 40 });
    roof.shadow.bias = -0.0006;
    roof.shadow.normalBias = 0.02;
    roof.shadow.radius = 3;
    // (each shot sets how much of each it wants, `lit`: a face needs its own)
    const lamps = { roof, wall: lamp(0xdfe8f5, 0.3, [-2, 3, 12]), planet: lamp(0xffb98a, 0.8, [-5, 3.5, -14]), edge: lamp(0xdfeaff, 0.45, [5, 7, -9]), key: lamp(0xfff0e2, 0, [3, 2.6, 2]) };
    const usual = Object.fromEntries(Object.entries(lamps).map(([name, { intensity }]) => [name, intensity]));
    const lit = (more = {}) => Object.entries(lamps).forEach(([name, light]) => { light.intensity = name in more ? more[name] : usual[name]; });
    const keyFrom = (from, to) => { lamps.key.position.set(...from); lamps.key.target.position.set(...to); lamps.key.target.updateMatrixWorld(); };

    // the cadets' white is made for the model viewer's light: whiter here
    const white = new Map();
    const whiten = who => who.traverse(part => {
        if (!part.material || part.material.name !== 'cloth') return;
        if (!white.has(part.material)) { const made = part.material.clone(); made.color.multiplyScalar(1.5); white.set(part.material, made); }
        part.material = white.get(part.material);
    });
    const stand = (who, x, z, turn = 0, y = 0) => {
        who.position.set(x, y, z);
        who.rotation.y = turn;
        scene.add(who);
        return who;
    };
    const goran = stand(await person('officer'), 0, -APART, 0, FLOOR);
    const graduate = stand(await person('cadet'), 0, 0, TURNED, FLOOR);
    const guards = await several(2, async i => stand(await person(i ? 'officer-b' : 'officer-a'), i ? 1.9 : -1.9, -2.6, 0, FLOOR));
    const cadets = crowd('cadet'), pilots = crowd('pilot'), ranks = [];
    for (const [row, z] of ROWS.entries()) for (const side of [-1, 1]) for (const [file, x] of FILES.entries()) {
        const kinds = row < 2 ? cadets : pilots, n = ranks.length;
        ranks.push(stand(await person(kinds[(n * 2 + row + (side > 0 ? 1 : 0)) % kinds.length]), side * x, z, TURNED + side * 0.05 + Math.sin(n * 7.3) * 0.02));
    }
    for (const side of [-1, 1]) for (const z of [-10.5, -1.5, 7.5]) {
        const ship = await set.ship('TIE_FIGHTER', 7.4);
        ship.position.set(side * 11.2, 3.7, z);
        ship.rotation.y = side * Math.PI / 2;      // noses in, to the ceremony
    }
    [graduate, ...ranks.filter(({ name }) => name.includes('cadet'))].forEach(whiten);
    const badge = wingsBadge(gold);
    badge.scale.setScalar(0.0088);
    // (made for a close-up in little light: darker, to show on white)
    const metals = new Set();
    badge.traverse(({ material }) => material && metals.add(material));
    metals.forEach(({ color, specular }) => { color.multiplyScalar(gold ? 0.9 : 0.35); specular.set(gold ? 0x4a3208 : 0x3a3e44); });
    graduate.add(badge);

    // everyone at attention and breathing; then the shot has them do what it has them do
    const everyone = [goran, graduate, ...guards, ...ranks];
    const pinned = new THREE.Vector3(...BREAST).addScaledVector(new THREE.Vector3(...CLOTH).normalize(), 0.004);
    const flat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...CLOTH).normalize());
    const hands = ['index_02_l', 'index_02_r'].map(name => goran.bone(name));
    const settle = t => {
        everyone.forEach((one, i) => {
            one.act('salute', 0);
            one.look(Math.sin(t * 0.7 + i * 2.1) * 0.012, Math.sin(t * 0.9 + i * 1.3) * 0.008);
            one.speak(0);
            one.blink(blinkAt(t, i * 3 + 2));
        });
        goran.position.set(0, FLOOR, -APART);
        goran.rotation.y = 0;
        graduate.position.set(0, FLOOR, 0);
        graduate.rotation.y = TURNED;
        badge.visible = false;
    };
    // where the badge is: on the breast, or `held` between his hands
    const wear = held => {
        badge.visible = true;
        badge.position.copy(pinned);
        badge.quaternion.copy(flat);
        if (!held || !hands[0] || !hands[1]) return;
        scene.updateMatrixWorld(true);
        const at = hands.reduce((sum, bone) => sum.add(new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld)), new THREE.Vector3()).multiplyScalar(0.5);
        badge.position.lerp(graduate.worldToLocal(at), held);
    };
    return { set, scene, camera, goran, graduate, guards, ranks, settle, wear, lit, keyFrom };
}

// (one hangar for silver, one for gold, whichever shots are in it)
const halls = new Map();
const hall = ({ gold }) => {
    if (!halls.has(!!gold)) halls.set(!!gold, gathered(!!gold));
    return halls.get(!!gold);
};
export const clearHalls = () => halls.clear();

const ease = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
// the mouth of someone saying something from one time to another
const words = (t, spoken) => spoken.reduce((open, [from, to]) => (t < from || t > to ? open
    : Math.min(1, (t - from) * 8, (to - t) * 8) * (0.16 + 0.62 * Math.abs(Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1)) + 0.14 * Math.sin(t * 23))), 0);
// look(camera's path, what it looks at, lens in degrees, { focus: what on, open })
const shotOf = play => async ({ shot }) => {
    const all = await hall(shot), { set, scene, camera, settle, lit } = all, lens = { focus: 5, open: 0, haze: 0.016, glow: 0.3 };
    return { scene, camera, lens, draw(t) {
        settle(t);
        lit();
        play(t, all, (from, to, wide, { on, open = 1, light } = {}) => {
            camera.fov = wide;
            camera.updateProjectionMatrix();
            aim(camera, from, to, t);
            lens.focus = camera.position.distanceTo(new THREE.Vector3(...keyed(on || to, t)));
            lens.open = open;
            if (light) lit(light);
        });
        set.done(t);
    } };
};

// Low down the aisle between the ranks, to the two of them before the open hangar
const assembly = shotOf((t, { goran, graduate }, look) => {
    // (a little round from each other, so that both are seen)
    graduate.position.set(0.3, FLOOR, -0.1);
    goran.position.set(-0.35, FLOOR, -0.475);
    goran.rotation.y = Math.PI / 3;
    graduate.rotation.y = Math.PI / 3 + TURNED;
    look([[0, [0.15, 0.5, 11.6]], [8, [0, 0.66, 7.9]]], [[0, [0, 2.5, -4]], [8, [0, 2.15, -4]]], 32, { on: [[0, [0, 1.5, -0.3]]], open: 0.55 });
    goran.speak(words(t, [[1.5, 4.6]]));
});

// Goran, over the graduate's shoulder
const goran = shotOf((t, { goran, keyFrom }, look) => {
    keyFrom([2.2, 2.7, 2.6], [0, 1.8, -0.75]);
    look([[0, [0.66, 1.74, 0.86]], [7, [0.57, 1.76, 0.62]]], [[0, [-0.02, 1.885, -0.75]], [7, [-0.02, 1.9, -0.75]]], 17, { on: [[0, [0, 1.93, -0.66]]], open: 1.1, light: { key: 0.42, wall: 0.16 } });
    goran.speak(0.55 * words(t, [[0.5, 3], [4, 6.3]]));      // (close to: less of it)
    // to the ranks, then back
    goran.look(-0.02 + 0.34 * ease(3.3, 3.8, t), 0.03 * Math.sin(t * 2.3) * ease(0, 0.5, t));
});

// Along the front rank, the focus going from the one beside us to those beyond
const ranks = shotOf((t, all, look) => {
    look([[0, [-4.75, 1.36, 1.75]], [5, [-4.1, 1.38, 1.55]]], [[0, [-1.9, 1.66, 3.5]], [5, [-1.5, 1.66, 3.5]]], 21,
        { on: [[0, [-3.95, 1.6, 3.05]], [1.5, [-3.95, 1.6, 3.05]], [3, [-2.85, 1.6, 3.05]]], open: 0.4, light: { wall: 0.12 } });
});

// The wings go on: the two of them; his hands, and what they leave; and a salute, returned
const PINNED = 3.1, CLOSER = 2.5, BACK_OFF = 4.95;
const pinning = shotOf((t, { goran, graduate, wear, keyFrom }, look) => {
    keyFrom([-3, 2.8, -2.4], [0, 1.6, 0]);
    if (t < CLOSER) look([[0, [-2.05, 1.5, -1.0]], [CLOSER, [-1.85, 1.52, -0.95]]], [[0, [0.02, 1.68, -0.34]]], 24, { on: [[0, [0, 1.8, -0.05]]], open: 0.9, light: { key: 0.3 } });
    else if (t < BACK_OFF) look([[CLOSER, [-0.74, 1.77, -0.50]], [3.9, [-0.70, 1.76, -0.52]], [BACK_OFF, [-0.47, 1.72, -0.68]]], [[CLOSER, [-0.10, 1.625, -0.17]], [3.9, [-0.10, 1.625, -0.17]], [BACK_OFF, [-0.075, 1.612, -0.15]]], 19, { on: [[0, [-0.085, 1.6, -0.15]]], open: 1, light: { key: 0.22 } });
    else look([[BACK_OFF, [-1.02, 1.36, -1.42]], [7.5, [-0.94, 1.37, -1.3]]], [[BACK_OFF, [0.02, 1.76, 0]]], 20, { on: [[0, [0, 1.85, -0.1]]], open: 0.95, light: { key: 0.25 } });
    goran.act('pin', t < PINNED + 0.9 ? 0.6 * ease(0, 1.1, t) + 0.4 * ease(1.5, 2.5, t) : 1 - ease(PINNED + 0.9, PINNED + 2.1, t));
    goran.look(0.05 * (1 - ease(4.2, 5, t)), 0.20 * ease(0.6, 1.4, t) * (1 - ease(PINNED + 0.9, PINNED + 1.6, t)));
    wear(1 - ease(2.1, 2.6, t));
    if (t > 5.2) { goran.act('salute', ease(5.2, 5.75, t)); graduate.act('salute', ease(5.6, 6.1, t)); }
});

// The two of them turned to face the ranks; all of Skystrike saluting; and the graduate, returning it
export const SNAP = 3.1;
const TURN = 2.85, LAST = 5.35;
const formation = shotOf((t, { goran, graduate, guards, ranks, wear, keyFrom }, look) => {
    graduate.position.set(0.42, FLOOR, -0.5);
    goran.position.set(-0.48, FLOOR, -0.55);
    graduate.rotation.y = 0;
    wear(0);
    keyFrom([2.5, 2.6, 3], [0, 1.6, -0.5]);
    if (t < TURN) look([[0, [-1.35, 1.1, 2.3]], [TURN, [-1.2, 1.12, 2.0]]], [[0, [-0.1, 1.72, -0.5]]], 25, { on: [[0, [-0.45, 1.85, -0.45]]], open: 0.8, light: { key: 0.35 } });
    else if (t < LAST) look([[TURN, [-0.03, 0.95, -3.0]], [LAST, [-0.03, 1.0, -2.75]]], [[TURN, [-0.03, 1.95, 3]]], 40, { on: [[0, [0, 1.5, 3.2]]], open: 0.3, light: { planet: 0.55 } });
    else look([[LAST, [1.12, 1.2, 1.25]], [7.5, [1.02, 1.24, 1.05]]], [[LAST, [0.32, 1.78, -0.5]]], 23, { on: [[0, [0.42, 1.88, -0.4]]], open: 1, light: { key: 0.35 } });
    goran.speak(words(t, [[0.3, 2.7]]));
    ranks.forEach((one, i) => one.act('salute', ease(SNAP, SNAP + 0.42, t - Math.abs(Math.sin(i * 12.9)) * 0.09)));
    guards.forEach(one => one.act('salute', ease(SNAP, SNAP + 0.42, t)));
    [graduate, goran].forEach((one, i) => one.act('salute', ease(SNAP + 1.2 + i * 0.2, SNAP + 1.75 + i * 0.2, t)));
});

export const CEREMONY_SHOTS = { assembly, goran, ranks, pinning, formation };
