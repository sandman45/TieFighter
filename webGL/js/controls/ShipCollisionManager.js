import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { firstHit } from '../utils/meshRaycast.js';
import { ramDamage, sizeClassDivisor } from '../data/shipStats.js';
import { DOCK_THROTTLE_THRESHOLD } from './DockingManager.js';
import { logMessage } from '../HUD/hud.js';

// The player's ship running into other ships (campaign only). As in the
// original, fighters, the shuttle and transports bounce off each other, while
// hitting a capital ship destroys the player. Two things are gentler here: the
// damage between small craft grows with how hard they hit, up to the
// original's amount, and at docking speed a capital ship is only bumped.
//
// Movement in this game is per step (see data/handling.js), so the distances
// here are too: a "frame" below is one step.

const FRAMES_PER_SECOND = 60;
const FULL_IMPACT = 36;       // closing speed, units per second, that does the original's full damage
const SMALL = 15;             // radius: below this the other ship's own shape is tried against the player
const BOUNCE = 1.5;           // share of the closing speed given back (above 1: the ships part)
const MIN_BOUNCE = 0.3;       // units per frame
const PUSH = 0.2;             // units per frame that ships still touching are moved apart
const SHOVE = 0.7;            // share of the closing speed a fighter is knocked away with
const SHOVE_FADE = 0.94;
const GRACE_FRAMES = 30;      // after a hit, no more damage between small craft
const TELEPORT = 20;          // units in one frame: placed there, not flown

// ends of the lines tried from a ship's middle: the sides and corners of its box
const TIPS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
for (const x of [-0.7, 0.7]) for (const y of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) TIPS.push([x, y, z]);

export default ({ scene, player, controls, weaponsCollision, audio }) => {
    const shapes = new WeakMap();     // ship -> its box, in its own space
    const lastPositions = new Map();  // ship -> position at the last check
    const touching = new Map();       // ship -> direction away from it
    const shoves = new Map();         // ship -> what is left of a knock, units per frame
    const raycaster = new THREE.Raycaster();
    let grace = 0;

    function shapeOf(ship) {
        if (shapes.has(ship)) return shapes.get(ship);
        const box = new THREE.Box3(), part = new THREE.Box3();
        const toShip = new THREE.Matrix4().getInverse(ship.matrixWorld);
        ship.traverse(mesh => {
            if (!mesh.isMesh || !mesh.geometry) return;
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            part.copy(mesh.geometry.boundingBox)
                .applyMatrix4(new THREE.Matrix4().multiplyMatrices(toShip, mesh.matrixWorld));
            box.union(part);
        });
        if (box.isEmpty()) return null;   // the model is not there yet
        const half = box.getSize(new THREE.Vector3()).divideScalar(2);
        const shape = { middle: box.getCenter(new THREE.Vector3()), half, radius: half.length() };
        shapes.set(ship, shape);
        return shape;
    }

    const middleOf = (ship, shape) => shape.middle.clone().applyMatrix4(ship.matrixWorld);

    // the hit nearest the start of a line from one point to another
    function hitAlong(target, from, to) {
        const direction = to.clone().sub(from);
        const length = direction.length();
        if (length < 1e-6) return null;
        raycaster.set(from, direction.divideScalar(length));
        raycaster.far = length;
        const hit = firstHit(target, raycaster);
        return hit && { ...hit, share: hit.distance / length };
    }

    // does target's hull cut into ship? tried along lines from ship's middle
    function hullCuts(target, ship, shape) {
        const middle = middleOf(ship, shape);
        let nearest = null;
        TIPS.forEach(([x, y, z]) => {
            const tip = new THREE.Vector3(x * shape.half.x, y * shape.half.y, z * shape.half.z)
                .add(shape.middle).applyMatrix4(ship.matrixWorld);
            const hit = hitAlong(target, middle, tip);
            if (hit && (!nearest || hit.share < nearest.share)) nearest = hit;
        });
        return nearest;
    }

    // where and which way the player touches other, or null. moved: the
    // player's movement this frame as seen from the other ship
    function findContact(other, moved) {
        const mine = shapeOf(player), theirs = shapeOf(other);
        if (!mine || !theirs) return null;
        const middle = middleOf(player, mine), otherMiddle = middleOf(other, theirs);
        // (with room to spare: the shuttle's wings open and close)
        if (middle.distanceTo(otherMiddle) > mine.radius + theirs.radius * 1.5 + moved.length()) return null;

        let hit = null;
        // fast enough to have jumped through something thin
        if (moved.length() > Math.min(mine.half.x, mine.half.y, mine.half.z)) {
            hit = hitAlong(other, middle.clone().sub(moved), middle);
        }
        hit = hit || hullCuts(other, player, mine);
        const small = theirs.radius < SMALL;
        if (!hit && small) hit = hullCuts(player, other, theirs);
        if (!hit) return null;

        // small craft are knocked straight apart, judged from before this frame (the
        // player may be past it by now); a big one throws the player off its surface
        const away = small ? middle.clone().sub(moved).sub(otherMiddle) : hit.normal.clone();
        if (away.lengthSq() < 1e-6) away.copy(moved).negate();
        if (away.lengthSq() < 1e-6) away.set(0, 1, 0);
        return { point: hit.point, away: away.normalize() };
    }

    function collide(sceneObjects, other, { point, away }, moved) {
        const closing = Math.max(0, -moved.dot(away));   // units per frame
        const capital = sizeClassDivisor(other.name) > 1;
        let impact;                                      // share of the original's damage
        if (capital) {
            impact = controls.speed > DOCK_THROTTLE_THRESHOLD ? 1 : 0;
        } else {
            impact = grace > 0 ? 0 : Math.min(1, closing * FRAMES_PER_SECOND / FULL_IMPACT) ** 2;
        }

        const toOther = Math.round(ramDamage(player.name, other.name) * impact);
        const toPlayer = Math.round(ramDamage(other.name, player.name) * impact);
        const hit = (ship, damage, options = {}) => {
            const subject = sceneObjects.find(item => item.mesh === ship);
            if (damage > 0 && subject) weaponsCollision.applyHit(sceneObjects, subject, point, damage, { crashed: true, ...options });
        };
        logMessage(`COLLISION WITH ${other.name.replace(/_/g, ' ')}`);
        if (toOther === 0 && toPlayer === 0 && audio) audio.playSound('HIT', null, 'HIT_HULL');
        hit(other, toOther, { shooterId: player.userId, collidedWith: player.designation });   // a ship rammed to death is the player's doing
        hit(player, toPlayer, { collidedWith: other.designation });
        if (!capital && impact > 0) grace = GRACE_FRAMES;
        if (player.hull <= 0) return;

        controls.knock(away.clone().multiplyScalar(Math.max(MIN_BOUNCE, closing * BOUNCE)), { tumble: impact > 0.02 });
        // the shuttle and transports follow set paths to their docking places,
        // and are too heavy to be pushed about
        if (!capital && other.hull > 0 && other.name !== 'TRANSPORT' && other.name !== 'SHUTTLE') {
            shoves.set(other, away.clone().multiplyScalar(-Math.max(MIN_BOUNCE, closing * SHOVE)));
        }
    }

    function drift() {
        shoves.forEach((shove, ship) => {
            ship.position.add(shove);
            shove.multiplyScalar(SHOVE_FADE);
            if (shove.length() < 0.01 || !ship.parent || ship.jumping) shoves.delete(ship);
        });
    }

    const movement = ship => {
        const last = lastPositions.get(ship);
        const moved = last ? ship.position.clone().sub(last) : new THREE.Vector3();
        return moved.length() > TELEPORT ? moved.set(0, 0, 0) : moved;
    };

    // once a frame, after the scene has been drawn (which brings every ship's
    // matrix up to date) and before anything moves
    function checkCollision(sceneObjects) {
        if (grace > 0) grace--;
        if (!player.parent || player.hull <= 0 || player.jumping) return;

        const others = scene.children.filter(ship => ship !== player && ship.userId && ship.visible
            && ship.hull > 0 && !ship.jumping && ship.arrived !== false);
        const start = lastPositions.get(player);
        for (const other of others) {
            const otherMoved = movement(other);
            const moved = movement(player).sub(otherMoved);
            const contact = findContact(other, moved);
            if (!contact) {
                touching.delete(other);
                continue;
            }
            const first = !touching.has(other);
            if (first) touching.set(other, contact.away);
            // not into the hull: back to where the player was, and a little away
            if (start) player.position.copy(start).add(otherMoved).addScaledVector(touching.get(other), PUSH);
            if (first) collide(sceneObjects, other, contact, moved);
            break;   // the player has been put somewhere else: the rest can wait a frame
        }

        lastPositions.clear();
        others.concat(player).forEach(ship => lastPositions.set(ship, ship.position.clone()));
        drift();
    }

    return { checkCollision };
};
