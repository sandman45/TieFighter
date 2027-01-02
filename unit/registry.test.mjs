// The registry behind the pilot screen: its desk, its door, and the way out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { DESKTOP, deskFits, deskView, deskBox, gateBox, layDesk } from '../webGL/js/scenes/menu/registry.js';

const view = (width, height) => {
    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 200);
    camera.position.set(0, 1.25, 0);
    deskView(camera, width, height);
    camera.updateMatrixWorld();
    return camera;
};

test('the screens are where the tool built them, and the door has its leaves', () => {
    const tool = readFileSync(new URL('../tools/imperial-hangars.py', import.meta.url), 'utf8');
    const numbers = line => line[0].match(/-?\d+\.\d+/g).map(Number);
    const X = numbers(tool.match(/^    X = \(-1\.39.*$/m)), [foot, head] = numbers(tool.match(/^    FOOT, HEAD, LID = .*$/m));
    assert.deepEqual(DESKTOP.left, [X[1], X[2], foot, head]);
    assert.deepEqual(DESKTOP.right, [X[3], X[4], foot, head]);
    const file = readFileSync(new URL('../webGL/models/hangars/registry.glb', import.meta.url));
    const { nodes } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
    ['door_0_l', 'door_0_r'].forEach(name => assert.ok(nodes.some(node => node.name === name), name));
});

test('in any window with room for it, the lists, the keys and the door are on the screen and clear of each other', () => {
    for (const [width, height] of [[960, 600], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080]]) {
        assert.ok(deskFits(width, height), `${width}x${height}`);
        const camera = view(width, height), boxes = { ...Object.fromEntries(Object.entries(DESKTOP).map(([name, part]) => [name, deskBox(part, camera)])), gate: gateBox(camera) };
        const all = Object.entries(boxes);
        all.forEach(([name, box], i) => {
            assert.ok(box.left >= 0 && box.top >= 0 && box.left + box.width <= 1 && box.top + box.height <= 1, `${name} at ${width}x${height}: ${JSON.stringify(box)}`);
            all.slice(i + 1).forEach(([other, its]) => assert.ok(its.left >= box.left + box.width || box.left >= its.left + its.width || its.top >= box.top + box.height || box.top >= its.top + its.height, `${name} and ${other}`));
        });
        assert.ok(boxes.left.width * width > 200 && boxes.left.height * height > 250, 'big enough to read');
    }
    [[800, 600], [1000, 1400], [1280, 400]].forEach(([width, height]) => assert.ok(!deskFits(width, height)));
});

test('the lists are laid over the screens, and put back', () => {
    const set = {}, classes = new Set();
    const element = { clientWidth: 1280, clientHeight: 720, style: { setProperty: (name, value) => { set[name] = value; } }, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
    layDesk(element, view(1280, 720));
    assert.ok(classes.has('desk'));
    ['left', 'right', 'left-keys', 'right-keys', 'gate'].forEach(name => ['left', 'top', 'width', 'height'].forEach(side => assert.match(set[`--${name}-${side}`], /^\d+\.\d+%$/)));
    assert.ok(parseFloat(set['--letter']) > 10 && parseFloat(set['--letter']) < 20);
    layDesk(element, null);
    assert.ok(!classes.has('desk'));
});
