import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import NpcControls, { combatOf } from "../controls/NpcControls.js";
import { flightOf, steerClear } from "../controls/pilot.js";
import { perSecond, stepSeconds } from "../data/handling.js";
import { NO_FOILS, FOLD_AFTER, FOILS_RANGE, enemiesAbout } from "./foils.js";
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { showToast } from "../HUD/hud.js";
import { faceToward } from "../sceneSubjects/Hyperspace.js";
import createWarheadAttack, { warheadTarget } from "./warheadAttack.js";
import { GUN_RANGE } from "./turrets.js";
import { noseOf } from "../controls/flight.js";
import { findPlayer, shipContact, isEnemy, fighterInFight } from "./shipContact.js";
import { createTracker, boltLead, onTarget } from "./gunnery.js";
import { firstHit } from "../utils/meshRaycast.js";
import { sizeClass, hitsToBreakOff } from "../data/shipStats.js";
import { boxOf } from "../utils/shipBox.js";
import { spaced, chase, takenByOther, TAKEN } from "./spacing.js";
import { homeShip, stationBy } from "./home.js";
import { routePoint, reachOf } from "./routePoints.js";

// EventBus has no unsubscribe, and this factory re-subscribes on every mission
// (re)play — without a run guard, replaying the mission would stack duplicate
// closures, each capable of firing an old scene's fsm.transition (see the
// identical guard in ShuttleFSM.js/MissionObjectives.js). Unlike those two
// singletons, several interceptors exist at once in the same mission run, so
// the guard is keyed per-designation rather than a single shared counter —
// otherwise creating the 2nd/3rd X-wing would bump a shared counter and
// immediately invalidate the 1st/2nd ones' own subscriptions.
const latestRunIdByDesignation = new Map();

// An attack-run interceptor: sits hidden and off the targeting scope at the
// edge of the system (see ModelLoader's arrived flag) until
// modelConfiguration.spawnTrigger is identified by the player (the same
// moment that clears the escorted shuttle to launch — see ShuttleFSM's
// TARGET_IDENTIFIED subscription). It then "hyperspaces in" — becomes visible
// and targetable — and flies toward the live position of
// modelConfiguration.spawnTrigger's ship (TRANSPORT_A), NOT straight at the
// escorted shuttle: at the instant this triggers, the shuttle is still
// parked right at the ISD, so aiming at its live position immediately would
// send the interceptor straight into the ISD's hull before the shuttle has
// had any time to move clear of it. Heading for the transport instead — off
// on its own, away from the ISD — sidesteps that collision without needing
// a fixed waypoint. Only once it arrives in that vicinity does it turn to
// actually engage: repeatedly making a strafing pass at the escortTarget's
// live position (falling back to the player once it's destroyed): fly a
// fixed point past the target, firing along the way, then peel off to a
// nearby egress point before turning back in for another pass. This is the
// same attack/egress shape as FighterFSM's ISD attack runs, just without any
// of FighterFSM's ISD-hull-shaped avoidance/waypoint machinery, since neither
// the shuttle nor the player have anything like the ISD's hull to route around.
export default ({ scene, modelGroup, modelConfiguration, collisionManager, audio, laser, foils = NO_FOILS, warheads, hyperspace }) => {
    // missile attacks on the escort target (then the player): lock on, launch when locked
    const warheadAttack = createWarheadAttack({ modelGroup, warheads });
    const runId = (latestRunIdByDesignation.get(modelGroup.designation) || 0) + 1;
    latestRunIdByDesignation.set(modelGroup.designation, runId);
    const cm = collisionManager;
    let fsm;

    function getShipByDesignation(designation) {
        if(!designation) return null;
        let found = null;
        scene.children.forEach(child => {
            if(child.designation === designation) found = child;
        });
        return found;
    }

    const getPlayer = () => findPlayer(scene);

    function isAlive(mesh) {
        return !!mesh && mesh.hull > 0;
    }

    function distanceTo(meshA, meshB) {
        if(!meshA || !meshB) return Infinity;
        return meshA.position.distanceTo(meshB.position);
    }

    function handleShipCollision() {
        // pushed off whatever it touched (the ISD by its hull) and turned away
        const away = shipContact(scene, modelGroup);
        if(!away) return false;

        modelGroup.position.addScaledVector(away, modelConfiguration.speed * 2);
        steerClear(modelGroup, away, modelConfiguration.speed);
        // and flies on, turning away: without this a ship pinned in a
        // corner of a hull is only ever pushed, never steered out
        fly(modelGroup.position);
        return true;
    }

    // one step of the player's flight model toward a point or ship, at a share
    // of top speed
    function fly(target, throttle = 1) {
        modelConfiguration.throttle = throttle;
        // (turned away first from any of its own side too near: spacing.js)
        return NpcControls(scene, modelGroup, modelConfiguration, "fly", -1, cm, audio, laser, spaced(scene, modelGroup, target));
    }

    // the escorted shuttle is the fixed intercept target — that's the whole
    // point of the run — so keep flying at and firing on it as long as it's
    // alive. Once it is gone the flight escapes (escortLost); the player is
    // only a stopgap for the step in between.
    function pickTarget() {
        // an Assault Gunboat sent to disable a craft: ion cannons on it until
        // it is dead in space, then on to the fight
        const disable = getShipByDesignation(modelConfiguration.disableTarget);
        // (and once it is captured, it is ours: its systems come back, and it is left alone)
        const disabling = !!disable && isAlive(disable) && !disable.disabled && !disable.captured && disable.arrived !== false && !disable.jumping;
        modelGroup.ionCannons = disabling;
        if(disabling) return disable;
        if(modelConfiguration.dogfight || modelConfiguration.disableTarget) return nearestEnemy();
        const escort = getShipByDesignation(modelConfiguration.escortTarget);
        if(isAlive(escort)) return escort;

        const player = getPlayer();
        return isAlive(player) ? player : null;
    }

    // (a run with warheads slows to 75% from here in)
    const WARHEAD_RUN_RANGE = FOILS_RANGE;
    let lastRange = null;           // the range to the target a step ago: closing on it?
    const FIRE_COS_ANGLE = 0.8; // ~37 degrees off boresight counts as "aimed" — wider cone opens fire sooner in the approach
    const ATTACK_ARRIVE_THRESHOLD = 30;
    const EGRESS_ARRIVE_THRESHOLD = 40;
    const EGRESS_RADIUS = 180; // just far enough to break the pass and turn back in, not a long disengage

    // As in the original, a pass is given up once the craft has taken
    // hitsToBreakOff hits on it (an X-wing 4, a TIE 2, a gunboat 5): it breaks
    // away on a random heading at full throttle for 2-5 of the original's
    // 236-tick units (its clock is 250 Hz), counted here in steps at 60 a
    // second, then turns back in
    const RUN_HITS = hitsToBreakOff(modelConfiguration.name || modelGroup.name);
    const BREAK_STEPS = [2 * 236 / 250 * 60, 3 * 236 / 250 * 60];   // [least, more]
    let hitsThisRun = 0;
    let breakSteps = 0;   // steps of break-away left; egress is a break-away while above 0
    EventBus.subscribe(events.SHOT_HIT, ({ designation } = {}) => {
        if(runId === latestRunIdByDesignation.get(modelGroup.designation) && designation === modelGroup.designation) hitsThisRun++;
    });
    function breakawayPoint(target) {
        const direction = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() - 0.5).normalize();
        // a random heading, but not back into the one it was attacking
        if(target) {
            const toTarget = target.position.clone().sub(modelGroup.position).normalize();
            const into = direction.dot(toTarget);
            if(into > 0) direction.addScaledVector(toTarget, -2 * into);
        }
        return modelGroup.position.clone().addScaledVector(direction, 2000);
    }

    // An Assault Gunboat disabling a craft, and a dogfighter, shoot to hit
    // (gunnery.js): steer for where the bolts will meet the target and fire
    // only when they would strike it, from within GUN_RANGE. (A 37-degree
    // cone, as the others have, put under 1% of Red Alert's TIEs' bolts on a
    // Y-wing; the original's AI fires inside 11.25 degrees.)
    // (they line up the bolts' lead from LEAD_RANGE in, and fire within GUN_RANGE:
    // the original's fire range, turrets.js)
    const LEAD_RANGE = 400;
    const shootsToHit = () => !!(modelGroup.ionCannons || modelConfiguration.dogfight);
    const gunsight = createTracker();
    const boltSpeed = (laser && laser.boltSpeed) || 2.2;
    function gunsOn(target) {
        if(!shootsToHit()) return isAimedAt(target);
        if(!onTarget(modelGroup, target, gunsight.motion(), boltSpeed, GUN_RANGE, combatOf(modelGroup).aim)) return false;
        const forward = new THREE.Vector3(0, 0, -1)
            .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(modelGroup.rotation)).normalize();
        return lineOfFireClear(target, forward);
    }

    function isAimedAt(target) {
        if(!target || distanceTo(modelGroup, target) > GUN_RANGE) return false;

        const matrix = new THREE.Matrix4().makeRotationFromEuler(modelGroup.rotation);
        // the nose is -Z: bolts fly that way (LaserCannons), and so does the
        // ship (pilot.js). +Z here tested the tail
        const forward = new THREE.Vector3(0, 0, -1).applyMatrix4(matrix).normalize();
        // aim at the ship itself (its bounding-box centre), not its model origin
        const centre = boxOf(target).getCenter(new THREE.Vector3());
        const toTarget = new THREE.Vector3().subVectors(centre, modelGroup.position).normalize();

        return forward.dot(toTarget) > FIRE_COS_ANGLE && lineOfFireClear(target, forward);
    }

    // nothing else in the way of the bolts before the target: the transport
    // the shuttle is docked with, a wingman. The target's hull is the end of
    // the line; other ships are tested by their own hulls
    const fireRay = new THREE.Raycaster();
    const sphere = new THREE.Sphere();
    function lineOfFireClear(target, forward) {
        fireRay.set(modelGroup.position, forward);
        const targetHit = firstHit(target, fireRay);
        fireRay.far = targetHit ? targetHit.distance : distanceTo(modelGroup, target);
        const blocked = scene.children.some(other => other !== target && other !== modelGroup
            && other.userId && other.visible && other.hull > 0 && !other.jumping
            && fireRay.ray.intersectsSphere(boxOf(other).getBoundingSphere(sphere))
            && firstHit(other, fireRay));
        fireRay.far = Infinity;
        return !blocked;
    }

    // A dogfighter (modelConfiguration.dogfight: the academy's combat exam,
    // Red Alert's squadrons on both sides) has no shuttle to chase: it fights
    // from the start, whichever enemy fighter is nearest; with
    // interceptWarheads (Red Alert's squadrons: "stop all Y-wings from
    // making torpedo runs") the nearest still carrying warheads comes first
    // engageRange: guards (Counter-Attack's Mugaari Y-wings, on the original's
    // patrol order) fly their patrol until an enemy fighter comes this close
    const ENGAGE_RANGE = modelConfiguration.engageRange || Infinity;
    // (one another fighter of its side is already after counts as TAKEN
    // further off, so a squadron shares its enemies out: spacing.js)
    // hunt: [designations] are its prey first, shuttles and transports among
    // them (Outpost D-34 Has Fallen: Beta "destroy enemy shuttles and
    // transports", Delta "stop the X-wings and Y-wings"); any other enemy
    // fighter once those are all gone
    const HUNT = modelConfiguration.hunt || null;
    const huntable = ship => HUNT.includes(ship.designation) && isEnemy(modelGroup.faction, ship)
        && ship.hull > 0 && ship.arrived !== false && !ship.jumping && !ship.disabled && !ship.captured;
    function nearestEnemy() {
        if(HUNT) {
            let prey = null, preyRange = Infinity;
            scene.children.forEach(ship => {
                if(!ship.designation || !huntable(ship)) return;
                const range = distanceTo(modelGroup, ship) + (takenByOther(scene, modelGroup, ship) ? TAKEN : 0);
                if(range < preyRange) { prey = ship; preyRange = range; }
            });
            if(prey) { chase(modelGroup, prey); return prey; }
        }
        let best = null, bestRange = Infinity, armed = null, armedRange = Infinity;
        scene.children.forEach(ship => {
            if(!isEnemy(modelGroup.faction, ship) || !fighterInFight(ship)) return;
            if(sizeClass(ship.name) !== 0) return;   // fighters, not the station
            const distance = distanceTo(modelGroup, ship);
            if(distance >= ENGAGE_RANGE) return;
            const range = distance + (takenByOther(scene, modelGroup, ship) ? TAKEN : 0);
            if(range < bestRange) { best = ship; bestRange = range; }
            if(ship.warheads > 0 && range < armedRange) { armed = ship; armedRange = range; }
        });
        const found = (modelConfiguration.interceptWarheads && armed) || best;
        chase(modelGroup, found);
        return found;
    }
    // (in hyperspace, or not brought in yet)
    const waiting = () => modelGroup.arrived === false || modelGroup.jumping;
    let idleSteps = 0;     // since there was last an enemy about

    // its job is over once the shuttle it is after is gone: it breaks off
    // and escapes, rather than going on to whatever else is about
    function escortLost() {
        if(modelConfiguration.dogfight || modelConfiguration.disableTarget) return false;
        if(isAlive(getShipByDesignation(modelConfiguration.escortTarget))) return false;
        fsm.transition('withdraw');
        return true;
    }

    // a point continuing straight through/past the target's CURRENT position,
    // fixed once the run is within passRange of it — flying at a fixed point
    // beyond the target, rather than re-aiming at its live position every
    // frame, is what turns this into an actual strafing run. Chasing the
    // live position every frame (the old approach) degenerates into pure
    // pursuit, which just orbits tightly around a target that's slow or
    // stationary (e.g. the shuttle sitting docked) instead of passing by it.
    function getAttackWaypoint(target, through = target && target.position) {
        if(!target) return null;

        const toTarget = new THREE.Vector3().subVectors(through, modelGroup.position);
        const dist = toTarget.length();
        toTarget.normalize();

        const clearance = 150 + Math.random() * 100;
        const farPoint = modelGroup.position.clone().addScaledVector(toTarget, dist + clearance);

        // small lateral/vertical jitter so repeated passes don't all thread
        // the exact same line
        const perp = new THREE.Vector3(-toTarget.z, 0, toTarget.x);
        farPoint.addScaledVector(perp, (Math.random() - 0.5) * 60);
        farPoint.y += (Math.random() - 0.5) * 40;

        return farPoint;
    }

    // fly well clear of the target before looping back for another pass —
    // re-picking a new attack waypoint immediately after the old one is
    // reached would just turn back into tight circling
    function getEgressWaypoint(target) {
        if(!target) return null;

        const center = target.position;
        const angle = Math.random() * Math.PI * 2;
        const radius = EGRESS_RADIUS + Math.random() * 80;

        return new THREE.Vector3(
            center.x + Math.cos(angle) * radius,
            center.y + (Math.random() - 0.5) * 120,
            center.z + Math.sin(angle) * radius
        );
    }

    const APPROACH_ARRIVE_THRESHOLD = 150;
    const WITHDRAW_ARRIVE_THRESHOLD = 150;

    let attackWaypoint = null;

    // where the target will be when this ship gets there, from how it moved
    // since the last step
    // the run breaks off this near: the original's 0x1400 from a small craft
    // (about 18 here), doubled unless it is a tail chase (ai_states m12); at
    // 120 they hardly fired inside the original's gun range of 115
    const BREAK_RANGE = 18;
    const passRange = target => {
        const away = noseOf(target).dot(target.position.clone().sub(modelGroup.position).normalize());
        return away > 0.5 ? BREAK_RANGE : BREAK_RANGE * 2;   // behind it, it flying on: a tail chase
    };
    let tracked = null;   // { target, position } at the last step
    function leadPoint(target, range) {
        const motion = tracked && tracked.target === target
            ? target.position.clone().sub(tracked.position) : new THREE.Vector3();
        tracked = { target, position: target.position.clone() };
        const speed = Math.max(flightOf(modelGroup, modelConfiguration.speed).speed, 0.01);
        const steps = Math.min(range / speed, 600);   // no further ahead than 600 steps
        return target.position.clone().addScaledVector(motion, steps);
    }
    let egressWaypoint = null;
    let leaving = false;   // at its hyperspace point

    // No one to fight: fly the patrol (modelConfiguration.patrol, waypoints
    // looped, as the original's squadrons circle their station), or else
    // circle where it started
    // (a point may name a nav buoy: flown to wherever it is, ai/routePoints.js)
    const patrolPoints = modelConfiguration.patrol || [];
    const patrolAt = new THREE.Vector3();
    let patrolLeg = 0;
    function patrol() {
        if(handleShipCollision()) return;
        // the player's side, with nothing left to attack, goes to the dock ship
        const dock = homeShip(scene, modelGroup);
        if(dock) { fly(stationBy(dock, modelGroup, scene), 0.5); return; }
        if(!patrolPoints.length) {
            const home = modelConfiguration.position;
            fly(new THREE.Vector3(home.x, home.y, home.z), 0.5);
            return;
        }
        const named = patrolPoints[patrolLeg % patrolPoints.length];
        const point = routePoint(scene, named, patrolAt);
        if(!point) { patrolLeg++; return; }
        fly(point, 0.75);
        if(modelGroup.position.distanceTo(point) < 60 + reachOf(scene, named)) patrolLeg++;
    }

    fsm = new FiniteStateMachine({

        // holds station off at the system's edge, hidden and off the
        // targeting scope (see ModelLoader's arrived flag), until the
        // escorted shuttle is cleared to launch
        holding: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering HOLDING — awaiting intercept order`);
            },
            update: () => {}
        },

        // in hyperspace, coming or going: Hyperspace moves the ship
        jumping: {
            enter: () => {},
            update: () => {}
        },

        // the initial "hyperspace in" leg — heads for the transport
        // (spawnTrigger's ship) rather than the shuttle's live position,
        // specifically to avoid flying straight at the ISD the shuttle is
        // still parked at when this begins (see the top-of-file comment)
        approach: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering APPROACH`);
            },
            update: () => {
                if(escortLost()) return;
                if(handleShipCollision()) return;

                const anchor = getShipByDesignation(modelConfiguration.spawnTrigger);
                // (the transport may be gone, or have jumped out, by now)
                if(!anchor || anchor.arrived === false) { fsm.transition("attack"); return; }

                fly(anchor);

                if(modelGroup.position.distanceTo(anchor.position) < APPROACH_ARRIVE_THRESHOLD) {
                    fsm.transition("attack");
                }
            }
        },

        attack: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering ATTACK`);
                attackWaypoint = null;
                tracked = null;
                gunsight.update(null);
                hitsThisRun = 0;
                breakSteps = 0;
            },
            update: () => {
                if(waiting()) return;
                if(escortLost()) return;
                if(handleShipCollision()) return;

                const target = pickTarget();
                if(!target) {
                    // no one for it: its wings stay as they are while there is any enemy in the battle
                    idleSteps = enemiesAbout(scene, modelGroup) ? 0 : idleSteps + 1;
                    if(idleSteps * stepSeconds() > FOLD_AFTER) foils.fold();
                    patrol();
                    return;
                }
                idleSteps = 0;

                // (an ace stays on longer: pilotSkill.js#combatFor's nerve)
                if(hitsThisRun >= Math.max(1, RUN_HITS + combatOf(modelGroup).nerve)) {
                    breakSteps = Math.round(BREAK_STEPS[0] + Math.random() * BREAK_STEPS[1]);
                    fsm.transition("egress");
                    return;
                }

                const range = distanceTo(modelGroup, target);
                if(range < WARHEAD_RUN_RANGE) foils.open();   // the attack run
                // close in on where the target is going, then fly on through
                // past it: a point fixed only now, so a stopped target is
                // passed rather than circled, and a moving one is still caught
                const lead = attackWaypoint ? null : leadPoint(target, range);
                if(lead && range < passRange(target)) attackWaypoint = getAttackWaypoint(target, lead);
                gunsight.update(target);
                const aim = attackWaypoint
                    || (shootsToHit() && range < LEAD_RANGE ? boltLead(modelGroup, target, gunsight.motion(), boltSpeed) : lead);

                // 75% within range with warheads to launch, as in the original;
                // full speed to catch up: not closing on it, or out to disable
                // it (no warheads at a craft to be taken alive), where 75% of a
                // gunboat is no faster than a shuttle
                const closing = lastRange === null || range < lastRange;
                lastRange = range;
                const warheadRun = modelGroup.warheads > 0 && warheadTarget(target) && !modelGroup.ionCannons && closing && range < WARHEAD_RUN_RANGE;
                fly(aim, warheadRun ? 0.75 : 1);

                // (no warheads at a craft that is to be taken alive)
                if(!modelGroup.ionCannons && warheadAttack.update(target)) {
                    console.log(`${modelGroup.designation} X-WING warhead away at ${target.designation || target.name} — ${modelGroup.warheads} left`);
                }

                if(gunsOn(target)) {
                    // re-checked before each shot in the burst, so it stops firing
                    // if the target slips out of the cone mid-burst
                    NpcControls(scene, modelGroup, modelConfiguration, "burstFire", -1, cm, audio, laser,
                        () => gunsOn(target));
                }

                if(attackWaypoint && modelGroup.position.distanceTo(attackWaypoint) < ATTACK_ARRIVE_THRESHOLD) {
                    fsm.transition("egress");
                }
            }
        },

        egress: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering EGRESS`);
                egressWaypoint = breakSteps > 0 ? breakawayPoint(pickTarget()) : getEgressWaypoint(pickTarget());
            },
            update: () => {
                if(waiting()) return;
                if(escortLost()) return;
                if(handleShipCollision()) return;

                // hit too often on the pass: away at full throttle until the time is up
                if(breakSteps > 0) {
                    fly(egressWaypoint);
                    if(--breakSteps <= 0) fsm.transition("attack");
                    return;
                }

                if(!egressWaypoint) {
                    fsm.transition("attack");
                    return;
                }

                fly(egressWaypoint);

                // far enough from where the target is now to turn back in: a
                // moving target has left the egress point behind
                if(modelGroup.position.distanceTo(egressWaypoint) < EGRESS_ARRIVE_THRESHOLD
                    || distanceTo(modelGroup, pickTarget()) > EGRESS_RADIUS) {
                    fsm.transition("attack");
                }
            }
        },

        // the shuttle made it home safe with the rebels — break off and
        // return to the point this flight originally hyperspaced in from,
        // then jump out (see the SHUTTLE_DOCKED subscription below)
        withdraw: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering WITHDRAW — returning to hyperspace point`);

                // gated to one ship so the flight's three fighters don't each
                // pop their own duplicate toast — same convention as the
                // arrival toast/FighterFSM's logEvent
                if(modelGroup.designation === 'RED_LEADER') {
                    showToast('REBEL X-WINGS RETREATING — BREAKING OFF ATTACK');
                }

                // S-foils closed for the cruise back to the hyperspace point
                foils.fold();
                leaving = false;

            },
            update: () => {
                if(handleShipCollision()) return;

                const home = modelConfiguration.position;
                const target = new THREE.Vector3(home.x, home.y, home.z);
                if(modelGroup.position.distanceTo(target) < WITHDRAW_ARRIVE_THRESHOLD) leaving = true;
                // (there, but never into hyperspace with its wings still open: straight on until they are in)
                fly(leaving ? modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 100) : target);

                if(leaving && foils.folded()) {
                    console.log(`${modelGroup.designation} X-WING departed — jumping to hyperspace`);
                    fsm.transition("jumping");
                    hyperspace.depart(modelGroup, { speed: perSecond(flightOf(modelGroup, modelConfiguration.speed).speed) }, () => {
                        fsm.transition("departed");
                        EventBus.post(events.SHIP_DEPARTED, {
                            designation: modelGroup.designation,
                            name: modelGroup.name,
                            faction: modelGroup.faction,
                        });
                    });
                }
            }
        },

        // gone for good — left on the targeting scope's exclusion list and
        // out of the render, same as a ship that hasn't hyperspaced in yet
        departed: {
            enter: () => {},
            update: () => {}
        },

    }, modelConfiguration.dogfight || modelConfiguration.disableTarget ? "attack" : "holding");


    EventBus.subscribe(events.SHUTTLE_DOCKED, ({ designation }) => {
        if(runId !== latestRunIdByDesignation.get(modelGroup.designation)) return;
        if(designation !== modelConfiguration.escortTarget) return;
        if(fsm.state === 'holding' || fsm.state === 'jumping' || fsm.state === 'withdraw' || fsm.state === 'departed') return;

        fsm.transition('withdraw');
    });

    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ designation }) => {
        if(runId !== latestRunIdByDesignation.get(modelGroup.designation)) return;
        if(fsm.state !== 'holding' || designation !== modelConfiguration.spawnTrigger) return;

        // gated to one ship so the flight's three fighters don't each pop
        // their own duplicate toast — same convention as FighterFSM's logEvent
        if(modelGroup.designation === 'RED_LEADER') {
            showToast('WARNING: REBEL X-WINGS DETECTED — INTERCEPT COURSE');
        }

        // streak in toward the transport; visible and on the targeting scope
        // once out of hyperspace
        const anchor = getShipByDesignation(modelConfiguration.spawnTrigger);
        if(anchor) faceToward(modelGroup, anchor.position);
        fsm.transition('jumping');
        hyperspace.arrive(modelGroup, {
            speed: perSecond(modelConfiguration.speed),
            delay: modelGroup.designation === 'RED_LEADER' ? 0 : 0.2 + Math.random() * 0.5,
        }, () => {
            fsm.transition('approach');
        });
    });

    return fsm;
};
