import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { glowTexture } from '../utils/glow.js';
import { boltGeometry } from '../utils/laserBolt.js';

// What the opening's 3D shots (spaceShots.js) are made of. Everything here is
// placed from the shot's own time and nothing else, never from the time since
// the last frame, so a shot looks the same at a given moment however it was
// reached, and keeps with the voices.

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function seeded(seed) {
    let state = seed * 16807 % 2147483647 || 1;
    return () => (state = state * 16807 % 2147483647) / 2147483647;
}

const smooth = x => x * x * (3 - 2 * x);

// the value at `t` of keys [[time, value or list of values], ...]: a smooth
// curve through them (Catmull-Rom, by time), still before the first and after the last
export function keyed(keys, t) {
    const last = keys.length - 1;
    const list = Array.isArray(keys[0][1]);
    const at = i => (list ? keys[i][1] : [keys[i][1]]);
    const give = values => (list ? values : values[0]);
    if (t <= keys[0][0]) return give(at(0));
    if (t >= keys[last][0]) return give(at(last));
    let i = 0;
    while (t >= keys[i + 1][0]) i++;
    const [t0, t1] = [keys[i][0], keys[i + 1][0]], span = t1 - t0, s = (t - t0) / span;
    const a = at(i), b = at(i + 1);
    const slope = (j, n) => {
        const from = Math.max(0, j - 1), to = Math.min(last, j + 1);
        return (at(to)[n] - at(from)[n]) / (keys[to][0] - keys[from][0]);
    };
    const s2 = s * s, s3 = s2 * s;
    return give(a.map((value, n) => (2 * s3 - 3 * s2 + 1) * value + (s3 - 2 * s2 + s) * span * slope(i, n)
        + (3 * s2 - 2 * s3) * b[n] + (s3 - s2) * span * slope(i + 1, n)));
}

// A craft along a path of [[time, [x, y, z]], ...], nose first (its own nose is
// -Z), rolled by `roll` (keys, or a number, in radians); seen only between the
// path's first and last times
const ahead = V(), level = V(0, 1, 0), turn = new THREE.Matrix4(), rolled = new THREE.Quaternion(), NOSE = V(0, 0, 1);
export function flyPath(ship, path, t, { roll = 0, stay = false } = {}) {
    ship.visible = stay || (t >= path[0][0] && t <= path[path.length - 1][0]);
    if (!ship.visible) return;
    const end = path[path.length - 1][0];
    const now = Math.min(Math.max(t, path[0][0]), end - 0.02);
    ship.position.fromArray(keyed(path, now));
    ahead.fromArray(keyed(path, now + 0.02)).sub(ship.position);
    if (ahead.lengthSq() > 1e-10) {
        turn.lookAt(V(), ahead, level);
        ship.quaternion.setFromRotationMatrix(turn);
        ship.quaternion.multiply(rolled.setFromAxisAngle(NOSE, Array.isArray(roll) ? keyed(roll, t) : roll));
    }
}

// The camera from [[time, [x, y, z]]] looking at [[time, [x, y, z]]]
export function aim(camera, from, to, t) {
    camera.position.fromArray(keyed(from, t));
    camera.lookAt(...keyed(to, t));
}

// stars round the camera, wherever it is (place `group` on it)
export function stars({ count = 2600, seed = 5, radius = 9000 } = {}) {
    const random = seeded(seed), group = new THREE.Group();
    // a few bright ones among many faint
    [[count, 1.6, 0.6], [count / 8, 2.6, 1]].forEach(([n, size, light]) => {
        const positions = [], colours = [];
        for (let i = 0; i < n; i++) {
            const at = V(random() - 0.5, random() - 0.5, random() - 0.5);
            if (at.length() > 0.5) { i--; continue; }
            at.normalize().multiplyScalar(radius);
            positions.push(at.x, at.y, at.z);
            const bright = light * (0.4 + random() * 0.6), warm = random() * 0.25;
            colours.push(bright * (0.88 + warm / 2), bright * 0.94, bright * (1.05 - warm));
        }
        group.add(new THREE.Points(new THREE.BufferGeometry()
            .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
            .setAttribute('color', new THREE.Float32BufferAttribute(colours, 3)),
        new THREE.PointsMaterial({ size, vertexColors: true, sizeAttenuation: false, depthWrite: false })));
    });
    group.children.forEach(points => { points.frustumCulled = false; points.renderOrder = -10; });
    return group;
}

export const NOISE = `
    float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    float clouds(vec3 p) {
        float sum = 0.0, size = 0.5;
        for (int i = 0; i < 7; i++) { sum += size * noise(p); p = p * 2.03 + 11.7; size *= 0.5; }
        return sum;
    }`;

// What a city planet's ground is: districts, each with its own grid of streets laid its
// own way, blocks within blocks, and rings of avenues round the great centres
const CITY = `
    vec3 here;       // the place on the ground, truly round (between the ball's corners vPlace is a little inside it)
    // the grid of the district a place is in: where in it, and a number for the district
    vec3 district(vec3 p) {
        vec3 i = floor(p), f = fract(p), middle = vec3(0.0); float near = 9.0, which = 0.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 g = vec3(float(x), float(y), float(z)), c = i + g;
            vec3 at = g + 0.1 + 0.8 * vec3(hash(c), hash(c + 31.7), hash(c + 57.3)), d = at - f;
            if (dot(d, d) < near) { near = dot(d, d); which = hash(c + 91.1); middle = at + i; }
        }
        // (its axes: the same all over it, near enough flat)
        vec3 one = vec3(sin(which * 40.0), cos(which * 23.0), sin(which * 71.0));
        vec3 two = normalize(cross(one, normalize(middle - seed) + 0.0001)); one = normalize(cross(two, normalize(middle - seed)));
        return vec3(dot(here, one), dot(here, two), which);
    }
    // blocks of uneven length in rows: (street beside it, a number for the block)
    vec2 blocks(vec2 at, float size, float which) {
        at *= size; float row = floor(at.y), wide = 1.0 + 2.0 * hash(vec3(row, which * 91.0, 3.0));
        at.x = at.x / wide + 7.3 * hash(vec3(row, which * 53.0, 1.0));
        vec2 f = fract(at), from = min(f, 1.0 - f) * vec2(wide, 1.0);
        return vec2(smoothstep(0.16, 0.04, min(from.x, from.y)), hash(vec3(floor(at.x), row, which * 77.0)));
    }
    // (how near the middle, how much on an avenue) of one centre: rings, and roads out through them
    vec2 centre(vec3 at, float size, float rings) {
        float flat_ = dot(here, at); if (flat_ < cos(size)) return vec2(0.0);
        float far = acos(min(flat_, 1.0)) / size; vec3 side = normalize(cross(at, vec3(0.3, 1.0, 0.2)));
        float turn = atan(dot(here, cross(at, side)), dot(here, side));
        float ring = smoothstep(0.80, 0.98, cos(far * 6.2832 * rings)), road = smoothstep(0.35, 0.05, abs(sin(turn * 4.0)) * far * size * 140.0);
        return vec2(1.0 - far, max(ring, road) * (1.0 - far * far) + smoothstep(0.10, 0.02, far));
    }`;
const CITY_GROUND = `void main() {
        here = normalize(vPlace);
        vec3 place = district(here * 6.0 + seed);
        vec2 large = blocks(place.xy, 34.0, place.z), middling = blocks(place.xy + 0.3, 96.0, place.z), small = blocks(place.yx + 0.7, 250.0, place.z);
        vec2 hub = vec2(0.0);
        for (int i = 0; i < 54; i++) {
            float n = float(i), up = 1.0 - 2.0 * (n + 0.5) / 54.0, round = n * 2.39996 + seed, big = hash(vec3(n * 1.7, seed, 2.0));
            vec3 at = normalize(vec3(sqrt(1.0 - up * up) * cos(round), up, sqrt(1.0 - up * up) * sin(round)) + 0.3 * vec3(hash(vec3(n)), hash(vec3(n + 3.0)), hash(vec3(n + 6.0))) - 0.15);
            hub = max(hub, centre(at, 0.05 + 0.15 * big * big, floor(4.0 + 7.0 * big)));
        }
        float busy = smoothstep(0.34, 0.66, clouds(here * 3.4 + seed));       // some parts are brighter than others
        // by day: roofs in steel greys, a little bronze among them, the streets dark between
        vec3 roofs = mix(vec3(0.33, 0.35, 0.39), vec3(0.45, 0.42, 0.39), large.y * 0.7 + 0.3 * place.z);
        roofs *= (0.80 + 0.28 * large.y) * (0.74 + 0.46 * middling.y) * (0.78 + 0.44 * small.y) * (0.86 + 0.2 * busy);
        roofs *= 1.0 - 0.22 * large.x - 0.20 * middling.x - 0.12 * small.x;
        roofs = mix(roofs, vec3(0.50, 0.50, 0.52) * (0.75 + 0.4 * small.y), hub.x * 0.5) * (1.0 - 0.45 * min(hub.y, 1.0));
        // by night: windows by the million, thick where it is busy, and the avenues
        float windows = pow(noise(here * 460.0), 3.0) * 1.5 + pow(noise(here * 300.0 + 9.0), 5.0) * 2.6;
        float block = (0.10 + 0.9 * middling.y * middling.y) * (0.35 + 0.65 * large.y) * (0.16 + 1.1 * busy);
        float lights = windows * block * 1.5 + (large.x * 0.26 + middling.x * 0.10) * (0.1 + 0.9 * busy) + hub.y * (0.34 + 0.5 * windows) + hub.x * hub.x * 0.35;
        vec3 glow = mix(vec3(1.0, 0.66, 0.34), vec3(0.96, 0.92, 0.86), clamp(small.y * 0.8 + hub.x * 0.5 - 0.15, 0.0, 1.0)) * lights;
        vec3 q = here * 3.2 + seed;
        float white = smoothstep(1.0 - cover, 1.0 - cover + 0.26, clouds(q * 1.5 + 1.8 * vec3(clouds(q * 1.3), clouds(q * 1.3 + 5.2), clouds(q * 1.3 + 9.1))));
        float lit = dot(vNormal2, sun), day = smoothstep(-0.06, 0.55, lit), night = 1.0 - smoothstep(-0.12, 0.26, lit);
        float edge = pow(1.0 - max(dot(vNormal2, vView), 0.0), 3.0);
        vec3 colour = mix(roofs, cloud * 0.84, white * 0.7) * (day * 1.25 + vec3(0.018, 0.020, 0.030)) + glow * night * (1.0 - white * 0.7);
        colour += air * edge * (0.14 + smoothstep(-0.3, 0.4, lit)) * 0.8;
        gl_FragColor = vec4(colour, 1.0);
    }`;

// A world under white cloud, worked out for each pixel, so it stays sharp however
// much of the screen it fills: blue seas, or with `city` one city all over (its
// `cover` of cloud is thin). `sun`: the direction its light comes from.
export function world({ radius, at, sun, sea = 0x16309a, land = 0x2c4a86, cloud = 0xf4f8ff, air = 0x5aa0ff, cover = 0.5, seed = 0, city = false }) {
    const uniforms = {
        sun: { value: V(...sun).normalize() }, sea: { value: new THREE.Color(sea) }, land: { value: new THREE.Color(land) },
        cloud: { value: new THREE.Color(cloud) }, air: { value: new THREE.Color(air) }, cover: { value: cover }, seed: { value: seed },
    };
    const vertexShader = `
        varying vec3 vPlace, vNormal2, vView;
        void main() {
            vPlace = normalize(position); vNormal2 = normalize(mat3(modelMatrix) * normal);
            vec4 at = modelMatrix * vec4(position, 1.0); vView = normalize(cameraPosition - at.xyz);
            gl_Position = projectionMatrix * viewMatrix * at;
        }`;
    const surface = new THREE.Mesh(new THREE.SphereBufferGeometry(radius, 96, 64), new THREE.ShaderMaterial({
        uniforms, vertexShader, fragmentShader: `
        uniform vec3 sun, sea, land, cloud, air; uniform float cover, seed;
        varying vec3 vPlace, vNormal2, vView;
        ${NOISE}${city ? CITY : ''}
        ${city ? CITY_GROUND : `void main() {
            vec3 p = vPlace * 3.2 + seed;
            vec3 stir = vec3(clouds(p * 1.3), clouds(p * 1.3 + 5.2), clouds(p * 1.3 + 9.1));
            float ground = smoothstep(0.47, 0.56, clouds(p * 0.9 + 3.0));
            float white = smoothstep(1.0 - cover - 0.06, 1.0 - cover + 0.17, clouds(p * 1.6 + stir * 1.9));
            vec3 colour = mix(mix(sea, land, ground), cloud, white);
            float lit = dot(vNormal2, sun);
            float day = smoothstep(-0.12, 0.55, lit);
            float edge = pow(1.0 - max(dot(vNormal2, vView), 0.0), 3.0);
            colour = colour * (day * 1.05 + 0.02) + air * edge * (0.12 + smoothstep(-0.3, 0.4, lit)) * 0.9;
            gl_FragColor = vec4(colour, 1.0);
        }`}`,
    }));
    // the air above it, a thin rim
    const rim = new THREE.Mesh(new THREE.SphereBufferGeometry(radius * 1.022, 96, 64), new THREE.ShaderMaterial({
        uniforms, vertexShader, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fragmentShader: `
        uniform vec3 sun, air; varying vec3 vPlace, vNormal2, vView;
        void main() {
            float depth = clamp(-dot(vNormal2, vView) / 0.21, 0.0, 1.0);
            gl_FragColor = vec4(air * depth * depth * smoothstep(-0.35, 0.4, dot(vNormal2, sun)) * 0.8, 1.0);
        }`,
    }));
    const group = new THREE.Group();
    group.position.set(...at);
    group.add(surface, rim);
    group.name = 'PLANET';
    return group;
}

// (light, not as seen on screen: the renderer brightens it)
const BOLTS = { IMPERIAL: 0x10ff28, REBELLION: 0xff1008 };

// Laser bolts, each { at, from: [x,y,z], to: [x,y,z], seconds, colour }: from
// one place to the other in that time, starting `at`
export function bolts(scene, shots, { length = 6, width = 0.09 } = {}) {
    const geometry = boltGeometry(length, width), around = boltGeometry(length * 1.06, width * 2.4), materials = {};
    const flying = shots.map(shot => {
        const colour = shot.colour || 'IMPERIAL';
        // solid colour in a glow: a bolt that only brightened what is behind it would be white over a pale deck
        materials[colour] = materials[colour] || [new THREE.MeshBasicMaterial({ color: BOLTS[colour] }),
            new THREE.MeshBasicMaterial({ color: BOLTS[colour], transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending })];
        const mesh = new THREE.Mesh(geometry, materials[colour][0]);
        mesh.add(new THREE.Mesh(around, materials[colour][1]));
        const from = V(...shot.from), to = V(...shot.to);
        mesh.position.copy(from);
        mesh.lookAt(to);
        scene.add(mesh);
        return { mesh, from, to, at: shot.at, seconds: shot.seconds || 0.5 };
    });
    return t => flying.forEach(({ mesh, from, to, at, seconds }) => {
        const share = (t - at) / seconds;
        mesh.visible = share >= 0 && share < 1;
        if (mesh.visible) mesh.position.lerpVectors(from, to, share);
    });
}

// a puff of fire or smoke: a round glow broken up by noise
let puffMap = null;
function puffTexture() {
    if (puffMap) return puffMap;
    const size = 128, random = seeded(3), grid = 17;
    const lattice = Array.from({ length: grid * grid * 4 }, random);
    const value = (x, y, o) => {
        const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j);
        const g = (a, b) => lattice[((b % grid) * grid + (a % grid)) + o * grid * grid];
        return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
    };
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const n = value(x / 32, y / 32, 0) * 0.5 + value(x / 16, y / 16, 1) * 0.3 + value(x / 8, y / 8, 2) * 0.2;
        const d = Math.hypot(x - size / 2, y - size / 2) / (size / 2);
        const alpha = Math.min(1, Math.max(0, (1 - d) * 2.2 - (1 - n) * 1.1));
        const light = 60 + Math.min(1, n * 1.35) ** 1.6 * 195;
        data.set([light, light, light, alpha * 255], (y * size + x) * 4);
    }
    puffMap = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    puffMap.magFilter = puffMap.minFilter = THREE.LinearFilter;
    puffMap.needsUpdate = true;
    return puffMap;
}

// (light, as BOLTS)
const FIRE = [[0, [1.6, 1.5, 1.2]], [0.14, [1.5, 1.05, 0.38]], [0.36, [1.05, 0.33, 0.04]], [0.65, [0.3, 0.05, 0.008]], [1, [0.02, 0.012, 0.012]]];

// A ship (or part of one) blowing up at `at` seconds: a white flash and its
// ring, a fireball that boils up and burns out, sparks and embers flying
// outward, and with `wreck` that many pieces of it. `at3`: where; `drift`: how it moves, a second.
export function blast(scene, { at, at3, size = 6, seconds = 2.6, puffs = 46, sparks = 260, ring = true, wreck = 0, seed = 1, drift = [0, 0, 0] }) {
    const random = seeded(seed + 11), group = new THREE.Group(), centre = V(...at3), move = V(...drift);
    const way = () => V(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
    const fire = Array.from({ length: puffs }, () => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false, rotation: random() * 6.28 }));
        group.add(sprite);
        const out = random() ** 0.6;
        return { sprite, way: way().multiplyScalar(size * out * 0.62), big: size * (0.5 + random() * 0.55), late: random() * 0.14 + out * 0.05,
            lasts: 0.6 + random() * 0.4, spin: (random() - 0.5) * 1.2, from: sprite.material.rotation };
    });
    const glow = (colour, opacity = 1) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: colour, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, opacity }));
        group.add(sprite);
        return sprite;
    };
    const flash = glow(0xfff4dd), light = glow(0xff9040);
    const wave = new THREE.Mesh(new THREE.RingBufferGeometry(0.965, 1, 96), new THREE.MeshBasicMaterial({ color: 0xc05828, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    if (ring) group.add(wave);
    const ways = Array.from({ length: sparks }, () => way().multiplyScalar(size * (0.5 + random() ** 2 * 3.2)));
    const embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(sparks * 3), 3)),
        new THREE.PointsMaterial({ color: 0xffb050, size: 2.4, sizeAttenuation: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    embers.frustumCulled = false;
    group.add(embers);
    const pieces = Array.from({ length: wreck }, () => {
        const long = size * (0.03 + random() * 0.07);
        const piece = new THREE.Mesh(new THREE.BoxBufferGeometry(long, long * (0.15 + random() * 0.3), long * (0.3 + random() * 0.6)),
            new THREE.MeshStandardMaterial({ color: random() < 0.3 ? 0x2c0c08 : 0x26282c, roughness: 0.8, metalness: 0.2 }));
        group.add(piece);
        return { piece, way: way().multiplyScalar(size * (0.7 + random() * 1.6)), spin: way().multiplyScalar(3 + random() * 7) };
    });
    group.visible = false;
    scene.add(group);
    const lasts = seconds * 2.2;       // the embers outlive the fire

    return (t, camera) => {
        const age = t - at;
        group.visible = age >= 0 && age < lasts;
        if (!group.visible) return;
        group.position.copy(centre).addScaledVector(move, age);
        fire.forEach(({ sprite, way: to, big, late, lasts: life, spin, from }) => {
            const share = (age / seconds - late * 0.6) / life;
            sprite.visible = share > 0 && share < 1;
            if (!sprite.visible) return;
            const out = 1 - (1 - share) ** 3;
            sprite.position.copy(to).multiplyScalar(0.25 + out);
            sprite.scale.setScalar(big * (0.35 + out * 0.95));
            sprite.material.rotation = from + spin * share;
            sprite.material.color.setRGB(...keyed(FIRE, share));
            sprite.material.opacity = Math.min(1, share * 14) * (1 - smooth(Math.max(0, (share - 0.55) / 0.45)));
        });
        pieces.forEach(({ piece, way: to, spin }) => {
            piece.position.copy(to).multiplyScalar(0.1 + age * 0.9);
            piece.rotation.set(spin.x * age, spin.y * age, spin.z * age);
        });
        const burst = Math.max(0, 1 - age / 0.45);
        flash.scale.setScalar(size * (2.2 + age * 9));
        flash.material.opacity = burst;
        light.scale.setScalar(size * 5.5);
        light.material.opacity = 0.3 * Math.max(0, 1 - age / (seconds * 0.7));
        const spread = 1 - (1 - Math.min(1, age / 0.9)) ** 2;
        wave.scale.setScalar(size * (0.3 + spread * 2.3));
        wave.material.opacity = 0.7 * (1 - spread);
        if (camera) wave.quaternion.copy(camera.quaternion);
        const place = embers.geometry.attributes.position, far = 1 - Math.exp(-age * 1.5);
        ways.forEach((v, i) => place.setXYZ(i, v.x * far, v.y * far, v.z * far));
        place.needsUpdate = true;
        embers.material.opacity = Math.max(0, 1 - age / lasts) ** 1.5;
        embers.material.color.setHex(age < 0.5 ? 0xffe0a0 : 0xe08038);
    };
}
