import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { firstHit } from '../utils/meshRaycast.js';
import { boxOf as fastBox } from "../utils/shipBox.js";
import { hostile } from "../data/sides.js";

// What the AI fighters need to know about the ships around them.

// The player's own ship. Every ship has a userId (NPCs fall back to their
// designation), so only playerName, set on the player's mesh alone, tells it apart.
// (watching a mission, watch/watchMission.js: the computer-flown craft that
// stands in for the player, not the observer, who is never there)
export function findPlayer(scene) {
    return scene.children.find(child => child.standIn) || scene.children.find(child => child.playerName) || null;
}

// Is other an enemy of this side? Anyone on another side, but not neutrals.
// (sides.js: different sides fight unless one is neutral or they are at peace)
export const isEnemy = (side, other) => !!other && hostile(side, other.faction);

// A ship worth a fighter's guns: in the battle, intact, and a fighter (not a
// shuttle, which may be carrying people someone wants alive, nor a disabled
// craft waiting to be boarded, a mine or a nav buoy).
const NO_DOGFIGHT = ['SHUTTLE', 'CIVILIAN_SHUTTLE', 'MINE', 'NAV_BUOY'];
export const fighterInFight = ship => !!ship && ship.hull > 0 && ship.visible !== false && ship.arrived !== false
    && !ship.jumping && !ship.disabled && !NO_DOGFIGHT.includes(ship.name);

// A ship this many times the fighter's size is tested against its hull, not
// its box: a Star Destroyer's box is mostly empty space around a wedge
const BIG = 3;

const DIRECTIONS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    .map(([x, y, z]) => new THREE.Vector3(x, y, z));

const boxes = new WeakMap();   // ship -> its box, refreshed when tested
const raycaster = new THREE.Raycaster();

function boxOf(ship) {
    const box = boxes.get(ship) || new THREE.Box3();
    boxes.set(ship, fastBox(ship, box));
    return box;
}

// does the other ship's hull come within reach of the middle of ship?
// The answer is the direction away from it, or null
function hullTouches(other, middle, reach) {
    other.updateMatrixWorld(true);
    let nearest = null;
    const toOther = boxOf(other).clampPoint(middle, new THREE.Vector3()).sub(middle);
    const directions = toOther.lengthSq() > 1e-6 ? [...DIRECTIONS, toOther.normalize()] : DIRECTIONS;
    directions.forEach(direction => {
        raycaster.set(middle, direction);
        raycaster.far = reach;
        const hit = firstHit(other, raycaster);
        if (hit && (!nearest || hit.distance < nearest.distance)) nearest = { distance: hit.distance, direction };
    });
    return nearest && nearest.direction.clone().negate();
}

// The direction away from a ship that ship is touching, or null. Small ships
// go by their boxes, as before; big ones by their hulls. Ships in `ignore` are
// passed through.
export function shipContact(scene, ship, ignore = []) {
    const whole = boxOf(ship);
    if (whole.isEmpty()) return null;
    const middle = whole.getCenter(new THREE.Vector3());
    const myRadius = whole.getSize(new THREE.Vector3()).length() / 2;
    const myBox = whole.clone().expandByScalar(-2);   // a graze is not a touch

    let away = null;
    scene.children.forEach(other => {
        if (away || other === ship || !other.visible || other.jumping || ignore.includes(other)) return;
        if (!other.userId && !other.designation) return;
        if (other.hull <= 0) return;

        const otherBox = boxOf(other).clone().expandByScalar(-2);
        if (!myBox.intersectsBox(otherBox)) return;

        const otherRadius = otherBox.getSize(new THREE.Vector3()).length() / 2;
        if (otherRadius > myRadius * BIG) {
            away = hullTouches(other, middle, myRadius);
        } else {
            away = middle.clone().sub(otherBox.getCenter(new THREE.Vector3())).normalize();
        }
    });
    return away;
}
