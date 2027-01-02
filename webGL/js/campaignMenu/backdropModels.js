import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { GLTFLoader } from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/loaders/GLTFLoader.js';
import { SkeletonUtils } from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/utils/SkeletonUtils.js';
import { glowTexture } from '../utils/glow.js';
import { unwalk } from '../cutscene/peopleMoves.js';

// Ship models for the campaign's backdrops (the galaxy map's fleet, each
// battle's setting): each file is fetched once and shared, and every craft
// comes out at the length asked for, centred, nose to -Z like the game's ships.

export const URLS = {
    TIE_FIGHTER: 'models/tie-fighter/tie.glb',
    TIE_BOMBER: 'models/tie-bomber/tie-bomber.glb',
    TIE_INTERCEPTOR: 'models/tie-interceptor/tie-interceptor.glb',
    TIE_ADVANCED: 'models/tie-advanced/tie-advanced.glb',
    TIE_DEFENDER: 'models/tie-defender/tie-defender.glb',
    GUN_BOAT: 'models/gun-boat/star_wars_alpha-class_xg-1_star_wing.glb',
    SHUTTLE: 'models/shuttle/shuttle.glb',
    ISD: 'models/destroyer/isd.glb',
    EXECUTOR: 'models/executor/executor.glb',
    OFFICER: 'models/people/officer.glb',
    CADET: 'models/people/cadet.glb',
    TIE_PILOT: 'models/people/pilot.glb',
    TROOPER: 'models/people/trooper.glb',
    A_WING: 'models/a-wing.glb',
    B_WING: 'models/b-wing.glb',
    X_WING: 'models/x-wing.glb',
    Y_WING: 'models/y-wing.glb',
    TRANSPORT: 'models/transport/star_wars_gr-75_medium_transport.glb',
    FREIGHTER: 'models/freighter/star_wars_bff-1_bulk_freighter.glb',
    LITE_FREIGHTER: 'models/lite-freighter/star_wars_yt-2400_light_freighter.glb',
    FRIGATE: 'models/frigate/star_wars_nebulon_b_frigate.glb',
    LIGHT_CRUISER: 'models/light-cruiser/arquitens-class_light_cruiser.glb',
    CARGO_FERRY: 'models/freighter/star_wars_bff-1_bulk_freighter.glb',
    ESCORT_SHUTTLE: 'models/shuttle/shuttle.glb',
    CONTAINER_TRANSPORT: 'models/freighter/star_wars_bff-1_bulk_freighter.glb',
    NAV_BUOY: 'models/nav-buoy/nav-buoy.glb',
    ASSAULT_TRANSPORT: 'models/assault-transport/assault-transport.glb',
    CONTAINER: 'models/container/container.glb',
    MINE: 'models/mine/mine.glb',
    VSD: 'models/vsd/vsd.glb',
    Z_95: 'models/z-95/z-95.glb',
    MOD_CORVETTE: 'models/mod-corvette/mod-corvette.glb',
    MODULAR_CONVEYOR: 'models/modular-conveyor/modular-conveyor.glb',
    CIVILIAN_SHUTTLE: 'models/civilian-shuttle/civilian-shuttle.glb',
    PATROL_CRAFT: 'models/patrol-craft/patrol-craft.glb',
    ESCORT_CARRIER: 'models/escort-carrier/escort-carrier.glb',
    TUG: 'models/tug/tug.glb',
    CORVETTE: 'models/corvette/star_wars_cr-90.glb',
    PLATFORM: 'models/platform-space-station/star_wars_xq6_platform.glb',
};

// the files' own noses: the Star Destroyer's is -Z already, the rest +Z (the
// missions turn them with rotation.y 3.15)
const FACING = { ISD: 0, VSD: 0, EXECUTOR: 0, PLATFORM: 0, OFFICER: 0, CADET: 0, TIE_PILOT: 0, TROOPER: 0 };   // (the VSD's turned so, and the Executor made so, in Blender)
export const facing = name => (name in FACING ? FACING[name] : Math.PI);

let load = url => new Promise((done, fail) => new GLTFLoader().load(url, done, undefined, fail));
const files = new Map();

// tests hand in their own (no network, no WebGL)
export function setModelLoader(loader) {
    load = loader;
    files.clear();
}

function file(name) {
    if (!URLS[name]) return Promise.reject(new Error(`no model ${name}`));
    if (!files.has(name)) files.set(name, load(URLS[name]));
    return files.get(name);
}

// what isn't a craft, as its file has it (shared: clone it): the Emperor's
// palace, for the opening cutscene
const PLACES = {
    PALACE: 'models/palace/palace.glb',
    SHUTTLE_GEAR: 'models/shuttle/shuttle-gear.glb',      // landingGear
    LANDING_BAY: 'models/hangars/landing-bay.glb', TIE_BAY: 'models/hangars/tie-bay.glb', CEREMONY_HALL: 'models/hangars/ceremony-hall.glb', CONCOURSE: 'models/hangars/concourse.glb', REGISTRY: 'models/hangars/registry.glb',      // hangars.js puts these together
};
export async function modelOf(name) {
    if (!files.has(name)) files.set(name, load(PLACES[name]));
    return (await files.get(name)).scene;
}

// Craft whose wings move ('Take 01', as the missions play it: ModelLoader's
// wingsDown) and where in that clip they are open: the X-wing's S-foils in
// attack position, the shuttle's wings lowered for flight, the B-wing's wings
// out across its cockpit
export const OPEN_POSE = { X_WING: 0.5, SHUTTLE: 0.5, B_WING: 0.5, ESCORT_SHUTTLE: 0.5 };

// a model's wing clip, to set to any share of it (null: it has none)
function wingClip(model, animations) {
    const clip = THREE.AnimationClip.findByName(animations || [], 'Take 01');
    if (!clip) return null;
    const mixer = new THREE.AnimationMixer(model);
    const action = mixer.clipAction(clip);
    action.play();
    return share => { action.time = clip.duration * share; mixer.update(0); };
}

// sets a model to a share of its wing clip
export function pose(model, animations, share) {
    const set = wingClip(model, animations);
    if (!set) return false;
    set(share);
    return true;
}

// The academy's people (tools/imperial-people.py), made with a skeleton and clips
// that each start from attention
export const PEOPLE = ['OFFICER', 'CADET', 'TIE_PILOT', 'TROOPER'];
// lighter ones, to fill the ranks behind, and two officers to stand by
const CROWD = ['officer-a', 'officer-b', 'cadet-a', 'cadet-b', 'cadet-c', 'pilot-a'];
export const PERSONS = {
    officer: URLS.OFFICER, cadet: URLS.CADET, pilot: URLS.TIE_PILOT,
    trooper: URLS.TROOPER, 'officer-c': 'models/people/officer-c.glb',      // the registry's (scenes/menu/registry.js); a trooper's salute brings the rifle up
    'officer-a': 'models/people/officer-a.glb', 'officer-b': 'models/people/officer-b.glb',
    'cadet-a': 'models/people/cadet-a.glb', 'cadet-b': 'models/people/cadet-b.glb', 'cadet-c': 'models/people/cadet-c.glb', 'pilot-a': 'models/people/pilot-a.glb',
};
// The menus draw colours as they come, with no gamma put back at the end: a
// person's are given to them as they should look, or skin comes out dark and
// orange. (The cutscenes do put it back, and take the file's own.)
const painted = new Map();
function asPainted(model) {
    model.traverse(part => {
        const { material } = part;
        if (!material || !material.color) return;
        if (!painted.has(material)) {
            const made = material.clone();
            made.color.convertLinearToSRGB();
            if (made.map) {
                made.map = made.map.clone();
                made.map.encoding = THREE.LinearEncoding;
                made.map.needsUpdate = true;
            }
            painted.set(material, made);
        }
        part.material = painted.get(material);
    });
}
// acts(name, share): how far through a clip they are, 0 at attention
function acting(model, animations) {
    const mixer = new THREE.AnimationMixer(model), actions = {};
    (animations || []).forEach(clip => {
        const action = actions[clip.name] = mixer.clipAction(clip).play();
        action.setLoop(THREE.LoopOnce);
        action.clampWhenFinished = true;
    });
    const act = (name, share) => {
        if (!actions[name]) return;
        Object.values(actions).forEach(action => action.setEffectiveWeight(action === actions[name] ? 1 : 0));
        actions[name].paused = false;
        actions[name].time = actions[name].getClip().duration * Math.min(1, Math.max(0, share));
        mixer.update(0);
    };
    act('salute', 0);
    return act;
}

// Someone for a cutscene, as big as they are (in metres), standing on their
// origin and looking along +Z: `who` is one of PERSONS. act(clip, share);
// look(turn, nod) moves the head, speak(share) opens the mouth (the officer's), and
// blink(share) shuts the eyes (peopleMoves.js says when, and walks them).
export async function person(who) {
    const key = `people/${who}`;
    if (!files.has(key)) files.set(key, load(PERSONS[who]));
    const gltf = await files.get(key), model = SkeletonUtils.clone(gltf.scene), one = new THREE.Group();
    one.name = `PERSON_${who}`;
    one.add(model);
    model.traverse(part => {
        if (!part.isMesh) return;
        part.castShadow = part.receiveShadow = true;
        part.frustumCulled = false;       // (its box is where it stood when it was made)
    });
    const act = acting(model, gltf.animations);
    // the clips leave these two still, so they can be turned from where they are
    // (about the person's own axes, whichever way the bones' lie)
    one.updateMatrixWorld(true);
    const joint = name => {
        const bone = model.getObjectByName(name);
        if (!bone) return () => {};
        const still = bone.quaternion.clone(), within = bone.parent.getWorldQuaternion(new THREE.Quaternion()).inverse();
        const [x, y] = [[1, 0, 0], [0, 1, 0]].map(axis => new THREE.Vector3(...axis).applyQuaternion(within));
        const by = new THREE.Quaternion();
        return (turn, nod) => bone.quaternion.copy(still).premultiply(by.setFromAxisAngle(x, nod)).premultiply(by.setFromAxisAngle(y, turn));
    };
    const head = joint('head'), jaw = joint('jaw'), lids = joint('lids');
    return Object.assign(one, { act: (clip, share) => { unwalk(one); act(clip, share); }, bone: name => model.getObjectByName(name),
        look: (turn = 0, nod = 0) => head(turn, nod),
        speak: share => jaw(0, share * JAW),
        blink: share => lids(0, share * LIDS) });
}
const JAW = 0.12, LIDS = 0.62;        // radians (the lids' as the tool has it)
export const crowd = kind => CROWD.filter(name => name.startsWith(kind));

// a model scaled so its longest side is `length`, centred on its own origin
export function fitModel(model, length) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const scale = length / Math.max(size.x, size.y, size.z, 1e-6);
    model.scale.multiplyScalar(scale);
    const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
    model.position.sub(centre);
    const fitted = new THREE.Group();
    fitted.add(model);
    return fitted;
}

// a craft of its own (its own position and turn; the model's meshes are
// shared); open: with its wings open (OPEN_POSE), for craft that move them
export async function craft(name, length, { open = false } = {}) {
    const gltf = await file(name);
    // (a person's skeleton has to be copied with it)
    const model = PEOPLE.includes(name) ? SkeletonUtils.clone(gltf.scene) : gltf.scene.clone();
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    const set = name in OPEN_POSE ? wingClip(model, gltf.animations) : null;
    if (open && set) set(OPEN_POSE[name]);
    if (PEOPLE.includes(name)) asPainted(model);
    const fitted = fitModel(model, length);
    fitted.rotation.y = facing(name);
    const ship = new THREE.Group();
    ship.name = name;
    ship.add(fitted);
    // wings(share): 0 closed (as the clip starts: the shuttle's up for
    // landing), 1 open as in flight; for craft whose wings move
    if (PEOPLE.includes(name)) {
        const act = acting(model, gltf.animations);
        ship.userData.salute = share => act('salute', share);
    }
    if (set) ship.userData.wings = share => set(OPEN_POSE[name] * Math.min(1, Math.max(0, share)));
    return ship;
}

// The Lambda's landing legs and boarding ramp (tools/shuttle-gear.py), fitted to a
// `craft` of it, in its own metal. legs(share) and ramp(share): 0 shut away, 1 down;
// `up`: how much higher than its feet the ramp's end comes down.
// `stands`: how far its feet, when down, are below the craft's origin.
const GEAR = { BELLY: -0.487, GROUND: -0.79, DOORS: 1.75, RAMP: 0.52, LONG: 0.62, SHORT: 0.42 };     // (the tool's; radians; a leg drawn in)
export async function landingGear(ship) {
    const model = ship.children[0].children[0], gear = (await modelOf('SHUTTLE_GEAR')).clone();
    const looks = { glow: new THREE.MeshBasicMaterial({ color: 0xdcebff }) };
    model.traverse(({ material }) => {
        if (!material) return;
        if (/^ScratchedMetalDark/.test(material.name)) looks.dark = material;
        else if (/^ScratchedMetal/.test(material.name)) looks.metal = material;
    });
    const parts = {};
    gear.traverse(part => {
        if (part.isMesh) part.material = looks[part.material.name] || part.material;
        if (/^(leg|door|ramp)/.test(part.name) && !(part.parent.name in parts)) parts[part.name] = part;
    });
    model.add(gear);
    const all = kind => Object.keys(parts).filter(name => name.startsWith(kind)).map(name => parts[name]);
    const legsAt = all('leg'), doors = all('door'), within = (t, a, b) => THREE.MathUtils.smoothstep(t, a, b);
    const legs = share => {
        // the doors, then the legs out between them, lengthening
        const open = within(share, 0, 0.35), down = within(share, 0.25, 1), long = GEAR.SHORT + (1 - GEAR.SHORT) * down;
        doors.forEach(door => { door.rotation.z = (door.name.endsWith('a') ? -1 : 1) * GEAR.DOORS * open; });
        legsAt.forEach(leg => {
            leg.visible = share > 0;
            leg.scale.y = long;
            leg.position.y = GEAR.BELLY + (1 - down) * (GEAR.BELLY - GEAR.GROUND) * GEAR.SHORT;
        });
    };
    const ramp = (share, up = 0) => {
        if (parts.ramp) parts.ramp.rotation.x = Math.asin(Math.sin(GEAR.RAMP) - up / (GEAR.LONG * model.scale.y)) * within(share, 0, 1);
    };
    legs(0);
    ramp(0);
    return { legs, ramp, stands: -(model.position.y + GEAR.GROUND * model.scale.y) };
}

// Engine nozzles on a craft's stern, as fractions of its hull's width (u,
// from the centre, + to starboard) and height (v, + up), with each nozzle's
// radius as a share of the width, and how deep it is set into the stern (d, a
// share of the length: a glow on the box's end would hang behind it and,
// seen from an angle, beside it); measured from the models. A craft not
// listed gets one glow in the middle of its stern.
const ENGINES = {
    ISD: [
        { u: -0.206, v: -0.233, r: 0.043, d: 0.079 }, { u: 0, v: -0.233, r: 0.043, d: 0.079 }, { u: 0.206, v: -0.233, r: 0.043, d: 0.079 },
        { u: -0.103, v: -0.14, r: 0.025, d: 0.054 }, { u: 0.103, v: -0.14, r: 0.025, d: 0.054 },
        { u: -0.103, v: -0.317, r: 0.025, d: 0.054 }, { u: 0.103, v: -0.317, r: 0.025, d: 0.054 },
    ],
    // three main nozzles across the stern (the hull is rolled a little, so the
    // outer two are not level)
    LIGHT_CRUISER: [
        { u: 0, v: -0.04, r: 0.08, d: 0.005 }, { u: -0.342, v: 0.062, r: 0.08, d: 0.005 }, { u: 0.342, v: -0.143, r: 0.08, d: 0.005 },
    ],
};
// the Victory's three big engines in a row, and four small ones above and
// below between them
ENGINES.VSD = [
    ...[-0.205, 0, 0.205].map(u => ({ u, v: -0.227, r: 0.062, d: 0.018 })),
    ...[[-0.107, -0.127], [0.107, -0.127], [-0.107, -0.327], [0.107, -0.327]].map(([u, v]) => ({ u, v, r: 0.03, d: 0.008 })),
];
// the escort carrier's eight, set deep in its stern: four small ones in a row
// above, and below them two more and the two big ones in the middle
ENGINES.ESCORT_CARRIER = [
    ...[-0.276, -0.172, 0.172, 0.276].map(u => ({ u, v: -0.05, r: 0.04, d: 0.206 })),
    ...[-0.247, 0.247].map(u => ({ u, v: -0.16, r: 0.052, d: 0.237 })),
    ...[-0.095, 0.095].map(u => ({ u, v: -0.16, r: 0.067, d: 0.23 })),
];
// the Super Star Destroyer's thirteen, as on the film's model: three great ones
// under its raised tail, and on each side a pair where the tail joins the hull
// and three more further forward, set in the belly
ENGINES.EXECUTOR = [
    { u: 0, v: -0.149, r: 0.0216, d: 0.141 },
    ...[
        [0.085, -0.084, 0.0216, 0.141],
        [0.147, -0.106, 0.0143, 0.25],
        [0.208, -0.111, 0.0181, 0.25],
        [0.222, -0.273, 0.0134, 0.321],
        [0.282, -0.268, 0.0164, 0.321],
        [0.343, -0.262, 0.013, 0.321],
    ].flatMap(([u, v, r, d]) => [{ u, v, r, d }, { u: -u, v, r, d }]),
];
// the shuttle's two lit grilles, a row of three to each (its wings out)
ENGINES.SHUTTLE = ENGINES.ESCORT_SHUTTLE = [-0.11, -0.082, -0.054, 0.054, 0.082, 0.11].map(u => ({ u, v: -0.1, r: 0.01, d: 0.09 }));
// the assault transport's three, deep in their bells, the middle one lower
ENGINES.ASSAULT_TRANSPORT = [{ u: 0, v: 0, r: 0.045, d: 0.046 }, ...[-0.221, 0.221].map(u => ({ u, v: 0.114, r: 0.045, d: 0.052 }))];
// the patrol craft's two, side by side under its stern
ENGINES.PATROL_CRAFT = [-0.121, 0.121].map(u => ({ u, v: -0.382, r: 0.055, d: 0.012 }));
// the tug's two, in the hollow of its stern
ENGINES.TUG = [-0.182, 0.182].map(u => ({ u, v: -0.05, r: 0.074, d: 0.03 }));
const DEFAULT_ENGINE = [{ u: 0, v: 0, r: 0.06 }];

let engineGlow = null;
function engineTexture() {
    // made on first use: tests that never light an engine need no texture
    if (!engineGlow) engineGlow = glowTexture();
    return engineGlow;
}

// glowing engines on a craft's stern (its +Z end), before it is placed or
// turned; `scale` enlarges them (the galaxy map's tiny fleet); `nozzles` puts
// them elsewhere than ENGINES says
export function addEngines(ship, name, { scale = 1, color = 0x7fb0ff, nozzles = ENGINES[name] || DEFAULT_ENGINE } = {}) {
    const box = new THREE.Box3().setFromObject(ship);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const width = Math.max(size.x, size.z * 0.25);
    const sprite = (tint, diameter, opacity, depthTest = true) => {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
            map: engineTexture(), color: tint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity, depthTest,
        }));
        glow.scale.setScalar(diameter);
        glow.userData.opacity = opacity;
        return glow;
    };
    const engines = [];
    nozzles.forEach(({ u, v, r, d = 0 }) => {
        // just behind the nozzle's face
        const at = new THREE.Vector3(centre.x + u * size.x, centre.y + v * size.y, box.max.z - (d - 0.006) * size.z);
        const radius = r * width * scale;
        const core = sprite(0xe8f2ff, radius * 2.6, 0.95);
        // the halo blooms over the bell's rim (no depth test), so it is faded
        // out by flickerEngines when the stern turns away from the camera
        const halo = sprite(color, radius * 8, 0.9, false);
        halo.userData.halo = true;
        halo.renderOrder = 1;
        core.position.copy(at);
        halo.position.copy(at);
        core.name = halo.name = 'ENGINE';
        ship.add(halo, core);
        engines.push(core, halo);
    });
    ship.userData.engines = engines;
    return engines;
}

// how much of a ship's stern faces the camera: 1 from straight behind, 0 from abeam or ahead
const stern = new THREE.Vector3(), toCamera = new THREE.Vector3(), place = new THREE.Vector3(), turn = new THREE.Quaternion();
export function sternToward(ship, camera) {
    ship.getWorldPosition(place);
    ship.getWorldQuaternion(turn);
    stern.set(0, 0, 1).applyQuaternion(turn);
    toCamera.copy(camera.position).sub(place).normalize();
    // gone well before the camera is abeam, where the hull would hide the nozzles
    return THREE.MathUtils.clamp((stern.dot(toCamera) - 0.3) / 0.35, 0, 1);
}

// the engines' light wavers a little; with a camera, the halos show only
// while it can see into the nozzles
export function flickerEngines(ship, time, phase = 0, camera = null) {
    const seen = camera ? sternToward(ship, camera) : 1;
    (ship.userData.engines || []).forEach((glow, i) => {
        const waver = 0.85 + Math.sin(time * 11 + phase + i * 1.9) * 0.1 + Math.sin(time * 23 + i) * 0.05;
        glow.material.opacity = glow.userData.opacity * waver * (glow.userData.halo ? seen : 1);
    });
}
