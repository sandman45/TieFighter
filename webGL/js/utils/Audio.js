// import * as THREE from '../../node_modules/three/build/three.module.js'
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { here, playEffect } from './originalSounds.js';

const AudioType = {
    BLAST: {
        name: "BLAST",
        type: "SFX",
        url: "../assets/audio/blast.mp3",
        sound: null
    },
    BLAST2: {
        name: "BLAST2",
        type: "SFX",
        url: "../assets/audio/blast-2.mp3",
        sound: null
    },
    BLAST3: {
        name: "BLAST3",
        type: "SFX",
        url: "../assets/audio/blast-3.mp3",
        sound: null
    },
    REBEL_BLAST: {
        name: "R_BLAST",
        type: "SFX",
        url: "../assets/audio/XWing fire.mp3",
        sound: null
    },
    REBEL_BLAST2: {
        name: "R_BLAST2",
        type: "SFX",
        url: "../assets/audio/XWing fire 2.mp3",
        sound: null
    },
    REBEL_BLAST3: {
        name: "R_BLAST3",
        type: "SFX",
        url: "../assets/audio/XWing fire 3.mp3",
        sound: null
    },
    FLYBY: {
        name: "FLYBY",
        type: "SFX",
        url: "../assets/audio/fly-by.mp3",
        sound: null
    },
    FLYBY2: {
        name: "FLYBY2",
        type: "SFX",
        url: "../assets/audio/fly-by-2.mp3",
        sound: null
    },
    FLYBY3: {
        name: "FLYBY3",
        type: "SFX",
        url: "../assets/audio/fly-by-3.mp3",
        sound: null
    },
    // other TIEs going past (the player's own engine is FLYBY): the TIE recordings
    TIE_FLYBY1: {
        name: "TIE_FLYBY1",
        type: "SFX",
        url: "../assets/audio/fly-by-2.mp3",
        sound: null
    },
    TIE_FLYBY2: {
        name: "TIE_FLYBY2",
        type: "SFX",
        url: "../assets/audio/fly-by-3.mp3",
        sound: null
    },
    TIE_FLYBY3: {
        name: "TIE_FLYBY3",
        type: "SFX",
        url: "../assets/audio/fly-by-4.mp3",
        sound: null
    },
    TIE_FLYBY4: {
        name: "TIE_FLYBY4",
        type: "SFX",
        url: "../assets/audio/fly-by-5.mp3",
        sound: null
    },
    TIE_FLYBY5: {
        name: "TIE_FLYBY5",
        type: "SFX",
        url: "../assets/audio/fly-by-6.mp3",
        sound: null
    },
    REBEL_FLYBY: {
        name: "REBEL_FLYBY",
        type: "SFX",
        url: "../assets/audio/XWing flyby 1.mp3",
        sound: null
    },
    REBEL_FLYBY2: {
        name: "REBEL_FLYBY2",
        type: "SFX",
        url: "../assets/audio/XWing flyby 2.mp3",
        sound: null
    },
    REBEL_FLYBY3: {
        name: "REBEL_FLYBY3",
        type: "SFX",
        url: "../assets/audio/XWing flyby 3.mp3",
        sound: null
    },
    REBEL_FLYBY4: {
        name: "REBEL_FLYBY4",
        type: "SFX",
        url: "../assets/audio/XWing flyby 4.mp3",
        sound: null
    },
    REBEL_FLYBY5: {
        name: "REBEL_FLYBY5",
        type: "SFX",
        url: "../assets/audio/XWing flyby 5.mp3",
        sound: null
    },
    REBEL_FLYBY6: {
        name: "REBEL_FLYBY6",
        type: "SFX",
        url: "../assets/audio/XWing flyby 6.mp3",
        sound: null
    },
    MUSIC: {
        name: "MARCH",
        type: "MUSIC",
        url: "../assets/audio/imp-march.mp3",
        sound: null
    },
    MUSIC_FALCON: {
        name: "MARCH",
        type: "MUSIC",
        url: "../assets/audio/falcon-v-ties.mp3",
        sound: null
    },
    MUSIC_MENU: {
        name: "MUSIC_MENU",
        type: "MUSIC",
        url: "../assets/audio/main-menu.mp3",
        sound: null
    },
    MUSIC_SELECT: {
        name: "MUSIC_SELECT",
        type: "MUSIC",
        url: "../assets/audio/register.mp3",
        sound: null
    },
    HIT: {
        name: "HIT",
        type: "SFX",
        url: "../assets/audio/TIE fighter explode.mp3",
        sound: null
    },
    HIT2: {
        name: "HIT2",
        type: "SFX",
        url: "../assets/audio/XWing explode.mp3",
        sound: null
    },
    HIT3: {
        name: "HIT3",
        type: "SFX",
        url: "../assets/audio/XWing explode.mp3",
        sound: null
    },
    EXPLODE_REBEL: {
        name: "EXPLODE_REBEL",
        type: "SFX",
        url: "../assets/audio/XWing explode.mp3",
        sound: null
    },
    EXPLODE_EMPIRE: {
        name: "EXPLODE_EMPIRE",
        type: "SFX",
        url: "../assets/audio/TIE fighter explode.mp3",
        sound: null
    },
};

let listener;
let gameCamera;
let audioLoader;
let sfxVolume = 0.1;
let musicVolume = 0.1;
let audioConfig;
let audioReady = false;

// browsers start every AudioContext suspended until a user gesture unlocks it —
// the menu music plays before the player has clicked anything, so without this
// it gets silently scheduled-but-muted and never catches up on its own. Resuming
// the context doesn't retroactively make an already-scheduled source audible
// either, so any music that started while still suspended needs to be replayed
// once we're actually unlocked, not just left to "catch up".
function unlockAudioContext() {
    const ctx = THREE.AudioContext.getContext();
    if (ctx.state === 'suspended') {
        ctx.resume().then(restartMusicStartedWhileSuspended);
    }
}

function restartMusicStartedWhileSuspended() {
    Object.keys(AudioType).forEach(key => {
        const entry = AudioType[key];
        if (entry.type === "MUSIC" && entry.sound && entry.sound.isPlaying) {
            entry.sound.stop();
            entry.sound.play();
        }
    });
}
window.addEventListener('pointerdown', unlockAudioContext);
window.addEventListener('keydown', unlockAudioContext);

// Live-applies a settings change (e.g. from the settings screen) to whatever
// sounds are already loaded. GameAudio() only bakes volume into a THREE.Audio
// at buffer-load time, so without this a slider drag mid-session would have
// no audible effect until the next scene change re-triggers a load.
export function updateVolumes(config) {
    audioConfig = config;
    Object.keys(AudioType).forEach(key => {
        const entry = AudioType[key];
        if (!entry.sound) return;
        if (entry.type === "MUSIC") {
            entry.sound.setVolume(config.music ? config.musicVolume : 0);
        } else if (entry.type === "SFX") {
            entry.sound.setVolume(config.sfx ? config.sfxVolume : 0);
        }
    });
}

// a short warning beep, made on the spot (the threat warning's: no recording
// needed), at the effects volume
export function warningTone(frequency = 880, seconds = 0.12) {
    if(!audioReady || (audioConfig && !audioConfig.sfx)) return;
    const ctx = THREE.AudioContext.getContext();
    if(!ctx || ctx.state !== 'running') return;
    const volume = Math.min(1, (audioConfig && audioConfig.sfxVolume !== undefined ? audioConfig.sfxVolume : sfxVolume)) * 0.25;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
}

// effect: what the original plays here (originalSounds.js#EFFECTS), played
// instead wherever its sounds are here
export function playSound(type, obj, effect) {
    if(effect && here(effect)) {
        playEffect(effect, obj);
        return;
    }
    if(audioReady) {
        if(AudioType[type].sound && AudioType[type].sound.isPlaying) {
            // MUSIC types have no "2"/"3" round-robin variants (only SFX do) — a
            // looping music track being already-playing just means leave it alone
            if(AudioType[type].type === "MUSIC") return;

            if(AudioType[`${type}2`] && AudioType[`${type}2`].sound.isPlaying){
                if(AudioType[`${type}3`] && AudioType[`${type}3`].sound.isPlaying){
                    // dont play anything
                } else if(AudioType[`${type}3`]) {
                    play(AudioType[`${type}3`], obj);
                }
            } else if(AudioType[`${type}2`]) {
                play(AudioType[`${type}2`], obj);
            }
        } else if(AudioType[type].sound) {
            play(AudioType[type], obj);
        }
    }
}

// A PositionalAudio node only reports the correct spatial position once its
// own matrixWorld reflects where the emitting object actually is — it's never
// added anywhere else, so without this it plays from wherever it was last
// left (effectively the world origin), regardless of where the shooter or
// player's own ship actually is. Copy the emitter's current world position
// onto it directly rather than reparenting it under that object: reparenting
// (obj.add(entry.sound)) previously made the shared sound a permanent child
// of e.g. the player's ship, and LaserCannons snapshots the shooter via
// sourceShipMesh.clone() on every shot — three.js can't clone a PositionalAudio
// (its clone() needs a `listener` the generic Object3D clone doesn't supply),
// so firing crashed as soon as the flyby sound had attached once. Since
// entry.sound is never parented, its local position IS its world position;
// updateMatrixWorld(true) forces the panner to pick that up immediately
// instead of waiting for the next render pass.
//
// play() must run FIRST: PositionalAudio.updateMatrixWorld() no-ops while
// isPlaying is false, so calling it before play() silently never updated the
// panner at all — the position write happened, but the panner never saw it.
//
// Callers with no specific in-world emitter (e.g. the settings screen's
// preview blast, obj passed as null) fall back to the current scene's camera
// — placing the sound essentially at the listener eliminates distance
// falloff, instead of leaving it wherever it was last positioned by real
// gameplay (often nowhere near this scene's camera at all, so it played back
// quiet even at full sfxVolume).
//
// refDistance is how far away a sound is still at full volume; past it, volume
// falls off as refDistance / distance.
function play(entry, obj, refDistance = 1) {
    entry.sound.play();
    if (entry.type === "SFX") {
        entry.sound.setRefDistance(refDistance);
        const positionSource = (obj && typeof obj.getWorldPosition === "function") ? obj : gameCamera;
        if (positionSource) moveSound(entry.sound, positionSource);
    }
}

// puts a playing sound where obj is now
export function moveSound(sound, obj) {
    obj.getWorldPosition(sound.position);
    sound.updateMatrixWorld(true);
}

const REBEL_FLYBYS = ["REBEL_FLYBY", "REBEL_FLYBY2", "REBEL_FLYBY3", "REBEL_FLYBY4", "REBEL_FLYBY5", "REBEL_FLYBY6"];
const TIE_FLYBYS = ["TIE_FLYBY1", "TIE_FLYBY2", "TIE_FLYBY3", "TIE_FLYBY4", "TIE_FLYBY5"];
// craft that scream as TIEs do, whoever flies them; the rest sound as X-wings
export const TIE_CRAFT = ['TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'TIE_ADVANCED', 'TIE_DEFENDER'];
// the original's own for each craft; any other sounds as an X-wing, as there
const FLYBY_EFFECTS = { Y_WING: 'FLYBY_Y_WING', A_WING: 'FLYBY_A_WING', SHUTTLE: 'FLYBY_SHUTTLE', CIVILIAN_SHUTTLE: 'FLYBY_SHUTTLE' };
const FLYBY_REF_DISTANCE = 20;   // the camera sits about this far behind the player's ship

// A fighter going past: one of its kind's recordings at random (a TIE's, or the
// X-wing's for rebel craft). Returns the sound, for moveSound to keep with the
// ship, or null if none is free.
export function playFlyby(ship) {
    const effect = TIE_CRAFT.includes(ship.name) ? 'FLYBY_TIE' : FLYBY_EFFECTS[ship.name] || 'FLYBY_X_WING';
    if (here(effect)) return playEffect(effect, ship);
    if (!audioReady) return null;
    const recordings = TIE_CRAFT.includes(ship.name) ? TIE_FLYBYS : REBEL_FLYBYS;
    const free = recordings.map(type => AudioType[type]).filter(({ sound }) => sound && !sound.isPlaying);
    if (free.length === 0) return null;
    const entry = free[Math.floor(Math.random() * free.length)];
    play(entry, ship, FLYBY_REF_DISTANCE);
    return entry.sound;
}

export function stopPlaying() {
    Object.keys(AudioType).forEach(audio => {
        if(AudioType[audio].sound && AudioType[audio].type === "MUSIC" && AudioType[audio].sound.isPlaying) {
            AudioType[audio].sound.stop();
        }
    });
}

export default (camera, config, callback) => {
    audioConfig = config;

        listener = new THREE.AudioListener();
        gameCamera = camera;
        gameCamera.add(listener);

        // AudioLoader's underlying FileLoader reports itemEnd (and so LoadingManager's
        // onLoad) as soon as the raw bytes are fetched — but decodeAudioData(), which
        // is what actually resolves *our* per-item callback below and sets `.sound`,
        // finishes later, asynchronously. Relying on manager.onLoad race-fired
        // `completed()` before `.sound` existed, and playSound("MUSIC"...) silently
        // no-op'd. Track completion ourselves against the real per-item callbacks instead.
        audioLoader = new THREE.AudioLoader();

        let remaining = 0;
        Object.keys(AudioType).forEach(audio => {
            if(!AudioType[audio].sound) remaining++;
        });

        if (remaining === 0) {
            // nothing new to load — defer so the caller's `const audio = GameAudio(...)`
            // assignment finishes before we invoke their callback (which closes over `audio`)
            Promise.resolve().then(completed);
        }

        Object.keys(AudioType).forEach(audio => {
            if(!AudioType[audio].sound) {
                audioLoader.load(AudioType[audio].url, (buffer) => {
                    // Sound objects are always created (and the network fetch above
                    // always happens) regardless of the enabled flag — otherwise a
                    // type that starts disabled would have no `.sound` for
                    // updateVolumes()/playSound() to ever act on later, and toggling
                    // it on in the settings screen would stay silent until the next
                    // scene reload. Muting is just an initial volume of 0 instead.
                    if (AudioType[audio].type === "SFX") {
                        AudioType[audio].sound = new THREE.PositionalAudio(listener);
                        AudioType[audio].sound.setBuffer(buffer);
                        AudioType[audio].sound.setVolume(audioConfig.sfx ? (config.sfxVolume || sfxVolume) : 0);
                    } else if(AudioType[audio].type === "MUSIC") {
                        AudioType[audio].sound = new THREE.Audio(listener);
                        AudioType[audio].sound.setBuffer(buffer);
                        AudioType[audio].sound.setVolume(audioConfig.music ? (config.musicVolume || musicVolume) : 0);
                        AudioType[audio].sound.setLoop(true);
                    }

                    remaining--;
                    if (remaining === 0) completed();
                }, undefined, (err) => {
                    onError(err);
                    remaining--;
                    if (remaining === 0) completed();
                });
            } else {
                // already loaded stop all music for last scene
                stopPlaying();
            }
        });

    function completed() {
        audioReady = true;
        callback(`Completed loading audio! ${AudioType}`);
    }

    function onError(err){
        console.log(`Error: ${err}`);
    }

    return {
        playSound,
        playFlyby,
        moveSound
    }
}
