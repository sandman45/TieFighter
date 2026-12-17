import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { LOCK_SECONDS, lockQuality, lockRange, lockCone, minLaunchRange } from '../../data/warheadStats.js';

// Warhead lock-on, as in the original (0x2CDD0, sight test 0x60080). Used for
// the player and for AI ships alike.
//
// The lock builds while the shooter has warheads and its target is in range
// and in the sights, and drains at the same rate while it is not. It is
// complete after LOCK_SECONDS. Changing target, losing it or running out of
// warheads starts again from nothing.

// is target in shooter's sights: ahead, and its centre within lockCone() of the boresight
export function inSights(shooter, target) {
    const box = new THREE.Box3().setFromObject(target);
    const centre = box.getCenter(new THREE.Vector3());
    const toTarget = centre.sub(shooter.position);
    const distance = toTarget.length();
    if (distance === 0 || distance > lockRange(target.name)) return false;

    const matrix = new THREE.Matrix4().makeRotationFromEuler(shooter.rotation);
    const forward = new THREE.Vector3(0, 0, -1).applyMatrix4(matrix).normalize();
    const size = box.getSize(new THREE.Vector3());
    const radius = (size.x + size.y + size.z) / 6;   // mean half-size, as the original uses
    return forward.angleTo(toTarget) < lockCone(radius, distance);
}

// is shooter too close to target to launch at it (minLaunchRange, measured to
// the nearest side of the target's bounds). The lock is kept meanwhile.
export function tooCloseToLaunch(shooter, target) {
    if (!shooter || !target) return false;
    const box = new THREE.Box3().setFromObject(target);
    return box.distanceToPoint(shooter.position) < minLaunchRange(target.name);
}

export function createWarheadLock() {
    let seconds = 0;
    let target = null;
    let state = 'none';   // 'none' | 'locking' | 'locked'

    function reset() {
        seconds = 0;
        state = 'none';
    }

    function update(dt, shooter, currentTarget) {
        if (currentTarget !== target) {
            target = currentTarget;
            reset();
        }
        if (!shooter || !target || !(shooter.warheads > 0) || !(shooter.hull > 0)
            || !(target.hull > 0) || target.arrived === false) {
            reset();
            return state;
        }

        seconds = inSights(shooter, target)
            ? seconds + dt
            : Math.max(0, seconds - dt);
        state = seconds >= LOCK_SECONDS ? 'locked' : seconds > 0 ? 'locking' : 'none';
        return state;
    }

    return {
        update,
        reset,
        getState: () => state,
        getTarget: () => target,
        getSeconds: () => seconds,
        // the lock quality a warhead fired now would carry
        quality: () => (target ? lockQuality(seconds) : 0),
    };
}
