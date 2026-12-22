import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

import Floor from "../../sceneSubjects/Floor.js";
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
import DockingManager from "../../controls/DockingManager.js";
import MissionFailureManager from "../../controls/MissionFailureManager.js";
import TransportArrivalManager from "../../controls/TransportArrivalManager.js";
import TrainingScript from "./TrainingScript.js";
import MissionTriggers from "./missionTriggers.js";
import MissionArrivals from "./MissionArrivals.js";
import MissionMessages from "./MissionMessages.js";
import TrainingGates from "../../sceneSubjects/TrainingGates.js";
import TrainingPanel from "../../HUD/trainingPanel.js";
import { buildPlanet } from "../../campaignMenu/battleScene.js";

import {parseConfiguration} from "../../utils/SceneConfigUtils.js";
import globalConfiguration from "../../../sceneConfig.js";
import GameAudio from "../../utils/Audio.js";
import SkyBox from "../../sceneSubjects/SkyBox.js";
import HUD, { initHUD, setDockName } from "../../HUD/hud.js";
import SettingsStore from "../../settings/SettingsStore.js";

// how far the cameras draw: past the biggest map's corner from its middle
const FAR_PLANE = 6000;

export default (canvas, canvas2, models, campaignConfiguration) => {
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

    buildLight(scene);
    // a world below, for missions that set one (the academy's Montross)
    const backdrop = campaignConfiguration.backdrop || {};
    if(backdrop.planet) scene.add(buildPlanet(backdrop.planet));

    // the map's bounds: a mission can make its own bigger (Red Alert's Y-wings come from far out)
    const floorConfig = campaignConfiguration.floor
        ? { ...sceneGlobalConstants.floor, size: { ...sceneGlobalConstants.floor.size, ...campaignConfiguration.floor.size } }
        : sceneGlobalConstants.floor;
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
    if(sceneGlobalConstants.controls.flightControls){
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
    const banner = document.getElementById('mission-complete-banner');
    if(banner) banner.textContent = `MISSION COMPLETE — PLEASE RETURN TO ${objectives.dockName || 'ISD VICTORIOUS'} AND DOCK`;

    if(campaignConfiguration.objectives) {
        MissionObjectives({
            config: campaignConfiguration.objectives,
            playerDesignation: campaignConfiguration.player.designation,
            playerUserId: playerShip.mesh.userId,
            playerFaction: campaignConfiguration.player.faction,
        });
        // secondary and bonus goals, and the player's shooting (the service record)
        sceneSubjects.push(MissionGoals({ config: campaignConfiguration.objectives, playerUserId: playerShip.mesh.userId }));

        const dockTarget = ships.find(ship => ship.mesh.designation === campaignConfiguration.objectives.dockDesignation);
        // a second dock ship, for when the first is lost (objectives.fallbackDock)
        const fallbackDock = objectives.fallbackDock;
        const fallbackShip = fallbackDock && ships.find(ship => ship.mesh.designation === fallbackDock.designation);
        // where the player's side goes with nothing left to attack (ai/home.js)
        if(dockTarget) dockTarget.mesh.dockRank = 0;
        if(fallbackShip) fallbackShip.mesh.dockRank = 1;
        const dockingManager = DockingManager({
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
    if(allConfigs.some(config => config.arrival) || campaignConfiguration.messages) {
        const triggers = MissionTriggers({
            present: ships.filter(ship => ship.mesh.arrived !== false).map(ship => ship.mesh.designation),
        });
        sceneSubjects.push(triggers,
            MissionArrivals({ ships: hudShips, configs: allConfigs, triggers, hyperspace, scene }),
            MissionMessages({ messages: campaignConfiguration.messages, triggers }));
    }

    // a training mission: the instructor's script, and its courses' rings
    const training = campaignConfiguration.training;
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

    function buildLight(scene){
        const sphere = new THREE.SphereBufferGeometry(16,32,32);
        const light = new THREE.PointLight( 0xffffff, 10, 1200);
        light.add(new THREE.Mesh( sphere, new THREE.MeshBasicMaterial({color: 0xffffff})));
        light.position.set(400,400,500);
        scene.add(light);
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
