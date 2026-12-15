// Small hand-built scenes: box "ships" with the fields the game gives every craft.
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import bus from '../../webGL/js/eventBus/EventBus.js';

export { THREE, bus };

export function makeShip(scene, { x = 0, y = 0, z = 0, size = 2, ...fields } = {}) {
    const ship = new THREE.Group();
    ship.add(new THREE.Mesh(new THREE.BoxBufferGeometry(size, size, size), new THREE.MeshPhongMaterial()));
    Object.assign(ship, { name: 'X_WING', hull: 100, shields: 0, faction: 'REBELLION' }, fields);
    if (ship.userId === undefined) ship.userId = ship.designation;
    ship.position.set(x, y, z);
    scene.add(ship);
    scene.updateMatrixWorld(true);
    return ship;
}

// everything posted for one event from now on
export function record(event) {
    const posts = [];
    bus.subscribe(event, post => posts.push(post));
    return posts;
}

// a clock the test moves by hand, for code that reads Date.now() or performance.now()
export function controlClock(t) {
    let now = 1_000_000;
    t.mock.method(Date, 'now', () => now);
    t.mock.method(performance, 'now', () => now);
    return { advance: seconds => { now += seconds * 1000; } };
}

export const silentAudio = { playSound() {} };
export const open = { checkCollision: () => false };   // space with nothing to run into
