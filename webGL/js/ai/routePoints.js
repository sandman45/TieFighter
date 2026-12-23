import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { boxOf } from "../utils/shipBox.js";

// A route or patrol point is [x, y, z], or the designation of a craft (a nav
// buoy, mostly) to fly to wherever that craft is now: the original's
// waypoints were tied to nav buoys the same way in the briefings.

export const isNamed = point => typeof point === 'string';

// the craft a named point stands for, while it is in the battle
export function craftNamed(scene, designation) {
    return scene.children.find(child => child.designation === designation && child.arrived !== false && !(child.hull <= 0)) || null;
}

// where a point is now (into a vector), or null for a named craft that is gone
export function routePoint(scene, point, into = new THREE.Vector3()) {
    if (Array.isArray(point)) return into.set(point[0], point[1], point[2]);
    if (!isNamed(point)) return point && point.x !== undefined ? into.set(point.x, point.y, point.z) : null;
    const craft = craftNamed(scene, point);
    return craft ? into.copy(craft.position) : null;
}

// how far from a named point's middle its hull reaches (none for a bare point)
export function reachOf(scene, point) {
    const craft = isNamed(point) && craftNamed(scene, point);
    return craft ? boxOf(craft).getBoundingSphere(new THREE.Sphere()).radius : 0;
}
