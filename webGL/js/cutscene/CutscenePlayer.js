import SettingsStore from "../settings/SettingsStore.js";
import { updateVolumes } from "../utils/Audio.js";
import PilotStore from "../pilot/PilotStore.js";
import { pictureAt, textAt, lengthOf, shotAt } from "./cutsceneFrames.js";
import { OWN, forPilot } from "./ownScenes.js";

// Plays a cutscene (webGL/cutscenes/<key>, or one of our own, ownScenes.js: see
// cutscenes.js) over the whole page. playCutscene resolves once it has ended or been skipped: true, or
// false if there is no such cutscene here.
//
// Its painted shots are drawn on one canvas, its 3D ones (spaceShots.js, with
// a renderer made for the scene and let go after it) on another beneath.

const FADE_IN = 0.6, FADE_OUT = 1;
const MUSIC_OUT = 2.5;    // one of our own ends before its music does
const SKIP_KEYS = ['Escape', ' ', 'Enter'];
const DRIFT = 0.12;       // seconds the picture may be off the voices before it is put right
const SIZE = [1440, 1080], WIDE = [1920, 804];       // (`wide` ones of our own: as a cinema's)
let playing = false;

async function find(folder, key) {
    if (OWN[key]) {
        const pilot = PilotStore.getActivePilot();
        return forPilot(OWN[key], { ...pilot, distinguished: PilotStore.getServiceRecord().distinguished });
    }
    const found = await fetch(`${folder}/scene.json`).catch(() => null);
    if (!found || !found.ok) return null;
    const scene = await found.json().catch(() => null);
    return scene && scene.shots ? scene : null;
}

const picture = url => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`cutscene picture missing: ${url}`));
    image.src = url;
});

function track(url, on, percent) {
    const sound = new Audio(url);
    sound.preload = 'auto';
    sound.volume = on ? Math.min(1, percent / 100) : 0;
    return sound;
}

export async function playCutscene(key) {
    if (playing) return false;
    playing = true;
    try {
        const folder = `./cutscenes/${key}`;
        const scene = await find(folder, key);
        return scene ? await show(folder, scene) : false;
    } finally {
        playing = false;
    }
}

async function show(folder, scene) {
    const [width, height] = scene.wide ? WIDE : SIZE;
    const screen = document.createElement('div');
    screen.id = 'cutscene';
    screen.innerHTML = `
        <div class="cutscene-picture" style="--shape: ${width / height}">
            <canvas class="cutscene-space" width="${width}" height="${height}"></canvas>
            <canvas class="cutscene-paint" width="${width}" height="${height}"></canvas>
        </div>
        <div class="cutscene-text"></div>
        <div class="cutscene-wait"><div class="cutscene-loading">LOADING</div><div class="cutscene-bar"><div></div></div>
            <button class="cutscene-begin">PLAY ►</button></div>
        <button class="cutscene-skip">SKIP ►</button>`;
    document.body.appendChild(screen);
    const part = name => screen.querySelector(`.cutscene-${name}`);

    // skipping works from the first moment, loading or playing
    let skipped = false, onSkip = () => {}, onBegin = null;
    const skip = () => { skipped = true; onSkip(); };
    // before the game's own keys (Esc pauses, and so on)
    const onKey = event => {
        event.stopImmediatePropagation();
        if (!SKIP_KEYS.includes(event.key)) return;
        event.preventDefault();
        if (event.repeat) return;
        if (onBegin && event.key !== 'Escape') onBegin();
        else skip();
    };
    window.addEventListener('keydown', onKey, true);
    part('skip').addEventListener('click', skip);

    const settings = SettingsStore.getSettings();
    // (one of our own names its music, and has no voices: its sounds are played one by one)
    const voices = scene.sounds ? null : track(`${folder}/voices.mp3`, settings.sfxEnabled, settings.sfxVolumePct * 1.6);
    const music = scene.music ? track(scene.sounds ? scene.music : `${folder}/music.mp3`, settings.musicEnabled, settings.musicVolumePct * 0.7) : null;
    const sounds = [voices, music].filter(Boolean);
    const cues = (scene.sounds || []).map(({ at, file, volume }) => ({ at, sound: track(file, settings.sfxEnabled, settings.sfxVolumePct * volume) }));
    // the game's own sounds wait
    updateVolumes({ ...SettingsStore.getAudioConfig(), music: false, sfx: false });

    let space = null;
    try {
        const loading = load(folder, scene, part('space'), share => { part('bar').firstChild.style.width = `${share * 100}%`; }, () => skipped);
        const cancelled = new Promise(resolve => { onSkip = resolve; });
        // whatever is still loading when it is skipped is let go once it is in
        const loaded = await Promise.race([loading, cancelled]);
        if (skipped) {
            loading.then(late => late && late.space && late.space.dispose()).catch(() => {});
            return true;
        }
        if (!loaded) return false;
        space = loaded.space;
        // a page nobody has clicked on yet may make no sound: ask for that click
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
            screen.classList.add('ready');
            part('begin').focus();
            await Promise.race([cancelled, new Promise(resolve => {
                onBegin = resolve;
                part('begin').addEventListener('click', resolve);
            })]);
            onBegin = null;
            if (skipped) return true;
        }
        part('wait').remove();
        await run(scene, loaded, { sounds, clock: voices || music, music: scene.sounds ? music : null, cues, paint: part('paint'), under: part('space'), text: part('text'), stopWith: stop => { onSkip = stop; } });
        return true;
    } catch (error) {
        console.warn('cutscene:', error);
        return false;
    } finally {
        window.removeEventListener('keydown', onKey, true);
        [...sounds, ...cues.map(({ sound }) => sound)].forEach(sound => sound.pause());
        updateVolumes(SettingsStore.getAudioConfig());
        screen.remove();
        if (space) space.dispose();
    }
}

// the pictures and, if it has any, the 3D shots
async function load(folder, scene, canvas, progress, stopped) {
    const shots = scene.shots.filter(shot => shot.space);
    const all = scene.images.length / 40 + shots.length;       // a 3D shot is worth forty pictures of waiting
    let done = 0;
    const step = by => { done += by; progress(done / all); };
    const pictures = await Promise.all(scene.images.map(({ file }) => picture(`${folder}/${file}`).then(image => { step(1 / 40); return image; })));
    if (!shots.length || stopped()) return { pictures, space: null };
    const { createSpace } = await import('./spaceShots.js');
    const space = await createSpace(canvas, { shots, stopped, wide: scene.wide, pictures: index => ({ ...scene.images[index], image: pictures[index] }), onShot: () => step(1) });
    return { pictures, space };
}

function run(scene, { pictures, space }, { sounds, clock, music, cues, paint, under, text, stopWith }) {
    const ctx = paint.getContext('2d');
    const { width: WIDTH, height: HEIGHT } = paint;
    const scaleX = WIDTH / scene.width, scaleY = HEIGHT / scene.height;
    ctx.imageSmoothingQuality = 'high';
    sounds.forEach(sound => sound.play().catch(() => {}));      // a browser may refuse: then in silence
    return new Promise((resolve, reject) => {
        const length = lengthOf(scene);
        let time = 0, last = null, request = null, next = 0;
        const loud = music ? music.volume : 0;
        const end = () => { cancelAnimationFrame(request); resolve(); };
        stopWith(end);

        const draw = now => {
            if (last !== null) time += Math.min((now - last) / 1000, 0.25);
            last = now;
            // (a sound that failed to load can say it is playing, at 0 for ever)
            if (clock && !clock.error && !clock.paused && !clock.ended && Math.abs(clock.currentTime - time) > DRIFT) time = clock.currentTime;
            if (time >= length) return end();
            // what sounds by now (not what a stall has left far behind)
            while (next < cues.length && cues[next].at <= time) {
                const { at, sound } = cues[next++];
                if (time - at < 0.5) sound.play().catch(() => {});
            }
            if (music) music.volume = loud * Math.min(1, Math.max(0, (length - time) / MUSIC_OUT));
            const { shot, seconds } = shotAt(scene, time);
            const inSpace = !!(space && shot.space);
            under.style.visibility = inSpace ? 'visible' : 'hidden';
            ctx.globalAlpha = 1;
            ctx.clearRect(0, 0, WIDTH, HEIGHT);
            ctx.fillStyle = '#000';
            if (inSpace) space.draw(shot.name, seconds);
            else ctx.fillRect(0, 0, WIDTH, HEIGHT);
            pictureAt(scene, time).forEach(({ image, x, y, w, h, clip }) => {
                if (clip) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(clip[0] * scaleX, clip[1] * scaleY, (clip[2] - clip[0]) * scaleX, (clip[3] - clip[1]) * scaleY);
                    ctx.clip();
                }
                ctx.drawImage(pictures[image], x * scaleX, y * scaleY, w * scaleX, h * scaleY);
                if (clip) ctx.restore();
            });
            ctx.globalAlpha = Math.max(0, 1 - time / FADE_IN, 1 - (length - time) / FADE_OUT);
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            const line = textAt(scene, time);
            if (text.textContent !== line) text.textContent = line;
            request = requestAnimationFrame(at => { try { draw(at); } catch (error) { reject(error); } });
        };
        draw(performance.now());
    });
}
