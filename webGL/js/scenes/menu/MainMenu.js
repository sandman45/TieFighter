import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

import { parseConfiguration } from "../../utils/SceneConfigUtils.js";
import sceneConfiguration from "../../../sceneConfig.js";
import GameAudio, { stopPlaying } from "../../utils/Audio.js";
import SkyBox from "../../sceneSubjects/SkyBox.js";
import MenuFlybys from "../../sceneSubjects/MenuFlybys.js";
import SettingsStore from "../../settings/SettingsStore.js";
import { lensFor } from "../../cutscene/lens.js";
import { createConcourse, planet, DOORS, doorBox, doorsFit, fovFor } from "./concourse.js";
import { createRegistry, deskFits, layDesk, LEAVING } from "./registry.js";
import { playEffect } from "../../utils/originalSounds.js";
import { voice } from "../../utils/originalVoices.js";

// The view behind the menus: the concourse (concourse.js), whose doors are the main
// menu's items, and behind the pilot screen the registry (registry.js), whose door leads
// to it; until they have loaded, TIEs flying past. It keeps running while the
// player moves between the main menu, pilot, settings and campaign screens (see main.js).

const SHIPS_PER_CRAFT = 4;

// the session opens on the pilot screen, which has its own music until a pilot
// has been chosen
let pilotChosen = false;
let playMusic = null;

export function startMenuMusic() {
    if (pilotChosen) return;
    pilotChosen = true;
    if (playMusic) playMusic();
}

const GREETING = 0.8;         // seconds at the desk before its keeper speaks
const LENS = { focus: 20, open: 0, haze: 0.003, glow: 0.35 };
// the picture's buffers are big: let go of once another scene is shown (SceneManager),
// with whatever this one was still waiting for
let lens = null, here = null;
const dropLens = () => {
    if (lens) lens.dispose();
    lens = null;
};
export function leaveMenu() {
    dropLens();
    if (here) here.abort();
    here = null;
}

export default (canvas, models) => {
    leaveMenu();
    const { signal } = here = new AbortController();
    const scene = new THREE.Scene();
    SkyBox(scene, parseConfiguration(sceneConfiguration));
    const renderer = buildRender(canvas);
    const camera = buildCamera(canvas);

    const audio = GameAudio(camera, SettingsStore.getAudioConfig(), () => playMusic());
    playMusic = () => {
        stopPlaying();
        audio.playSound(pilotChosen ? "MUSIC_MENU" : "MUSIC_SELECT", camera);
    };

    scene.add(new THREE.AmbientLight(0x8899bb, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.position.set(1, 1.2, -1);
    scene.add(sun);

    const ships = Object.values(models).map(buildShips);
    const space = [{ update: drift }, MenuFlybys({ camera, ships })];
    const spaceOnly = [...ships.flat(), ...scene.children.filter(child => child.isLight)];

    // the rooms, as they load, and which is shown: the registry behind the pilot screen,
    // the concourse behind everything else, space for want of either
    const rooms = { registry: null, concourse: null };
    let shown = null, turn = null, placed = '', loading = true;
    const menu = document.getElementById('menu'), pilots = document.getElementById('pilot-screen');
    const up = element => element.style.visibility === 'visible';
    const sceneSubjects = [{ update: time => {
        change(time);
        if (shown === 'registry') showRegistry(time);
        else if (shown === 'concourse') showConcourse(time);
        else space.forEach(subject => subject.update(time));
    } }];

    // the main menu's items, put over the doors
    const items = [...menu.querySelectorAll('.menu-item')];
    // (`boxes` null: a list again)
    const lay = boxes => {
        menu.classList.toggle('doors', !!boxes);
        items.forEach((item, i) => ['left', 'top', 'width', 'height'].forEach(side => { item.style[side] = boxes ? `${(boxes[i][side] * 100).toFixed(2)}%` : ''; }));
    };
    lay(null);
    layDesk(pilots, null);
    canvas.style.transition = 'opacity 0.45s';
    let pointed = null, through = null;
    items.forEach(item => {
        const name = item.getAttribute('name');
        item.addEventListener('mouseenter', () => { pointed = name; }, { signal });
        item.addEventListener('mouseleave', () => { if (pointed === name) pointed = null; }, { signal });
        item.addEventListener('click', () => { through = name; }, { signal });
    });
    // (a key or a click, and the walk to the concourse is over)
    ['pointerdown', 'keydown'].forEach(kind => window.addEventListener(kind, () => { if (turn && turn.from === 'registry') turn.hurried = true; }, { signal }));

    // the keeper asks for a name, in the original's own words where they are: as the pilot
    // comes to the desk (or as soon as the browser allows a sound), and for a new one
    let line = null, asking = null, asked = 0, speech = null;
    voice('REGISTER').then(found => { line = found; }).catch(() => {});
    pilots.addEventListener('click', event => { if (event.target.closest('#pilotNewBtn')) asking = 0.35; }, { signal });
    function speak(time) {
        if (speech && speech.done()) speech = null;
        if (asking !== null && !turn && line && line.ready() && !document.getElementById('cutscene')) {
            if (speech) asking = null;
            else if (asking <= 0) { speech = line.say(); asking = null; }
            else asking -= Math.min(0.1, time - asked);
        }
        asked = time;
        return speech ? speech.mouth() : null;
    }

    // the one that is wanted now is fetched first
    const builders = { registry: createRegistry, concourse: createConcourse };
    (async () => {
        const names = up(pilots) ? ['registry', 'concourse'] : ['concourse', 'registry'];
        const first = builders[names[0]](scene, camera);
        first.catch(() => {});
        // (the planet's shader takes the computer a second: while the first room is on its way, not while a name is typed)
        const early = new THREE.Group();
        early.add(planet());
        scene.add(early);
        await ready(early);
        scene.remove(early);
        for (const name of names) {
            const made = await (name === names[0] ? first : builders[name](scene, camera)).catch(error => console.warn(`menu: no ${name}`, error));
            if (signal.aborted) return;
            if (!made) continue;
            made.room.visible = false;
            await ready(made.room);
            if (signal.aborted) return;
            rooms[name] = made;
        }
    })().finally(() => { loading = false; });

    // gives a room's pictures and shapes to the graphics card a little at a time, behind
    // the one that is shown: all at once it stops the page for seconds
    async function ready(room) {
        // (a frame for the page after every few milliseconds' work)
        let since = performance.now();
        const breath = async () => {
            if (performance.now() - since < 8) return;
            await new Promise(done => setTimeout(done, 17));
            since = performance.now();
        };
        const pictures = new Set(), parts = new Map(), lamps = [];
        room.traverse(part => {
            if (part.isLight) lamps.push(part);
            if (!part.isMesh && !part.isSprite) return;
            const materials = [].concat(part.material);
            parts.set([part.geometry.uuid, ...materials.map(({ uuid }) => uuid)].join(), part);
            materials.forEach(material => Object.values(material).forEach(value => { if (value && value.isTexture && value.image) pictures.add(value); }));
        });
        for (const picture of pictures) {
            if (signal.aborted) return;
            renderer.initTexture(picture);
            await breath();
        }
        // (drawn with the lights it will have, or its shaders would be made again; each on a
        // layer of its own, and the mirror of a deck last, as it draws all the rest)
        const LAYER = 7, eye = new THREE.PerspectiveCamera(60, 1, 0.1, 9000), small = new THREE.WebGLRenderTarget(4, 4);
        eye.layers.set(LAYER);
        lamps.forEach(lamp => lamp.layers.enable(LAYER));
        const mirror = part => (part.type === 'Reflector' ? 1 : 0);
        for (const part of [...parts.values()].sort((a, b) => mirror(a) - mirror(b))) {
            if (signal.aborted) break;
            const others = scene.children.filter(child => child !== room && child.visible), culled = part.frustumCulled;
            others.forEach(thing => { thing.visible = false; });
            room.visible = true;
            part.frustumCulled = false;
            part.layers.enable(LAYER);
            renderer.setRenderTarget(small);
            renderer.render(scene, eye);
            renderer.setRenderTarget(null);
            part.layers.disable(LAYER);
            part.frustumCulled = culled;
            room.visible = false;
            others.forEach(thing => { thing.visible = true; });
            await breath();
        }
        small.dispose();
    }

    // from one to the next through the dark; out of the registry by its door
    function change(time) {
        const want = up(pilots) && rooms.registry && deskFits(pilots.clientWidth, pilots.clientHeight) ? 'registry' : rooms.concourse ? 'concourse' : null;
        if (!turn && want !== shown) {
            const walked = shown === 'registry' && !up(pilots);
            turn = { from: shown, at: time, long: walked ? LEAVING : 0.5, walked };
            if (walked) playEffect('DOOR_OPEN');
        }
        if (turn) {
            // (out of the registry before the concourse is here: in the passage for a while, not in space)
            if (turn.walked && !turn.hurried && loading && !rooms.concourse) turn.long = Math.min(LEAVING + 6, Math.max(LEAVING, time - turn.at + 0.5));
            if (turn.hurried && time - turn.at < turn.long - 0.45) turn.at = time - turn.long + 0.45;
            if (time - turn.at >= turn.long - 0.45) canvas.style.opacity = 0;
            if (time - turn.at >= turn.long) {
                show(want);
                turn = null;
            }
        }
        menu.classList.toggle('arriving', !!turn && turn.walked);
        pilots.classList.toggle('arriving', !!turn && want === 'registry');
    }

    function show(name) {
        shown = name;
        asking = name === 'registry' ? GREETING : null;
        placed = '';
        canvas.style.opacity = 1;
        Object.keys(rooms).forEach(key => { if (rooms[key]) rooms[key].room.visible = key === name; });
        spaceOnly.forEach(thing => { thing.visible = !name; });
        camera.clearViewOffset();
        [camera.near, camera.far] = { registry: [0.1, 200], concourse: [0.3, 9000] }[name] || [1, 3000];
        if (!name) {
            camera.fov = 60;
            camera.position.set(0, 0, 0);
        }
        if (name !== 'registry') layDesk(pilots, null);
        camera.updateProjectionMatrix();
    }

    function showRegistry(time) {
        const { clientWidth: width, clientHeight: height } = pilots;
        if (!width) return;
        rooms.registry.update(time, { leaving: turn && turn.walked ? time - turn.at : null, pointed: !!pilots.querySelector('#pilotBackBtn:hover, #pilot-gate:hover'), mouth: speak(time), width, height });
        if (placed === `${width}x${height}` || turn) return;
        placed = `${width}x${height}`;
        camera.updateMatrixWorld();
        layDesk(pilots, camera);
    }

    function showConcourse(time) {
        if (up(menu)) through = null;
        rooms.concourse.update(time, { pointed, through });
        // (they stay where the doors are from home, however the view sways or leans)
        const { clientWidth, clientHeight } = menu, shape = `${clientWidth}x${clientHeight}`;
        if (shape === placed || !clientWidth) return;
        placed = shape;
        camera.fov = fovFor(camera.aspect);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        lay(doorsFit(clientWidth, clientHeight) ? items.map(item => doorBox(DOORS.find(door => door.item === item.getAttribute('name')), camera)) : null);
    }

    function buildShips({ gltf, config }) {
        return Array.from({ length: SHIPS_PER_CRAFT }, () => {
            const ship = new THREE.Group();
            const model = gltf.scene.clone();   // shares the one set of geometry and textures
            model.rotation.y = config.rotation.y;
            model.scale.setScalar(config.scale);
            ship.add(model);
            scene.add(ship);
            return ship;
        });
    }

    // toward the bright side of the sky, swaying a little so the stars are never still
    function drift(time) {
        camera.rotation.set(Math.sin(time * 0.05) * 0.05, Math.PI + Math.sin(time * 0.035) * 0.2, 0);
    }

    function buildRender({ width, height }) {
        const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
        renderer.setPixelRatio(window.devicePixelRatio || 1);
        renderer.setSize(width, height);
        renderer.outputEncoding = THREE.sRGBEncoding;   // as bright as the missions
        return renderer;
    }

    // what SceneManager draws with: through the lens, where the computer can
    function buildPicture() {
        const fit = () => {
            dropLens();
            const ratio = renderer.getPixelRatio();
            lens = lensFor(renderer, canvas.width, canvas.height, ratio > 1.2 ? 2 : 1);
        };
        fit();
        return {
            render: () => (lens ? lens.render(scene, camera, LENS) : renderer.render(scene, camera)),
            setSize: (width, height) => { renderer.setSize(width, height); fit(); },
        };
    }

    function buildCamera({ width, height }) {
        const camera = new THREE.PerspectiveCamera(60, width / height, 1, 3000);
        camera.layers.enable(1); // see SkyBox.js — skybox lives on layer 1
        return camera;
    }

    return {
        scene,
        camera,
        renderer: buildPicture(),
        sceneSubjects,
    };
}
