import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { noseOf } from "../controls/flight.js";
import { sizeClass } from "../data/shipStats.js";
import { handling } from "../data/handling.js";
import { combatFor } from "../data/pilotSkill.js";
import { isEnemy } from "./shipContact.js";

// An ace jinks. The computer pilots fire only when their bolts would strike
// (gunnery.js), so a fighter flying straight with an enemy on its tail is hit
// with nearly every bolt: a skilled one (pilotSkill.js#combatFor's evade)
// weaves while an enemy fighter within THREAT_RANGE has its nose on it,
// throwing that pilot's solution off. Ours: what the original's AI rank
// changes is not traced.

export const THREAT_RANGE = 200;
const THREAT_COS = Math.cos(20 * Math.PI / 180);   // its nose this near on us
const WEAVE = 0.6;      // sideways, as a share of the way to the point flown to

const flying = ship => ship.hull > 0 && ship.visible !== false && ship.arrived !== false && !ship.jumping;

// an enemy fighter behind it with its guns on it, or null
export function tailThreat(scene, ship) {
    const to = new THREE.Vector3();
    return scene.children.find(other => other !== ship && flying(other) && sizeClass(other.name) === 0
        && isEnemy(ship.faction, other)
        && other.position.distanceTo(ship.position) < THREAT_RANGE
        && noseOf(other).dot(to.subVectors(ship.position, other.position).normalize()) > THREAT_COS) || null;
}

const right = new THREE.Vector3(), up = new THREE.Vector3();

// where to fly instead of `point` (a point, or a ship): off to a side that
// changes every second or two while threatened; otherwise `point` itself
export function jinked(scene, ship, point, evade = combatFor(typeof ship.skill === 'number' ? ship.skill : handling.enemySkill).evade) {
    if(!(evade > 0) || !ship.faction || ship.playerName || sizeClass(ship.name) !== 0) return point;
    if(!tailThreat(scene, ship)) return point;
    const at = point && point.isVector3 ? point : point && point.position;
    if(!at) return point;
    const data = ship.userData;
    data.jink = (data.jink === undefined ? Math.random() * 1000 : data.jink) + 1;
    right.set(1, 0, 0).applyQuaternion(ship.quaternion);
    up.set(0, 1, 0).applyQuaternion(ship.quaternion);
    const reach = Math.max(80, at.distanceTo(ship.position)) * WEAVE * evade;
    return at.clone()
        .addScaledVector(right, Math.sin(data.jink * 0.05) * reach)
        .addScaledVector(up, Math.cos(data.jink * 0.037) * reach * 0.7);
}
