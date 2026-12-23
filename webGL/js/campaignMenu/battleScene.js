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
//             { model, behaviour: 'ferry', from, to } a shuttle to and fro (createFerry)
//   a patrol may have rings: { count, radius } (trainingRings) and start (its share of
//   the way round at first: two patrols on one route chase); engines: false leaves a
//   station's engines dark (the academy's drones); fires: [models] (createGunfire) has
//   a patrol shoot bursts at those craft ahead of it (or { at: [models], weapon: 'torpedo' })
// }
// heading is in degrees from straight away from the camera, turning left.

// how long each craft is drawn (map units): to look right together in a
// backdrop, not to scale
export const LENGTHS = {
    ISD: 115, VSD: 75, MOD_CORVETTE: 45, ESCORT_CARRIER: 60, FRIGATE: 70, LIGHT_CRUISER: 75, CORVETTE: 45, PLATFORM: 90, FREIGHTER: 32, TRANSPORT: 26,
    LITE_FREIGHTER: 9, SHUTTLE: 7, GUN_BOAT: 5, PATROL_CRAFT: 22, ASSAULT_TRANSPORT: 24, ESCORT_SHUTTLE: 7, Z_95: 4.5,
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

// A shuttle's round trip between two ships on station, over and over: it
// lowers out of the first's hangar with its wings up, lowers them and flies
// across, lands on the other's pad with its wings up, waits, and flies back
// to rise into the hangar again. Its points are in each ship's own frame, so
// they keep with the ships as they drift.
//   { model: 'SHUTTLE', behaviour: 'ferry', speed, wait,
//     from: { ship: 'ISD', bay: [x, y, z], drop, out: [x, y, z] },
//     to: { ship: 'PLATFORM', pad: [x, y, z], above } }
// bay: inside the hangar, out of sight; drop: how far below it the shuttle
// hovers clear of the hull; out: a point the flight passes, clear of the
// first ship's hull (in its frame); pad: where it sits landed; above: how far
// over the pad it comes in.
const FERRY_SPEED = 18;        // units a second, flying across
const TURN_RATE = 0.5;         // radians a second at most
const FERRY = {                // how long each part takes, in seconds
    lower: 4, wingsDown: 2, land: 3, lift: 3, wingsUp: 2, rise: 4, inside: 3,
};

const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// the parts of the trip in order, with where the shuttle goes and how its
// wings are (0 up, 1 down) through each
export function ferryPlan(entry) {
    const wait = entry.wait ?? 4;
    return [
        { name: 'lower', seconds: FERRY.lower, wings: [0, 0] },
        { name: 'wingsDown', seconds: FERRY.wingsDown, wings: [0, 1] },
        { name: 'out', fly: true, wings: [1, 1] },
        { name: 'land', seconds: FERRY.land, wings: [1, 0] },
        { name: 'wait', seconds: wait, wings: [0, 0] },
        { name: 'lift', seconds: FERRY.lift, wings: [0, 1] },
        { name: 'back', fly: true, wings: [1, 1] },
        { name: 'wingsUp', seconds: FERRY.wingsUp, wings: [1, 0] },
        { name: 'rise', seconds: FERRY.rise, wings: [0, 0] },
        { name: 'inside', seconds: FERRY.inside, wings: [0, 0] },
    ];
}

export function createFerry(entry, ship, shipNamed) {
    const plan = ferryPlan(entry);
    const speed = entry.speed || FERRY_SPEED;
    const { from, to } = entry;
    const local = (name, point) => {
        const host = shipNamed(name);
        return host ? host.localToWorld(vector(point)) : null;
    };
    // the places it goes, where the ships are now
    const places = () => {
        const bay = local(from.ship, from.bay);
        const drop = local(from.ship, [from.bay[0], from.bay[1] - (from.drop ?? 20), from.bay[2]]);
        const out = local(from.ship, from.out || [from.bay[0], from.bay[1] - (from.drop ?? 20), from.bay[2]]);
        const pad = local(to.ship, to.pad);
        const above = local(to.ship, [to.pad[0], to.pad[1] + (to.above ?? 12), to.pad[2]]);
        return bay && pad ? { bay, drop, out, pad, above } : null;
    };
    let part = 0, elapsed = 0, route = null, yaw = null;

    const begin = at => {
        part = at % plan.length;
        elapsed = 0;
        route = null;
        const step = plan[part];
        if (step.fly) {
            const p = places();
            const points = step.name === 'out' ? [p.drop, p.out, p.above] : [p.above, p.out, p.drop];
            const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
            // its ends as the ships are now; they drift, so it is pulled along after them
            route = { curve, seconds: Math.max(2, curve.getLength() / speed), start: points[0].clone(), end: points[2].clone(), out: step.name === 'out' };
        }
    };
    begin(0);

    // a point `s` of the way along the flight, moved with the ships: the
    // start keeps with the one it left, the end with the one it is going to
    function flown(p, s) {
        const [from, to] = route.out ? [p.drop, p.above] : [p.above, p.drop];
        return route.curve.getPointAt(s)
            .addScaledVector(from.clone().sub(route.start), 1 - s)
            .addScaledVector(to.clone().sub(route.end), s);
    }

    function headTo(point, seconds, rate = 1.5) {
        const way = point.clone().sub(ship.position);
        way.y = 0;
        if (way.lengthSq() < 0.25) return;
        const want = Math.atan2(-way.x, -way.z);   // nose (-Z) toward it
        let turn = want - yaw;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        // eased, and never faster than a shuttle turns
        const most = TURN_RATE * seconds;
        yaw += Math.max(-most, Math.min(most, turn * Math.min(1, seconds * rate)));
    }

    function update(seconds) {
        const p = places();
        if (!p) return;
        elapsed += seconds;
        let step = plan[part];
        const length = step.fly ? route.seconds : step.seconds;
        if (elapsed >= length) {
            begin(part + 1);
            step = plan[part];
        }
        // it comes out facing the way its ship does, and turns from there
        if (yaw === null) yaw = shipNamed(from.ship).rotation.y;
        const t = Math.min(1, elapsed / (step.fly ? route.seconds : step.seconds));
        const s = smooth(t);
        ship.visible = step.name !== 'inside';
        switch (step.name) {
            case 'lower': ship.position.lerpVectors(p.bay, p.drop, s); break;
            case 'wingsDown': ship.position.copy(p.drop); headTo(p.out, seconds, 1); break;
            case 'out':
            case 'back': {
                ship.position.copy(flown(p, s));
                headTo(flown(p, Math.min(1, s + 0.02)), seconds, 3);
                break;
            }
            case 'land': ship.position.lerpVectors(p.above, p.pad, s); break;
            case 'wait': ship.position.copy(p.pad); break;
            case 'lift': ship.position.lerpVectors(p.pad, p.above, s); headTo(p.out, seconds, 0.8); break;
            case 'wingsUp': ship.position.copy(p.drop); break;
            case 'rise': ship.position.lerpVectors(p.drop, p.bay, s); break;
            default: ship.position.copy(p.bay);
        }
        ship.rotation.set(0, yaw ?? 0, 0);
        if (ship.userData.wings) ship.userData.wings(lerp(step.wings[0], step.wings[1], s));
        // engines lit only clear of the hangar: their halo draws through the hull
        (ship.userData.engines || []).forEach(glow => { glow.visible = lit(); });
    }
    const lit = () => !['lower', 'rise', 'inside'].includes(plan[part].name);

    return { ship, update, lit, get part() { return plan[part].name; } };
}

// Training rings strung along a patrol's route (a patrol's `rings: { count,
// radius }`, evenly round it, or `at: [[x, y, z], ...]`, on the route nearest
// those points: a sprint's line), as the academy's courses are: amber, each
// facing along the way, the next one the leader comes to lit brighter
const RING = { color: 0xffb000, next: 0.95, after: 0.3, tube: 0.5 };

// how far round a patrol's route its nearest point to `point` is
function shareNearest(patrol, point) {
    let best = 0, closest = Infinity;
    for (let i = 0; i < 400; i++) {
        const d = patrolPoint(patrol, i / 400).distanceTo(point);
        if (d < closest) { closest = d; best = i / 400; }
    }
    return best;
}

export function trainingRings(patrol, { count = 6, radius = 8, at = null } = {}, scene = null) {
    const group = new THREE.Group();
    group.name = 'RINGS';
    const shares = at ? at.map(point => shareNearest(patrol, vector(point))).sort((a, b) => a - b)
        : Array.from({ length: count }, (_, i) => (i + 0.5) / count);
    const rings = shares.map(share => {
        const place = patrolPoint(patrol, share);
        const ring = new THREE.Mesh(
            new THREE.TorusBufferGeometry(radius, RING.tube, 8, 40),
            new THREE.MeshBasicMaterial({ color: RING.color, transparent: true, opacity: RING.after, blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.position.copy(place);
        ring.lookAt(patrolPoint(patrol, share + 1 / patrol.length));   // a torus faces along its own z
        group.add(ring);
        return { ring, share };
    });
    if (scene) scene.add(group);
    return rings;
}

// Fire at craft ahead (a patrol's `fires`: [models] for lasers, or { at:
// [models], weapon: 'torpedo' }): bursts aimed at any of those craft in the
// cone ahead of a fighter's nose, as the academy's gunnery and bomber range
// have them. Lasers are green bolts; torpedoes are slower blue glows that
// flash where they strike. Only for the look: nothing takes damage.
export const WEAPONS = {
    laser: {
        range: 180, cone: Math.cos(THREE.MathUtils.degToRad(28)),
        shots: 3, between: 0.12, pause: [1.2, 2.6],   // a burst, then a rest (seconds)
        speed: 150, length: 7, width: 0.35, color: 0x50ff70,
    },
    torpedo: {
        range: 200, cone: Math.cos(THREE.MathUtils.degToRad(20)),
        shots: 2, between: 0.5, pause: [4, 7],         // a pair a run
        speed: 70, size: 4, color: 0x6fa8ff, flash: 14,
    },
};

// a patrol's `fires` as { at, weapon }
export const firesOf = fires => (Array.isArray(fires) ? { at: fires, weapon: 'laser' } : { weapon: 'laser', ...fires });

export function createGunfire(scene, random = Math.random) {
    const bolts = [], flashes = [];
    let laserGeometry = null, laserMaterial = null;
    const guns = new Map();   // each fighter's burst: { next, shots }

    function shot(weapon) {
        const spec = WEAPONS[weapon];
        const free = bolts.find(b => !b.mesh.visible && b.weapon === weapon);
        if (free) return free;
        let mesh;
        if (weapon === 'laser') {
            if (!laserGeometry) {
                laserGeometry = new THREE.CylinderBufferGeometry(spec.width, spec.width, spec.length, 6);
                laserGeometry.rotateX(Math.PI / 2);   // along its own z
                laserMaterial = new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
            }
            mesh = new THREE.Mesh(laserGeometry, laserMaterial);
        } else {
            mesh = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: spec.color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
            mesh.scale.setScalar(spec.size);
        }
        mesh.name = weapon === 'laser' ? 'BOLT' : 'TORPEDO';
        scene.add(mesh);
        const bolt = { mesh, weapon, way: new THREE.Vector3(), left: 0 };
        bolts.push(bolt);
        return bolt;
    }

    // (stopping `short` of `to`: at the target's skin, not its middle)
    function fire(from, to, weapon = 'laser', short = 0) {
        const bolt = shot(weapon);
        bolt.way.copy(to).sub(from).normalize();
        bolt.left = Math.max(0, from.distanceTo(to) - short);
        bolt.mesh.position.copy(from);
        if (weapon === 'laser') bolt.mesh.lookAt(to);
        bolt.mesh.visible = true;
        return bolt;
    }

    // where a torpedo strikes: a flash that swells and fades
    function flash(at, weapon) {
        const spec = WEAPONS[weapon];
        let f = flashes.find(x => !x.sprite.visible);
        if (!f) {
            f = { sprite: new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })), age: 0 };
            f.sprite.name = 'FLASH';
            scene.add(f.sprite);
            flashes.push(f);
        }
        f.sprite.material.color.setHex(spec.color).lerp(new THREE.Color(0xffffff), 0.6);
        f.sprite.position.copy(at);
        f.size = spec.flash;
        f.age = 0;
        f.sprite.visible = true;
    }

    // about how far a craft's hull is from its middle (worked out once)
    function skin(target) {
        if (target.userData.skin === undefined) {
            const size = new THREE.Box3().setFromObject(target).getSize(new THREE.Vector3());
            target.userData.skin = Math.min(size.x, size.y, size.z) * 0.5;
        }
        return target.userData.skin;
    }

    // the target ahead of a fighter, if any: in its cone and in range
    function aimed(ship, targets, spec) {
        const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
        let best = null, nearest = spec.range;
        targets.forEach(target => {
            const to = target.position.clone().sub(ship.position);
            const d = to.length();
            if (d < nearest && d > 0 && to.dot(nose) / d > spec.cone) { best = target; nearest = d; }
        });
        return best;
    }

    // the fighters `shooters` fire `weapon` at `targets` (all as the scene has them now)
    function update(seconds, time, shooters, targets, weapon = 'laser') {
        const spec = WEAPONS[weapon];
        shooters.forEach(ship => {
            const gun = guns.get(ship) || { next: time + random() * spec.pause[1], shots: 0 };
            guns.set(ship, gun);
            if (time < gun.next) return;
            const target = aimed(ship, targets, spec);
            if (!target) { gun.next = time + 0.2; gun.shots = 0; return; }
            const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
            fire(ship.position.clone().addScaledVector(nose, 4), target.position, weapon, skin(target));
            gun.shots += 1;
            if (gun.shots < spec.shots) gun.next = time + spec.between;
            else {
                gun.shots = 0;
                gun.next = time + spec.pause[0] + random() * (spec.pause[1] - spec.pause[0]);
            }
        });
    }

    // the shots in flight and the flashes: once a step, for every weapon
    function move(seconds) {
        bolts.forEach(bolt => {
            if (!bolt.mesh.visible) return;
            const step = WEAPONS[bolt.weapon].speed * seconds;
            bolt.mesh.position.addScaledVector(bolt.way, Math.min(step, bolt.left));
            bolt.left -= step;
            if (bolt.left <= 0) {
                bolt.mesh.visible = false;   // at the target
                if (WEAPONS[bolt.weapon].flash) flash(bolt.mesh.position, bolt.weapon);
            }
        });
        flashes.forEach(f => {
            if (!f.sprite.visible) return;
            f.age += seconds;
            const t = f.age / 0.6;
            if (t >= 1) { f.sprite.visible = false; return; }
            f.sprite.scale.setScalar(f.size * (0.4 + t));
            f.sprite.material.opacity = 1 - t;
        });
    }

    return { update, move, fire, bolts, flashes };
}

// the next ring past `share` of the way round (the leader's) lit brighter
export function lightRings(rings, share) {
    const at = ((share % 1) + 1) % 1;
    const next = rings.find(({ share: s }) => s > at) || rings[0];
    rings.forEach(entry => { entry.ring.material.opacity = entry === next ? RING.next : RING.after; });
    return next;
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
    const stations = [], patrols = [], ferries = [];
    const gunfire = createGunfire(scene, seeded(seed + 5));
    const loading = [];
    const shipNamed = name => (stations.find(({ ship }) => ship.name === name) || {}).ship;
    (setting.ships || []).forEach((entry, index) => {
        const length = entry.length || LENGTHS[entry.model] || 10;
        if (entry.behaviour === 'ferry') {
            loading.push(craft(entry.model, length, { open: true }).then(ship => {
                addEngines(ship, entry.model);
                ship.visible = false;   // until both its ships are there
                ferries.push(createFerry(entry, ship, shipNamed));
                scene.add(ship);
            }));
        } else if (entry.behaviour === 'patrol') {
            const patrol = { ...patrolRoute(entry), spacing: length * WING_SPACING, ships: [], start: entry.start ?? (index * 0.37) % 1 };
            if (entry.rings) patrol.rings = trainingRings(patrol, entry.rings, scene);
            if (entry.fires) patrol.fires = firesOf(entry.fires);
            patrol.speed = (entry.speed || FIGHTER_SPEED) / patrol.length;   // laps a second
            patrols.push(patrol);
            for (let i = 0; i < (entry.count || 3); i++) {
                loading.push(craft(entry.model, length, { open: true }).then(ship => {
                    patrol.ships[i] = ship;
                    scene.add(ship);
                }));
            }
        } else {
            loading.push(craft(entry.model, length, { open: true }).then(ship => {
                // the glow goes on at the stern before the ship is placed and turned
                if (entry.model !== 'PLATFORM' && entry.engines !== false) addEngines(ship, entry.model);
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
        patrols.forEach(patrol => {
            const share = patrol.start + time * patrol.speed;
            poseFormation(patrol.ships, patrol, share);
            if (patrol.rings) lightRings(patrol.rings, share);
            if (patrol.fires) {
                const targets = [...stations.map(({ ship }) => ship), ...patrols.flatMap(other => other.ships)]
                    .filter(ship => ship && patrol.fires.at.includes(ship.name));
                gunfire.update(seconds, time, patrol.ships.filter(Boolean), targets, patrol.fires.weapon);
            }
        });
        gunfire.move(seconds);
        // (after the stations: a ferry's places are in their frames)
        stations.forEach(({ ship }) => ship.updateMatrixWorld());
        ferries.forEach(ferry => {
            ferry.update(seconds);
            if (ferry.ship.visible) flickerEngines(ferry.ship, time, 0, camera);
        });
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

    return { scene, camera, ready, update, resize, stations, patrols, ferries, gunfire };
}
