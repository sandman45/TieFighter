import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { landingGear } from '../campaignMenu/backdropModels.js';
import { glowTexture } from '../utils/glow.js';
import { keyed, flyPath, aim, world } from './spaceKit.js';
import { space, several, destroyer, deckAt, SUN } from './shotKit.js';
import { gunfire, flier, spot } from './gunfire.js';

// The prologue's two cutscenes (ownScenes.js), ours from nothing: the cadets'
// arrival at Skystrike Academy, and the graduation. As spaceShots.js's, each is
// drawn from its own time only.

export const DAY = [0.8, 0.6, 0.4];                 // the sun over Montross, as in the academy's missions
function over(more = {}) {
    const set = space({ sun: DAY, tint: SUN, light: 2.1, shade: 0x8a6a58, shadeLight: 0.5, starSeed: 41, ...more });
    // the planet's own light, from below
    const glow = new THREE.DirectionalLight(0xffc8a4, 0.55);
    glow.position.set(0.1, -1, 0.35);
    set.scene.add(glow);
    return set;
}
// Montross, its storms in rust and amber
export const montross = (scene, at, radius = 3000) => scene.add(world({ radius, at, sun: DAY, sea: 0x6e2f16, land: 0x9c5226, cloud: 0xe0a468, air: 0xff9a58, cover: 0.52, seed: 31 }));
const shift = (path, [x, y, z], late = 0) => path.map(([t, [a, b, c]]) => [t + late, [a + x, b + y, c + z]]);
// The academy. Its force field and blue strips glow at full in the model, which
// this renderer makes a flat near-white: a deep blue instead (on copies, as the
// model is shared with the missions)
const GLOWS = { ForceField: [0.010, 0.036, 0.066], BlueGlow: [0.02, 0.15, 0.22] };
async function academy(set, size) {
    const station = await set.ship('PLATFORM', size), dimmed = new Map();
    station.traverse(part => {
        const { material } = part, glow = material && GLOWS[material.name];
        if (!glow) return;
        if (!dimmed.has(material)) {
            const made = material.clone();
            made.emissive.setRGB(...glow);
            made.color.multiplyScalar(0.2);        // (the sun lights it too)
            dimmed.set(material, made);
        }
        part.material = dimmed.get(material);
    });
    return station;
}
const tie = (set, size) => set.ship('TIE_FIGHTER', size);
const shuttleOf = (set, size) => set.ship('SHUTTLE', size, { engines: true, color: 0x7fb0ff });

// ── the arrival ──────────────────────────────────────────────────────────────

// Montross, the academy above it, and a shuttle of cadets going in with its escort
async function approach() {
    const set = over();
    const { scene, camera } = set;
    montross(scene, [700, -3330, -1900]);
    const station = await academy(set, 300);
    station.position.set(75, 0, -760);
    station.rotation.y = -0.5;
    const shuttle = await shuttleOf(set, 14), escort = await several(2, () => tie(set, 6));
    const way = [[0, [-13, 10, 42]], [1.8, [-9, 6, 4]], [4, [-3, 2, -50]], [7.5, [14, 3, -150]], [12.4, [44, 16, -330]]];
    const sides = [[-15, 3, 9], [15, 4, 11]].map(by => shift(way, by));
    return { scene, camera, draw(t) {
        aim(camera, [[0, [0, 3, 46]], [3, [1, 4, 30]], [12, [26, 12, -240]]], [[0, [10, -12, -300]], [4, [16, -10, -300]], [12, [62, 2, -700]]], t);
        flyPath(shuttle, way, t, { stay: true, roll: [[0, 0.12], [5, -0.08], [12, 0]] });
        escort.forEach((s, i) => flyPath(s, sides[i], t, { stay: true, roll: [[0, 0.2], [5, -0.15], [12, 0]] }));
        set.done(t);
    } };
}

// Beside the shuttle as three trainees roar over it, and round after them to the station
async function trainees() {
    const set = over({ near: 0.3, sun: [-0.7, 0.6, -0.25], shadeLight: 0.65 });
    const { scene, camera } = set;
    montross(scene, [0, -3120, 0]);
    const station = await academy(set, 300);
    station.position.set(50, 2, -700);
    station.rotation.y = 0.35;
    const shuttle = await shuttleOf(set, 14), flight = await several(3, () => tie(set, 6));
    const lead = [[1.2, [16, 34, 330]], [2.6, [8, 20, 120]], [3.5, [-1, 13, 0]], [4, [-9, 9.5, -52]], [5, [-12, 12, -140]], [6.6, [-52, 30, -235]], [9.2, [-215, 84, -250]]];
    const runs = [[0, 0, 0], [-11, 2, 15], [11, 3, 17]].map(by => shift(lead, by));
    return { scene, camera, draw(t) {
        // everything flies on together: it is the station that comes nearer
        station.position.z = -700 + t * 30;
        shuttle.position.set(0, Math.sin(t * 0.9) * 0.25, 0);
        shuttle.rotation.set(0, 0, Math.sin(t * 0.7) * 0.03);
        aim(camera, [[0, [-17, 2.5, -25]], [9, [-19, 4, -23]]], [[0, [1, 2, 4]], [3.3, [0, 4, 4]], [4.2, [-2, 7, -60]], [5.4, [4, 6, -150]], [9, [8, 7, -200]]], t);
        flight.forEach((s, i) => flyPath(s, runs[i], t, { roll: [[3, 0], [4.6, 0.15 + i * 0.1], [6.5, 0.8], [9, 0.9]] }));
        set.done(t);
    } };
}

// The academy's landing deck, 900 wide: its front arm's pad is at z 300 to 378
const PAD = 900;
async function deckOf(set) {
    const station = await academy(set, PAD);
    return { station, floor: deckAt(station, 0, 340) };
}
// TIEs drawn up on it, standing on their wings: [x, z] of each, and which way its nose is
const TIE = 12;
const drawnUp = (set, floor, places) => several(places.length, async i => {
    const s = await tie(set, TIE), [x, z, heading] = places[i];
    s.position.set(x, floor + TIE / 2, z);
    s.rotation.y = heading;
    return s;
});

// Down among the academy's TIEs: the shuttle folds its wings and lands
async function landing() {
    const set = over({ near: 0.5, sun: [0.55, 0.6, 0.75], shadeLight: 0.75 });
    const { scene, camera } = set;
    montross(scene, [-1500, -1300, -5200]);
    const { station, floor } = await deckOf(set);
    await drawnUp(set, floor, [-1, 1].flatMap(side => [0, 1, 2, 3].map(i => [side * (30 + i * 17), 322 - i * 13, -side * 0.45])));
    const shuttle = await shuttleOf(set, 30);
    const wingsTo = shuttle.userData.wings || (() => {});
    const gear = await landingGear(shuttle);
    // its feet between two of the deck's plates, and its ramp on the one ahead
    const foot = deckAt(station, 0, 323.5), rest = foot + gear.stands;
    const height = [[0, rest + 52], [2.5, rest + 34], [5, rest + 22], [7.6, rest + 15], [10, rest + 1.5], [10.8, rest]];
    const back = [[0, 386], [2.5, 352], [5, 330], [7, 325]];
    return { scene, camera, draw(t) {
        aim(camera, [[0, [-27, floor + 5, 398]], [13, [-22, floor + 6.5, 392]]], [[0, [6, floor + 44, 330]], [3, [2, floor + 31, 320]], [8, [-1, floor + 19, 318]], [13, [-2, floor + 14, 318]]], t);
        shuttle.position.set(keyed([[0, 14], [2.5, 6], [5, 0]], t), keyed(height, t), keyed(back, t));
        shuttle.rotation.set(keyed([[0, 0.05], [4, 0.09], [6.5, 0]], t), keyed([[0, 0.1], [5, 0]], t), keyed([[0, 0.1], [4, -0.04], [6, 0]], t), 'YXZ');
        wingsTo(keyed([[4.6, 1], [8, 0]], t));
        gear.legs((t - 5.6) / 3);
        gear.ramp((t - 11) / 1.9, floor - foot);
        set.done(t);
    } };
}

// The first ride: off the station and through the rings
const RINGS = [[-14, 22, -215], [-4, 4, -160], [9, 7, -105], [3, 0, -50]];
async function rings() {
    const set = over({ near: 0.3 });
    const { scene, camera } = set;
    montross(scene, [-600, -3260, -1500]);
    const station = await academy(set, 300);
    station.position.set(-175, 6, -520);
    station.rotation.y = 0.25;
    const cadet = await tie(set, 8);
    const way = [[0, [-95, 22, -350]], [1.7, RINGS[0]], [3, RINGS[1]], [4.3, RINGS[2]], [5.5, RINGS[3]], [6.3, [-4, -1.5, 2]], [6.8, [-10, -3, 40]]];
    const circles = RINGS.map((at, i) => {
        const ring = new THREE.Group(), from = RINGS[i - 1] || way[0][1], to = RINGS[i + 1] || way[5][1];
        [[0.45, 1], [1.5, 0.22]].forEach(([tube, opacity]) => ring.add(new THREE.Mesh(new THREE.TorusBufferGeometry(13, tube, 10, 72),
            new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }))));
        ring.position.set(...at);
        ring.lookAt(...at.map((n, k) => n + to[k] - from[k]));
        scene.add(ring);
        return { ring, passed: way[i + 1][0] };
    });
    return { scene, camera, draw(t) {
        aim(camera, [[0, [7, -4, 6]], [7, [4, -3, 0]]], [[0, [-12, 4, -200]], [4.5, [0, 3, -120]], [6.2, [1, 0, -60]]], t);
        flyPath(cadet, way, t, { roll: [[0, 0], [1.6, -0.5], [3, 0.2], [4.2, 0.6], [5.4, -0.5], [6.5, 0.3]] });
        // the next ring is lit, as in the exercise; each flares as it is flown through
        circles.forEach(({ ring, passed }, i) => {
            const next = i === 0 || t >= circles[i - 1].passed, since = t - passed;
            const light = since >= 0 ? Math.max(0.12, 1.5 * Math.exp(-since * 3)) : next ? 0.85 : 0.25;
            ring.children[0].material.opacity = Math.min(1, light);
            ring.children[1].material.opacity = light * 0.3;
        });
        set.done(t);
    } };
}

// ── the graduation ───────────────────────────────────────────────────────────

const RANKS = [-1, 1].flatMap(side => [0, 1, 2].flatMap(file => [0, 1, 2].map(row => [side * (24 + file * 19), 352 - row * 21, 0])));

// The academy's TIEs in their ranks, and a Star Destroyer come for its pilots
async function parade() {
    const set = over({ near: 0.5, sun: [0.55, 0.6, 0.75], shadeLight: 0.75 });
    const { scene, camera } = set;
    montross(scene, [1500, -1300, -5200]);
    const { floor } = await deckOf(set);
    await drawnUp(set, floor, RANKS);
    const ship = await destroyer(set, 1500);
    return { scene, camera, draw(t) {
        aim(camera, [[0, [-4, floor + 4, 402]], [11, [0, floor + 9, 352]]], [[0, [1, floor + 15, 300]], [4, [3, floor + 42, 250]], [11, [6, floor + 78, 200]]], t);
        ship.position.set(150, 520, keyed([[0, 640], [11, -560]], t));
        set.done(t);
    } };
}

// Nine in three threes go over, fire three times, and burst apart
const VOLLEYS = [2.9, 3.6, 4.3], BURST = 4.9;
export const SALUTE = VOLLEYS.flatMap(at => Array.from({ length: 9 }, (_, i) => [at, `T${i}`, `O${i}`, 1, 0, 0]));
async function salute() {
    const set = over({ near: 0.5, sun: [0.55, 0.6, 0.75], shadeLight: 0.75 });
    const { scene, camera } = set;
    montross(scene, [1500, -1300, -5200]);
    const { floor } = await deckOf(set);
    await drawnUp(set, floor, RANKS);
    const flight = await several(9, () => tie(set, TIE));
    const places = [[0, 0, 0], [-60, -7, 46], [60, -7, 46]].flatMap(([x, y, z]) => [[0, 0, 0], [-17, -3, 16], [17, -3, 16]].map(([a, b, c]) => [x + a, y + b, z + c]));
    const runs = places.map(([x, y, z], i) => {
        // after the last volley each goes its own way, in a fan
        const turn = (i % 3 === 0 ? 0 : i % 3 === 1 ? -1 : 1) * 0.3 + (i < 3 ? 0 : i < 6 ? -0.95 : 0.95), a = Math.sin(turn), b = Math.cos(turn);
        const at = (t, height, along) => [t, [x, floor + height + y, along + z]];
        const burst = (t, out, on) => [t, [x + a * out, floor + 182 + y + b * out, 130 + z - on]];
        return [at(0.3, 42, 540), at(1.2, 50, 420), at(2.6, 86, 295), at(3.8, 134, 205), at(BURST, 182, 130), burst(5.7, 50, 28), burst(6.8, 165, 34), burst(9.2, 480, 40)];
    });
    const lean = runs.map((_, i) => [[BURST, 0], [BURST + 1, i < 3 ? (i - 0.5) * 0.3 : i < 6 ? 1 : -1]]);
    // straight ahead of each as it fires
    const ahead = runs.map(run => { const a = keyed(run, 3.6), b = keyed(run, 3.7); return b.map((n, k) => n + (n - a[k]) * 60); });
    const fire = gunfire(scene, SALUTE, { T: flight.map((s, i) => flier(s, TIE, runs[i], lean[i])), O: ahead.map(spot) }, { length: 26, width: 0.9, flash: 10 });
    return { scene, camera, fire, draw(t) {
        aim(camera, [[0, [0, floor + 8, 432]], [9, [0, floor + 13, 424]]], [[0, [0, floor + 46, 300]], [2.6, [0, floor + 84, 200]], [5.2, [0, floor + 142, 200]], [8, [0, floor + 190, 200]]], t);
        flight.forEach((s, i) => flyPath(s, runs[i], t, { roll: lean[i] }));
        fire(t, camera);
        set.done(t);
    } };
}

// A pilot's wings, ten across: in silver, or in gold with a laurel
export function wingsBadge(gold) {
    const metal = (color, shine = 90) => new THREE.MeshPhongMaterial({ color, specular: 0x777777, shininess: shine });
    const plate = metal(gold ? 0x9a6410 : 0x66707e), rim = metal(gold ? 0x9a6410 : 0x8a5a14), dark = metal(0x020203, 40), crest = metal(0x8a929c);
    const badge = new THREE.Group();
    const solid = (shape, depth, material, z, bevel = 0.05) => {
        const mesh = new THREE.Mesh(new THREE.ExtrudeBufferGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 40 }), material);
        mesh.position.z = z;
        return mesh;
    };
    // each wing: feathers one under another, the top one longest
    [-1, 1].forEach(side => {
        const wing = new THREE.Group();
        for (let i = 0; i < 7; i++) {
            const long = 5.1 - i * 0.52 - (i > 4 ? (i - 4) * 0.35 : 0), high = 0.36, drop = -i * 0.29;
            const feather = new THREE.Shape();
            feather.moveTo(0.3, 0.42 + drop * 0.7);
            feather.bezierCurveTo(long * 0.4, 0.95 + drop, long * 0.75, 1.05 + drop, long, 1.12 + drop - i * 0.03);
            feather.quadraticCurveTo(long * 0.96, 0.86 + drop, long * 0.86, 1.08 + drop - high);
            feather.bezierCurveTo(long * 0.6, 0.98 + drop - high, long * 0.3, 0.72 + drop - high, 0.3, 0.3 + drop * 0.7 - high * 0.5);
            wing.add(solid(feather, 0.05, plate, 0.35 - i * 0.085, 0.05));
        }
        wing.scale.x = side;
        badge.add(wing);
    });
    plate.side = THREE.DoubleSide;
    // the Empire's six-spoked wheel in the middle
    const disc = new THREE.Shape().absarc(0, 0, 1.12, 0, Math.PI * 2);
    badge.add(solid(disc, 0.3, dark, 0.15));
    const ring = new THREE.Mesh(new THREE.TorusBufferGeometry(1.14, 0.1, 20, 90), rim);
    ring.position.z = 0.48;
    badge.add(ring);
    for (let i = 0; i < 6; i++) {
        // the light between the spokes
        const a = i * Math.PI / 3 + 0.16, b = (i + 1) * Math.PI / 3 - 0.16, gap = new THREE.Shape();
        gap.absarc(0, 0, 0.9, a, b, false);
        gap.absarc(0, 0, 0.44, b - 0.1, a + 0.1, true);
        gap.closePath();
        badge.add(solid(gap, 0.06, crest, 0.47, 0.02));
    }
    badge.add(solid(new THREE.Shape().absarc(0, 0, 0.2, 0, Math.PI * 2), 0.08, crest, 0.47, 0.03));
    if (gold) {
        const leaf = new THREE.Shape();
        leaf.moveTo(0, -0.3); leaf.quadraticCurveTo(0.17, 0, 0, 0.3); leaf.quadraticCurveTo(-0.17, 0, 0, -0.3);
        for (let i = 0; i < 9; i++) [-1, 1].forEach(side => {
            const a = -Math.PI / 2 + side * (0.22 + i * 0.27), made = solid(leaf, 0.04, rim, 0.56, 0.02);
            made.position.x = Math.cos(a) * 1.52;
            made.position.y = Math.sin(a) * 1.52;
            made.rotation.z = a + (side > 0 ? 0.35 : Math.PI - 0.35);
            badge.add(made);
        });
    }
    return badge;
}
// The wings themselves, in silver, or for a distinguished graduate in gold with a laurel
async function wings({ shot }) {
    const set = over({ sun: [-0.4, 0.7, 0.9], light: 0.5, shade: 0x8090b0, shadeLight: 0.22, near: 0.2 });
    const { scene, camera } = set;
    montross(scene, [0, -3350, -2200]);
    const badge = wingsBadge(shot.gold);
    badge.position.y = 0.1;
    scene.add(badge);
    const sweep = new THREE.PointLight(0xfff0d0, 0.55, 0), glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff4dd, blending: THREE.AdditiveBlending, transparent: true, depthTest: false }));
    scene.add(sweep, glint);
    return { scene, camera, draw(t) {
        aim(camera, [[0, [0, 0.9, 19]], [3, [0, 0.5, 13.6]], [9, [0, 0.3, 12.4]]], [[0, [0, 0, 0]]], t);
        badge.rotation.set(0.04, keyed([[0, -1.25], [3, -0.22], [6, 0.12], [9, 0.3]], t), 0);
        sweep.position.set(keyed([[0, -12], [3, -5], [6.5, 9], [9, 13]], t), 3.4, 5);
        // the light runs along to the tip of a wing and flashes there
        const flash = Math.exp(-(((t - 5.2) / 0.28) ** 2));
        badge.updateMatrixWorld(true);
        glint.position.copy(badge.localToWorld(new THREE.Vector3(5, 1.1, 0.4)));
        glint.scale.setScalar(0.01 + flash * 3.4);
        glint.material.opacity = flash;
        set.done(t);
    } };
}

// For a distinguished graduate only: their instructors, in Interceptors, drawn up
// in two lines and firing an arch of light over them as they fly between
const PAIRS = 6, LINE = t => 62 - t * 24;      // how far along the graduate is at a time
const pairAt = i => -12 - i * 30;
export const ARCH = Array.from({ length: PAIRS }, (_, i) => (62 - pairAt(i)) / 24 - 1.7)
    .flatMap((at, i) => [0, 0.3, 0.6].flatMap(late => [0, 1].map(side => [at + late, `T${i * 2 + side}`, `O${i * 2 + side}`, 1.5, 0, 0])));
async function guard() {
    const set = over({ near: 0.3, sun: [0.5, 0.7, 0.8], shadeLight: 0.7 });
    const { scene, camera } = set;
    montross(scene, [500, -3330, -2200]);
    const graduate = await tie(set, 8);
    const way = [[-1, [0, 0, LINE(-1)]], [0, [0, 0, LINE(0)]], [3, [0, 0, LINE(3)]], [6, [0, 0, LINE(6)]], [9, [0, 0.5, LINE(9)]], [10, [1, 8, LINE(10)]], [11, [6, 26, LINE(11)]], [12, [14, 50, LINE(12)]]];
    // noses up and in, each creeping along its own so that it has a heading
    const up = new THREE.Vector3(1, 0.85, -0.25).normalize();
    const line = [], far = [];
    for (let i = 0; i < PAIRS; i++) [-1, 1].forEach(side => {
        const at = new THREE.Vector3(side * 17, 0, pairAt(i)), nose = new THREE.Vector3(-side * up.x, up.y, up.z);
        line.push([0, 12].map(t => [t, at.clone().addScaledVector(nose, t * 0.08).toArray()]));
        far.push(at.clone().addScaledVector(nose, 230).toArray());
    });
    const guards = await several(PAIRS * 2, () => set.ship('TIE_INTERCEPTOR', 8));
    const fire = gunfire(scene, ARCH, { T: guards.map((s, i) => flier(s, 8, line[i], 0)), O: far.map(spot) }, { length: 9, width: 0.2, flash: 3.5 });
    return { scene, camera, fire, draw(t) {
        aim(camera, [[0, [7, 1, 84]], [2, [4, 3, 40]], [6, [-2.5, 4, LINE(6) + 23]], [9, [-4, 3, LINE(9) + 26]], [11, [-5, 1, LINE(11) + 52]]],
            [[0, [0, 2, 20]], [2, [0, 2, LINE(2) - 20]], [6, [0, 3.5, LINE(6) - 20]], [9, [0, 4, LINE(9) - 20]], [11, [4, 22, LINE(11)]]], t);
        guards.forEach((s, i) => flyPath(s, line[i], t, { stay: true }));
        // and a roll for the joy of it, once past the last of them
        flyPath(graduate, way, t, { stay: true, roll: [[0, 0], [8.9, 0], [9.2, 0.3], [10.3, 6], [10.7, Math.PI * 2]] });
        fire(t, camera);
        set.done(t);
    } };
}

// and the Executor, come out of hyperspace to have a look at them
export const COMES = 1.6;
const COMING = 0.6;
async function executor() {
    const set = over({ near: 1, sun: [-0.7, 0.45, 0.75], light: 1.9, shadeLight: 0.55 });
    const { scene, camera } = set;
    montross(scene, [-900, -4750, -5200]);
    const station = await academy(set, 300);
    station.position.set(-330, 0, -1150);
    station.rotation.y = 0.5;
    // twelve times a Star Destroyer's length, as in the opening
    const flagship = await set.ship('EXECUTOR', 6000, { engines: true, color: 0xffb030, glow: 1.5 });
    const nose = new THREE.Vector3(-0.42, 0, 0.91).normalize(), rest = new THREE.Vector3(900, -1050, -4700), at = new THREE.Vector3();
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xbfd8ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
    scene.add(flash);
    // the graduate, an instructor at each side
    const flight = [await tie(set, 8), ...await several(2, () => set.ship('TIE_INTERCEPTOR', 8))];
    const lead = [[2, [20, 20, 40]], [3.8, [12, 3, -24]], [5.5, [8, -5, -58]], [8.5, [3, -20, -112]], [12.5, [-8, -46, -205]]];
    const runs = [[0, 0, 0], [-13, -1, 11], [13, -1, 11]].map(by => shift(lead, by));
    return { scene, camera, draw(t) {
        const share = Math.min(1, Math.max(0, (t - COMES) / COMING)), left = (1 - share) ** 3;
        flagship.visible = share > 0;
        at.copy(rest).addScaledVector(nose, Math.max(0, t - COMES) * 55 - left * 14000);
        flagship.position.copy(at);
        flagship.lookAt(at.clone().sub(nose));
        flagship.scale.set(1, 1, 1 + left * 3);
        const since = t - COMES, burst = since < 0 ? 0 : Math.min(1, since * 10) * Math.exp(-since * 2.2);
        flash.position.copy(rest);
        flash.scale.setScalar(200 + burst * 9000);
        flash.material.opacity = burst;
        aim(camera, [[0, [0, 0, 0]], [12, [-10, 4, -26]]], [[0, [-170, -90, -1000]], [1.5, [-160, -100, -1000]], [4, [-20, -225, -1000]], [12, [0, -215, -1000]]], t);
        flight.forEach((s, i) => flyPath(s, runs[i], t, { roll: [[2, 0.5], [4.5, 0.25], [7, 0], [12, -0.15]] }));
        set.done(t);
    } };
}

// Up into the Star Destroyer's hangar
async function aboard() {
    const set = space({ sun: [0.75, -0.55, 0.3], tint: SUN, shade: 0x8a7468, shadeLight: 0.5, light: 1.6, near: 1, starSeed: 41 });
    const { scene, camera } = set;
    await destroyer(set, 1000);
    montross(scene, [1500, -4600, -4200]);
    const lamp = new THREE.PointLight(0xcfe4ff, 1.1, 260);      // the hangar's own light
    lamp.position.set(0, -125, -20);
    scene.add(lamp);
    // three, one after another; the hangar's ceiling is at -86 (spaceShots.js#launch)
    const flight = await several(3, () => tie(set, 11));
    const runs = [0, 1, 2].map(i => {
        const x = [0, 17, -17][i], late = i * 0.55 - 1.1;
        return [[-1 + late, [-30 + x * 0.6, -345, 330]], [0.6 + late, [-34 + x * 0.7, -288, 205]], [2.6 + late, [-14 + x, -205, 75]], [4 + late, [x, -142, -2]], [5.1 + late, [x, -112, -36]], [6.2 + late, [x, -100, -58 + i * 4]]];
    });
    return { scene, camera, draw(t) {
        aim(camera, [[0, [-62, -258, 184]], [6, [-32, -190, 86]]], [[0, [-12, -212, 60]], [2.2, [0, -150, 0]], [6, [0, -108, -34]]], t);
        flight.forEach((s, i) => flyPath(s, runs[i], t, { stay: true, roll: [[0, 0.25], [2.6, -0.2], [4, 0]] }));
        set.done(t);
    } };
}

// And away: the Star Destroyer turns her back on Montross and jumps
export const JUMP = 5.2;
const JUMPING = 0.55;
async function away() {
    const set = over({ near: 1 });
    const { scene, camera } = set;
    montross(scene, [-900, -3560, -2300]);
    const station = await academy(set, 300);
    station.position.set(-330, -120, -900);
    station.rotation.y = 0.9;
    const ship = await destroyer(set, 620, 1.15);
    const glow = (color, depthTest) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest }));
        scene.add(sprite);
        return sprite;
    };
    const flash = glow(0xbfd8ff, false), star = glow(0xffffff, false);
    const heading = -0.5, nose = new THREE.Vector3(-Math.sin(heading), 0.06, -Math.cos(heading)).normalize();
    const start = new THREE.Vector3(-60, 40, -430), point = new THREE.Vector3();
    return { scene, camera, draw(t) {
        const share = Math.min(1, Math.max(0, (t - JUMP) / JUMPING));
        const along = Math.min(t, JUMP) * 16 + share ** 3 * 9000;
        point.copy(start).addScaledVector(nose, along);
        ship.position.copy(point);
        ship.lookAt(point.clone().sub(nose));
        ship.scale.set(1, 1, 1 + share ** 2 * 9);
        ship.visible = share < 1;
        aim(camera, [[0, [-170, 70, 60]], [9, [-140, 60, 40]]], [[0, [-50, 30, -430]], [JUMP, [30, 34, -520]], [9, [60, 34, -560]]], t);
        // the flash, where she went
        const since = t - JUMP - JUMPING * 0.75, burst = since < 0 ? 0 : Math.min(1, since * 12) * Math.exp(-since * 1.9);
        flash.position.copy(start).addScaledVector(nose, 7000);
        star.position.copy(flash.position);
        flash.scale.setScalar(400 + burst * 9000);
        flash.material.opacity = burst;
        star.scale.setScalar(100 + burst * 2400);
        star.material.opacity = Math.min(1, burst * 1.4);
        set.done(t);
    } };
}

export const ACADEMY_SHOTS = { approach, trainees, landing, rings, parade, salute, wings, guard, executor, aboard, away };
