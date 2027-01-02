import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

import Manager from './utils/Manager.js';
import sceneConfiguration from '../sceneConfig.js';
import { parseConfiguration } from './utils/SceneConfigUtils.js';
import MainMenu, { leaveMenu } from "./scenes/menu/MainMenu.js";
import MissionOne from "./scenes/campaign/MissionOne.js";
import MultiPlayer from "./scenes/multiplayer/MultiPlayer.js";
import ShipSelect from "./scenes/multiplayer/ShipSelect.js";
import campaign from "./campaignMenu/campaign.js";
import { TargetingReticle } from './HUD/targetingReticle.js';
import { AimReticle } from './HUD/aimReticle.js';
import { createStepper, createSmoothing } from './utils/fixedStep.js';
import { stepSeconds } from './data/handling.js';
import eventBus from './eventBus/EventBus.js';
import eventBusEvents from './eventBus/events.js';
import { watchConfig } from './watch/watchMission.js';
import { watchClock } from './watch/watchClock.js';

// options.showMenu: false keeps the main menu's buttons hidden once the menu's
// scene has loaded (back from a debrief to the campaign screen)
// options.watch: a mission run with nobody at the controls, seen from above
// (the mission builder's WATCH: watch/WatchView.js)
export default (views, screen, { showMenu = true, watch = false } = {}) => {
    const sceneConstants = parseConfiguration(sceneConfiguration);
    const clock = new THREE.Clock();

    let mp;
    let ss;
    let scene;
    let sceneSubjects = [];
    let controls = null;
    let weaponsCollision = null;
    let myWeaponsCollision = null;
    let renderer = null;
    let camera = null;
    let sceneReady = false;
    let reticle = null;
    let aimReticle = null;
    let lastElapsedTime = null;
    const stepper = createStepper();
    const smoothing = createSmoothing();
    let gameTime = 0;
    let overlayCanvas = null;
    // green wireframe scan look for the target computer (views[1]) — matches the
    // HUD's green CRT aesthetic without touching the main view's real materials
    const targetComputerMaterial = new THREE.MeshBasicMaterial({ color: 0x33ff66, wireframe: true });

    let screenDimensions = {
        width: views[0].canvas.width,
        height: views[0].canvas.height
    };

    overlayCanvas = document.getElementById('reticle-overlay');
    overlayCanvas.width  = window.innerWidth;
    overlayCanvas.height = window.innerHeight;

    eventBus.subscribe(eventBusEvents.TARGET_CHANGED, ({ mesh }) => {
        if (reticle) {
            mesh ? reticle.setTarget(mesh) : reticle.clearTarget();
        }
    });
    // warhead lock: brackets turn yellow while locking, red once locked
    eventBus.subscribe(eventBusEvents.WARHEAD_LOCK, ({ state }) => {
        if (reticle) reticle.setLockState(state);
    });


    const mission = screen.search("mission");
    /**
     * LOADING SCREEN MENU
     * */
    if(sceneSubjects.length > 0){
        sceneSubjects = [];
        // the last mission's controls let go of the canvas and keys
        if(controls && controls.dispose) controls.dispose();
        controls = null;
        weaponsCollision = null;
        myWeaponsCollision = null;
        renderer = null;
        camera = null;
    }
    if(screen !== "menu") leaveMenu();
    if(screen === "menu") {
        showLoading();
        Manager(sceneConstants.menu, (message, models) => {
            const menu = MainMenu(views[0].canvas, models);
            sceneSubjects = sceneSubjects.concat(menu.sceneSubjects);
            controls = menu.controls;
            scene = menu.scene;
            views[0].renderer = menu.renderer;
            views[0].camera = menu.camera;
            // the last mission's target computer has nothing to show here
            views[1].camera = null;
            views[1].renderer = null;

            sceneReady = true;
            menu.getWeaponsCollision = () => {
                return null;
            };
            // show btn container
            if (showMenu) document.getElementById("menu").style.visibility = "visible";
        });
    }
    /**
     * SHIPSELECT STUFF
     */
    else if(screen === "shipselect") {
        showLoading();
        Manager(sceneConstants.shipSelect, (message, models) => {
            ss = ShipSelect(views[0].canvas, models);
            sceneSubjects = sceneSubjects.concat(ss.sceneSubjects);
            weaponsCollision = ss.weaponsCollision;
            scene = ss.scene;
            views[0].renderer = ss.renderer;
            views[0].camera = ss.camera;
            sceneReady = true;
            controls = {
              onKeyDown: ss.onKeyDown,
              onKeyUp: ss.onKeyUp
            };
        });
    }
    /**
     * MULTIPLAYER STUFF
     */
    else if(screen === "multiplayer") {
        mp = MultiPlayer(views[0].canvas, views[1].canvas, sceneSubjects);
        weaponsCollision = mp.weaponsCollision;
        // mapConfigurationToGUI(sceneConstants, sceneConfiguration, controls, datGui, sceneConfiguration);
        scene = mp.scene;
        views[0].renderer = mp.renderer;
        views[0].camera = mp.camera;
        views[1].camera = mp.targetCamera;
        views[1].renderer = mp.targetRenderer;
        weaponsCollision = mp.getWeaponsCollision();
        sceneReady = true;
    }
    /**
     * Mission ONE!
     */
    else if(mission > -1) {
        // TODO: dynamically create from object/json based on mission selection
        // show loading screen while assets load
        showLoading();
        const campaignConfig = watch ? watchConfig(campaign[screen]) : campaign[screen];
        watchClock.scale = 1;
        Manager(campaignConfig, (message, models) => {
            const missionOne = MissionOne(views[0].canvas, views[1].canvas, models, campaignConfig, { watch });
            sceneSubjects = missionOne.sceneSubjects;
            controls = missionOne.controls;
            weaponsCollision = missionOne.weaponsCollision;

            // mapConfigurationToGUI(sceneConstants, sceneConfiguration, controls, datGui, sceneConfiguration);
            scene = missionOne.scene;
            views[0].renderer = missionOne.renderer;
            views[0].camera = missionOne.camera;
            // (watching: no target computer to draw)
            views[1].camera = watch ? null : missionOne.targetCamera;
            views[1].renderer = missionOne.targetRenderer;
            sceneReady = true;
        });
    }

    // helper at the top of SceneManager, before the if/else chain
    function showLoading() {
        console.log("Loading starting SHOW Loading bar");
        const loadingElem = document.getElementById('loading');
        loadingElem.style.display = 'flex';
        loadingElem.style.visibility = "visible";
        // force reflow so the transition fires correctly
        void loadingElem.offsetWidth;
        loadingElem.style.opacity = '1';
        // reset bar
        const bar = document.getElementById('progressbar');
        if(bar) bar.style.width = '0%';
        const loadingText = document.querySelector('#loading > div > div:first-child');
        if(loadingText) loadingText.textContent = '...loading...';
    }

    // laser aim point: only for flight controls, which carry the player's ship
    // and laser system
    const aims = () => aimReticle && controls && controls.object && controls.laser;

    // everything that moves, at the top of the scene
    const movers = () => scene.children.concat(views[0].camera || []);

    function runSubjects(time) {
        if (sceneSubjects.length === 0) return;
        if (mp) {
            myWeaponsCollision = mp.getWeaponsCollision();
            sceneSubjects = mp.getSceneSubjects();
        }
        if (weaponsCollision) {
            weaponsCollision.checkCollision(sceneSubjects);
        } else if (myWeaponsCollision) {
            myWeaponsCollision.checkCollision(sceneSubjects);
        }
        for (let i = 0; i < sceneSubjects.length; i++) {
            sceneSubjects[i].update(time);
        }
    }

    // Missions and multiplayer run at the game's own rate, not the monitor's
    // (see data/handling.js): as many whole steps as this frame's time calls for
    function runSteps(frameSeconds) {
        const seconds = stepSeconds();
        // (watching, the battle may run faster, or be held: watchClock)
        const scale = watch ? watchClock.scale : 1;
        for (let due = stepper.steps(Math.min(0.1, frameSeconds) * scale, seconds, Math.ceil(10 * Math.max(1, scale))); due > 0; due--) {
            scene.updateMatrixWorld();   // collisions are tested against where things are now
            smoothing.remember(movers());
            gameTime += seconds;
            runSubjects(gameTime);
            if (aims()) aimReticle.aim(scene, controls.object, controls.laser.boltSpeed, reticle && reticle.target);
        }
    }

    function update() {
        if (sceneReady) {
            const elapsedTime = clock.getElapsedTime();
            // getElapsedTime() already advanced the clock, so getDelta() here
            // would always be ~0: take the frame time from the elapsed times
            const dt = lastElapsedTime === null ? 0 : elapsedTime - lastElapsedTime;
            lastElapsedTime = elapsedTime;

            if (!reticle && views[0].camera) {
                reticle = new TargetingReticle(overlayCanvas, views[0].camera);
                aimReticle = new AimReticle(overlayCanvas, views[0].camera);
            }

            const inFlight = mp || mission > -1;
            if (inFlight) {
                runSteps(dt);
                smoothing.show(movers(), stepper.share(stepSeconds()));
                // views placed where things are drawn (the target computer's)
                sceneSubjects.forEach(subject => subject && subject.beforeDraw && subject.beforeDraw(Math.min(0.1, dt)));
            } else {
                runSubjects(elapsedTime);
            }

            // update skybox to follow camera
            if(views[0].camera) {
                scene && scene.children.forEach(child => {
                    // skybox cube has no name — identify by geometry type
                    if(child.geometry && child.geometry.type === 'BoxGeometry' && child.renderOrder === -1) {
                        child.position.copy(views[0].camera.position);
                    }
                });
            }

            if (reticle) reticle.update(dt);
            // over the target brackets
            if (aims()) aimReticle.show(controls.object);
            // multiple views/cameras (for targeting computer)
            for (let ii = 0; ii < views.length; ++ii) {
                const view     = views[ii];
                const camera   = view.camera;
                const renderer = view.renderer;
                if (scene && camera && renderer) {
                    // views[1] is always the target computer — render it with the
                    // green wireframe override, everything else renders normally
                    scene.overrideMaterial = (ii === 1) ? targetComputerMaterial : null;
                    renderer.render(scene, camera);
                }
            }
            scene.overrideMaterial = null;
            smoothing.restore();
        }

    }

    function onWindowResize() {
        for (let j = 0; j < views.length; ++j) {
            if (j === 0) {
                const { width, height } = views[j].canvas;

                if (screenDimensions) {
                    screenDimensions.width  = width;
                    screenDimensions.height = height;
                }
                if (views[j].camera) {
                    views[j].camera.aspect = width / height;
                    views[j].camera.updateProjectionMatrix();
                }
                if (views[j].renderer) {
                    views[j].renderer.setSize(width, height);
                }

                if (overlayCanvas) {
                    overlayCanvas.width  = window.innerWidth;
                    overlayCanvas.height = window.innerHeight;
                }

                // console.log(`onWindowResize index:${j} = width: ${width}, height: ${height}`);
            }
        }
    }

    function onKeyDown(keyCode, duration) {
        if(mp){
            controls = mp.getControls();
        }
        if(controls){
            controls.onKeyDown(keyCode, duration);
        }
    }

    function onKeyUp(keyCode) {
        if(mp){
            controls = mp.getControls();
        }
        if(controls) {
            controls.onKeyUp(keyCode);
        }
    }

    function btnClickFromMenu() {
        ss.onSelect();
    }

    return {
        screen,
        update,
        onWindowResize,
        onKeyDown,
        onKeyUp,
        btnClickFromMenu
      }
}
