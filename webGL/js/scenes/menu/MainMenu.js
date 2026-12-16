import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

import { parseConfiguration } from "../../utils/SceneConfigUtils.js";
import sceneConfiguration from "../../../sceneConfig.js";
import GameAudio, { stopPlaying } from "../../utils/Audio.js";
import SkyBox from "../../sceneSubjects/SkyBox.js";
import MenuFlybys from "../../sceneSubjects/MenuFlybys.js";
import SettingsStore from "../../settings/SettingsStore.js";

// The view behind the menus: TIEs flying past. It keeps running while the player
// moves between the main menu, pilot, settings and campaign screens (see main.js).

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

export default (canvas, models) => {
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
    const sceneSubjects = [
        { update: drift },
        MenuFlybys({ camera, ships }),
    ];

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

    function buildCamera({ width, height }) {
        const camera = new THREE.PerspectiveCamera(60, width / height, 1, 3000);
        camera.layers.enable(1); // see SkyBox.js — skybox lives on layer 1
        return camera;
    }

    return {
        scene,
        camera,
        renderer,
        sceneSubjects,
    };
}
