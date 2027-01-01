import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { EFFECTS, boltEffect, here, loadOriginalSounds, playEffect, stopEffect, sustain, warheadEffect } from '../webGL/js/utils/originalSounds.js';
import { playFlyby, playSound } from '../webGL/js/utils/Audio.js';
import { pressed } from '../webGL/js/utils/menuSounds.js';
import { WARHEADS } from '../webGL/js/data/warheadStats.js';
import FlyControls from '../webGL/js/controls/FlyControls.js';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { makeShip } from './support/world.mjs';
import { newElement } from './support/page.mjs';

// a page with the original's sounds, or without, that writes down what is played
const started = [];
const node = extra => ({ connect() {}, gain: {}, ...extra });
const context = {
    state: 'running', destination: {},
    createGain: () => node(), createPanner: () => node({ setPosition() {} }),
    decodeAudioData: async name => name,
    createBufferSource: () => {
        const source = node({ start() { started.push(source); }, stop() { source.onended(); } });
        return source;
    },
};
THREE.AudioContext.setContext(context);
const names = [...new Set(Object.values(EFFECTS).flatMap(({ sounds }) => sounds))];
const page = found => {
    globalThis.fetch = async url => (found
        ? { ok: true, json: async () => names, arrayBuffer: async () => url.match(/([^/]+)\.wav$/)[1] }
        : { ok: false });
};
const heard = act => {
    started.splice(0).forEach(source => source.onended());
    act();
    return started.map(source => source.buffer);
};

test('without the original\'s sounds nothing of it is played, and nothing fails', async () => {
    page(false);
    assert.equal(await loadOriginalSounds(), 0);
    assert.equal(here('KEY'), false);
    assert.deepEqual(heard(() => { playEffect('KEY'); sustain('LOCKED'); stopEffect('LOCKED'); playSound('HIT', null, 'HIT_HULL'); }), []);
});

test('with them, each thing has the original\'s sound', async () => {
    page(true);
    assert.equal(await loadOriginalSounds(), names.length);
    assert.deepEqual(heard(() => playSound('BLAST', null, boltEffect(false))), ['tl-sht-1']);
    assert.deepEqual(heard(() => playSound('BLAST', null, boltEffect(true))), ['reb-ls-2']);
    assert.deepEqual(heard(() => playSound('BLAST', null, boltEffect(false, { heavy: true }))), ['tl-big-b']);
    assert.deepEqual(heard(() => playSound('BLAST', null, boltEffect(false, { ion: true }))), ['w-lasr-3']);
    assert.deepEqual(heard(() => playEffect(warheadEffect('MISSILE'))), ['ion-sp-2']);
    assert.deepEqual(heard(() => playEffect(warheadEffect('TORPEDO'))), ['trpedo-2']);
    for (const type of Object.keys(WARHEADS)) assert.ok(EFFECTS[warheadEffect(type)], type);
    const ship = name => Object.assign(new THREE.Object3D(), { name });
    assert.deepEqual(heard(() => playFlyby(ship('TIE_BOMBER'))), ['ti-lr-1']);
    assert.deepEqual(heard(() => playFlyby(ship('Y_WING'))), ['yw-nf-2']);
});

test('the cockpit keys beep: recharge rates, ion cannons, a new target', () => {
    const scene = new THREE.Scene();
    const ship = makeShip(scene, { name: 'GUN_BOAT', shields: 50, maxShields: 50 });
    const hud = { acquireNewTarget() {} };
    const controls = new FlyControls(ship, new THREE.PerspectiveCamera(), newElement(), { checkCollision: () => false }, {}, { playSound() {} },
        { speed: 1, rollSpeed: 0.01 }, [ship], hud);
    const press = key => heard(() => controls.onKeyDown(key));
    assert.deepEqual(press(120), ['beep-01']);   // F9
    assert.deepEqual(press(121), ['beep-01']);   // F10
    assert.deepEqual(press(88), ['beep-01']);    // X
    assert.deepEqual(heard(() => controls.selectTarget(ship)), ['tgt-02']);
    const tie = makeShip(scene, { name: 'TIE_FIGHTER', shields: 0, maxShields: 0 });
    const plain = new FlyControls(tie, new THREE.PerspectiveCamera(), newElement(), { checkCollision: () => false }, {}, { playSound() {} },
        { speed: 1, rollSpeed: 0.01 }, [tie], hud);
    assert.deepEqual(heard(() => plain.onKeyDown(88)), []);    // no ion cannons to choose
    assert.deepEqual(heard(() => plain.onKeyDown(121)), []);   // no shields to charge
});

test('a tone is held without piling up, and a battle does not drown in one sound', () => {
    assert.equal(heard(() => { for (let i = 0; i < 60; i++) sustain('LOCKED'); }).length, 1);
    assert.equal(heard(() => { sustain('LOCKED'); stopEffect('LOCKED'); sustain('LOCKED'); }).length, 2);
    assert.ok(heard(() => { for (let i = 0; i < 60; i++) playEffect('LASER_REBEL'); }).length < 10);
});

test('menus click for what can be pressed, and nothing else', () => {
    const on = (kind, cursor = 'auto', disabled = false) =>
        pressed({ closest: wanted => (wanted.split(', ').includes(kind) ? { disabled } : null) }, () => ({ cursor }));
    assert.equal(on('button'), true);
    assert.equal(on('button', 'pointer', true), false);
    assert.equal(on('div', 'pointer'), true);
    assert.equal(on('div'), false);
    assert.equal(on('input[type="range"]', 'pointer'), false);
});

test('every sound an effect names is here, and listed', () => {
    const file = name => new URL(`../webGL/assets/original-sounds/${name}`, import.meta.url);
    assert.deepEqual(JSON.parse(readFileSync(file('index.json'), 'utf8')).sort(), [...names].sort());
    for (const name of names) assert.ok(statSync(file(`${name}.wav`)).size > 500, name);
});
