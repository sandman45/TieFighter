import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import SettingsStore from "../settings/SettingsStore.js";

// The original TIE Fighter's spoken lines that the menus use, taken from the
// player's own copy by tools/sounds-from-original.py. In the repo and on the live site,
// as its sound effects are (its cutscenes' voices are not). Without them nobody speaks.

const FOLDER = './assets/original-voices';

// line: its name in the original (RESOURCE/TIESPCH.LFD)
export const VOICES = {
    REGISTER: 'reg1',           // "Enter your name, pilot."
};

const VOLUME = 0.85, STEP = 0.02;      // as recorded; seconds a reading of its loudness

// how loud a recording is as it goes, 0 to 1, for the speaker's mouth
export function loudness(samples, rate) {
    const size = Math.max(1, Math.round(rate * STEP)), levels = [];
    for (let at = 0; at < samples.length; at += size) {
        let sum = 0;
        const end = Math.min(samples.length, at + size);
        for (let i = at; i < end; i++) sum += samples[i] * samples[i];
        levels.push(Math.sqrt(sum / (end - at)));
    }
    const most = Math.max(...levels, 1e-6);
    return levels.map(level => level / most);
}

// how far open the mouth is, `seconds` into it: 0 before and after
export function mouthAt(levels, seconds) {
    const at = seconds / STEP, i = Math.floor(at);
    // (over three readings: a jaw doesn't follow every one)
    const level = n => ((levels[n - 1] || 0) + (levels[n] || 0) + (levels[n + 1] || 0)) / 3;
    if (!(at >= 0) || i >= levels.length) return 0;
    return Math.min(1, 1.2 * THREE.MathUtils.lerp(level(i), level(i + 1), at - i));
}

// fetches a line: { ready(), say() }, or null without it. say() gives
// { done, mouth } as it is spoken, each of them to be asked
export async function voice(line) {
    const found = await fetch(`${FOLDER}/${VOICES[line]}.wav`).catch(() => null);
    if (!found || !found.ok) return null;
    const context = THREE.AudioContext.getContext();
    const buffer = await context.decodeAudioData(await found.arrayBuffer()).catch(() => null);
    if (!buffer) return null;
    const levels = loudness(buffer.getChannelData(0), buffer.sampleRate);
    return {
        // (a browser lets a page make no sound until it has been clicked on or typed at)
        ready: () => context.state === 'running',
        say() {
            const { sfxEnabled, sfxVolumePct } = SettingsStore.getSettings(), source = context.createBufferSource(), gain = context.createGain();
            gain.gain.value = sfxEnabled ? VOLUME * sfxVolumePct / 100 : 0;
            source.buffer = buffer;
            source.connect(gain);
            gain.connect(context.destination);
            const from = context.currentTime;
            source.start();
            const since = () => context.currentTime - from;
            return { done: () => since() >= buffer.duration, mouth: () => mouthAt(levels, since()), stop: () => source.stop() };
        },
    };
}
