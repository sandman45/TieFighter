import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { Reflector } from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/objects/Reflector.js';
import { person, crowd } from '../campaignMenu/backdropModels.js';
import { keyed, aim } from './spaceKit.js';
import { space, several } from './shotKit.js';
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

// the deck: plates, worn a little
function plates() {
    const size = 256, data = new Uint8Array(size * size * 3);
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const tone = Array.from({ length: 16 }, () => 0.82 + random() * 0.3);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const inX = x % 64, inY = y % 64, seam = Math.min(inX, inY) < 1 ? 0.35 : 1;
        const light = 150 * seam * tone[(y >> 6) * 4 + (x >> 6)] * (0.95 + random() * 0.1);
        data.set([light, light * 1.02, light * 1.06].map(n => Math.min(255, n)), (y * size + x) * 3);
    }
    const map = new THREE.DataTexture(data, size, size, THREE.RGBFormat);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return map;
}

// what the polished deck gives back, blurred the further up it stands from it
const SHINE = {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vAt;
        void main() { vUv = textureMatrix * vec4(position, 1.0); vec4 at = modelViewMatrix * vec4(position, 1.0); vAt = at.xyz; gl_Position = projectionMatrix * at; }`,
    fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vAt;
        void main() {
            vec2 at = vUv.xy / vUv.w; vec3 sum = vec3(0.0);
            for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) sum += texture2D(tDiffuse, at + vec2(float(i) * 0.0012, float(j) * 0.0035)).rgb;
            gl_FragColor = vec4(sum / 49.0 * color, 1.0);
        }`,
};

function hangar(scene) {
    // (colours as they should look: this renderer puts the gamma back)
    const looks = color => new THREE.Color(color).convertSRGBToLinear();
    const metal = color => new THREE.MeshStandardMaterial({ color: looks(color), roughness: 0.7, metalness: 0.1 });
    const wall = metal(0x3a4048), rib = metal(0x525a64), dark = metal(0x1e2227), lit = new THREE.MeshBasicMaterial({ color: looks(0xb4c4d8) }), edge = new THREE.MeshBasicMaterial({ color: looks(0x66b4ff) });
    const slab = (w, h, d, x, y, z, material) => {
        const mesh = new THREE.Mesh(new THREE.BoxBufferGeometry(w, h, d), material);
        mesh.position.set(x, y, z);
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
    };
    const long = BACK - MOUTH, middle = (BACK + MOUTH) / 2;
    const map = plates();
    map.repeat.set(WIDE * 2 / 8, long / 8);
    const deck = new THREE.Mesh(new THREE.PlaneBufferGeometry(WIDE * 2, long), new THREE.MeshStandardMaterial({ color: looks(0x31353c), map, roughness: 0.95, metalness: 0 }));
    deck.rotation.x = -Math.PI / 2;
    deck.position.z = middle;
    deck.receiveShadow = true;
    const shine = new Reflector(new THREE.PlaneBufferGeometry(WIDE * 2, long), { textureWidth: 1024, textureHeight: 768, shader: SHINE, color: 0x42464e });
    Object.assign(shine.material, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    shine.rotation.x = -Math.PI / 2;
    shine.position.set(0, 0.004, middle);
    scene.add(deck, shine);
    // the way down the middle of the deck
    [-1, 1].forEach(side => slab(0.09, 0.012, long - 8, side * 0.95, 0.004, middle + 4, new THREE.MeshBasicMaterial({ color: looks(0x6a7480) })));
    // walls and roof, a bay every four metres, each with its lights
    [-1, 1].forEach(side => {
        slab(0.5, TALL, long, side * (WIDE + 0.25), TALL / 2, middle, wall);
        slab(0.9, 1.1, long, side * (WIDE - 0.2), 0.55, middle, dark);
        slab(1.6, 0.35, long, side * (WIDE - 0.6), 7.6, middle, rib);
        for (let z = MOUTH + 1; z < BACK; z += 4) {
            slab(1.3, TALL, 0.7, side * (WIDE - 0.3), TALL / 2, z, rib);
            [-0.62, 0, 0.62].forEach(by => slab(0.08, 3.6, 0.26, side * (WIDE - 0.02), 4.1, z + 2 + by, lit));
            slab(0.08, 0.5, 2.2, side * (WIDE - 0.02), 9.8, z + 2, lit);
        }
    });
    slab(WIDE * 2, 0.5, long, 0, TALL + 0.25, middle, dark);
    for (let z = MOUTH + 1; z < BACK; z += 4) {
        slab(WIDE * 2, 0.8, 0.6, 0, TALL - 0.4, z, rib);
        [-9, -3, 3, 9].forEach(x => slab(3.4, 0.08, 0.5, x, TALL - 0.06, z + 2, lit));
    }
    // the far end, its ribs and lights, its blast door and the Empire's wheel over it
    slab(WIDE * 2, TALL, 0.5, 0, TALL / 2, BACK + 0.25, wall);
    slab(7.4, 5.4, 0.4, 0, 2.7, BACK - 0.1, rib);
    [-1, 1].forEach(side => [5.2, 9.2, 13.2].forEach((x, i) => {
        slab(0.8, TALL, 0.7, side * x, TALL / 2, BACK - 0.2, rib);
        [-0.62, 0, 0.62].forEach(by => i < 2 && slab(0.26, 3.6, 0.08, side * (x + 2) + by, 4.1, BACK - 0.02, lit));
    }));
    slab(WIDE * 2, 0.35, 1.2, 0, 6.4, BACK - 0.4, rib);
    [-1, 1].forEach(side => slab(3, 4.8, 0.3, side * 1.55, 2.4, BACK - 0.25, dark));
    const wheel = new THREE.Group(), pale = new THREE.MeshBasicMaterial({ color: looks(0x9aa6b4), side: THREE.DoubleSide });
    const arc = (near, far, a, b) => wheel.add(new THREE.Mesh(new THREE.RingBufferGeometry(near, far, 40, 1, a, b), pale));
    arc(1.85, 2.1, 0, Math.PI * 2);
    arc(0, 0.42, 0, Math.PI * 2);
    for (let i = 0; i < 6; i++) { arc(1.08, 1.6, i * Math.PI / 3 + 0.13, Math.PI / 3 - 0.26); arc(0.84, 1.09, i * Math.PI / 3 + 0.27, Math.PI / 3 - 0.54); }
    wheel.position.set(0, 9, BACK - 0.05);
    wheel.rotation.y = Math.PI;
    scene.add(wheel);
    // the mouth, open on space behind its field
    [-1, 1].forEach(side => { slab(3, TALL, 1, side * (WIDE - 1.5), TALL / 2, MOUTH, rib); slab(0.12, TALL - 1.6, 0.2, side * (WIDE - 3.05), TALL / 2, MOUTH + 0.5, edge); });
    slab(WIDE * 2, 1.6, 1, 0, TALL - 0.8, MOUTH, rib);
    slab(WIDE * 2 - 6, 0.1, 0.2, 0, TALL - 1.62, MOUTH + 0.5, edge);
    slab(WIDE * 2 - 6, 0.06, 0.2, 0, 0.03, MOUTH + 0.5, edge);
    // (the field takes the glare off Montross)
    const field = new THREE.Mesh(new THREE.PlaneBufferGeometry(WIDE * 2, TALL), new THREE.MeshBasicMaterial({ color: looks(0x0a1422), transparent: true, opacity: 0.5, depthWrite: false }));
    field.position.set(0, TALL / 2, MOUTH);
    scene.add(field);
    // the dais
    slab(7.2, FLOOR, 4.6, 0, FLOOR / 2, -1.7, rib);
    slab(7.3, 0.05, 4.7, 0, FLOOR * 0.45, -1.7, lit);
}

// Who is there: Goran, the graduate, two pilots on guard, and the ranks
const FILES = [1.75, 2.85, 3.95], ROWS = [3.1, 4.3, 5.5, 6.7];
async function gathered(gold) {
    const set = space({ sun: [0.3, 1, 0.5], light: 0.25, shade: 0x8fa2c4, shadeLight: 0.26, near: 0.08, starSeed: 41 });
    const { scene, camera } = set;
    montross(scene, [-1100, -1900, -5600], 2900);
    hangar(scene);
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
    lamp(0xdfe8f5, 0.52, [-2, 3, 12]);
    lamp(0xffb07a, 0.5, [-5, 3.5, -14]);
    lamp(0xeaf2ff, 0.3, [5, 7, -9]);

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
    const guards = await several(2, async i => stand(await person('pilot'), i ? 1.9 : -1.9, -2.6, 0, FLOOR));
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
    return { set, scene, camera, goran, graduate, guards, ranks, settle, wear };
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
const shotOf = play => async ({ shot }) => {
    const all = await hall(shot), { set, scene, camera, settle } = all;
    return { scene, camera, draw(t) {
        settle(t);
        play(t, all, (from, to, lens) => {
            camera.fov = lens;
            camera.updateProjectionMatrix();
            aim(camera, from, to, t);
        });
        set.done(t);
    } };
};

// Down over the ranks to the two of them, small before the open hangar
const assembly = shotOf((t, { goran }, look) => {
    look([[0, [-4.6, 6.6, 15.5]], [8, [-1.1, 2.9, 8.9]]], [[0, [0.6, 1.9, -4]], [8, [0, 1.35, -3]]], 46);
    goran.speak(words(t, [[1.5, 4.6]]));
});

// Goran, over the graduate's shoulder
const goran = shotOf((t, { goran }, look) => {
    look([[0, [0.66, 1.95, 0.95]], [7, [0.56, 1.93, 0.72]]], [[0, [-0.07, 1.86, -0.75]], [7, [-0.04, 1.87, -0.75]]], 21);
    goran.speak(words(t, [[0.5, 3], [4, 6.3]]));
    // to the ranks, then back
    goran.look(-0.02 + 0.34 * ease(3.3, 3.8, t), 0.03 * Math.sin(t * 2.3) * ease(0, 0.5, t));
});

// Along the front rank
const ranks = shotOf((t, all, look) => {
    look([[0, [-4.1, 1.72, 0.7]], [5, [-2.5, 1.68, 0.9]]], [[0, [-2.5, 1.5, 3.6]], [5, [-1.2, 1.52, 3.8]]], 34);
});

// The wings go on
const PINNED = 3.1;
const pinning = shotOf((t, { goran, graduate, wear }, look) => {
    look([[0, [-1.75, 1.78, -0.95]], [3, [-1.15, 1.72, -0.85]], [7, [-0.95, 1.72, -0.9]]], [[0, [0, 1.6, -0.3]], [3, [-0.02, 1.6, -0.2]], [7, [0, 1.63, -0.14]]], 36);
    goran.act('pin', t < PINNED + 0.9 ? 0.6 * ease(0, 1.1, t) + 0.4 * ease(1.5, 2.5, t) : 1 - ease(PINNED + 0.9, PINNED + 2.1, t));
    goran.look(0.05 * (1 - ease(4.2, 5, t)), 0.20 * ease(0.6, 1.4, t) * (1 - ease(PINNED + 0.9, PINNED + 1.6, t)));
    wear(1 - ease(2.1, 2.6, t));
    // and a salute, returned
    if (t > 5.2) { goran.act('salute', ease(5.2, 5.75, t)); graduate.act('salute', ease(5.6, 6.1, t)); }
});

// The graduate turned to face them all, and all of Skystrike saluting
export const SNAP = 3.1;
const formation = shotOf((t, { goran, graduate, guards, ranks, wear }, look) => {
    graduate.position.set(0.42, FLOOR, -0.5);
    goran.position.set(-0.48, FLOOR, -0.55);
    graduate.rotation.y = 0;
    wear(0);
    look([[0, [1.5, 1.95, -3.1]], [8, [0.5, 3.4, -4.6]]], [[0, [-0.2, 1.55, 3]], [8, [0, 1.3, 4]]], 42);
    goran.speak(words(t, [[0.3, 2.9]]));
    ranks.forEach((one, i) => one.act('salute', ease(SNAP, SNAP + 0.42, t - Math.abs(Math.sin(i * 12.9)) * 0.09)));
    guards.forEach(one => one.act('salute', ease(SNAP, SNAP + 0.42, t)));
    [graduate, goran].forEach((one, i) => one.act('salute', ease(SNAP + 1.2 + i * 0.2, SNAP + 1.75 + i * 0.2, t)));
});

export const CEREMONY_SHOTS = { assembly, goran, ranks, pinning, formation };
