import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import { setModelLoader } from '../webGL/js/campaignMenu/backdropModels.js';
import { GUNFIRE } from '../webGL/js/cutscene/gunfireTimes.js';
import { SHOTS } from '../webGL/js/cutscene/spaceShots.js';
import { keyed, flyPath } from '../webGL/js/cutscene/spaceKit.js';
import { CUTSCENES, cutsceneEarned, battleCutscene, cutsceneHere, cutsceneList } from '../webGL/js/cutscene/cutscenes.js';
import { pictureAt, textAt, lengthOf, shotAt } from '../webGL/js/cutscene/cutsceneFrames.js';

const image = (x, y, w, h, more) => ({ x, y, w, h, cx: x + w / 2, cy: y + h / 2, area: w * h, ...more });
const scene = (frames, images, more) => ({ fps: 10, width: 320, height: 200, images, seconds: frames.length / 10,
    shots: [{ name: 'one', from: 0, seconds: frames.length / 10, cuts: [], text: [], frames, ...more }] });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a finished battle offers its cutscene again, an unfinished one doesn\'t', () => {
    const battle = battles.find(({ id }) => id === 'B1');
    const all = battle.missions.map(({ key }) => key);
    assert.equal(battleCutscene(battle, all), CUTSCENES.B1);
    assert.equal(battleCutscene(battle, all.slice(1)), null);
    assert.equal(battleCutscene(battles[0], battles[0].missions.map(({ key }) => key)), null, 'the prologue has none');
});

test('the DEVELOPER panel lists every cutscene, the opening first, then by battle', () => {
    CUTSCENES.B13 = { key: 'last', name: 'LAST' };
    CUTSCENES.B2 = { key: 'second', name: 'SECOND' };
    try {
        assert.deepEqual(cutsceneList().map(({ key }) => key), ['opening', 'harkov', 'second', 'last']);
        assert.equal(cutsceneList()[1].label, "B1 · HARKOV'S OFFER");
    } finally {
        delete CUTSCENES.B13;
        delete CUTSCENES.B2;
    }
});

test('a cutscene is only offered where its files are', async t => {
    const real = globalThis.fetch;
    t.after(() => { globalThis.fetch = real; });
    const asked = [];
    globalThis.fetch = async url => { asked.push(url); return { ok: url.includes('opening') }; };
    assert.equal(await cutsceneHere('opening'), true);
    assert.equal(await cutsceneHere('harkov'), false);
    assert.deepEqual(asked, ['./cutscenes/opening/scene.json', './cutscenes/harkov/scene.json']);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await cutsceneHere('opening'), false);
});

test('a battle\'s cutscene follows the mission that finishes it, once', () => {
    const battle = battles.find(({ id }) => id === 'B1');
    const all = battle.missions.map(({ key }) => key);
    assert.equal(cutsceneEarned(battle, all.slice(0, -1), all), 'harkov');
    assert.equal(cutsceneEarned(battle, all.slice(0, -2), all.slice(0, -1)), null, 'a mission still to fly');
    assert.equal(cutsceneEarned(battle, all, all), null, 'flown again');
    assert.equal(cutsceneEarned(battles[0], [], battles[0].missions.map(({ key }) => key)), null, 'no cutscene for the prologue');
    assert.equal(cutsceneEarned(null, [], []), null);
    Object.keys(CUTSCENES).forEach(id => assert.ok(battles.some(other => other.id === id), id));
});

test('a part glides between the original\'s frames', () => {
    const moving = scene([[[0, 0, 0, 7]], [[0, 4, -2, 7]]], [image(100, 100, 20, 10)]);
    const [half] = pictureAt(moving, 0.05);
    near(half.x, 102); near(half.y, 99); near(half.w, 20);
    near(pictureAt(moving, 0.1)[0].x, 104);
    near(lengthOf(moving), 0.2);
});

test('a part does not glide across a cut, or when it jumps', () => {
    const frames = [[[0, 0, 0, 7]], [[0, 4, 0, 7]]];
    near(pictureAt(scene(frames, [image(100, 100, 20, 10)], { cuts: [1] }), 0.05)[0].x, 100);
    near(pictureAt(scene([[[0, 0, 0, 7]], [[0, 90, 0, 7]]], [image(100, 100, 20, 10)]), 0.05)[0].x, 100);
});

test('a ship drawn smaller and further on shrinks on the way; eyes and mouths only change', () => {
    const ship = [image(100, 100, 40, 20), image(110, 90, 36, 18)];
    const frames = [[[0, 0, 0, 7]], [[1, 0, 0, 7]]];
    const [half] = pictureAt(scene(frames, ship), 0.05);
    near(half.w, 38);
    near(half.x + half.w / 2, 124); near(half.y + half.h / 2, 104.5);
    const [mouth] = pictureAt(scene(frames, ship.map(all => ({ ...all, patch: true }))), 0.05);
    near(mouth.x, 100); near(mouth.w, 40);
});

test('the words show for their frames, and the last frame holds', () => {
    const spoken = scene([[], [], [[0, 0, 0, 1]]], [image(0, 0, 320, 200)], { text: [[1, 2, 'Rather.']] });
    assert.equal(textAt(spoken, 0.05), '');
    assert.equal(textAt(spoken, 0.15), 'Rather.');
    assert.equal(textAt(spoken, 0.25), '');
    assert.equal(pictureAt(spoken, 9).length, 1);
});

test('shots follow one another, each with its own frames, words and clips', () => {
    const two = {
        fps: 10, width: 320, height: 200, seconds: 5.2, images: [image(0, 0, 20, 10)], shots: [
            { name: 'space', from: 0, seconds: 5, space: 'fleet', text: [[10, 20, 'Coruscant.']] },
            { name: 'paint', from: 5, seconds: 0.2, cuts: [], frames: [[[0, 0, 0, 1, [10, 20, 30, 40]]], [[0, 2, 0, 1]]] },
        ],
    };
    assert.deepEqual(pictureAt(two, 1), [], 'nothing is painted over a 3D shot');
    assert.equal(textAt(two, 1.5), 'Coruscant.');
    assert.equal(shotAt(two, 5).shot.name, 'paint');
    near(pictureAt(two, 5.05)[0].x, 1);
    assert.deepEqual(pictureAt(two, 5.05)[0].clip, [10, 20, 30, 40]);
    assert.equal(pictureAt(two, 5.15)[0].clip, null);
    assert.equal(shotAt(two, 99).shot.name, 'paint', 'the last shot holds');
});

test('the gunfire list is plain JSON, as the tool reads it, and in order', () => {
    const text = fs.readFileSync(new URL('../webGL/js/cutscene/gunfireTimes.js', import.meta.url), 'utf8');
    assert.deepEqual(JSON.parse(text.slice(text.indexOf('GUNFIRE = ') + 10, text.lastIndexOf('}') + 1)), GUNFIRE);
    Object.entries(GUNFIRE).forEach(([shot, list]) => list.forEach(([at], i) => assert.ok(!i || at >= list[i - 1][0], `${shot} at ${at}`)));
});

test('keyed goes through its keys and holds still outside them', () => {
    const keys = [[1, [0, 10]], [2, [4, 20]], [4, [8, -5]]];
    assert.deepEqual(keyed(keys, 0), [0, 10]);
    assert.deepEqual(keyed(keys, 2), [4, 20]);
    assert.deepEqual(keyed(keys, 9), [8, -5]);
    const between = keyed([[0, 0], [1, 10], [2, 20]], 0.5);
    assert.ok(between > 3 && between < 7, String(between));
});

test('a craft on a path flies nose first, and is seen only while on it', () => {
    const ship = new THREE.Object3D();
    const path = [[1, [0, 0, 0]], [2, [10, 0, 0]], [3, [20, 0, 0]]];
    flyPath(ship, path, 1.5);
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
    near(nose.x, 1);
    assert.equal(ship.visible, true);
    flyPath(ship, path, 0.5);
    assert.equal(ship.visible, false);
});

// the tool says which shots there are, and how long: its SCENES
test('every 3D shot the opening names is there, and plays through', async () => {
    const tool = fs.readFileSync(new URL('../tools/cutscene-from-original.py', import.meta.url), 'utf8');
    const named = [...tool.matchAll(/'space': '(\w+)'/g)].map(([, name]) => name);
    assert.deepEqual([...named].sort(), Object.keys(SHOTS).sort());
    setModelLoader(async () => ({ scene: new THREE.Group().add(new THREE.Mesh(new THREE.BoxBufferGeometry(1, 0.3, 1), new THREE.MeshBasicMaterial())), animations: [] }));
    const lasts = { fleet: 25.3, city: 10.1, swarm: 7, launch: 8.2, platform: 5.8, deck: 16.6, escape: 10.2, kill: 12.7, logo: 22.9 };      // the films' seconds
    // (the crawl writes on a canvas, which there is none of here)
    for (const name of named.filter(shot => shot !== 'crawl')) {
        const { scene: built, camera, draw, fire } = await SHOTS[name]({ shot: {}, pictures: {} });
        // every bolt a craft fires goes out ahead of it
        if (fire) fire.flying.forEach(({ shooter, at, off }) => assert.ok(off < 0.62, `${name}: ${shooter} at ${at} fires ${Math.round(off * 57.3)} degrees off its nose`));
        // (each craft's own length, from its box: 1 long, as made above, and scaled)
        const small = built.children.filter(({ name: kind }) => /^(TIE_|[XAYB]_WING|SHUTTLE)/.test(kind))
            .map(ship => ({ ship, size: ship.children[0].children[0].scale.x }));
        for (let t = 0; t <= 31; t += 0.37) {
            draw(t);
            built.updateMatrixWorld(true);
            const flying = t < lasts[name] ? small.filter(({ ship }) => ship.visible) : [];
            flying.forEach((a, i) => flying.slice(i + 1).forEach(b => assert.ok(a.ship.position.distanceTo(b.ship.position) > (a.size + b.size) * 0.45,
                `${name} at ${t.toFixed(2)}: ${a.ship.name} and ${b.ship.name} are in each other`)));
            camera.updateMatrixWorld(true);
            [camera, ...built.children].forEach(thing => assert.ok(thing.matrixWorld.elements.every(Number.isFinite), `${name} at ${t}: ${thing.name || thing.type}`));
        }
        // the same moment looks the same however it is reached
        draw(2);
        const places = () => [camera, ...built.children].flatMap(({ position, visible }) => (visible ? position.toArray() : ['unseen']));
        const first = places();
        draw(9); draw(2);
        assert.deepEqual(places(), first, name);
    }
});
