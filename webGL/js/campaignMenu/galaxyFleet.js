import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { GLTFLoader } from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/loaders/GLTFLoader.js';
import { glowTexture } from '../utils/glow.js';

// The Imperial fleet on the galaxy map: a wedge of three Star Destroyers holding
// station by the selected battle's system, flying there, bow first, when
// another battle is picked. The model is big (tens of MB), so it loads in the
// background and the fleet appears once it is in.

const MODEL = 'models/destroyer/isd.glb';
export const SHIP_LENGTH = 6;           // map units, bow to stern
export const STATION = new THREE.Vector3(-15, 4, 7);   // where the fleet waits, from its system: left of it, clear of the panels
const CRUISE = 60;                      // map units a second at most
const TURN = 2.2;                       // share of the way to the wanted heading per second, as a rate
const ARRIVED = 0.05;

// places in the wedge, in the fleet's own frame (nose -Z): the flagship
// leads, the rest fan out behind it on either side
export function fleetSlots(count) {
    const slots = [new THREE.Vector3(0, 0, 0)];
    for (let i = 1; i < count; i++) {
        const row = Math.ceil(i / 2);
        const side = i % 2 ? -1 : 1;
        slots.push(new THREE.Vector3(side * row * SHIP_LENGTH * 0.95, -row * 0.6, row * SHIP_LENGTH * 0.9));
    }
    return slots;
}

// where the fleet waits for a system at `position`
export const stationOf = position => position.clone().add(STATION);

// one step of the fleet toward `goal`: eases in, at CRUISE at most, and turns
// its bow along the way it goes; returns true once there
export function sail(group, goal, seconds) {
    const toGoal = goal.clone().sub(group.position);
    const distance = toGoal.length();
    if (distance < ARRIVED) {
        group.position.copy(goal);
        return true;
    }
    const step = Math.min(distance, Math.max(distance * 1.6, 2) * seconds, CRUISE * seconds);
    group.position.addScaledVector(toGoal.normalize(), step);
    if (distance > 1) {
        // look along the way it goes (an object's lookAt points its +Z at the
        // target, so look away from it to bring the nose, -Z, round)
        const behind = group.position.clone().sub(toGoal);
        turnToward(group, behind, seconds);
    }
    return false;
}

// a step of turning so the nose (-Z) points away from `behind`
function turnToward(group, behind, seconds) {
    const from = group.quaternion.clone();
    group.lookAt(behind);
    const wanted = group.quaternion.clone();
    group.quaternion.copy(from).slerp(wanted, 1 - Math.exp(-TURN * seconds));
}

// at rest the fleet faces the galaxy's core (the map's origin)
export function settle(group, seconds) {
    turnToward(group, group.position.clone().multiplyScalar(2), seconds * 0.5);
}

function shipFrom(model, glow) {
    const ship = new THREE.Group();
    const hull = model.clone();
    ship.add(hull);
    // engine glow at the stern
    const box = new THREE.Box3().setFromObject(hull);
    const engine = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, color: 0x9fc8ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    engine.scale.setScalar(SHIP_LENGTH * 0.3);
    engine.position.set(0, (box.min.y + box.max.y) / 2, box.max.z);
    engine.name = 'ENGINE';
    ship.add(engine);
    return ship;
}

// the model, scaled to SHIP_LENGTH and centred
export function fitModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const scale = SHIP_LENGTH / Math.max(size.x, size.y, size.z, 1e-6);
    model.scale.multiplyScalar(scale);
    const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(scale);
    model.position.sub(centre);
    const fitted = new THREE.Group();
    fitted.add(model);
    return fitted;
}

export default function GalaxyFleet(scene, { count = 3, load = url => new Promise((done, fail) => new GLTFLoader().load(url, done, undefined, fail)) } = {}) {
    const group = new THREE.Group();
    group.name = 'IMPERIAL_FLEET';
    group.visible = false;
    scene.add(group);

    // the map itself is unlit; the ships need light
    const sun = new THREE.DirectionalLight(0xfff2e0, 1.1);
    sun.position.set(-1, 2, 1.5);
    scene.add(sun, new THREE.AmbientLight(0x8090b0, 0.8));

    let goal = null;
    let time = 0;
    const ships = [];

    const ready = load(MODEL).then(gltf => {
        const model = fitModel(gltf.scene);
        const glow = glowTexture();
        fleetSlots(count).forEach(slot => {
            const ship = shipFrom(model, glow);
            ship.position.copy(slot);
            ship.userData.slot = slot.clone();
            ships.push(ship);
            group.add(ship);
        });
        group.visible = goal !== null;
    }).catch(error => console.warn('galaxy fleet: no Star Destroyer model', error));

    return {
        group,
        ready,
        // off to a system; `instant` puts it there (the first time the map opens)
        moveTo(position, { instant = false } = {}) {
            const first = goal === null;
            goal = stationOf(position);
            if (instant || first) {
                group.position.copy(goal);
                // face the galaxy's core, a resting heading
                group.lookAt(group.position.clone().multiplyScalar(2));
            }
            group.visible = ships.length > 0;
        },
        update(seconds) {
            if (goal === null) return;
            time += seconds;
            if (sail(group, goal, seconds)) settle(group, seconds);
            // each ship rides a little on its own, and the engines flicker
            ships.forEach((ship, i) => {
                ship.position.y = ship.userData.slot.y + Math.sin(time * 0.7 + i * 1.3) * 0.15;
                const engine = ship.getObjectByName('ENGINE');
                engine.material.opacity = 0.75 + Math.sin(time * 9 + i * 2.1) * 0.15;
            });
        },
    };
}
