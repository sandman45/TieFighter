import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import ThreatWarning from "../../HUD/threatWarning.js";

import Floor from "../../sceneSubjects/Floor.js";
import { mapSize } from "../../utils/mapBounds.js";
import CollisionManager from "../../controls/CollisionManager.js";
import LaserCannons from "../../sceneSubjects/weapons/LaserCannons.js";
import Warheads from "../../sceneSubjects/weapons/Warheads.js";
import PlayerControls from "../../controls/PlayerControls.js";
import InspectionManager from "../../controls/InspectionManager.js";
import HitEffects from "../../sceneSubjects/HitEffects.js";
import FlybySounds from "../../sceneSubjects/FlybySounds.js";
import ShipBreakup from "../../sceneSubjects/ShipBreakup.js";
import Hyperspace from "../../sceneSubjects/Hyperspace.js";
import GeneralLights from "../../sceneSubjects/GeneralLights.js";
import WeaponsCollisionManager from "../../controls/WeaponsCollisionManager.js";
import ShipCollisionManager from "../../controls/ShipCollisionManager.js";
import ModelLoader, { Model } from "../../utils/ModelLoader.js";
import FlyControls from "../../controls/FlyControls.js";
import MissionObjectives from "./MissionObjectives.js";
import MissionGoals from "./MissionGoals.js";
import MissionStats from "./MissionStats.js";
import DockingManager from "../../controls/DockingManager.js";
import MissionFailureManager from "../../controls/MissionFailureManager.js";
import TransportArrivalManager from "../../controls/TransportArrivalManager.js";
import TrainingScript from "./TrainingScript.js";
import MissionTriggers from "./missionTriggers.js";
import MissionArrivals from "./MissionArrivals.js";
import MissionMessages from "./MissionMessages.js";
import MissionTruces from "./MissionTruces.js";
import MissionWithdrawals from "./MissionWithdrawals.js";
import TrainingGates from "../../sceneSubjects/TrainingGates.js";
import TrainingPanel from "../../HUD/trainingPanel.js";
import { buildPlanet } from "../../campaignMenu/battleScene.js";
import { glowTexture } from "../../utils/glow.js";
import { flickerEngines } from "../../campaignMenu/backdropModels.js";
import { planetsOf } from "../../utils/mapBounds.js";
import { isCustomKey } from "../../missionBuilder/missionDraft.js";

import {parseConfiguration} from "../../utils/SceneConfigUtils.js";
import globalConfiguration from "../../../sceneConfig.js";
import GameAudio from "../../utils/Audio.js";
import SkyBox from "../../sceneSubjects/SkyBox.js";
import HUD, { initHUD, setDockName, setHyperspaceHome, returnOrder } from "../../HUD/hud.js";
import HyperspaceHome from "../../controls/HyperspaceHome.js";
import SettingsStore from "../../settings/SettingsStore.js";
import WatchView from "../../watch/WatchView.js";

// how far the cameras draw: past the biggest map's corner from its middle
const FAR_PLANE = 6000;
// a mission's sun, unless its backdrop has its own (the way the old light was)
const SUN = { color: 0xffffff, direction: [400, 400, 500] };
const SUN_STRENGTH = 1.3;   // as the menus' battle scenes
// its disc: how far off it is drawn (inside FAR_PLANE), and how big
const SUN_DISTANCE = 4800, SUN_CORE = 260, SUN_GLOW = 1400;

// options.watch: nobody at the controls, the battle seen from above
// (watch/watchMission.js made the config: the player is an observer)
export default (canvas, canvas2, models, campaignConfiguration, { watch = false } = {}) => {
    let skyBox = null;
    console.log(`mission one width: ${canvas.width}, height: ${canvas.height}`);
    const sceneGlobalConstants = parseConfiguration(globalConfiguration);
    const scene = buildScene(sceneGlobalConstants);
    const renderer = buildRender(canvas);
    const targetRenderer = buildTargetRender(canvas2);
    const camera = buildCamera(canvas);
    const audio = GameAudio(camera, SettingsStore.getAudioConfig(), () => {
        audio.playSound("MUSIC", camera);
    });

    // a world below, for missions that set one (the academy's Montross), and its sun
    const backdrop = campaignConfiguration.backdrop || {};
    const sunLight = buildLight(scene, backdrop.sun);
    const sunDisc = buildSunDisc(scene, backdrop.sun);
    // (backdrop.planet, or several in backdrop.planets: the mission builder's)
    const planets = planetsOf(backdrop).map((spec, i) => ({ spec, group: buildPlanet(spec, 3 + i) }));
    planets.forEach(({ group }) => scene.add(group));
    // a distant one (Battle 1's Hoth) is scenery, as the skybox is: kept where
    // it is from the camera, so it can't be reached, and only in the main view.
    // It writes depth as anything solid does (the skybox, drawn after it, would
    // paint over it otherwise), so a ship past it is hidden: none gets that far
    const distantOnes = planets.filter(({ spec }) => spec.distant);
    distantOnes.forEach(({ group: distant }) => {
        distant.userData.backdrop = true;   // placed from the camera as drawn: not smoothed
        // past the mission's lights' reach: its own daylight, from `sun`,
        // baked into its colours (lit side full, night side a fifth)
        const world = distant.getObjectByName('PLANET');
        const sun = new THREE.Vector3(...((backdrop.sun && backdrop.sun.direction) || SUN.direction)).normalize();
        const colors = world.geometry.attributes.color, normals = world.geometry.attributes.normal;
        const normal = new THREE.Vector3();
        for(let i = 0; i < colors.count; i++) {
            normal.fromBufferAttribute(normals, i);
            const light = 0.2 + 0.8 * THREE.MathUtils.smoothstep(normal.dot(sun), -0.15, 0.6);
            colors.setXYZ(i, colors.getX(i) * light, colors.getY(i) * light, colors.getZ(i) * light);
        }
        world.material = new THREE.MeshBasicMaterial({ vertexColors: true });
        distant.traverse(part => {
            part.layers.set(1);   // the main view only, as the skybox
        });
    });

    // the map's bounds: a mission can make its own bigger (Red Alert's Y-wings
    // come from far out), and none reaches down into its planet (utils/mapBounds.js)
    const floorConfig = { ...sceneGlobalConstants.floor, size: mapSize(sceneGlobalConstants.floor.size, campaignConfiguration) };
    const floor = Floor(scene, floorConfig);
    // static collision manager
    const collisionManager = CollisionManager([floor]);
    const laser = LaserCannons(scene, campaignConfiguration.weapons[0], collisionManager, audio);
    const warheads = Warheads(scene, audio);
    const hyperspace = Hyperspace(scene, audio);
    // Ships
    const ships = addShips(scene, models, campaignConfiguration, laser);
    const hudShips =[];
    ships.forEach((ship)=>{
        hudShips.push(ship.mesh);
    });

    let playerShip = {};
    ships.forEach(ship => {
        console.log(`ship: ${ship.mesh.name}`);
        if(ship.mesh.designation === campaignConfiguration.player.designation){
            playerShip = ship;
        }
        if(ship.mesh.name === 'SHUTTLE') {
            if(ship.mesh.dockTarget) {
                // starts docked in the ISD hangar — wings folded until it launches
                console.log(`shuttle starts docked, calling wingsUp`);
                ship.wingsUp();
            } else {
                console.log(`calling wingsDown on shuttle`);
                ship.wingsDown();
            }
        }
    });

    const targetCamera = buildTargetCamera(canvas);
    const hud = new HUD(null, targetCamera);

    // initHUD needs maxShields/maxHull so pass the full player config
    initHUD(campaignConfiguration.player);

    let controls;
    if(watch) {
        // the observer is never there: not seen, hit, targeted or rammed
        playerShip.mesh.arrived = false;
        playerShip.mesh.visible = false;
        // from high above, the far side of the map too
        camera.far = FAR_PLANE * 4;
        camera.updateProjectionMatrix();
        controls = WatchView({ camera, scene, ships: hudShips, config: campaignConfiguration });
    } else if(sceneGlobalConstants.controls.flightControls){
        controls = createFlightControls(playerShip.mesh, camera, renderer, collisionManager, laser, audio, campaignConfiguration.player);
    } else {
        controls = PlayerControls(playerShip.mesh, laser, camera, campaignConfiguration.player, collisionManager, audio);
    }
    let sceneSubjects = [];

    const inspectionManager = InspectionManager({ playerMesh: playerShip.mesh, hud });
    sceneSubjects.push(inspectionManager);

    const hitEffects = HitEffects(scene, audio, camera);
    const shipBreakup = ShipBreakup(scene, audio, camera, { playerSpins: true });
    const flybySounds = FlybySounds({ ships: hudShips.slice(), player: playerShip.mesh, audio });

    const objectives = campaignConfiguration.objectives || {};
    setDockName(objectives.dockName);
    // (no mothership: the mission ends with a jump home, objectives.hyperspaceHome)
    setHyperspaceHome(objectives.hyperspaceHome);
    const banner = document.getElementById('mission-complete-banner');
    if(banner) banner.textContent = `MISSION COMPLETE — ${objectives.hyperspaceHome ? '' : 'PLEASE '}${returnOrder()}`;
    const prompt = document.getElementById('dock-prompt');
    if(prompt) { prompt.dataset.mode = 'dock'; prompt.innerHTML = 'PRESS <span class="key">G</span> TO DOCK'; }

    if(campaignConfiguration.objectives) {
        sceneSubjects.push(MissionObjectives({
            config: campaignConfiguration.objectives,
            playerDesignation: campaignConfiguration.player.designation,
            playerUserId: playerShip.mesh.userId,
            playerFaction: campaignConfiguration.player.faction,
            scoreless: isCustomKey(campaignConfiguration.key),
        }));
        // secondary and bonus goals, and the player's shooting (the service record)
        sceneSubjects.push(MissionGoals({ config: campaignConfiguration.objectives, playerUserId: playerShip.mesh.userId }));
        // every craft's kills, hits and fate, for the debrief
        sceneSubjects.push(MissionStats({ ships: hudShips, player: watch ? null : playerShip.mesh }));

        const dockTarget = ships.find(ship => ship.mesh.designation === campaignConfiguration.objectives.dockDesignation);
        // a second dock ship, for when the first is lost (objectives.fallbackDock)
        const fallbackDock = objectives.fallbackDock;
        const fallbackShip = fallbackDock && ships.find(ship => ship.mesh.designation === fallbackDock.designation);
        // where the player's side goes with nothing left to attack (ai/home.js)
        if(dockTarget) dockTarget.mesh.dockRank = 0;
        if(fallbackShip) fallbackShip.mesh.dockRank = 1;
        const dockingManager = objectives.hyperspaceHome
            ? HyperspaceHome({ playerMesh: playerShip.mesh, flyControls: controls, hyperspace })
            : DockingManager({
            fallback: fallbackShip ? {
                mesh: fallbackShip.mesh,
                designation: fallbackDock.designation,
                onSwitch: () => {
                    setDockName(fallbackDock.name);
                    if(banner) banner.textContent = `MISSION COMPLETE — PLEASE RETURN TO ${fallbackDock.name} AND DOCK`;
                },
            } : null,
            playerMesh: playerShip.mesh,
            targetMesh: dockTarget && dockTarget.mesh,
            flyControls: controls,
            isdDesignation: campaignConfiguration.objectives.dockDesignation,
            reach: campaignConfiguration.objectives.dockReach === undefined ? null : campaignConfiguration.objectives.dockReach,
        });
        controls.dockingManager = dockingManager;
        sceneSubjects.push(dockingManager);

        const missionFailureManager = MissionFailureManager({
            scene,
            playerMesh: playerShip.mesh,
            isdDesignation: campaignConfiguration.objectives.dockDesignation
        });
        sceneSubjects.push(missionFailureManager);

        const transports = ships.filter(ship => ship.mesh.name === 'TRANSPORT').map(ship => ship.mesh);
        const escorts = campaignConfiguration.objectives.escortDesignations || [];
        if(transports.length > 0 && escorts.length > 0) {
            const shuttle = ships.find(ship => ship.mesh.designation === campaignConfiguration.objectives.escortDesignations[0]);
            const transportArrivalManager = TransportArrivalManager({
                transports,
                hyperspace,
                escortTrigger: campaignConfiguration.objectives.escortDesignations[0],
                boardedTransport: shuttle && shuttle.mesh.dockTarget
            });
            sceneSubjects.push(transportArrivalManager);
        }
    }

    // ships that join later and the radio, on the original's triggers
    const allConfigs = [...(campaignConfiguration.imperials || []), ...(campaignConfiguration.rebels || [])];
    const truces = campaignConfiguration.truces || [];
    if(allConfigs.some(config => config.arrival || config.withdraw || config.recall) || campaignConfiguration.messages || truces.length) {
        const triggers = MissionTriggers({
            scene,
            present: ships.filter(ship => ship.mesh.arrived !== false).map(ship => ship.mesh.designation),
        });
        const arrivals = MissionArrivals({ ships: hudShips, configs: allConfigs, triggers, hyperspace, scene });
        sceneSubjects.push(triggers, arrivals,
            MissionWithdrawals({ ships: hudShips, configs: allConfigs, triggers, arrivals, hyperspace }),
            MissionMessages({ messages: campaignConfiguration.messages, triggers }),
            MissionTruces({ truces, triggers }));
    } else {
        MissionTruces({ truces: [] });   // (no mission keeps the last one's truces)
    }

    // who is after the player: missile locks, warheads, guns on them (not while watching)
    if(!watch) sceneSubjects.push(ThreatWarning({ scene, player: playerShip.mesh, warheads, camera }));

    // a training mission: the instructor's script, and its courses' rings
    const training = !watch && campaignConfiguration.training;
    if(training) {
        const gates = TrainingGates({ scene, sets: training.gates, player: playerShip.mesh, camera,
            marker: document.getElementById('gate-marker') });
        const panel = TrainingPanel(document, training.instructor);
        sceneSubjects.push(gates, TrainingScript({ training, scene, player: playerShip.mesh, controls, gates,
            hyperspace, panel, instructor: training.instructor }));
    } else {
        ['training-panel', 'gate-marker'].forEach(id => {
            const element = document.getElementById(id);
            if(element) element.style.display = 'none';
        });
    }

    const sc = [
        GeneralLights(scene),
        floor,
        laser,
        warheads,
        controls,
        hitEffects,
        shipBreakup,
        flybySounds,
        hud,
        ...ships,
        hyperspace,
        ...sceneSubjects
    ];
    // a distant planet stays put against the stars: placed from the camera as drawn
    // the distant planet and the sun's disc stay put against the stars: placed
    // from the camera as drawn
    sc.push({
        update() {},
        beforeDraw() {
            const eye = camera.getWorldPosition(new THREE.Vector3());
            distantOnes.forEach(({ spec, group }) => group.position.set(...spec.at).add(eye));
            sunDisc.position.copy(sunLight.position).multiplyScalar(SUN_DISTANCE).add(eye);
            // big ships' engines (ModelLoader#lightEngines) waver, their halos
            // showing only while the camera can see into the nozzles
            const time = performance.now() / 1000;
            ships.forEach(({ mesh }, i) => {
                const model = mesh.children.find(child => child.userData.engines);
                if(model) flickerEngines(model, time, i, camera);
            });
        },
    });

    const weaponsCollision = WeaponsCollisionManager([laser, warheads], playerShip.mesh.userId, scene, sceneGlobalConstants);
    // (only the full flight controls can be knocked off course)
    const shipCollision = controls.knock
        ? ShipCollisionManager({ scene, player: playerShip.mesh, controls, weaponsCollision, audio })
        : null;
    const collisions = {
        checkCollision: (subjects) => {
            weaponsCollision.checkCollision(subjects);
            if(shipCollision) shipCollision.checkCollision(subjects);
        }
    };

    function createFlightControls(mesh, camera, renderer, collisionManager, laser, audio, config) {
        const flightControls = new FlyControls( mesh, camera, renderer.domElement, collisionManager, laser, audio, config, hudShips, hud );
        flightControls.movementSpeed = config.speed;
        flightControls.domElement = renderer.domElement;
        flightControls.rollSpeed = config.rollSpeed;
        flightControls.autoForward = config.autoForward;
        flightControls.dragToLook = false;
        flightControls.setWarheadSystem(warheads);
        return flightControls;
    }

    function addShips(scene, models, campaignConfiguration, laser){
        const ships = [];
        Object.keys(models).forEach(model => {
            ships.push(ModelLoader(scene, models[model].config, Model[model], models[model].gltf, collisionManager, audio, laser, warheads, hyperspace));
        });
        return ships;
    }

    function buildScene(sceneGlobalConstants) {
        const scene = new THREE.Scene();
        skyBox = SkyBox(scene, sceneGlobalConstants);
        return scene;
    }

    function buildRender({ width, height }) {
        const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
        const DPR = (window.devicePixelRatio) ? window.devicePixelRatio : 1;
        renderer.setPixelRatio(DPR);
        renderer.setSize(width, height);

        renderer.gammaInput = true;
        renderer.gammaOutput = true;

        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        return renderer
    }

    // the sun: a light from one way with no reach to run out of, so a ship is
    // lit the same anywhere on the map (the point light it replaced lit only
    // 1200 about the middle); from the mission's backdrop, its battle's
    function buildLight(scene, sun = SUN){
        const light = new THREE.DirectionalLight(sun.color || SUN.color, SUN_STRENGTH);
        light.position.set(...(sun.direction || SUN.direction)).normalize();
        scene.add(light);
        return light;
    }

    // the sun to look at, where its light comes from: a white-hot core in a
    // glow of its colour, far off as the distant planet is (placed from the
    // camera each frame), on the effects layer only the main view draws
    function buildSunDisc(scene, sun = SUN){
        const disc = new THREE.Group();
        disc.userData.backdrop = true;   // not smoothed: placed from the camera as drawn
        const color = new THREE.Color(sun.color || SUN.color);
        [[SUN_GLOW, color, 0.55], [SUN_CORE * 1.6, color, 0.9], [SUN_CORE, new THREE.Color(0xffffff), 1]].forEach(([size, tint, opacity]) => {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: glowTexture(), color: tint, opacity, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
            }));
            sprite.scale.setScalar(size);
            sprite.layers.set(1);
            disc.add(sprite);
        });
        scene.add(disc);
        return disc;
    }



    function buildTargetRender({ width, height }) {
        const targRenderer = new THREE.WebGLRenderer({ canvas: canvas2, antialias: true, alpha: true });
        const DPR = (window.devicePixelRatio) ? window.devicePixelRatio : 1;
        targRenderer.setPixelRatio(DPR);
        targRenderer.setSize(width, height);

        targRenderer.gammaInput = true;
        targRenderer.gammaOutput = true;

        targRenderer.shadowMap.enabled = true;
        targRenderer.shadowMap.type = THREE.PCFSoftShadowMap;

        return targRenderer
    }

    // target Camera
    function buildTargetCamera() {
        const width = document.getElementById('targetComputer').offsetWidth;
        const height = document.getElementById('targetComputer').offsetHeight;
        const aspectRatio = width / height;
        const fieldOfView = 60;
        const nearPlane = 0.1;   // close in on a fighter without cutting its nose off
        const farPlane = FAR_PLANE;
        const camera = new THREE.PerspectiveCamera(fieldOfView, aspectRatio, nearPlane, farPlane);

        camera.position.y = 10;

        return camera;
    }

    function buildCamera({ width, height }) {
        const aspectRatio = width / height;
        const fieldOfView = 60;
        const nearPlane = 1;
        const farPlane = FAR_PLANE;
        const camera = new THREE.PerspectiveCamera(fieldOfView, aspectRatio, nearPlane, farPlane);

        camera.position.y = 10;
        camera.layers.enable(1); // see SkyBox.js — main view renders the skybox, target computer doesn't

        return camera;
    }

    return {
        scene,
        camera,
        targetCamera,
        renderer,
        targetRenderer,
        controls,
        sceneSubjects: sc,
        weaponsCollision: collisions,
        updateSkyBox: (cam) => { if(skyBox) skyBox.update(cam); }
    };
}
