import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import NpcControls from "../controls/NpcControls.js";
import { flightOf, steerClear } from "../controls/pilot.js";
import { easing, noseOf } from "../controls/flight.js";
import { shipContact } from "./shipContact.js";
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";

// EventBus has no unsubscribe, and this factory re-subscribes on every mission
// (re)play — without a run guard, replaying the mission would stack duplicate
// closures, each capable of firing an old scene's fsm.transition (see the
// identical guard in MissionObjectives.js)
let latestRunId = 0;
const UP = new THREE.Vector3(0, 1, 0);
const DOCKED_FACING = new THREE.Quaternion();   // level, nose to -Z, as it starts in the hangar

export default ({ scene, modelGroup, modelConfiguration, collisionManager, audio, laser, wingsUp, wingsDown }) => {
    const runId = ++latestRunId;
    const cm = collisionManager;
    let fsm;

    // Shuttles with a dockTarget run a scripted round trip: start docked at the
    // ISD, wait for clearance, fly out and dock at the target, then fly back and
    // dock at the ISD for good. Shuttles without one keep the original ambient
    // behavior — an endless patrol loop docking at the ISD over and over.
    const scriptedDocking = !!modelConfiguration.dockTarget;

    function getShipByDesignation(designation) {
        if(!designation) return null;
        let found = null;
        scene.children.forEach(child => {
            if(child.designation === designation) found = child;
        });
        return found;
    }

    // older configs (e.g. the multiplayer shuttle) don't set homeDesignation,
    // so fall back to matching the one ISD in the scene by model name
    function getISDByName() {
        let isd = null;
        scene.children.forEach(child => {
            if(child.name === 'ISD') isd = child;
        });
        return isd;
    }

    function getHomeShip() {
        return modelConfiguration.homeDesignation
            ? getShipByDesignation(modelConfiguration.homeDesignation)
            : getISDByName();
    }

    // Once the target is destroyed, where it was stands in for it, so a shuttle
    // alongside can still undock and leave (see abortBoarding)
    let lostTarget = null;

    function getTargetShip() {
        return getShipByDesignation(modelConfiguration.dockTarget) || lostTarget;
    }

    // the ISD is scaled roughly 40x a transport, so its dock/patrol offsets
    // need to be an order of magnitude larger or the shuttle ends up hovering
    // deep inside the hull instead of alongside the docking bay
    function homePatrolY(ship) { return ship.position.y - 20; }
    function homeDockY(ship)   { return ship.position.y + 30; }
    function homePatrolZ(ship) { return ship.position.z - 20; }

    // docking-cycle offsets for TRANSPORT_A — the dock point needs to clear
    // the transport's hull (the GR-75 model is much bigger than its "scale: 1"
    // suggests), so the shuttle holds station clear of the ship rather than
    // flying into it. patrolY sits just under dockY (rather than well below
    // it, like the ISD's offsets do) so the DEPART/RETURN approach — which
    // passes close alongside the hull in X/Z on its way to/from the dock
    // point — stays above the hull the whole time instead of only clearing
    // it in the final RISE climb.
    function targetPatrolY(ship) { return ship.position.y + 8; }
    function targetDockY(ship)   { return ship.position.y + 10; }
    function targetPatrolZ(ship) { return ship.position.z - 5; }

    const ANCHOR = {
        home: {
            getShip: getHomeShip,
            patrolY: homePatrolY,
            dockY: homeDockY,
            patrolZ: homePatrolZ,
            riseZOffset: -80,
            waypointA: ship => new THREE.Vector3(ship.position.x + 1000, homePatrolY(ship), homePatrolZ(ship)),
            waypointB: ship => new THREE.Vector3(ship.position.x - 15, homePatrolY(ship), homePatrolZ(ship) - 80),
        },
        target: {
            getShip: getTargetShip,
            patrolY: targetPatrolY,
            dockY: targetDockY,
            patrolZ: targetPatrolZ,
            riseZOffset: -25,
            waypointA: ship => new THREE.Vector3(ship.position.x - 40, targetPatrolY(ship), targetPatrolZ(ship)),
            waypointB: ship => new THREE.Vector3(ship.position.x - 15, targetPatrolY(ship), targetPatrolZ(ship) - 20),
        },
    };

    function distanceTo(meshA, target) {
        if(!meshA || !target) return Infinity;
        const targetPos = target.isVector3 ? target : target.position;
        return meshA.position.distanceTo(targetPos);
    }

    // The target was destroyed: go home from wherever the run had got to
    function abortBoarding() {
        // still at home, or already on the way back
        if(fsm.state === 'holding' || (headingTo !== 'target' && fsm.state !== 'docked')) return;
        console.log(`${modelGroup.designation} SHUTTLE lost its transport during ${fsm.state} — returning home`);

        const leavingHome = dockedAt === 'home' && (fsm.state === 'lower' || fsm.state === 'turnToDepart');
        setHeadingTo('home');
        if(fsm.state === 'docked') {
            boardingAborted = true;
            fsm.transition('lower');
        } else if(fsm.state === 'rise') {
            boardingAborted = true;
            dockedAt = 'target';
            fsm.transition('lower');
        } else if(leavingHome) {
            fsm.transition('rise');      // back up to the dock
        } else {
            fsm.transition('return');    // in flight: straight to the home approach
        }
    }

    const ARRIVE_THRESHOLD = 20;
    const HOME_DOCK_WAIT    = 20000; // legacy ambient patrol loop, unchanged
    const TARGET_DOCK_WAIT  = 60000; // ~1 minute alongside the boarded transport

    // which anchor the shuttle is currently docked at / currently flying toward
    let dockedAt = 'home';
    let headingTo = scriptedDocking ? null : 'home';
    let waypointA = null;
    let waypointB = null;
    let dockTimer = 0;
    let dockTimerActive = false;
    let boardingAborted = false;   // the target was destroyed before the boarding was done

    function initWaypoints(which) {
        if(!which || waypointA) return;
        const ship = ANCHOR[which].getShip();
        if(!ship) return;
        waypointA = ANCHOR[which].waypointA(ship);
        waypointB = ANCHOR[which].waypointB(ship);
    }

    function setHeadingTo(which) {
        headingTo = which;
        waypointA = null;
        waypointB = null;
    }

    // In flight the shuttle flies the player's flight model with the computer
    // pilot (pilot.js), like the fighters; its speed and stick are in
    // modelGroup.userData.flight. On and off a dock it hovers.
    const top = () => modelConfiguration.speed;
    const flight = () => flightOf(modelGroup, top());

    // one step toward a point at a share of top speed. Touching another ship
    // pushes it off and turns it away for a moment, as the fighters do; not
    // the Star Destroyer it flies from, whose hangar it climbs into. (On and
    // off a dock it hovers alongside and is not tested.) Bumping the floor
    // turns it up and away.
    function fly(point, throttle = 1) {
        modelConfiguration.throttle = throttle;
        const away = shipContact(scene, modelGroup, [getHomeShip(), getISDByName()]);
        if(away) {
            modelGroup.position.addScaledVector(away, top() * 2);
            steerClear(modelGroup, away, top());
        }
        if(NpcControls(scene, modelGroup, modelConfiguration, "fly", -1, cm, audio, laser, point)) {
            steerClear(modelGroup, UP, top());
        }
    }

    // the original's docking approach: full speed, half within SLOW_RANGE of
    // the approach point, a quarter within CREEP_RANGE, then it stops
    const SLOW_RANGE = 150;
    const CREEP_RANGE = 60;
    const STOPPED = 0.05;   // share of top speed: slow enough to start the climb to the dock
    const approachThrottle = distance => distance > SLOW_RANGE ? 1 : distance > CREEP_RANGE ? 0.5 : 0.25;

    // stopped: no speed, and no stick left over for when it flies again
    function hover() {
        const f = flight();
        f.speed = 0;
        f.stick.set(0, 0, 0);
        f.steering.set(0, 0, 0);
        f.clear = null;
    }

    // facing along `direction` with the wings level
    function levelFacing(direction) {
        const flat = new THREE.Vector3(direction.x, 0, direction.z);
        if(flat.lengthSq() < 1e-6) return modelGroup.quaternion.clone();
        // the nose is -Z, and lookAt points +Z from the eye away from the target
        const facing = new THREE.Matrix4().lookAt(new THREE.Vector3(), flat.normalize(), UP);
        return new THREE.Quaternion().setFromRotationMatrix(facing);
    }

    // turns smoothly toward an orientation, most of the way in `seconds`;
    // gives the angle still to go
    function turnTo(facing, seconds) {
        modelGroup.quaternion.slerp(facing, easing(seconds));
        return modelGroup.quaternion.angleTo(facing);
    }

    fsm = new FiniteStateMachine({

        // shuttle sits docked at the ISD until the player has identified the
        // ship it's meant to board (the freighter suspected of carrying
        // rebel contraband) — only then is it cleared to launch
        holding: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering HOLDING — awaiting inspection clearance`);
                hover();
            },
            update: () => {}
        },

        depart: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering DEPART`);
                initWaypoints(headingTo);
            },
            update: () => {
                initWaypoints(headingTo);
                if(!waypointA) return;

                // slowing by the way still to go to the approach point, past this leg
                fly(waypointA, approachThrottle(distanceTo(modelGroup, waypointA) + waypointA.distanceTo(waypointB)));

                if(distanceTo(modelGroup, waypointA) < ARRIVE_THRESHOLD) {
                    fsm.transition("return");
                }
            }
        },

        return: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering RETURN`);
                initWaypoints(headingTo);
            },
            update: () => {
                if(!waypointB) return;

                fly(waypointB, approachThrottle(distanceTo(modelGroup, waypointB)));

                if(distanceTo(modelGroup, waypointB) < ARRIVE_THRESHOLD) {
                    fsm.transition("slowDown");
                }
            }
        },

        slowDown: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering SLOW_DOWN`);
            },
            // throttle off, coasting to a stop straight ahead with the wings
            // coming level
            update: () => {
                const ahead = noseOf(modelGroup);
                ahead.y = 0;
                if(ahead.lengthSq() < 1e-6) ahead.copy(noseOf(modelGroup));
                fly(modelGroup.position.clone().addScaledVector(ahead.normalize(), 100), 0);

                if(flight().speed < top() * STOPPED) {
                    hover();
                    fsm.transition("rise");
                }
            }
        },

        rise: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering RISE`);
                wingsUp();
                hover();
            },
            update: () => {
                const anchor = ANCHOR[headingTo];
                const ship = anchor && anchor.getShip();
                if(!ship) return;

                const riseTarget = new THREE.Vector3(
                    ship.position.x,
                    anchor.dockY(ship),
                    anchor.patrolZ(ship) + anchor.riseZOffset
                );

                const dist = modelGroup.position.distanceTo(riseTarget);

                if(dist > 1) {
                    const step = new THREE.Vector3()
                        .subVectors(riseTarget, modelGroup.position)
                        .normalize()
                        .multiplyScalar(modelConfiguration.speed * 0.25);
                    modelGroup.position.add(step);
                }

                // settles into the dock's orientation: level, nose to -Z
                turnTo(DOCKED_FACING, 2);

                if(dist < 2) {
                    fsm.transition("docked");
                }
            }
        },

        docked: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering DOCKED at ${headingTo}`);
                dockedAt = headingTo;
                hover();

                if(!scriptedDocking) {
                    // legacy ambient loop: always heads back to the same anchor
                    setHeadingTo('home');
                    dockTimer = Date.now() + HOME_DOCK_WAIT;
                    dockTimerActive = true;
                } else if(dockedAt === 'target') {
                    // on the transport: the boarding party goes across (a radio cue)
                    EventBus.post(events.SHUTTLE_BOARDING, { designation: modelGroup.designation });
                    setHeadingTo('home');
                    dockTimer = Date.now() + TARGET_DOCK_WAIT;
                    dockTimerActive = true;
                } else {
                    // back home for good — stay docked, no further departure
                    headingTo = null;
                    dockTimerActive = false;

                    // tells MissionObjectives the escort/boarding run is
                    // actually finished, not just that the transport was
                    // identified — the shuttle still has to make it home
                    if(scriptedDocking) {
                        EventBus.post(events.SHUTTLE_DOCKED, { designation: modelGroup.designation });

                        // the run is over — despawn shortly after so the
                        // docking itself is still visible for a moment
                        // rather than vanishing the instant it arrives.
                        // Reuses the same arrived flag ModelLoader/
                        // InterceptorFSM use to hide/exclude a ship from
                        // targeting, so the shuttle drops off the target
                        // cycle exactly like a ship that hasn't arrived yet.
                        setTimeout(() => {
                            if(runId !== latestRunId) return;
                            modelGroup.visible = false;
                            modelGroup.arrived = false;
                        }, 3000);
                    }
                }
            },
            update: () => {
                turnTo(DOCKED_FACING, 2);
                if(dockTimerActive && Date.now() > dockTimer) {
                    fsm.transition("lower");
                }
            }
        },

        lower: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering LOWER`);
                hover();
                wingsDown();
                // precompute the next leg's waypoints so LOWER can start
                // turning toward them while still descending off the dock
                initWaypoints(headingTo);

                // undocking from the boarded transport — the inspection party
                // is now aboard with the rebel sympathizers found on the manifest,
                // so the shuttle's own cargo readout should reflect its prisoners
                // for the trip home (see TARGET_IDENTIFIED / target-computer cargo readout)
                if(scriptedDocking && dockedAt === 'target' && !boardingAborted) {
                    modelGroup.cargo = 'Captured Rebels';
                }
            },
            update: () => {
                const anchor = ANCHOR[dockedAt];
                const ship = anchor && anchor.getShip();
                if(!ship) return;

                const lowerTarget = new THREE.Vector3(
                    ship.position.x,
                    anchor.patrolY(ship),
                    anchor.patrolZ(ship) + anchor.riseZOffset
                );

                const dist = modelGroup.position.distanceTo(lowerTarget);

                if(dist > 1) {
                    const step = new THREE.Vector3()
                        .subVectors(lowerTarget, modelGroup.position)
                        .normalize()
                        .multiplyScalar(modelConfiguration.speed * 0.25);
                    modelGroup.position.add(step);
                }

                // rotate toward the next waypoint while lowering
                if(waypointA) {
                    turnTo(levelFacing(waypointA.clone().sub(modelGroup.position)), 4);
                }

                if(dist < 2) {
                    fsm.transition("turnToDepart");
                }
            }
        },

        turnToDepart: {
            enter: () => {
                console.log(`${modelGroup.designation} SHUTTLE entering TURN_TO_DEPART`);
                initWaypoints(headingTo);
            },
            update: () => {
                initWaypoints(headingTo);
                if(!waypointA) return;

                const left = turnTo(levelFacing(waypointA.clone().sub(modelGroup.position)), 2);

                if(left < 0.05) {
                    // pulls away at 30% and the engines take it up from there
                    flight().speed = top() * 0.3;
                    fsm.transition("depart");
                    // clear of the transport and under way: the convoy may go
                    // (see TransportArrivalManager)
                    if(scriptedDocking && dockedAt === 'target' && !boardingAborted) {
                        EventBus.post(events.SHUTTLE_LEFT_TRANSPORT, { designation: modelGroup.designation });
                    }
                }
            }
        },

    }, scriptedDocking ? "holding" : "depart");

    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ designation }) => {
        if(runId !== latestRunId) return;
        if(fsm.state !== 'holding' || designation !== modelConfiguration.dockTarget) return;
        setHeadingTo('target');
        fsm.transition('lower');
    });

    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation }) => {
        if(runId !== latestRunId || !scriptedDocking || designation !== modelConfiguration.dockTarget) return;
        // posted before the ship is taken out of the scene
        const target = getTargetShip();
        if(target) lostTarget = { position: target.position.clone() };
        abortBoarding();
    });

    return fsm;
};
