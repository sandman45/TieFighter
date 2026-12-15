import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { sizeClassDivisor } from '../../data/shipStats.js';
import { firstHit } from '../../utils/meshRaycast.js';

// The one test for "does a laser bolt strike this ship", used both to score
// bolts (LaserCannons) and to light the aim crosshair (AimReticle), so the
// crosshair turns green exactly when a shot would land.

// the two cannons sit this far either side of the ship's centre
export const CANNON_OFFSET = 0.5;

// A bolt has thickness: it strikes if it passes within this distance of the
// hull. Fighter hulls are thin and full of gaps (a Y-wing is 3.1 wide but only
// 0.9 tall), so a bolt with no thickness slips past most of what the player
// aims at. A little more than the bolt's drawn radius (0.2).
export const BOLT_RADIUS = 0.4;

const RING = 8;   // rays around the bolt's edge, besides the one down its middle

// First strike of a bolt travelling from origin along direction (unit length)
// within far units, or null: { distance, point, object }, on the ship's mesh.
export function boltStrike(origin, direction, ship, far) {
    const raycaster = new THREE.Raycaster(origin.clone(), direction.clone(), 0, far);
    const middle = firstHit(ship, raycaster);
    if (middle) return middle;
    // thickness makes no difference on a capital ship, and its mesh is costly to test
    if (sizeClassDivisor(ship.name) > 1) return null;

    const helper = Math.abs(direction.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const across = new THREE.Vector3().crossVectors(direction, helper).normalize();
    const up = new THREE.Vector3().crossVectors(across, direction);
    for (let i = 0; i < RING; i++) {
        const angle = i * 2 * Math.PI / RING;
        raycaster.ray.origin.copy(origin)
            .addScaledVector(across, Math.cos(angle) * BOLT_RADIUS)
            .addScaledVector(up, Math.sin(angle) * BOLT_RADIUS);
        const edge = firstHit(ship, raycaster);
        if (edge) return edge;
    }
    return null;
}
