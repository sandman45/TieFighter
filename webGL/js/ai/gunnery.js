import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { BOLT_RADIUS, boltStrike } from '../sceneSubjects/weapons/boltHit.js';
import { boxOf } from "../utils/shipBox.js";

// Shooting to hit: a bolt flies straight on from the nose at its own speed, so
// the guns go where the target will be when the bolt gets there, and a pilot
// fires only when the nose's line passes close enough to that point to strike.
// (Measured against where the target is now, a fighter crossing at 300 units
// has moved some 80 units by the time the bolts arrive.)

const nose = ship => new THREE.Vector3(0, 0, -1)
    .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(ship.rotation)).normalize();

// a target's motion per step: update() once a step, read motion() any time
export function createTracker() {
    let last = null;
    const motion = new THREE.Vector3();
    return {
        update(target) {
            if (target && last && last.target === target) motion.subVectors(target.position, last.position);
            else motion.set(0, 0, 0);
            last = target ? { target, position: target.position.clone() } : null;
        },
        motion: () => motion,
    };
}

const centreOf = target => boxOf(target).getCenter(new THREE.Vector3());

// where to point the nose: the target's centre after a bolt's flight to it
export function boltLead(shooter, target, motion, boltSpeed) {
    const centre = centreOf(target);
    const steps = centre.distanceTo(shooter.position) / Math.max(boltSpeed, 0.01);
    return centre.addScaledVector(motion, Math.min(steps, 600));
}

// would bolts fired now strike it (within range)? First by its box, then by
// the bolts' own test (boltHit.js) against its hull where it will be: a ship
// seen from the side or the tail is much less than its box
// aim > 1 (an ace's snap shots, pilotSkill.js#combatFor): fire while the lead
// point is within aim times the target's size, sure of a strike or not
export function onTarget(shooter, target, motion, boltSpeed, range, aim = 1) {
    const box = boxOf(target);
    const radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    const centre = box.getCenter(new THREE.Vector3());
    if (centre.distanceTo(shooter.position) > range) return false;
    const lead = boltLead(shooter, target, motion, boltSpeed);
    const toLead = lead.clone().sub(shooter.position);
    const forward = nose(shooter);
    const along = toLead.dot(forward);
    if (along <= 0) return false;
    const off = toLead.addScaledVector(forward, -along).length();
    if (off > radius * aim + BOLT_RADIUS) return false;
    if (aim > 1) return true;
    // the target where it is, the shooter moved back by how far it will go
    const origin = shooter.position.clone().sub(lead.sub(centre));
    return !!boltStrike(origin, forward, target, along + radius);
}
