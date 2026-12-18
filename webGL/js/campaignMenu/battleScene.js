import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { glowTexture } from '../utils/glow.js';
import { craft, addEngines, flickerEngines } from './backdropModels.js';

// A battle's setting, behind its mission list: its sky, a planet, capital
// ships on station and fighters on patrol, all from the battle's `setting`
// in battles.js. It is drawn by the galaxy map's renderer (GalaxyMap
// showBattle), so it has a scene and a camera but no canvas of its own.
//
// setting: {
//   sky:     { color, nebula: [colours] }       background and the glow of its clouds
//   sun:     { color, direction: [x, y, z] }    the light, from that way
//   planet:  { color, accent, radius, at: [x, y, z], atmosphere, rings }
//   ships:   [{ model, at: [x, y, z], heading, length, behaviour: 'station' }
//             { model, count, behaviour: 'patrol', route: [[x, y, z], ...], speed }]
//             (or around: [x, y, z] and radius for a plain loop)
// }
// heading is in degrees from straight away from the camera, turning left.

// how long each craft is drawn (map units): to look right together in a
// backdrop, not to scale
export const LENGTHS = {
    ISD: 115, FRIGATE: 70, CORVETTE: 45, PLATFORM: 90, FREIGHTER: 32, TRANSPORT: 26,
    LITE_FREIGHTER: 9, SHUTTLE: 7, GUN_BOAT: 5,
    TIE_FIGHTER: 4, TIE_BOMBER: 4.5, TIE_INTERCEPTOR: 4, TIE_ADVANCED: 4.5, TIE_DEFENDER: 5,
    X_WING: 5, Y_WING: 6, A_WING: 4, B_WING: 6,
};

export const CAMERA = { position: new THREE.Vector3(0, 22, 150), target: new THREE.Vector3(0, 0, 0) };
// the mission list covers the right of the screen: shift the view so the
// setting is centred in what is left
export const VIEW_SHIFT = 0.17;

const FIGHTER_SPEED = 26;       // units a second along the route
const WING_SPACING = 1.6;       // between the fighters of a V, in their own lengths

const vector = ([x, y, z] = [0, 0, 0]) => new THREE.Vector3(x, y, z);

function seeded(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// the closed route a patrol flies, round and round: through its waypoints,
// or a loop (an ellipse, rising and falling twice a lap) about `around`
export function patrolRoute({ route, around = [0, 0, 0], radius = 40, height = 0.22 }) {
    const points = route ? route.map(vector) : Array.from({ length: 12 }, (_, i) => {
        const t = i / 12 * Math.PI * 2;
        return new THREE.Vector3(
            around[0] + Math.cos(t) * radius,
            around[1] + Math.sin(2 * t) * radius * height,
            around[2] + Math.sin(t) * radius * 0.55);
    });
    const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
    return { curve, length: curve.getLength() };
}

// a point `share` of the way round a patrol's route (any number: it wraps)
export function patrolPoint({ curve }, share, out = new THREE.Vector3()) {
    return curve.getPointAt(((share % 1) + 1) % 1, out);
}

// where the i-th fighter of a V flies, from its leader, in the leader's own
// frame (nose -Z): the wingmen behind, alternately to port and starboard
export function wingSlot(i, spacing) {
    if (i === 0) return new THREE.Vector3();
    const row = Math.ceil(i / 2);
    return new THREE.Vector3((i % 2 ? -1 : 1) * row * spacing, -row * spacing * 0.08, row * spacing);
}

// the leader `share` of the way round: nose along the way it goes, banked into the turn
export function poseOnPatrol(ship, patrol, share) {
    const step = 1 / patrol.length;   // a unit along the route
    const here = patrolPoint(patrol, share);
    const next = patrolPoint(patrol, share + step);
    const after = patrolPoint(patrol, share + 2 * step);
    ship.position.copy(here);
    ship.lookAt(here.clone().multiplyScalar(2).sub(next));   // +Z away from the way it goes: nose (-Z) along it
    const a = next.clone().sub(here), b = after.clone().sub(next);
    const turn = a.clone().cross(b).y / (a.length() * b.length() || 1);
    ship.rotateZ(THREE.MathUtils.clamp(turn * 25, -0.8, 0.8));
}

// a whole V: the leader on the route, the wingmen in their slots about it
export function poseFormation(ships, patrol, share) {
    const leader = ships[0];
    if (!leader) return;
    poseOnPatrol(leader, patrol, share);
    ships.forEach((ship, i) => {
        if (!ship || i === 0) return;
        ship.quaternion.copy(leader.quaternion);
        ship.position.copy(leader.position).add(wingSlot(i, patrol.spacing).applyQuaternion(leader.quaternion));
    });
}

function sky({ color = 0x02040a, nebula = [] } = {}, seed) {
    const random = seeded(seed);
    const group = new THREE.Group();
    const positions = [], colors = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < 2500; i++) {
        v.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(1800);
        positions.push(v.x, v.y, v.z);
        const bright = 0.35 + random() * 0.65;
        colors.push(bright, bright, bright * (0.9 + random() * 0.1));
    }
    const stars = new THREE.Points(new THREE.BufferGeometry()
        .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)),
        new THREE.PointsMaterial({ size: 1.5, vertexColors: true, sizeAttenuation: false }));
    group.add(stars);

    // clouds of gas far behind everything
    const map = glowTexture();
    nebula.forEach((tint, i) => {
        for (let j = 0; j < 4; j++) {
            const cloud = new THREE.Sprite(new THREE.SpriteMaterial({
                map, color: tint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
                opacity: 0.22 + random() * 0.18,
            }));
            const angle = (i * 2.1 + j * 0.45 + random() * 0.4) - 1.2;
            cloud.position.set(Math.sin(angle) * 1300, (random() - 0.4) * 600, -Math.cos(angle) * 1300);
            cloud.scale.setScalar(700 + random() * 700);
            group.add(cloud);
        }
    });
    return { group, background: new THREE.Color(color) };
}

function planet({ color, accent = color, radius = 200, at, atmosphere, rings } , seed) {
    const random = seeded(seed);
    const geometry = new THREE.SphereBufferGeometry(radius, 64, 48);
    // bands and patches of two colours, so it reads as a world and not a ball
    const base = new THREE.Color(color), other = new THREE.Color(accent), mix = new THREE.Color();
    const position = geometry.attributes.position;
    const colors = [];
    const waves = Array.from({ length: 4 }, () => ({ k: 2 + random() * 7, p: random() * 6, a: 0.25 + random() * 0.4 }));
    for (let i = 0; i < position.count; i++) {
        const y = position.getY(i) / radius, x = position.getX(i) / radius, z = position.getZ(i) / radius;
        let share = 0.5;
        waves.forEach(({ k, p, a }, n) => { share += Math.sin((n % 2 ? x + z : y) * k + p + Math.sin(x * 3 + p) * 0.8) * a * 0.5; });
        mix.copy(base).lerp(other, THREE.MathUtils.clamp(share, 0, 1));
        colors.push(mix.r, mix.g, mix.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const group = new THREE.Group();
    group.position.copy(vector(at));
    const world = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
    world.name = 'PLANET';
    group.add(world);
    if (atmosphere) {
        const air = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTexture(), color: atmosphere, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55,
        }));
        air.scale.setScalar(radius * 2.6);
        group.add(air);
    }
    if (rings) {
        const ring = new THREE.Mesh(new THREE.RingBufferGeometry(radius * 1.35, radius * 2.1, 96),
            new THREE.MeshBasicMaterial({ color: rings, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2.3;
        group.add(ring);
    }
    return group;
}

// a planet on its own, for a mission's backdrop (a training mission's `backdrop.planet`)
export const buildPlanet = (spec, seed = 3) => planet(spec, seed);

export function buildBattleScene(setting, { seed = 7 } = {}) {
    const scene = new THREE.Scene();
    const { group: skyGroup, background } = sky(setting.sky, seed);
    scene.add(skyGroup);
    scene.background = background;

    const sun = setting.sun || {};
    const light = new THREE.DirectionalLight(sun.color || 0xfff0dd, 1.3);
    light.position.copy(vector(sun.direction || [-1, 0.6, 0.4])).normalize();
    scene.add(light, new THREE.AmbientLight(0x6070a0, 0.45));
    if (setting.planet) scene.add(planet(setting.planet, seed + 1));

    const camera = new THREE.PerspectiveCamera(45, 1, 1, 5000);
    camera.position.copy(CAMERA.position);
    camera.lookAt(CAMERA.target);

    // each ship as the setting has it; they arrive as their models load
    const stations = [], patrols = [];
    const loading = [];
    (setting.ships || []).forEach((entry, index) => {
        const length = entry.length || LENGTHS[entry.model] || 10;
        if (entry.behaviour === 'patrol') {
            const patrol = { ...patrolRoute(entry), spacing: length * WING_SPACING, ships: [], start: (index * 0.37) % 1 };
            patrol.speed = (entry.speed || FIGHTER_SPEED) / patrol.length;   // laps a second
            patrols.push(patrol);
            for (let i = 0; i < (entry.count || 3); i++) {
                loading.push(craft(entry.model, length).then(ship => {
                    patrol.ships[i] = ship;
                    scene.add(ship);
                }));
            }
        } else {
            loading.push(craft(entry.model, length).then(ship => {
                // the glow goes on at the stern before the ship is placed and turned
                if (entry.model !== 'PLATFORM') addEngines(ship, entry.model);
                ship.position.copy(vector(entry.at));
                ship.rotation.y = THREE.MathUtils.degToRad(entry.heading || 0);
                stations.push({ ship, home: ship.position.clone(), phase: index * 2.3, drift: entry.drift ?? length * 0.03 });
                scene.add(ship);
            }));
        }
    });
    const ready = Promise.all(loading.map(promise => promise.catch(error => console.warn('battle scene: a model did not load', error))));

    let time = 0;
    function update(seconds) {
        time += seconds;
        // capital ships hold station, easing a little forward and back
        stations.forEach(({ ship, home, phase, drift }) => {
            const nose = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ship.rotation.y);
            ship.position.copy(home).addScaledVector(nose, Math.sin(time * 0.06 + phase) * drift);
            flickerEngines(ship, time, phase, camera);
        });
        patrols.forEach(patrol => poseFormation(patrol.ships, patrol, patrol.start + time * patrol.speed));
        // the camera sways a little, as if from a ship standing off
        camera.position.set(
            CAMERA.position.x + Math.sin(time * 0.07) * 8,
            CAMERA.position.y + Math.sin(time * 0.05) * 3,
            CAMERA.position.z + Math.sin(time * 0.04) * 6);
        camera.lookAt(CAMERA.target);
    }
    update(0);

    function resize(width, height) {
        camera.aspect = width / height;
        camera.setViewOffset(width, height, width * VIEW_SHIFT, 0, width, height);
        camera.updateProjectionMatrix();
    }

    return { scene, camera, ready, update, resize, stations, patrols };
}
