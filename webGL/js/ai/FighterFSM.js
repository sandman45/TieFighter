import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import NpcControls, { combatOf } from "../controls/NpcControls.js";
import { flightOf, steerClear } from "../controls/pilot.js";
import { noseOf } from "../controls/flight.js";
import { perSecond } from "../data/handling.js";
import { NO_FOILS, FOILS_RANGE, enemiesAbout } from "./foils.js";
import { showToast } from "../HUD/hud.js";
import { faceToward } from "../sceneSubjects/Hyperspace.js";
import createWarheadAttack, { warheadTarget } from "./warheadAttack.js";
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { firstHit } from '../utils/meshRaycast.js';
import { GUN_RANGE } from "./turrets.js";
import { findPlayer, shipContact } from "./shipContact.js";
import { sizeClass, hitsToBreakOff, hasHyperdrive, isStarDestroyer } from "../data/shipStats.js";
import { boxOf } from "../utils/shipBox.js";
import { spaced } from "./spacing.js";
import { homeShip, stationBy } from "./home.js";
import { hostile } from "../data/sides.js";

// EventBus has no unsubscribe and this factory runs again on every mission
// replay, so each subscription checks it belongs to the latest run for its
// ship (same guard as InterceptorFSM)
const latestRunIdByDesignation = new Map();
// how close to its arrival point a retreating fighter must get before it jumps
const WITHDRAW_ARRIVE_THRESHOLD = 30;
// seconds into the mission that the first fighter drops out of hyperspace: late
// enough for the player to be looking
const ARRIVE_DELAY = 2;

export default ({ scene, modelGroup, modelConfiguration, collisionManager, audio, laser, foils = NO_FOILS, warheads, hyperspace }) => {
    const cm = collisionManager;
    const runId = (latestRunIdByDesignation.get(modelGroup.designation) || 0) + 1;
    latestRunIdByDesignation.set(modelGroup.designation, runId);
    // torpedo runs on the ISD: lock on during the attack, launch when locked
    // a pair of warheads a run, then round again for the next pair
    const warheadAttack = createWarheadAttack({ modelGroup, warheads, perPass: 2, gapMs: 1000 });
    let fsm;

    // gated to one ship for now so the console isn't flooded by all three
    // Y-Wings at once — change/remove the designation check to widen this
    function logEvent(msg) {
        if(modelGroup.designation === 'GOLD_LEADER') {
            console.log(`[${modelGroup.designation}] ${msg}`);
        }
    }

    function vecStr(v) {
        return v ? `(${v.x.toFixed(0)}, ${v.y.toFixed(0)}, ${v.z.toFixed(0)})` : 'null';
    }

    // What the flight makes its runs on: the ships its config names in
    // attackTarget (a designation or a list; the first still in the fight),
    // or else the Star Destroyer. (The name is from when it was always the ISD.)
    const attackTargets = [].concat(modelConfiguration.attackTarget || []);
    const gone = new Set();   // named targets that left by hyperspace
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation } = {}) => {
        if(runId === latestRunIdByDesignation.get(modelGroup.designation)) gone.add(designation);
    });
    const named = designation => scene.children.find(child => child.designation === designation);
    function getISD() {
        if(attackTargets.length) {
            for(const designation of attackTargets) {
                const ship = named(designation);
                if(ship && ship.hull > 0 && ship.arrived !== false && !ship.jumping) return ship;
            }
            return null;
        }
        let isd = null;
        scene.children.forEach(child => {
            if(isStarDestroyer(child.name) && child.hull > 0) isd = child;
        });
        return isd;
    }
    // every named target destroyed or gone (not merely yet to arrive)
    function targetsGone() {
        if(!attackTargets.length) return !getISD();
        return attackTargets.every(designation => {
            const ship = named(designation);
            return !ship || !(ship.hull > 0) || gone.has(designation);
        });
    }

    const getPlayer = () => findPlayer(scene);

    // the ISD this flight attacks is destroyed: nothing left to fight for, so
    // jump out from where the ship is (withdraw, escaping); a craft with no
    // hyperdrive (the TIEs) can't, and holds by its start instead
    let escaping = false;
    function targetLost() {
        if(getISD() || !targetsGone() || !hasHyperdrive(modelGroup.name)) return false;
        escaping = true;
        fsm.transition('withdraw');
        return true;
    }

    function distanceTo(meshA, meshB) {
        if(!meshA || !meshB) return Infinity;
        if(meshB.name === 'ISD' || sizeClass(meshB.name) > 0) {
            // the ISD is enormous — "distance to it" should mean distance to its
            // nearest hull surface, not its center, so fighters can engage whichever
            // part of the ship happens to be facing them rather than one fixed point
            return distanceToISDSurface(meshA, meshB);
        }
        return meshA.position.distanceTo(meshB.position);
    }

    function distanceToISDSurface(mesh, isd) {
        const box = boxOf(isd);
        const closest = new THREE.Vector3();
        box.clampPoint(mesh.position, closest);
        return mesh.position.distanceTo(closest);
    }

    // let a fighter fire only when a shot along its actual firing direction
    // (same convention LaserCannons.js uses) would genuinely connect with the
    // ISD's real hull geometry within weapons range. This raycasts against the
    // actual mesh triangles — same as LaserCannons.js's own precise hit test —
    // rather than the ISD's axis-aligned bounding box. The ISD is a wedge shape,
    // so its Box3 is necessarily much bigger than the visible hull (it has to
    // cover the full angled/tapered extent plus the bridge tower and nacelles),
    // which meant a ray could satisfy ray-vs-box while visually pointed at
    // empty space next to the ship — a hit on the invisible box, not the ship.
    function canHitISD(mesh, isd, maxRange) {
        // quick reject via the (cheap) bounding box before the precise raycast
        const box = boxOf(isd);
        const closest = new THREE.Vector3();
        box.clampPoint(mesh.position, closest);
        if(mesh.position.distanceTo(closest) >= maxRange) return false;

        // build the rotation matrix from the mesh's live .rotation, NOT .matrix —
        // .matrix is only refreshed during the render pass (updateMatrixWorld),
        // which runs after this step's flight (pilot.js) already changed .rotation,
        // so reading .matrix here would check last frame's heading, not this one
        const matrix = new THREE.Matrix4().makeRotationFromEuler(mesh.rotation);
        // bolts fly along the nose, -Z (LaserCannons negates +Z, and
        // ships fly along it). Checking +Z
        // tested the tail: a ship only opened fire once the ISD was behind it
        const fireDir = new THREE.Vector3(0, 0, -1).applyMatrix4(matrix).normalize();

        const raycaster = new THREE.Raycaster(mesh.position.clone(), fireDir, 0, maxRange);
        return !!firstHit(isd, raycaster);
    }

    // A point on the ISD's actual hull to make an attack run at, kept in the
    // ISD's own space so it moves with the ship. It is where a line from the
    // fighter toward a spot near the middle of the ship first meets the hull;
    // the spot is jittered so each run strikes a different part. Falls back to
    // the nearest point of the bounding box if the line finds no hull.
    function getHullAimPoint(isd, fromPosition) {
        isd.updateMatrixWorld(true);
        const box = boxOf(isd);
        const size = box.getSize(new THREE.Vector3());
        const spot = box.getCenter(new THREE.Vector3()).add(new THREE.Vector3(
            (Math.random() - 0.5) * size.x * 0.4,
            (Math.random() - 0.5) * size.y * 0.3,
            (Math.random() - 0.5) * size.z * 0.4
        ));
        const direction = spot.sub(fromPosition).normalize();
        const hits = new THREE.Raycaster(fromPosition.clone(), direction).intersectObject(isd, true);
        const world = hits.length > 0 ? hits[0].point.clone() : box.clampPoint(fromPosition, new THREE.Vector3());
        return isd.worldToLocal(world);
    }

    function hullAimWorld(isd) {
        isd.updateMatrixWorld(true);
        return isd.localToWorld(hullAim.clone());
    }

    function getISDCenter(isd) {
        const box = boxOf(isd);
        const center = new THREE.Vector3();
        box.getCenter(center);
        return center;
    }

    function getISDSize(isd) {
        const box = boxOf(isd);
        const size = new THREE.Vector3();
        box.getSize(size);
        return size;
    }

    function getAttackWaypoint(isd, fromPosition) {
        if(!isd) return null;
        const center = getISDCenter(isd);
        const size   = getISDSize(isd);
        const clearance = Math.max(size.x, size.z) / 2 + 400;

        if(fromPosition) {
            // aim straight at the ISD and continue out the far side — this
            // guarantees the pass threads close by the hull. An earlier version
            // picked the far waypoint with a wide (±63°) ANGULAR jitter around
            // the far-side bearing, but at long range even a modest angular
            // error becomes a huge lateral miss, so the ship would swing wide
            // around the ISD and never come close enough to actually fire.
            // A small FIXED-DISTANCE lateral offset instead keeps every pass
            // within a predictable distance of the hull regardless of how far
            // out the ship currently is
            const toCenter = new THREE.Vector3().subVectors(center, fromPosition);
            const distToCenter = toCenter.length();
            toCenter.normalize();

            const farPoint = fromPosition.clone().addScaledVector(toCenter, distToCenter + clearance);

            // the ISD is a tapered wedge — its actual mesh presents a much
            // narrower cross-section head-on than its bounding box (which has
            // to cover the full wingspan/length). A wide lateral offset here
            // reliably clears the coarse box-based range check but can miss
            // the real, narrower hull silhouette from a distance — which is
            // exactly why shots were only connecting once right on top of it.
            // Keep the jitter small so the pass threads through the actual hull
            const perp = new THREE.Vector3(-toCenter.z, 0, toCenter.x);
            farPoint.addScaledVector(perp, (Math.random() - 0.5) * 60); // ±30 units
            farPoint.y = center.y + (Math.random() - 0.5) * (size.y / 2 + 100);

            return farPoint;
        }

        // no known ship position (e.g. legacy callers) — fall back to a random
        // point on the safety ring around the ISD
        const angle = Math.random() * Math.PI * 2;
        const spread = 1 + Math.random() * 0.4;

        return new THREE.Vector3(
            center.x + Math.cos(angle) * clearance * spread,
            center.y + (Math.random() - 0.5) * (size.y / 2 + 150),
            center.z + Math.sin(angle) * clearance * spread
        );
    }

    // after breaking off a run: skim off the hull the way a strafing pass
    // does (the nose turned away from the ship's middle, if it points in)
    // and fly a good way out before anything else
    const BREAKAWAY_DISTANCE = 600;
    function getBreakawayWaypoint(isd) {
        const out = new THREE.Vector3().subVectors(modelGroup.position, getISDCenter(isd)).normalize();
        const along = noseOf(modelGroup);
        const into = along.dot(out);
        if(into < 0) along.addScaledVector(out, -2 * into);
        const direction = along.add(out).normalize();
        return modelGroup.position.clone().addScaledVector(direction, BREAKAWAY_DISTANCE);
    }

    function getEgressWaypoint(isd) {
        if(!isd) return null;
        const center = getISDCenter(isd);
        const size   = getISDSize(isd);

        // fly well clear of the ISD before looping back for another attack run,
        // on the side it is already on (within 45 degrees): a point anywhere
        // on the ring could mean crossing back over the ship to get there
        const radius = Math.max(size.x, size.z) / 2 + 500;
        const side   = Math.atan2(modelGroup.position.z - center.z, modelGroup.position.x - center.x);
        const angle  = side + (Math.random() - 0.5) * Math.PI / 2;

        return new THREE.Vector3(
            center.x + Math.cos(angle) * radius,
            center.y + (Math.random() - 0.5) * 80,
            center.z + Math.sin(angle) * radius
        );
    }

    function getFormWaypoint(isd) {
        if(!isd) return null;
        const center = getISDCenter(isd);
        const size   = getISDSize(isd);

        const angle = Math.random() * Math.PI * 2;
        const radius = (Math.max(size.x, size.z) / 2) + 100;

        return new THREE.Vector3(
            center.x + Math.cos(angle) * radius,
            center.y + (Math.random() - 0.5) * 40,
            center.z + Math.sin(angle) * radius
        );
    }


    function handleShipCollision(newWaypoint) {
        const away = shipContact(scene, modelGroup);
        if(!away) return false;

        logEvent('ship-to-ship collision — bouncing off');

        modelGroup.position.addScaledVector(away, modelConfiguration.speed * 2);
        steerClear(modelGroup, away, modelConfiguration.speed);
        // and flies on, turning away: without this a ship pinned in a
        // corner of a hull is only ever pushed, never steered out
        fly(modelGroup.position);

        if(newWaypoint) attackWaypoint = newWaypoint;
        return true;
    }

    // one step of the player's flight model toward a point or ship, at a share
    // of top speed
    function fly(target, throttle = 1) {
        modelConfiguration.throttle = throttle;
        // (turned away first from any of its own side too near: a flight making
        // the same run doesn't merge; spacing.js)
        return NpcControls(scene, modelGroup, modelConfiguration, "fly", -1, cm, audio, laser, spaced(scene, modelGroup, target));
    }
    // its targets are yet to arrive: circle where it came in, at an easy pace
    // nothing to attack: the player's side goes to the dock ship (ai/home.js),
    // anyone else back to where it started
    function holdStation() {
        if(!enemiesAbout(scene, modelGroup)) foils.fold();
        const dock = homeShip(scene, modelGroup);
        if(dock) { fly(stationBy(dock, modelGroup, scene), 0.5); return; }
        const home = modelConfiguration.position;
        fly(new THREE.Vector3(home.x, home.y, home.z), 0.5);
    }

    // the speed the ship is doing, in units per second, for hyperspace
    const speedPerSecond = () => perSecond(flightOf(modelGroup, modelConfiguration.speed).speed);

    const FORM_RANGE     = 2000;
    const ATTACK_RANGE   = GUN_RANGE;   // the original's fire range (turrets.js), from the hull
    const THREAT_RANGE   = 200;
    const EVADE_DURATION = 10000;
    const EVADE_COOLDOWN = 10000;

    let attackWaypoint = null;
    // the run itself: fly at a point on the hull (hullAim, ISD space) until
    // BREAKOFF_RANGE from it, then break away from the hull (getBreakawayWaypoint)
    let hullAim = null;
    let brokeOff = false;
    const BREAKOFF_RANGE = 150;
    // as in the original, a run is also given up once the craft has taken
    // hitsToBreakOff hits on it (a Y-wing 4): fire spoils a torpedo run
    // without having to destroy the Y-wing
    const RUN_HITS = hitsToBreakOff(modelConfiguration.name || modelGroup.name);
    let hitsThisRun = 0;
    EventBus.subscribe(events.SHOT_HIT, ({ designation } = {}) => {
        if(runId === latestRunIdByDesignation.get(modelGroup.designation) && designation === modelGroup.designation) hitsThisRun++;
    });
    let egressing = false;
    let wasAimed = false;
    let evadeTarget = null;
    let evadeTimer = 0;
    let evadeCooldownUntil = 0;
    let jumpAt = 0;
    let leaving = false;   // at its hyperspace point

    fsm = new FiniteStateMachine({

        // waiting to jump in. On the first update, not on creation: the ISD
        // this ship heads for may not be in the scene before that
        arrive: {
            enter: () => {
                modelGroup.visible = false;
                modelGroup.arrived = false;
            },
            update: () => {
                // brought in by the mission's own trigger (MissionArrivals)
                if(modelConfiguration.arrival) {
                    if(modelGroup.arrived && !modelGroup.jumping) fsm.transition("form");
                    return;
                }
                const isd = getISD();
                if(isd) faceToward(modelGroup, getISDCenter(isd));
                fsm.transition("jumping");
                hyperspace.arrive(modelGroup, {
                    speed: perSecond(modelConfiguration.speed),
                    delay: ARRIVE_DELAY + (modelGroup.designation === 'GOLD_LEADER' ? 0 : 0.2 + Math.random() * 0.5),
                }, () => fsm.transition("form"));
            }
        },

        // in hyperspace, coming or going: Hyperspace moves the ship
        jumping: {
            enter: () => {},
            update: () => {}
        },

        form: {
            enter: () => {
                logEvent('entering FORM');
            },
            update: () => {
                const isd = getISD();
                if(!isd) { if(!targetLost()) holdStation(); return; }

                if(handleShipCollision(null)) return;

                // target the ship's visual center, not isd.position — the model's
                // pivot can sit well behind the hull the fighters should be flying at
                const collision = fly(getISDCenter(isd));

                if(collision) {
                    modelGroup.position.add(
                        new THREE.Vector3()
                            .subVectors(getISDCenter(isd), modelGroup.position)
                            .normalize()
                            .multiplyScalar(modelConfiguration.speed * 2)
                    );
                }

                if(distanceTo(modelGroup, isd) < FORM_RANGE) {
                    logEvent(`FORM_RANGE reached (${distanceTo(modelGroup, isd).toFixed(0)} units from hull) — transitioning to ATTACK`);
                    // gated to one ship, same as logEvent above, so the squadron's
                    // three fighters don't each pop their own duplicate toast
                    if(modelGroup.designation === 'GOLD_LEADER') {
                        showToast('WARNING: REBEL Y-WINGS DETECTED — ATTACKING ISD VICTORIOUS');
                    }
                    attackWaypoint = getAttackWaypoint(isd, modelGroup.position);
                    fsm.transition("attack");
                }
            }
        },

        attack: {
            enter: () => {
                logEvent('entering ATTACK');
                const isd = getISD();
                attackWaypoint = getAttackWaypoint(isd, modelGroup.position);
                egressing = false;
                hullAim = isd ? getHullAimPoint(isd, modelGroup.position) : null;
                brokeOff = false;
                hitsThisRun = 0;
                logEvent(`picked attack waypoint ${vecStr(attackWaypoint)}, hull aim ${hullAim ? vecStr(hullAimWorld(isd)) : 'none'}`);
            },
            update: () => {
                const isd = getISD();
                const player = getPlayer();
                if(!isd) { if(!targetLost()) holdStation(); return; }

                if(handleShipCollision(getAttackWaypoint(isd, modelGroup.position))) return;

                if(player && hostile(player.faction, modelGroup.faction)
                    && distanceTo(modelGroup, player) < THREAT_RANGE && Date.now() > evadeCooldownUntil) {
                    logEvent('player threat detected — evading');
                    fsm.transition("evade");
                    return;
                }

                if(distanceTo(modelGroup, isd) < FOILS_RANGE) foils.open();
                // make the run at the hull, then break off and carry on past it
                let target = attackWaypoint || getISDCenter(isd);
                if(!egressing && hullAim && !brokeOff) {
                    const hullPoint = hullAimWorld(isd);
                    const hit = hitsThisRun >= Math.max(1, RUN_HITS + combatOf(modelGroup).nerve);
                    if(hit || modelGroup.position.distanceTo(hullPoint) < BREAKOFF_RANGE) {
                        brokeOff = true;
                        warheadAttack.newPass();
                        // (the attack waypoint is on the far side of the ship)
                        attackWaypoint = getBreakawayWaypoint(isd);
                        target = attackWaypoint;
                        logEvent(hit ? `hit ${hitsThisRun} times — breaking off the run` : 'breaking off the run');
                    } else {
                        target = hullPoint;
                    }
                }
                // the run itself at 75% with warheads to launch, as in the
                // original; otherwise, and breaking away, at full throttle
                const run = !egressing && !brokeOff;
                const collision = fly(target, run && modelGroup.warheads > 0 && warheadTarget(isd) ? 0.75 : 1);

                if(collision) {
                    logEvent('surface collision while approaching — picking a new attack waypoint');
                    attackWaypoint = getAttackWaypoint(isd, modelGroup.position);
                    brokeOff = true;
                    modelGroup.position.add(
                        new THREE.Vector3()
                            .subVectors(getISDCenter(isd), modelGroup.position)
                            .normalize()
                            .multiplyScalar(modelConfiguration.speed * 2)
                    );
                }

                // warheads only on the run itself, not breaking away from it
                if(!egressing && !brokeOff && warheadAttack.update(isd)) {
                    logEvent(`warhead away at ${distanceTo(modelGroup, isd).toFixed(0)} units — ${modelGroup.warheads} left`);
                }

                const aimed = canHitISD(modelGroup, isd, ATTACK_RANGE);
                if(aimed && !wasAimed) {
                    logEvent(`ISD in sights at ${distanceTo(modelGroup, isd).toFixed(0)} units — opening fire`);
                } else if(!aimed && wasAimed) {
                    logEvent('lost the shot');
                }
                wasAimed = aimed;

                if(aimed) {
                    // re-checked before each shot in the burst, so it stops firing
                    // if the ship turns away mid-burst instead of shooting blind
                    NpcControls(scene, modelGroup, modelConfiguration, "burstFire", -1, cm, audio, laser,
                        () => canHitISD(modelGroup, isd, ATTACK_RANGE));
                }

                if(attackWaypoint && modelGroup.position.distanceTo(attackWaypoint) < 20) {
                    if(egressing) {
                        logEvent('egress point reached — turning back in to attack');
                        egressing = false;
                        warheadAttack.newPass();
                        attackWaypoint = getAttackWaypoint(isd, modelGroup.position);
                        hullAim = getHullAimPoint(isd, modelGroup.position);
                        brokeOff = false;
                        hitsThisRun = 0;
                    } else {
                        logEvent('attack waypoint reached — egressing');
                        egressing = true;
                        attackWaypoint = getEgressWaypoint(isd);
                    }
                }
            }
        },

        evade: {
            enter: () => {
                logEvent('entering EVADE');
                evadeTimer = Date.now() + EVADE_DURATION;
                const player = getPlayer();
                if(player) {
                    const away = new THREE.Vector3()
                        .subVectors(modelGroup.position, player.position)
                        .normalize();
                    away.y += (Math.random() - 0.5) * 0.5;
                    away.normalize();
                    evadeTarget = modelGroup.position.clone().add(away.multiplyScalar(100));
                } else {
                    evadeTarget = modelGroup.position.clone().add(
                        new THREE.Vector3(
                            (Math.random() - 0.5) * 100,
                            (Math.random() - 0.5) * 30,
                            (Math.random() - 0.5) * 100
                        )
                    );
                }
            },
            update: () => {
                if(targetLost()) return;
                if(handleShipCollision(null)) return;

                const collision = fly(evadeTarget);

                if(collision) {
                    fsm.transition("returnToAttack");
                    return;
                }

                if(Date.now() > evadeTimer) {
                    fsm.transition("returnToAttack");
                }
            }
        },

        returnToAttack: {
            enter: () => {
                logEvent('entering RETURN_TO_ATTACK');
                evadeCooldownUntil = Date.now() + EVADE_COOLDOWN;
            },
            update: () => {
                const isd = getISD();
                if(!isd) { if(!targetLost()) holdStation(); return; }

                if(handleShipCollision(null)) return;

                const collision = fly(getISDCenter(isd));

                if(collision) {
                    modelGroup.position.add(
                        new THREE.Vector3()
                            .subVectors(getISDCenter(isd), modelGroup.position)
                            .normalize()
                            .multiplyScalar(modelConfiguration.speed * 2)
                    );
                }

                if(distanceTo(modelGroup, isd) < FORM_RANGE) {
                    fsm.transition("attack");
                }
            }
        },

        patrol: {
            enter: () => {},
            update: () => {
                const collision = NpcControls(scene, modelGroup, modelConfiguration, "patrol", -1, cm, audio, laser);
                if(collision) {
                    NpcControls(scene, modelGroup, modelConfiguration, "turnAround", 1, cm, audio, laser);
                    setTimeout(() => {
                        NpcControls(scene, modelGroup, modelConfiguration, "fire", null, cm, audio, laser);
                    }, 1000);
                }
            }
        },
        // flight leader lost: break off, fly back to where this flight came
        // in, and jump to hyperspace (see the SHIP_DESTROYED subscription)
        withdraw: {
            enter: () => {
                foils.fold();   // (never into hyperspace with them open: jumpOut waits)
                leaving = false;
                if(escaping) {
                    // a moment apart, not all at once
                    logEvent('entering WITHDRAW — target destroyed, jumping out');
                    jumpAt = Date.now() + 800 + Math.random() * 2000;
                    return;
                }
                logEvent('entering WITHDRAW — returning to hyperspace point');
                const retreat = modelConfiguration.retreatIfLeaderLost;
                // one toast for the whole flight, from its first surviving wingman
                const survivors = retreat ? retreat.wingmen.filter(wingman => scene.children.some(
                    child => child.designation === wingman && child.hull > 0)) : [];
                if(survivors[0] === modelGroup.designation) {
                    showToast('GOLD LEADER DOWN — REBEL Y-WINGS RETREATING');
                }
            },
            update: () => {
                if(handleShipCollision(null)) return;
                if(escaping) {
                    fly(modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 100));
                    if(Date.now() >= jumpAt && foils.folded()) jumpOut();
                    return;
                }
                const home = modelConfiguration.position;
                const target = new THREE.Vector3(home.x, home.y, home.z);
                if(modelGroup.position.distanceTo(target) < WITHDRAW_ARRIVE_THRESHOLD) leaving = true;
                fly(leaving ? modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 100) : target);
                if(leaving && foils.folded()) jumpOut();

                function jumpOut() {
                    logEvent('departed — jumping to hyperspace');
                    fsm.transition("jumping");
                    hyperspace.depart(modelGroup, { speed: speedPerSecond() }, () => {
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

        departed: {
            enter: () => {},
            update: () => {}
        },

        patrol2:       { enter: () => {}, update: () => {} },
        acquireTarget: { enter: () => {}, update: () => {} },
        returnToBase:  {},
        goToLast:      { update: () => {} },
        follow:        { update: () => {} }

    // (present: in the battle from the start, as Counter-Attack's Beta and
    // Theta are, rather than jumping in a moment after it begins)
    }, hyperspace && !modelConfiguration.present ? "arrive" : "form");

    // When the flight leader is destroyed, whichever wingmen are still flying
    // (even a lone one) give up the attack and retreat (as the X-wings do once the
    // shuttle docks). Set per ship in the mission config:
    //   retreatIfLeaderLost: { leader: 'GOLD_LEADER', wingmen: ['GOLD_TWO', 'GOLD_THREE'] }
    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation } = {}) => {
        if(runId !== latestRunIdByDesignation.get(modelGroup.designation)) return;
        const retreat = modelConfiguration.retreatIfLeaderLost;
        if(!retreat || designation !== retreat.leader || !hasHyperdrive(modelGroup.name)) return;
        if(!(modelGroup.hull > 0) || fsm.state === 'jumping' || fsm.state === 'withdraw' || fsm.state === 'departed') return;

        fsm.transition('withdraw');
    });

    return fsm;
};
