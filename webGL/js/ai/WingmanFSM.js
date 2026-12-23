import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import NpcControls, { combatOf } from "../controls/NpcControls.js";
import { flightOf, steerClear } from "../controls/pilot.js";
import { noseOf } from "../controls/flight.js";
import { stepSeconds } from "../data/handling.js";
import { shipContact, isEnemy, fighterInFight } from "./shipContact.js";
import { sizeClass } from "../data/shipStats.js";
import { firstHit } from "../utils/meshRaycast.js";
import { createTracker, boltLead, onTarget } from "./gunnery.js";
import { boxOf } from "../utils/shipBox.js";
import createWarheadAttack from "./warheadAttack.js";
import { GUN_RANGE } from "./turrets.js";
import { spaced, chase as markChasing, takenByOther as takenByOtherOf, TAKEN } from "./spacing.js";

// An Imperial wingman (modelConfiguration.wingman: { leader, slot }): flies a
// V on its leader, the player, slot 1 off the left wing and slot 2 off the
// right, and breaks off to attack rebel fighters that come near the flight,
// coming back to the V once they are gone. It flies the same flight model as
// every other computer pilot (pilot.js), and holds its fire while anyone else
// is in the line of fire, the leader most of all. Given warheads (Red
// Alert's Alpha flight carries concussion missiles, as the original's flight
// group does), it locks on to the fighter it is chasing and launches as the
// other fighters do (warheadAttack), never with anyone in the way.

export const SPACING = 22;          // the V: this far out to the side and back
const LOOK_AHEAD = 60;              // in the V: steering for the slot this far along the leader's nose
const CATCH_UP = 0.02;              // share of top speed per unit behind the slot
const OVERSHOT = 20;                // this far ahead of the slot, it comes round again
const ENGAGE_RANGE = 650;           // rebels this near the leader (and the wingman) are attacked
const LEASH = 1200;                 // and never chased this far from the leader
const FIRE_RANGE = GUN_RANGE;       // the original's fire range (turrets.js)
const LEAD_RANGE = 400;             // the guns' lead from here in, to be lined up by then
const PASS_RANGE = 45;              // this close, fly on past the target before turning in again
const PASS_SECONDS = 1.5;
const STRIKE_BREAK = 80;            // a torpedo run breaks away this near the target's hull
const STRIKE_PASS_SECONDS = 4;      // and flies on that long before turning in again
const centreOf = ship => boxOf(ship).getCenter(new THREE.Vector3());
// between bursts (ms: at least, plus up to): they only fire when the bolts
// will strike (gunnery.js), so the other fighters' 2-4 s left them hardly
// shooting at all; the original's AI fires whenever its target is in its sights
export const BURST_PAUSE = [400, 400];

export const slotOffset = slot => new THREE.Vector3(slot % 2 ? -SPACING : SPACING, 0, SPACING * Math.ceil(slot / 2));

export default ({ scene, modelGroup, modelConfiguration, collisionManager, audio, laser, warheads }) => {
    // strike: the flight group's own targets, groups of designations in order
    // (Counter-Attack's bombers: the cargo ferries, then the transports, then
    // the shuttles); while any is left it makes torpedo runs on them, and only
    // then goes for fighters
    const { leader: leaderDesignation, slot = 1, strike = [] } = modelConfiguration.wingman;
    const top = modelConfiguration.speed;
    let fsm;
    let target = null;
    let passLeft = 0;
    let passPoint = null;
    let lastLeader = null;     // the leader's position a step ago: how fast it is going
    const gunsight = createTracker();   // the target's motion a step, to lead it
    const warheadAttack = createWarheadAttack({ modelGroup, warheads, alsoAt: ship => strikes(ship) });
    const boltSpeed = (laser && laser.boltSpeed) || 2.2;
    modelConfiguration.weapons = modelConfiguration.weapons || {};
    if(!modelConfiguration.weapons.burstPause) modelConfiguration.weapons.burstPause = BURST_PAUSE;
    // sitting in its slot, stopped, as the player starts
    flightOf(modelGroup, top).speed = 0;

    const alive = ship => !!ship && ship.hull > 0 && ship.visible !== false && ship.arrived !== false && !ship.jumping;
    const leader = () => scene.children.find(child => child.designation === leaderDesignation && alive(child)) || null;

    function fly(point, throttle = 1) {
        modelConfiguration.throttle = throttle;
        // (after a rebel, turned away first from any of its own side too near:
        // spacing.js; not in the V, which is meant to be close)
        const chasing = fsm && fsm.state === 'engage';
        return NpcControls(scene, modelGroup, modelConfiguration, "fly", -1, collisionManager, audio, laser,
            chasing ? spaced(scene, modelGroup, point) : point);
    }

    function bumped() {
        const away = shipContact(scene, modelGroup);
        if(!away) return false;
        modelGroup.position.addScaledVector(away, top * 2);
        steerClear(modelGroup, away, top);
        fly(modelGroup.position.clone().addScaledVector(away, 100));
        return true;
    }

    // where its place in the V is now
    function slotPoint(lead) {
        return slotOffset(slot).applyQuaternion(lead.quaternion).add(lead.position);
    }

    // what it is after, for its flightmates to see (null: in the V)
    function chase(ship) {
        target = ship;
        markChasing(modelGroup, ship);
    }
    const takenByOther = ship => takenByOtherOf(scene, modelGroup, ship);

    // the nearest of the first strike group with any left (one no flightmate
    // is after preferred), wherever it is
    const strikes = ship => strike.some(group => group.includes(ship.designation));
    function strikeTarget() {
        for(const group of strike) {
            let best = null, bestRange = Infinity;
            scene.children.forEach(ship => {
                if(!group.includes(ship.designation) || !alive(ship) || !isEnemy(modelGroup.faction, ship)) return;
                const range = ship.position.distanceTo(modelGroup.position) + (takenByOther(ship) ? TAKEN : 0);
                if(range < bestRange) { best = ship; bestRange = range; }
            });
            if(best) return best;
        }
        return null;
    }

    // the nearest enemy fighter near enough the flight to go after, one no
    // flightmate is after preferred
    function findTarget(lead) {
        const struck = strikeTarget();
        if(struck) return struck;
        const centre = lead ? lead.position : modelGroup.position;
        let best = null, bestRange = Infinity;
        scene.children.forEach(ship => {
            // enemy fighters: not a shuttle to be taken alive, nor a capital ship
            if(!isEnemy(modelGroup.faction, ship) || !fighterInFight(ship) || sizeClass(ship.name) !== 0) return;
            if(ship.position.distanceTo(centre) > ENGAGE_RANGE) return;
            const range = ship.position.distanceTo(modelGroup.position) + (takenByOther(ship) ? TAKEN : 0);
            if(range < bestRange) { best = ship; bestRange = range; }
        });
        return best;
    }

    // the intercept course: where it will be when this ship gets there
    function leadPoint(ship) {
        const motion = gunsight.motion();
        const speed = Math.max(flightOf(modelGroup, top).speed, 0.01);
        const steps = Math.min(ship.position.distanceTo(modelGroup.position) / speed, 300);
        return ship.position.clone().addScaledVector(motion, steps);
    }

    // aimed at the target, and nobody else in the way of the bolts
    const fireRay = new THREE.Raycaster();
    const sphere = new THREE.Sphere();
    function canFire(ship) {
        if(!alive(ship) || ship.position.distanceTo(modelGroup.position) > FIRE_RANGE) return false;
        // bolts fired now would strike where it will be (gunnery.js)
        if(!onTarget(modelGroup, ship, gunsight.motion(), boltSpeed, FIRE_RANGE, combatOf(modelGroup).aim)) return false;
        return clearLine(ship);
    }

    // nobody but the target along the nose as far as the target
    function clearLine(ship) {
        const forward = noseOf(modelGroup);

        fireRay.set(modelGroup.position, forward);
        const hit = firstHit(ship, fireRay);
        fireRay.far = hit ? hit.distance : ship.position.distanceTo(modelGroup.position);
        const blocked = scene.children.some(other => other !== ship && other !== modelGroup
            && (other.userId || other.designation) && other.visible !== false && other.hull > 0 && !other.jumping
            && fireRay.ray.intersectsSphere(boxOf(other).getBoundingSphere(sphere))
            && (other.playerName || firstHit(other, fireRay)));   // the leader by its box: never risk it
        fireRay.far = Infinity;
        return !blocked;
    }

    fsm = new FiniteStateMachine({

        // in the V on the leader, matching its speed
        form: {
            enter: () => { chase(null); },
            update: () => {
                if(bumped()) return;
                const lead = leader();
                const found = findTarget(lead);
                if(found) { chase(found); fsm.transition('engage'); return; }
                if(!lead) { fly(modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 100), 0.5); return; }

                const leaderSpeed = lastLeader ? lead.position.distanceTo(lastLeader) : 0;
                lastLeader = lead.position.clone();
                const slotNow = slotPoint(lead);
                const nose = noseOf(lead);
                const toSlot = slotNow.clone().sub(modelGroup.position);
                if(toSlot.length() > 150) {
                    // well out of place: straight for it
                    fly(slotNow, 1);
                    return;
                }
                // ahead of the slot (along the leader's nose) slows it; behind speeds it up
                const behind = toSlot.dot(nose);
                if(behind < -OVERSHOT) {
                    // well past it (the leader slowed or stopped): round and back in
                    fly(slotNow, Math.max(0.35, leaderSpeed / top));
                    return;
                }
                const throttle = THREE.MathUtils.clamp((leaderSpeed + behind * CATCH_UP * top) / top, 0, 1);
                fly(slotNow.addScaledVector(nose, LOOK_AHEAD), throttle);
            }
        },

        // after a rebel: lead it, fire when lined up, fly past when too close
        engage: {
            enter: () => { gunsight.update(null); passLeft = 0; },
            update: () => {
                if(bumped()) return;
                const lead = leader();
                const tooFar = lead && modelGroup.position.distanceTo(lead.position) > LEASH;
                // (a strike target is the flight's order: no leash, no range)
                const ordered = alive(target) && strikes(target);
                if(!alive(target) || (!ordered && (tooFar || (lead && target.position.distanceTo(lead.position) > ENGAGE_RANGE * 1.5)))) {
                    const next = tooFar ? null : findTarget(lead);
                    if(next) chase(next); else { fsm.transition('form'); return; }
                } else if(takenByOther(target)) {
                    // a flightmate is after it too: another rebel, if there is one near enough
                    const other = findTarget(lead);
                    if(other && other !== target) { chase(other); gunsight.update(null); }
                }

                gunsight.update(target);
                if(passLeft > 0) {
                    passLeft -= stepSeconds();
                    fly(passPoint);
                } else if(strikes(target)) {
                    // a torpedo run: in at 75% (the original's runs with
                    // warheads), and away over or under it once near the hull,
                    // to come round for another
                    if(boxOf(target).distanceToPoint(modelGroup.position) < STRIKE_BREAK) {
                        passLeft = STRIKE_PASS_SECONDS;
                        passPoint = modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 400)
                            .add(new THREE.Vector3(0, slot % 2 ? 150 : -150, 0));
                    }
                    fly(centreOf(target), 0.75);
                } else {
                    // the intercept course, then the guns' lead once in range
                    const aim = modelGroup.position.distanceTo(target.position) < LEAD_RANGE
                        ? boltLead(modelGroup, target, gunsight.motion(), boltSpeed)
                        : leadPoint(target);
                    if(modelGroup.position.distanceTo(target.position) < PASS_RANGE) {
                        passLeft = PASS_SECONDS;
                        passPoint = modelGroup.position.clone().addScaledVector(noseOf(modelGroup), 400)
                            .add(new THREE.Vector3(0, slot % 2 ? 60 : -60, 0));
                    }
                    fly(aim);
                }

                // a missile once locked on, with nobody in its way (a warhead
                // strikes whatever hull it meets first)
                if(modelGroup.warheads > 0 && passLeft <= 0 && clearLine(target) && warheadAttack.update(target)) {
                    console.log(`${modelGroup.designation} wingman warhead away at ${target.designation} — ${modelGroup.warheads} left`);
                }

                if(canFire(target)) {
                    const shooting = target;
                    NpcControls(scene, modelGroup, modelConfiguration, "burstFire", -1, collisionManager, audio, laser,
                        () => canFire(shooting));
                }
            }
        },

    }, 'form');

    return fsm;
};
