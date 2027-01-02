import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { Reflector } from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/objects/Reflector.js';
import { modelOf, person, crowd, landingGear } from '../campaignMenu/backdropModels.js';
import { aim } from './spaceKit.js';
import { space, several } from './shotKit.js';

// Imperial hangars for scenes (tools/imperial-hangars.py makes them), in metres, the
// deck at 0, and a tour of the first two:
//   LANDING_BAY   a Star Destroyer's main bay: 104 wide, 128 long, 33 high, its mouth
//                 (82 x 24.5) at z -62; a shuttle stands at SHUTTLE_STAND
//   TIE_BAY       a closed hall: 62 wide, 84 long, 21.5 high; TIEs hang at TIE_RACKS,
//                 over a hatch in the middle of the deck
//   CEREMONY_HALL Skystrike's, for the graduation (ceremonyShots.js, which brings its own
//                 lights): 34 wide, 42 long, 13 high, its mouth at z -17
// Their lamps' light is baked in, so a scene's own lights are for who and what is
// in them only: `hangar(set, which)` adds those as well.

export const SHUTTLE_STAND = [0, 0.13, -8];
export const TIE_RACKS = [-16, 16].flatMap(x => [-27, -18, -9, 0, 9, 18, 27].map(z => [x, 13.6, z]));
const MOST = 3;          // the light map's white (the tool's)

// what the polished deck gives back, blurred the further up it stands from it
export const SHINE = {
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
    vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv;
        void main() { vUv = textureMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv;
        void main() {
            vec2 at = vUv.xy / vUv.w; vec3 sum = vec3(0.0);
            for (int i = -2; i <= 2; i++) for (int j = -3; j <= 3; j++) sum += texture2D(tDiffuse, at + vec2(float(i) * 0.0010, float(j) * 0.0030)).rgb;
            gl_FragColor = vec4(sum / 35.0 * color, 1.0);
        }`,
};

const ROOMS = {
    LANDING_BAY: { shine: 0x8f959e, lights: [[0xeaf3ff, 1.5, [-26, 30, 30]], [0xeaf3ff, 1.1, [10, 14, -50]], [0xd4e4ff, 0.45, [44, 12, 6]]], shade: 0.22 },
    TIE_BAY: { shine: 0x5a606a, lights: [[0xeaf3ff, 0.95, [5, 30, 12]], [0xc6dcff, 0.5, [-30, 9, 4]], [0xc6dcff, 0.4, [30, 9, -6]]], shade: 0.2 },
    CEREMONY_HALL: { shine: 0x6a707a, lights: [], shade: 0, dim: 0.72 },         // (kept low: it was too bright once)
    CONCOURSE: { shine: 0x5a606a, lights: [[0xffe6c8, 1.0, [-8, 20, 12]], [0xbcd6ff, 0.7, [14, 12, 6]]], shade: 0.8, dim: 1.3 },         // the main menu's (concourse.js)
    REGISTRY: { shine: 0x6a707c, lights: [[0xe6ecff, 1.1, [3, 9, 4]], [0x8fa8ff, 0.5, [-8, 5, 2]]], shade: 0.55, dim: 1 },         // the pilot screen's (registry.js)
};

// puts a hangar in a shot's scene (shotKit.js#space), with its lights
export async function hangar({ scene }, which) {
    const { shine, lights, shade, dim = 1 } = ROOMS[which];
    const room = (await modelOf(which)).clone(), looks = new Map();
    // the file's light map rides as the emissive picture, over the second UVs
    const look = material => {
        if (!looks.has(material)) {
            const { name, map, emissiveMap, emissive } = material;
            looks.set(material, emissiveMap ? new THREE.MeshBasicMaterial({ name, map, vertexColors: true, lightMap: emissiveMap, lightMapIntensity: MOST * dim })
                : name === 'thin' ? new THREE.MeshBasicMaterial({ name, color: new THREE.Color(dim, dim, dim), vertexColors: true, side: THREE.DoubleSide })
                    : new THREE.MeshBasicMaterial({ name, color: new THREE.Color(emissive).multiplyScalar(dim), side: THREE.DoubleSide }));
            if (map) map.anisotropy = 8;
        }
        return looks.get(material);
    };
    let deck = null;
    room.traverse(part => {
        if (!part.isMesh) return;
        part.material = look(part.material);
        if (part.name === 'deck') deck = part;
    });
    scene.add(room);
    if (deck) {
        // (a Reflector looks along +Z: the deck stood up, then laid down again)
        const flat = deck.geometry.clone().applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        const mirror = new Reflector(flat, { textureWidth: 1440, textureHeight: 1080, shader: SHINE, color: shine, clipBias: 0.001 });
        Object.assign(mirror.material, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
        mirror.rotation.x = -Math.PI / 2;
        mirror.position.y = 0.003;
        scene.add(mirror);
    }
    lights.forEach(([color, power, from]) => {
        const light = new THREE.DirectionalLight(color, power);
        light.position.set(...from);
        scene.add(light);
    });
    if (shade) scene.add(new THREE.HemisphereLight(0xc4d4ee, 0x2a3038, shade));
    return room;
}

// Many people standing still, in few draws: each of `places` is [x, z, turn]. Each
// kind is frozen at attention once, then drawn wherever it stands
export async function ranks(scene, kinds, places) {
    for (const [k, kind] of kinds.entries()) {
        const mine = places.filter((_, i) => i % kinds.length === k);
        if (!mine.length) continue;
        const one = await person(kind), at = new THREE.Vector3(), put = new THREE.Object3D();
        one.updateMatrixWorld(true);
        one.traverse(part => {
            if (!part.isMesh) return;
            const still = part.geometry.clone();
            if (part.isSkinnedMesh) {
                part.skeleton.update();
                const { position } = still.attributes, frozen = new Float32Array(position.count * 3);
                for (let i = 0; i < position.count; i++) {
                    part.boneTransform(i, at);
                    at.applyMatrix4(part.matrixWorld).toArray(frozen, i * 3);
                }
                still.setAttribute('position', new THREE.BufferAttribute(frozen, 3));
                ['skinIndex', 'skinWeight', 'normal'].forEach(name => still.deleteAttribute(name));
                still.computeVertexNormals();
            } else still.applyMatrix4(part.matrixWorld);
            const material = part.material.clone();
            material.skinning = false;
            const all = new THREE.InstancedMesh(still, material, mine.length);
            all.frustumCulled = false;
            mine.forEach(([x, z, turn], i) => {
                put.position.set(x, 0, z);
                put.rotation.y = turn;
                put.updateMatrix();
                all.setMatrixAt(i, put.matrix);
            });
            scene.add(all);
        });
    }
}

const block = (x0, z0, files, rows, turn, gap = 1.15) => Array.from({ length: files * rows }, (_, i) => [x0 + (i % files) * gap, z0 + Math.floor(i / files) * gap * 1.15, turn]);

// The landing bay: over the ranks to the shuttle, as it might be for a visitor
async function landingBay() {
    const set = space({ light: 0, shadeLight: 0, near: 0.2, starSeed: 23 });
    const { scene, camera } = set;
    await hangar(set, 'LANDING_BAY');
    const shuttle = await set.ship('SHUTTLE', 22, { open: false });
    const gear = await landingGear(shuttle);
    gear.legs(1);
    shuttle.position.set(SHUTTLE_STAND[0], SHUTTLE_STAND[1] + gear.stands, SHUTTLE_STAND[2]);
    shuttle.rotation.y = Math.PI;
    for (const [x, z] of [[-33, -2], [-33, 9], [33, 2], [33, 13]]) {
        const tie = await set.ship('TIE_FIGHTER', 7.4);
        tie.position.set(x, 3.7, z);
        tie.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    await ranks(scene, crowd('cadet'), [...block(-15, 10, 8, 7, Math.PI), ...block(-27, 12, 8, 5, Math.PI)]);
    await ranks(scene, crowd('pilot'), [...block(7, 10, 8, 7, Math.PI), ...block(19, 12, 6, 4, Math.PI)]);
    await ranks(scene, ['officer'], [[-1.6, 9, Math.PI], [0, 8.4, Math.PI], [1.6, 9, Math.PI]]);
    return { scene, camera, draw(t) {
        camera.fov = 50;
        camera.updateProjectionMatrix();
        aim(camera, [[0, [30, 16, 52]], [6, [14, 11, 36]], [11, [-6, 4.2, 22]], [16, [-13, 2.2, 8]]], [[0, [-6, 2, -10]], [6, [-2, 4, -14]], [11, [0, 5, -10]], [16, [1, 6, -9]]], t);
        gear.ramp((t - 5) / 4.5);
        set.done(t);
    } };
}

// The TIE bay: under the racks and round the hatch
async function tieBay() {
    const set = space({ light: 0, shadeLight: 0, near: 0.2, starSeed: 24 });
    const { scene, camera } = set;
    await hangar(set, 'TIE_BAY');
    const empty = [3, 9, 10];
    await several(TIE_RACKS.length, async i => {
        if (empty.includes(i)) return;
        const tie = await set.ship('TIE_FIGHTER', 7.4);
        tie.position.set(...TIE_RACKS[i]);
        tie.rotation.y = TIE_RACKS[i][0] < 0 ? -Math.PI / 2 : Math.PI / 2;
    });
    const parked = await set.ship('TIE_FIGHTER', 7.4);
    parked.position.set(16, 3.75, -9);
    parked.rotation.y = 0.15;
    await ranks(scene, crowd('pilot'), [[11.5, -14.5, 2.4], [-7.6, 6.2, 2.5], [-8.8, 5, 1.9], [-2, 15, 0.1], [-0.6, 15.2, -0.1]]);
    await ranks(scene, ['officer'], [[-6.6, 4.9, -0.8]]);
    return { scene, camera, draw(t) {
        camera.fov = 52;
        camera.updateProjectionMatrix();
        aim(camera, [[0, [5, 15.5, 39.5]], [6, [1, 10, 29]], [11, [-7, 4, 18]], [16, [-5.5, 1.9, 11]]], [[0, [-3, 7, -4]], [6, [-1, 5, -8]], [11, [3, 6, -12]], [16, [9, 7.5, -12]]], t);
        set.done(t);
    } };
}

export const HANGAR_SHOTS = { landingBay, tieBay };
