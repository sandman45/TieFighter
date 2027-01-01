import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import SettingsStore from "../settings/SettingsStore.js";

// The original TIE Fighter's own sound effects (LucasArts'), taken from a copy
// of it by tools/sounds-from-original.py. One that is missing makes no sound
// here, and Audio.js#playSound plays the game's own instead.
//
// Which sound is for what was read from the original's code (Z_TIE__.EXE):
// the projectiles' by type at 0x25108, every cockpit key's in its key handler
// 0x5CDA0, a new target's 0x60790, the lock tones' 0x2554C, the missile
// warning's 0x2E768, hits' and explosions' 0x148F0 and 0x1433C, hyperspace's
// 0x112EC, flybys' 0x25950, the menus' by number through 0x65837.

const FOLDER = './assets/original-sounds';

// effect: its sounds (one of them at random), how loud (1: as recorded), and
// how far off it is still at full volume (the camera is 20 behind the player)
export const EFFECTS = {
    // the menus
    BUTTON: { sounds: ['button-1'], volume: 0.6 },
    DOOR_OPEN: { sounds: ['door-1', 'door-1a', 'door-1b', 'door-1c'], volume: 0.35 },
    DOOR_CLOSE: { sounds: ['dr-cls-1'], volume: 0.25 },
    // the cockpit
    KEY: { sounds: ['beep-01'] },
    TARGET: { sounds: ['tgt-02'], volume: 1.5 },
    LOCKING: { sounds: ['tgt-lp-7'], volume: 1.5 },
    LOCKED: { sounds: ['tgt-lp-2'], volume: 1.5 },
    MISSILE_WARNING: { sounds: ['danger-2'] },
    // weapons
    LASER_REBEL: { sounds: ['reb-ls-2'], volume: 0.4, near: 40 },
    LASER_IMPERIAL: { sounds: ['tl-sht-1'], volume: 0.5, near: 40 },
    TURBOLASER_REBEL: { sounds: ['reb-ls-4'], volume: 0.6, near: 60 },
    TURBOLASER_IMPERIAL: { sounds: ['tl-big-b'], volume: 0.5, near: 60 },
    ION: { sounds: ['w-lasr-3'], volume: 0.5, near: 40 },
    TORPEDO: { sounds: ['trpedo-2'], volume: 0.7, near: 40 },
    MISSILE: { sounds: ['ion-sp-2'], volume: 0.7, near: 40 },   // (its name there, but the missile's)
    ROCKET: { sounds: ['bomb-2b'], volume: 0.7, near: 40 },
    // hits and explosions
    HIT_SHIELDS: { sounds: ['ht-shd-4'], volume: 0.8 },
    HIT_HULL: { sounds: ['hit-80', 'hit-4'], volume: 0.8 },
    HIT_OTHER: { sounds: ['ex-sm-1', 'ex-sm-2', 'ex-med-4', 'ex-med-6'], volume: 0.5, near: 50 },
    EXPLODE: { sounds: ['ex-big-2'], near: 90 },
    // ships jumping and going past
    JUMP_OUT: { sounds: ['hyp-in-7'], volume: 0.8, near: 80 },
    JUMP_IN: { sounds: ['hyp-ot-4'], volume: 0.8, near: 80 },
    FLYBY_TIE: { sounds: ['ti-lr-1'], near: 20 },
    FLYBY_X_WING: { sounds: ['xw-nf-5'], near: 20 },
    FLYBY_Y_WING: { sounds: ['yw-nf-2'], near: 20 },
    FLYBY_A_WING: { sounds: ['aw-nf-3'], near: 20 },
    FLYBY_SHUTTLE: { sounds: ['sh-nf-3'], near: 20 },
};

const MOST_AT_ONCE = 5;     // of one effect: a battle's lasers would drown the rest

// what a projectile sounds like: { ion, heavy } for a bolt
export const boltEffect = (rebel, { ion = false, heavy = false } = {}) =>
    (ion ? 'ION' : `${heavy ? 'TURBOLASER' : 'LASER'}_${rebel ? 'REBEL' : 'IMPERIAL'}`);
export const warheadEffect = type =>
    (type === 'HEAVY_ROCKET' ? 'ROCKET' : String(type).includes('TORPEDO') ? 'TORPEDO' : 'MISSILE');

const buffers = {};           // name -> its sound
const playing = new Map();    // effect -> what is sounding now

// fetches them, if they are here: resolves to how many there are
export async function loadOriginalSounds() {
    const list = await fetch(`${FOLDER}/index.json`).then(found => (found.ok ? found.json() : [])).catch(() => []);
    const context = list.length ? THREE.AudioContext.getContext() : null;
    await Promise.all(list.map(async name => {
        try {
            const file = await fetch(`${FOLDER}/${name}.wav`);
            buffers[name] = await context.decodeAudioData(await file.arrayBuffer());
        } catch (err) {
            console.warn(`original sound not loaded: ${name}`);
        }
    }));
    return Object.keys(buffers).length;
}

// Plays an effect, from where obj is if given (else close by). Returns the
// sound ({ isPlaying, position, updateMatrixWorld, stop }, as Audio.js#moveSound
// wants it), or null when it isn't here, or there are enough of it already.
// `here` says which: has the original a sound for this that we can play?
export const here = effect => !!EFFECTS[effect] && EFFECTS[effect].sounds.some(name => buffers[name]);

export function playEffect(effect, obj = null) {
    if (!here(effect)) return null;
    const { sfx, sfxVolume } = SettingsStore.getAudioConfig();
    const context = THREE.AudioContext.getContext();
    if (!sfx || !(sfxVolume > 0) || context.state !== 'running') return null;
    const now = playing.get(effect) || new Set();
    playing.set(effect, now);
    if (now.size >= MOST_AT_ONCE) return null;

    const { sounds, volume = 1, near = 20 } = EFFECTS[effect];
    const choice = sounds.filter(name => buffers[name]);
    const source = context.createBufferSource();
    source.buffer = buffers[choice[Math.floor(Math.random() * choice.length)]];
    const gain = context.createGain();
    gain.gain.value = volume * sfxVolume;
    source.connect(gain);
    const sound = {
        isPlaying: true,
        position: new THREE.Vector3(),
        updateMatrixWorld() {},
        stop() { source.stop(); },
    };
    if (obj && typeof obj.getWorldPosition === 'function') {
        const panner = context.createPanner();
        panner.panningModel = 'HRTF';
        panner.refDistance = near;
        sound.updateMatrixWorld = () => panner.setPosition(sound.position.x, sound.position.y, sound.position.z);
        obj.getWorldPosition(sound.position);
        sound.updateMatrixWorld();
        gain.connect(panner);
        panner.connect(context.destination);
    } else {
        gain.connect(context.destination);
    }
    now.add(sound);
    source.onended = () => { sound.isPlaying = false; now.delete(sound); };
    source.start();
    return sound;
}

// a tone that goes on for as long as this is called every step, as the
// original's lock tones do: started again whenever it has run out, so a pause
// or the end of the mission ends it by itself
export function sustain(effect) {
    const now = playing.get(effect);
    if (!now || now.size === 0) playEffect(effect);
}

export function stopEffect(effect) {
    (playing.get(effect) || []).forEach(sound => sound.stop());
}
