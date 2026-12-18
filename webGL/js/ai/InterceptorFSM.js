import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import NpcControls from "../controls/NpcControls.js";
import { flightOf, steerClear } from "../controls/pilot.js";
import { perSecond } from "../data/handling.js";
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { showToast } from "../HUD/hud.js";
import { faceToward } from "../sceneSubjects/Hyperspace.js";
import createWarheadAttack from "./warheadAttack.js";
import { findPlayer, shipContact } from "./shipContact.js";
import { firstHit } from "../utils/meshRaycast.js";
import { sizeClass } from "../data/shipStats.js";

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
export default ({ scene, modelGroup, modelConfiguration, collisionManager, audio, laser, wingsUp, wingsDown, warheads, hyperspace }) => {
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
        return NpcControls(scene, modelGroup, modelConfiguration, "fly", -1, cm, audio, laser, target);
    }

    // the escorted shuttle is the fixed intercept target — that's the whole
    // point of the run — so keep flying at and firing on it as long as it's
    // alive. Once it is gone the flight escapes (escortLost); the player is
    // only a stopgap for the step in between.
    function pickTarget() {
        if(modelConfiguration.dogfight) return nearestImperial();
        const escort = getShipByDesignation(modelConfiguration.escortTarget);
        if(isAlive(escort)) return escort;

        const player = getPlayer();
        return isAlive(player) ? player : null;
    }

    const FIRE_RANGE = 750; // fire from farther out rather than waiting until right on top of the target
    const FIRE_COS_ANGLE = 0.8; // ~37 degrees off boresight counts as "aimed" — wider cone opens fire sooner in the approach
    const ATTACK_ARRIVE_THRESHOLD = 30;
    const EGRESS_ARRIVE_THRESHOLD = 40;
    const EGRESS_RADIUS = 180; // just far enough to break the pass and turn back in, not a long disengage

    function isAimedAt(target) {
        if(!target || distanceTo(modelGroup, target) > FIRE_RANGE) return false;

        const matrix = new THREE.Matrix4().makeRotationFromEuler(modelGroup.rotation);
        // the nose is -Z: bolts fly that way (LaserCannons), and so does the
        // ship (pilot.js). +Z here tested the tail
        const forward = new THREE.Vector3(0, 0, -1).applyMatrix4(matrix).normalize();
        // aim at the ship itself (its bounding-box centre), not its model origin
        const centre = new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3());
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
            && fireRay.ray.intersectsSphere(new THREE.Box3().setFromObject(other).getBoundingSphere(sphere))
            && firstHit(other, fireRay));
        fireRay.far = Infinity;
        return !blocked;
    }

    // A dogfighter (modelConfiguration.dogfight: the academy's combat exam)
    // has no shuttle to chase: it fights from the start, whoever is nearest
    // of the player and the Imperial fighters with them
    function nearestImperial() {
        let best = null, bestRange = Infinity;
        scene.children.forEach(ship => {
            if(ship.faction !== 'IMPERIAL' || !isAlive(ship) || ship.visible === false || ship.arrived === false) return;
            if(sizeClass(ship.name) !== 0) return;   // fighters and shuttles, not the station
            const range = distanceTo(modelGroup, ship);
            if(range < bestRange) { best = ship; bestRange = range; }
        });
        return best;
    }
    // (in hyperspace, or not brought in yet). A dogfighter is in the fight
    // from the start: S-foils to attack position as it first flies (not
    // while it is being built: ModelLoader's wing animation isn't ready yet)
    let foilsSet = !modelConfiguration.dogfight;
    const waiting = () => {
        if(modelGroup.arrived === false || modelGroup.jumping) return true;
        if(!foilsSet) { foilsSet = true; wingsDown(); }
        return false;
    };

    // its job is over once the shuttle it is after is gone: it breaks off
    // and escapes, rather than going on to whatever else is about
    function escortLost() {
        if(modelConfiguration.dogfight) return false;
        if(isAlive(getShipByDesignation(modelConfiguration.escortTarget))) return false;
        fsm.transition('withdraw');
        return true;
    }

    // a point continuing straight through/past the target's CURRENT position,
    // fixed once the run is within PASS_RANGE of it — flying at a fixed point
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
    const PASS_RANGE = 120;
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
            },
            update: () => {
                if(waiting()) return;
                if(escortLost()) return;
                if(handleShipCollision()) return;

                const target = pickTarget();
                if(!target) return;

                const range = distanceTo(modelGroup, target);
                // close in on where the target is going, then fly on through
                // past it: a point fixed only now, so a stopped target is
                // passed rather than circled, and a moving one is still caught
                const lead = attackWaypoint ? null : leadPoint(target, range);
                if(lead && range < PASS_RANGE) attackWaypoint = getAttackWaypoint(target, lead);
                const aim = attackWaypoint || lead;

                // 75% within range with warheads to launch, as in the original;
                // full speed to catch up
                fly(aim, modelGroup.warheads > 0 && range < FIRE_RANGE ? 0.75 : 1);

                if(warheadAttack.update(target)) {
                    console.log(`${modelGroup.designation} X-WING warhead away at ${target.designation || target.name} — ${modelGroup.warheads} left`);
                }

                if(isAimedAt(target)) {
                    // re-checked before each shot in the burst, so it stops firing
                    // if the target slips out of the cone mid-burst
                    NpcControls(scene, modelGroup, modelConfiguration, "burstFire", -1, cm, audio, laser,
                        () => isAimedAt(target));
                }

                if(attackWaypoint && modelGroup.position.distanceTo(attackWaypoint) < ATTACK_ARRIVE_THRESHOLD) {
                    fsm.transition("egress");
                }
            }
        },

        egress: {
            enter: () => {
                console.log(`${modelGroup.designation} X-WING entering EGRESS`);
                egressWaypoint = getEgressWaypoint(pickTarget());
            },
            update: () => {
                if(waiting()) return;
                if(escortLost()) return;
                if(handleShipCollision()) return;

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
                wingsUp();

            },
            update: () => {
                if(handleShipCollision()) return;

                const home = modelConfiguration.position;
                const target = new THREE.Vector3(home.x, home.y, home.z);
                fly(target);

                if(modelGroup.position.distanceTo(target) < WITHDRAW_ARRIVE_THRESHOLD) {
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

    }, modelConfiguration.dogfight ? "attack" : "holding");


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
            // S-foils into attack position — same play-half-of-"Take 01" trick
            // ModelLoader wires up for the shuttle's wings
            wingsDown();
            fsm.transition('approach');
        });
    });

    return fsm;
};
