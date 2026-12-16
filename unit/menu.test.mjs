// The TIEs flying past behind the menus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import MenuFlybys from '../webGL/js/sceneSubjects/MenuFlybys.js';
import { THREE } from './support/world.mjs';

// the same "random" numbers every run
function seeded(seed) {
    return () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
}

function menu(seed, aspect = 1.5) {
    const camera = new THREE.PerspectiveCamera(60, aspect, 1, 3000);
    camera.rotation.y = 0.2;
    const ships = [0, 1].map(() => Array.from({ length: 4 }, () => new THREE.Group()));
    return { camera, ships, all: ships.flat(), flybys: MenuFlybys({ camera, ships, random: seeded(seed) }) };
}

const STEP = 1 / 60;

test('menu flybys enter and leave out of view, cross it in between, and keep clear of the camera', () => {
    for (const aspect of [0.6, 1.5, 2.4]) for (let seed = 1; seed <= 8; seed++) {
        const { camera, all, flybys } = menu(seed * 1001, aspect);
        const frustum = new THREE.Frustum();
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const inView = ship => frustum.intersectsSphere(new THREE.Sphere(ship.position.clone(), 3));
        const was = all.map(() => ({ flying: false, seen: false }));
        let flights = 0, seen = 0;
        for (let time = 0; time < 120; time += STEP) {
            const before = all.map(inView);
            flybys.update(time);
            all.forEach((ship, i) => {
                if (ship.visible !== was[i].flying) {
                    assert.equal(ship.visible ? inView(ship) : before[i], false, `seed ${seed}: popped ${ship.visible ? 'in' : 'out'}`);
                    if (ship.visible) flights++;
                    was[i].flying = ship.visible;
                }
                if (!ship.visible) { was[i].seen = false; return; }
                if (inView(ship) && !was[i].seen) { was[i].seen = true; seen++; }
                assert.ok(ship.position.distanceTo(camera.position) > 4, `seed ${seed}: through the camera`);
            });
        }
        assert.ok(flights >= 15, `${flights} ships in two minutes`);
        assert.ok(seen > flights * 0.8, `${seen} of ${flights} seen`);
    }
});

test('menu flybys fly nose first and bank into their turns', () => {
    const { all, flybys } = menu(77);
    const last = new Map();
    let banked = 0;
    for (let time = 0; time < 60; time += STEP) {
        flybys.update(time);
        for (const ship of all) {
            const previous = last.get(ship);
            const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
            if (ship.visible && previous && previous.visible) {
                const moved = ship.position.clone().sub(previous.position).normalize();
                assert.ok(moved.dot(nose) > 0.95, `nose off the flight path: ${moved.dot(nose)}`);
                const left = previous.nose.z * nose.x - previous.nose.x * nose.z;
                const { z: bank } = new THREE.Euler().setFromQuaternion(ship.quaternion, 'YXZ');
                if (Math.abs(left) > 1e-4) { assert.equal(Math.sign(bank), Math.sign(left)); banked++; }
            }
            last.set(ship, { visible: ship.visible, position: ship.position.clone(), nose });
        }
    }
    assert.ok(banked > 100);
});
