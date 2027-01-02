// The original's spoken lines in the menus: there or not, and the speaker's mouth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VOICES, loudness, mouthAt, voice } from '../webGL/js/utils/originalVoices.js';
import SettingsStore from '../webGL/js/settings/SettingsStore.js';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

const RATE = 10000;
// half a second of sound, then half of silence
const samples = Float32Array.from({ length: RATE }, (_, i) => (i < RATE / 2 ? Math.sin(i) * 0.5 : 0));

test('the mouth opens with the sound and is shut in a silence, before and after', () => {
    const levels = loudness(samples, RATE);
    assert.equal(levels.length, 50);
    assert.ok(mouthAt(levels, 0.25) > 0.9);
    [-1, 0.8, 1.5, NaN].forEach(seconds => assert.equal(mouthAt(levels, seconds), 0, `${seconds} s`));
    for (let t = 0; t < 1; t += 0.005) assert.ok(Math.abs(mouthAt(levels, t + 0.005) - mouthAt(levels, t)) < 0.2, `a jump at ${t}`);
});

test('a line is spoken at the effects volume, and nobody speaks without it', async () => {
    const played = [], gains = [], context = {
        state: 'suspended', currentTime: 5, destination: {},
        decodeAudioData: async () => ({ duration: 1, sampleRate: RATE, getChannelData: () => samples }),
        createGain: () => { const gain = { gain: {}, connect() {} }; gains.push(gain); return gain; },
        createBufferSource: () => ({ connect() {}, start() { played.push(this.buffer); }, stop() {} }),
    };
    THREE.AudioContext.setContext(context);
    globalThis.fetch = async () => ({ ok: false });
    assert.equal(await voice('REGISTER'), null);

    let asked;
    globalThis.fetch = async url => { asked = url; return { ok: true, arrayBuffer: async () => null }; };
    const line = await voice('REGISTER');
    assert.equal(asked, `./assets/original-voices/${VOICES.REGISTER}.wav`);
    assert.ok(!line.ready(), 'not before the page may make a sound');
    context.state = 'running';
    assert.ok(line.ready());
    SettingsStore.setSfxEnabled(true);
    const speech = line.say();
    assert.equal(played.length, 1);
    assert.ok(gains[0].gain.value > 0);
    context.currentTime = 5.25;
    assert.ok(speech.mouth() > 0.9 && !speech.done());
    context.currentTime = 6;
    assert.ok(speech.mouth() === 0 && speech.done());
    SettingsStore.setSfxEnabled(false);
    line.say();
    assert.equal(gains[1].gain.value, 0);
});

test('every line is here, as a .wav', () => {
    Object.values(VOICES).forEach(name => assert.equal(readFileSync(new URL(`../webGL/assets/original-voices/${name}.wav`, import.meta.url)).toString('latin1', 0, 4), 'RIFF', name));
});
