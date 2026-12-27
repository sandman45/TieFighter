import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import {GLTFLoader} from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/examples/jsm/loaders/GLTFLoader.js';
import createFighterFSM from "../ai/FighterFSM.js";
import createShuttleFSM from "../ai/ShuttleFSM.js";
import createInterceptorFSM from "../ai/InterceptorFSM.js";
import createWingmanFSM from "../ai/WingmanFSM.js";
import createDroneFSM from "../ai/DroneFSM.js";
import createCraftFSM from "../ai/CraftFSM.js";
import { createTurrets } from "../ai/turrets.js";
import { createPointDefence, defendsAgainstWarheads } from "../ai/pointDefence.js";
import { createRetaliation } from "../ai/retaliate.js";
import { createAiPower } from "../ai/aiPower.js";
import { skillShare } from "../data/pilotSkill.js";
import { addEngines, facing } from "../campaignMenu/backdropModels.js";
import { FX_LAYER } from "./glow.js";
import eventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { resolveShieldRechargeRate } from "./shipRechargeConfig.js";
import { SHIELD_CAP_MULTIPLIER, systemThreshold, hasHyperdrive } from "../data/shipStats.js";
import { createDockHome } from "../ai/dockHome.js";
import { spaced } from "../ai/spacing.js";
import NpcControls from "../controls/NpcControls.js";
import { warheadLoadout } from "../data/warheadStats.js";
import { prepareForRays } from "./meshRaycast.js";

export const Model = {
    TIE_FIGHTER: "models/tie-fighter/tie.glb",
    TIE_BOMBER: "models/tie-bomber/tie-bomber.glb",
    TIE_INTERCEPTOR: "models/tie-interceptor/tie-interceptor.glb",
    TIE_ADVANCED: "models/tie-advanced/tie-advanced.glb",
    TIE_DEFENDER: "models/tie-defender/tie-defender.glb",
    SHUTTLE: "models/shuttle/shuttle.glb",
    TRANSPORT: "models/transport/star_wars_gr-75_medium_transport.glb",
    ISD: "models/destroyer/isd.glb",
    A_WING: "models/a-wing.glb",
    B_WING: "models/b-wing.glb",
    X_WING: "models/x-wing.glb",
    Y_WING: "models/y-wing.glb",
    // the academy's station, and parked craft for inspection and target practice
    PLATFORM: "models/platform-space-station/star_wars_xq6_platform.glb",
    FREIGHTER: "models/freighter/star_wars_bff-1_bulk_freighter.glb",
    LITE_FREIGHTER: "models/lite-freighter/star_wars_yt-2400_light_freighter.glb",
    // the Assault Gunboat (its Sketchfab name is its class: Alpha-class Xg-1 Star Wing)
    GUN_BOAT: "models/gun-boat/star_wars_alpha-class_xg-1_star_wing.glb",
    CORVETTE: "models/corvette/star_wars_cr-90.glb",
    FRIGATE: "models/frigate/star_wars_nebulon_b_frigate.glb",
    // the original's Cargo Ferry, on the bulk freighter's model
    CARGO_FERRY: "models/freighter/star_wars_bff-1_bulk_freighter.glb",
    // the Escort Shuttle, a modified Lambda: on the shuttle's model
    ESCORT_SHUTTLE: "models/shuttle/shuttle.glb",
    // the Container Transport, on the bulk freighter's model
    CONTAINER_TRANSPORT: "models/freighter/star_wars_bff-1_bulk_freighter.glb",
    NAV_BUOY: "models/nav-buoy/nav-buoy.glb",
    LIGHT_CRUISER: "models/light-cruiser/arquitens-class_light_cruiser.glb",
    // (the GR-75's model stands in for the original's Assault Transport)
    ASSAULT_TRANSPORT: "models/transport/star_wars_gr-75_medium_transport.glb",
    CONTAINER: "models/container/container.glb",
    MINE: "models/mine/mine.glb",
    // Battle 2's: Daniel's Sketchfab models for the Z-95, the modified
    // corvette (his Corellian Gunship), the modular conveyor (Heraklon-class)
    // and civilian shuttles (Ministry-class); the VSD and escort carrier
    // from Thingiverse STLs (the VSD's file faces as the ISD's: nose to -Z);
    // the rest made in Blender
    VSD: "models/vsd/vsd.glb",
    Z_95: "models/z-95/z-95.glb",
    MOD_CORVETTE: "models/mod-corvette/mod-corvette.glb",
    MODULAR_CONVEYOR: "models/modular-conveyor/modular-conveyor.glb",
    CIVILIAN_SHUTTLE: "models/civilian-shuttle/civilian-shuttle.glb",
    PATROL_CRAFT: "models/patrol-craft/patrol-craft.glb",
    ESCORT_CARRIER: "models/escort-carrier/escort-carrier.glb",
    TUG: "models/tug/tug.glb",
};

// craft that fly no AI of their own: capital ships, stations, freighters and
// transports, which keep their own scripted movement (or none)
// Big ships whose engines glow in a mission, as in the menus' scenes
// (backdropModels.js#addEngines). The glows are worked out in the model's own
// units, with the model turned stern to +Z as the menus turn it (`facing`: a
// file with its nose to +Z, as the cruiser's and escort carrier's are, has its
// engines at -Z), then turned back and hung on the model, so they turn and
// scale with it; on the effects layer, which only the main view draws.
// MissionOne fades the halos as the stern turns away (flickerEngines).
const GLOWING_ENGINES = ['ISD', 'VSD', 'LIGHT_CRUISER', 'ESCORT_CARRIER'];
const UP = new THREE.Vector3(0, 1, 0);
export function lightEngines(root, name) {
    if (!GLOWING_ENGINES.includes(name) || root.userData.engines) return null;
    const turn = root.rotation.y, scale = root.scale.clone(), place = root.position.clone(), parent = root.parent;
    const holder = new THREE.Group();
    const face = facing(name);
    root.rotation.y = face; root.scale.set(1, 1, 1); root.position.set(0, 0, 0);
    holder.add(root);
    const engines = addEngines(holder, name);
    engines.forEach(glow => { glow.layers.set(FX_LAYER); glow.position.applyAxisAngle(UP, -face); root.add(glow); });
    root.rotation.y = turn; root.scale.copy(scale); root.position.copy(place);
    if (parent) parent.add(root);
    root.userData.engines = engines;
    return engines;
}

const UNPILOTED = ['ISD', 'TRANSPORT', 'PLATFORM', 'FREIGHTER', 'LITE_FREIGHTER', 'CORVETTE', 'FRIGATE', 'CARGO_FERRY',
    'CONTAINER_TRANSPORT', 'NAV_BUOY', 'LIGHT_CRUISER', 'ASSAULT_TRANSPORT', 'CONTAINER', 'MINE',
    'VSD', 'MOD_CORVETTE', 'MODULAR_CONVEYOR', 'PATROL_CRAFT', 'ESCORT_CARRIER', 'TUG'];

// a ship config with a flight plan of its own, flown by CraftFSM whatever the craft
// (turrets on a fighter that dogfights are its own: fighterTurrets, below)
// (an attack run comes first: Mission 6's rocket transports carry guns too)
const flightPlan = config => !!(config.route || config.board || config.rearm || config.waitFirst || config.escort
    || (config.turrets && !config.dogfight && !config.attackTarget));

// which computer pilot flies a ship (null: none, the player or a capital ship).
// Interceptors fight other craft: X-wings, dogfighters, and gunboats sent to
// disable one; fighters make attack runs on a big target.
// craft whose wings fold for landing: down whenever they fly
const WINGS_DOWN_IN_FLIGHT = ['SHUTTLE', 'ESCORT_SHUTTLE'];

export function pilotFor(config) {
    if(config.playerName || !(flightPlan(config) || config.attackTarget || !UNPILOTED.includes(config.name))) return null;
    if(config.drone) return 'drone';
    if(flightPlan(config)) return 'craft';
    // (a shuttle in a dogfight, Battle 2's Ripoblus escort, flies as a fighter)
    if(config.name === 'SHUTTLE' && !config.dogfight) return 'shuttle';
    if(config.wingman) return 'wingman';
    // (an attack run on named ships: FighterFSM, whatever the craft; Outpost
    // D-34 Has Fallen's X-wings make torpedo runs on the Fogger)
    if(config.attackTarget && !config.dogfight) return 'fighter';
    if(config.name === 'X_WING' || config.dogfight || config.disableTarget) return 'interceptor';
    return 'fighter';
}

export default (scene, modelConfiguration, model, modelGltf, collisionManager, audio, laser, warheads, hyperspace) => {
    let fsm;
    let loader;
    let mixer;
    let clip;
    let action;
    let cm;
    let modelReady = false;
    let foilsOpen = false;   // (FighterFSM craft: S-foils opened once, below)
    let lastTime = 0;
    let skyBox = null;
    cm = collisionManager;
    const group = new THREE.Group();
    group.hull = modelConfiguration.hull;
    group.shields = modelConfiguration.shields;
    group.maxHull = modelConfiguration.hull;
    group.maxShields = modelConfiguration.shields;
    // shields can recharge past their base strength, up to twice it, as in
    // the original; maxShields stays the base so the HUD reads 100% at base
    group.shieldCap = modelConfiguration.shields * SHIELD_CAP_MULTIPLIER;
    // ion damage taken, and how much disables it (WeaponsCollisionManager)
    group.ionDamage = 0;
    group.systemThreshold = systemThreshold(modelConfiguration.name);
    // a craft that starts dead in space (Outpost D-34 Has Fallen: the Rebels
    // left the outpost they took with its systems down, its first order the
    // original's 5, disabled), its systems already knocked out
    if(modelConfiguration.disabled) {
        group.disabled = true;
        group.ionDamage = group.systemThreshold;
    }
    // warheads: the config's `warhead` picks the type (as a mission's flight
    // group does in the original); the craft's launchers set how many
    const loadout = warheadLoadout(modelConfiguration.name, modelConfiguration.warhead, modelConfiguration.launchers);
    group.warheadType = loadout.type;
    group.warheads = loadout.count;
    group.maxWarheads = loadout.count;
    group.shieldRechargeRate = resolveShieldRechargeRate(modelConfiguration);
    group.name = modelConfiguration.name;
    group.userId = modelConfiguration.userId ? modelConfiguration.userId : modelConfiguration.designation;
    group.designation = modelConfiguration.designation;
    group.faction = modelConfiguration.faction;
    group.cargo = modelConfiguration.cargo;
    group.dockTarget = modelConfiguration.dockTarget;
    // the only reliable way to pick the player's own mesh out of scene.children —
    // every ship gets a truthy userId (falling back to its designation), so
    // faction/userId checks alone can't distinguish the player from NPCs
    group.playerName = modelConfiguration.playerName;
    // watching a mission (watch/watchMission.js): the player's craft, flown
    // by a computer, and the observer in its place
    group.standIn = !!modelConfiguration.standIn;
    group.observer = !!modelConfiguration.observer;
    group.speed = modelConfiguration.speed;
    // ships with a spawnTrigger (see InterceptorFSM) start hidden and off the
    // targeting scope entirely — they "arrive" (become visible/targetable)
    // only once their trigger fires, rather than sitting in plain sight the
    // whole mission just waiting far away. Every other ship defaults to
    // arrived:true so this has no effect on existing behavior.
    // (and ships a training mission brings in at one of its steps: hidden)
    // (and ships a mission brings in later by its arrival triggers: MissionArrivals)
    group.arrived = !modelConfiguration.spawnTrigger && !modelConfiguration.hidden && !modelConfiguration.arrival;
    if(!group.arrived) group.visible = false;
    group.position.set(modelConfiguration.position.x, modelConfiguration.position.y, modelConfiguration.position.z);
    // heading: the craft itself turned (radians, about Y, from flying toward -Z),
    // unlike rotation, which only turns the model inside it
    if(modelConfiguration.heading) group.rotation.y = modelConfiguration.heading;

    if(modelGltf) {
        configureGLTFObject(modelGltf);
    } else {
        loadGLTFModel(Model[modelConfiguration.name]);
    }

    const pilot = collisionManager && audio && laser ? pilotFor(modelConfiguration) : null;
    if(pilot === 'drone') {
        fsm = createDroneFSM({ modelGroup: group, modelConfiguration, collisionManager: cm });
    } else if(pilot === 'craft') {
        fsm = createCraftFSM({ scene, modelGroup: group, modelConfiguration, laser, hyperspace });
    } else if(pilot === 'shuttle') {
        fsm = createShuttleFSM({ scene, modelGroup: group, modelConfiguration, collisionManager: cm, audio, laser, wingsUp, wingsDown });
    } else if(pilot === 'wingman') {
        fsm = createWingmanFSM({ scene, modelGroup: group, modelConfiguration, collisionManager: cm, audio, laser, warheads });
    } else if(pilot === 'interceptor') {
        fsm = createInterceptorFSM({ scene, modelGroup: group, modelConfiguration, collisionManager: cm, audio, laser, wingsUp, wingsDown, warheads, hyperspace });
    } else if(pilot === 'fighter') {
        fsm = createFighterFSM({ scene, modelGroup: group, modelConfiguration, collisionManager: cm, audio, laser, warheads, hyperspace });
    }
    // (a ship with none, a Star Destroyer holding station, jumps out itself when withdrawn)
    group.piloted = !!fsm;
    // a fighter sent home (withdraw) with dockHome, or with no hyperdrive,
    // docks with its carrier (ai/dockHome.js), flown by the same flight model
    const dockHome = ['fighter', 'interceptor', 'wingman'].includes(pilot)
        && (modelConfiguration.dockHome || !hasHyperdrive(modelConfiguration.name || group.name))
        ? createDockHome({ scene, ship: group, config: modelConfiguration, fly: (point, throttle) => {
            modelConfiguration.throttle = throttle;
            NpcControls(scene, group, modelConfiguration, "fly", -1, cm, audio, laser, spaced(scene, group, point));
        } }) : null;
    // a computer pilot's own laser and shield power, and the speed they cost
    // (ai/aiPower.js); a remote player's ship or the player's own has none
    group.aiPower = pilot && pilot !== 'drone' ? createAiPower(group) : null;
    // how well it flies (data/pilotSkill.js: a config's skill, NOVICE … TOP_ACE)
    group.skill = skillShare(modelConfiguration.skill);
    const fighterTurrets = pilot && pilot !== 'craft' && modelConfiguration.turrets
        ? createTurrets({ scene, modelGroup: group, config: modelConfiguration, laser }) : null;
    // missiles at warheads homing on it (the original's AI point defence):
    // never a fighter's, and not a mine's (its one missile is for whoever shoots at it)
    const pointDefence = defendsAgainstWarheads(pilot, modelConfiguration.name) && warheads && !modelConfiguration.retaliate ? createPointDefence({ modelGroup: group, warheads }) : null;
    // a warhead back at whoever hits it (a Type C mine: ai/retaliate.js)
    const retaliation = pilot && warheads && modelConfiguration.retaliate
        ? createRetaliation({ scene, modelGroup: group, warheads }) : null;
    scene.add(group);

    function loadGLTFModel(modelGltf) {
        loader = new GLTFLoader();
        loader.load(modelGltf, function(gltf, err) {
            if(err){
                console.log(`${JSON.stringify(err)}`);
            }
            const root = gltf.scene;
            root.rotation.y = modelConfiguration.rotation.y;
            root.scale.x = modelConfiguration.scale;
            root.scale.y = modelConfiguration.scale;
            root.scale.z = modelConfiguration.scale;
            root.name = modelConfiguration.name;
            if(gltf.animations.length > 0){
                animations(gltf);
            }
            modelReady = true;
            group.add(root);
            prepareForRays(root);
            if(collisionManager) lightEngines(root, modelConfiguration.name);
        });
    }

    function configureGLTFObject(modelGltf) {
        const root = modelGltf.scene;
        root.rotation.y = modelConfiguration.rotation.y;
        root.scale.x = modelConfiguration.scale;
        root.scale.y = modelConfiguration.scale;
        root.scale.z = modelConfiguration.scale;
        root.name = modelConfiguration.name;

        if (modelGltf.animations.length > 0) {
            animations(modelGltf);
        }
        modelReady = true;
        group.add(root);
        // ships that can be shot at; the menu has no collisions
        if(collisionManager) prepareForRays(root);
        if(collisionManager) lightEngines(root, modelConfiguration.name);
    }

    function animations(gltf) {
        mixer = new THREE.AnimationMixer(gltf.scene);
        clip = THREE.AnimationClip.findByName(gltf.animations, 'Take 01');
        // (the wing clip; other clips, such as the gunboat's Landing, aren't played)
        if(!clip) return;
        action = mixer.clipAction(clip);
        action.clampWhenFinished = true;
        action.timeScale = 1/15;
    }

    let wingTimer = null;   // stops the wings halfway through the clip; a new move replaces it

    function wingsDown() {
        console.log(`wingsDown called`);
        if(!mixer || !action || !clip) return;
        clearTimeout(wingTimer);
        action.stop();
        action.reset();
        action.timeScale = 1;
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
        action.play();

        const halfTime = (clip.duration / 2) * 1000;
        wingTimer = setTimeout(() => {
            if(action) {
                action.paused = true;
                console.log(`wingsDown paused at halfway: ${action.time}`);
            }
        }, halfTime);
    }

    function wingsUp() {
        console.log(`wingsUp called`);
        if(!mixer || !action || !clip) return;
        clearTimeout(wingTimer);
        action.stop();
        action.reset();
        action.timeScale = 1;
        action.loop = THREE.LoopOnce;
        action.clampWhenFinished = true;
        action.time = clip.duration / 2;
        action.play();

        const halfTime = (clip.duration / 2) * 1000;
        wingTimer = setTimeout(() => {
            if(action) {
                action.paused = true;
                console.log(`wingsUp paused at: ${action.time}`);
            }
        }, halfTime);
    }

    function update(time) {
        const delta = Math.max(0, time - lastTime);
        if(mixer && time && modelReady){
            mixer.update(delta);
        }
        lastTime = time;
        // a disabled ship is dead in space: no pilot, no shields charging
        if(group.disabled) return;
        if(fsm) {
            // its side has given up the fight (MissionWithdrawals): a fighter
            // with dockHome, or no hyperdrive, flies home to its carrier and
            // docks (ai/dockHome.js), while there is one to go to
            if(dockHome && group.withdraw && group.arrived !== false && !group.jumping && fsm.state !== 'departed') {
                if(dockHome.update()) { group.aiState = dockHome.docked ? 'docked' : 'dockHome'; return regenShields(delta); }
            }
            if(dockHome && dockHome.docked) return;
            // else it breaks off and jumps out (a CraftFSM craft goes home by goHome)
            if(group.withdraw && fsm.states && fsm.states.withdraw && group.arrived !== false
                && !['withdraw', 'jumping', 'departed', 'arrive'].includes(fsm.state)) fsm.transition('withdraw');
            fsm.update();
            group.aiState = fsm.state;   // (what the watch view shows of it)
        }
        // an X-wing or B-wing on an attack run (FighterFSM, which has no wings
        // of its own) opens its S-foils once it is in the fight
        // a shuttle flown by a plan (Counter-Attack's Xesre and Dunns) has its
        // wings down in flight, as the Lambda flies; ShuttleFSM moves its own
        const openFoils = pilot === 'fighter' || (pilot === 'craft' && WINGS_DOWN_IN_FLIGHT.includes(group.name));
        if(openFoils && !foilsOpen && modelReady && clip && group.arrived !== false && !group.jumping) {
            foilsOpen = true;
            wingsDown();
        }
        // a fighter's own gun turret (the Escort Shuttle's rear one), as long
        // as it is in the fight
        if(fighterTurrets && group.arrived !== false && !group.jumping && group.hull > 0) fighterTurrets.fire();
        if(pointDefence) pointDefence.update();
        if(retaliation) retaliation.update();
        if(group.aiPower && !group.powerManaged && group.arrived !== false && !group.jumping && group.hull > 0) group.aiPower.update(delta);
        regenShields(delta);
    }

    // shields (not hull) trickle-recharge over time for ships that have any;
    // reuses the PLAYER_DAMAGED/TARGET_DAMAGED shapes the HUD already listens
    // to for damage, so no HUD changes are needed
    function regenShields(delta) {
        // a ship flown with FlyControls sets its own shield power (PowerSystem)
        if(group.powerManaged) return;
        if(group.shieldRechargeRate <= 0 || group.hull <= 0 || group.shields >= group.shieldCap) return;
        // ion fire that got through the shields knocked out their generator
        // (the original recharges only while that system works)
        if(group.ionDamage > 0) return;
        // not in the battle yet: it comes in at its base strength, as in the original
        if(group.arrived === false) return;

        // the original AI's own shield power: full recharge below a quarter of
        // the cap, half rate above it, holding once full
        // (ai/aiPower.js picks the setting once an update: 4 full, 3 half)
        const setting = group.aiPower ? group.aiPower.shieldSetting()
            : (group.shields < group.shieldCap / 4 ? 4 : 3);
        const rate = (setting - 2) / 2 * group.shieldRechargeRate;
        if(rate <= 0) return;
        group.shields = Math.min(group.shieldCap, group.shields + rate * delta);

        const payload = {
            shields: group.shields,
            maxShields: group.maxShields,
            hull: group.hull,
            maxHull: group.maxHull,
        };
        if(modelConfiguration.playerName) {
            eventBus.post(events.PLAYER_DAMAGED, payload);
        } else {
            eventBus.post(events.TARGET_DAMAGED, {
                ...payload,
                userId: group.userId,
                designation: group.designation,
            });
        }
    }

    function playAnimations() {
        if(mixer){
            modelReady = !modelReady;
            if(modelReady){
                action.play();
                action.paused = false;
            } else {
                action.paused = true;
            }
        }
    }

    return {
        mesh: group,
        update,
        playAnimations,
        wingsDown,
        wingsUp
    }
}
