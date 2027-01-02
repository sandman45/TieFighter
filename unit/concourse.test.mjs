import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { DOORS, WAYS, doorBox, doorsFit, fovFor, at } from '../webGL/js/scenes/menu/concourse.js';

const root = path => new URL(`../webGL/${path}`, import.meta.url);

test('every item of the main menu has a door, and the room has two leaves for each', () => {
    const page = readFileSync(root('index.html'), 'utf8');
    const items = [...page.matchAll(/class="menu-item" name="(\w+)"/g)].map(found => found[1]);
    assert.deepEqual(DOORS.map(door => door.item).sort(), items.sort());
    const file = readFileSync(root('models/hangars/concourse.glb'));
    const { nodes } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
    DOORS.forEach((_, i) => ['l', 'r'].forEach(side => assert.ok(nodes.some(node => node.name === `door_${i}_${side}`), `door_${i}_${side}`)));
});

test('the doors are where the tool built them', () => {
    const tool = readFileSync(new URL('../tools/imperial-hangars.py', import.meta.url), 'utf8');
    const built = [...tool.match(/^DOORS = \((.*)\)\s+#/m)[1].matchAll(/\((-?\d+), ([\d.]+), \w+\)/g)].map(([, a, y]) => [+a, +y]);
    assert.deepEqual(DOORS.map(({ a, y }) => [a, y]), built);
});

test('each door is on the screen, clear of the others, in any window that shows them', () => {
    for (const [width, height] of [[900, 720], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080]]) {
        assert.ok(doorsFit(width, height), `${width}x${height}`);
        const camera = new THREE.PerspectiveCamera(fovFor(width / height), width / height, 0.3, 100);
        camera.position.set(-3, 9, 17);
        camera.lookAt(-0.5, 5.5, -3);
        camera.updateMatrixWorld();
        const boxes = DOORS.map(door => doorBox(door, camera));
        boxes.forEach((box, i) => {
            assert.ok(box.left > 0 && box.left + box.width < 1 && box.top > 0.12 && box.top + box.height < 1, `${DOORS[i].item} at ${width}x${height}: ${JSON.stringify(box)}`);
            assert.ok(box.width * width > 60, 'big enough to press');
            boxes.slice(i + 1).forEach(other => assert.ok(other.left >= box.left + box.width || box.left >= other.left + other.width, `${DOORS[i].item} and another`));
        });
    }
    assert.ok(!doorsFit(800, 600));
    assert.ok(!doorsFit(1000, 1400));
});

test('people keep to the floors: walkways, bridges, the round floor, and through the doors', () => {
    const near = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    const RINGS = { 0: { ring: [16.3, 20], bridges: [-47.5, -118], middle: [3.05, 8.2] }, 5.6: { ring: [16.6, 20], bridges: [45, 118], middle: [2.7, 5] }, 10.6: { ring: [17.3, 20], bridges: [], middle: [0, 0] } };
    Object.entries(WAYS).forEach(([name, { y, points, doors }]) => {
        const { ring, bridges, middle } = RINGS[y], inside = (r, [least, most]) => r > least + 0.5 && r < most - 0.5;
        points.forEach(([a, r]) => assert.ok(inside(r, ring) || inside(r, middle) || (r < 17.5 && bridges.some(b => near(a, b) < 1)) || doors.some(i => near(a, DOORS[i].a) < 1), `${name}: ${a}, ${r}`));
        if (doors.length) assert.deepEqual([points[0][0], points[points.length - 1][0]], doors.map(i => DOORS[i].a));
    });
    assert.ok(at(90, 2).distanceTo(new THREE.Vector3(2, 0, 0)) < 1e-9);
});
