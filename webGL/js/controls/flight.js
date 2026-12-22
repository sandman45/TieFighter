import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { handling, stepSeconds } from '../data/handling.js';
import { BASE_ROLL_SPEED } from '../data/shipStats.js';

// The flight model every ship flies by, one step at a time: the player's
// (FlyControls) and the computer pilots' (NpcControls). As in the original, a
// ship has a stick and a throttle; how fast it answers them comes from
// data/handling.js and its own agility (shipStats' rollSpeed).

// the share of the way to go in one step to be nearly (95%) there in `seconds`
export const easing = seconds => (seconds > 0 ? 1 - Math.exp(-3 * stepSeconds() / seconds) : 1);

// The speed after one step (units per step), gathering toward `wanted` and
// pulling harder the further the throttle is open, or bleeding away above it
// (rates: the player's `handling`, or the computer pilots' COMPUTER_HANDLING)
export function gainSpeed(speed, wanted, top, rates = handling) {
    if (speed < wanted) {
        const pull = rates.accelerate > 0
            ? top * stepSeconds() / rates.accelerate * (0.25 + 0.75 * wanted / top) : Infinity;
        return Math.min(wanted, speed + pull);
    }
    if (speed > wanted) {
        const slower = rates.brake > 0 ? speed * 0.5 ** (stepSeconds() / rates.brake) : 0;
        return Math.max(wanted, slower < top * 0.01 ? 0 : slower);
    }
    return speed;
}

// Eases `steering` toward the stick (x up, y left, z roll left; each -1 to 1)
// and gives the angles to turn through this step, about the ship's own axes.
// agility: the craft's rollSpeed; skill: the share of those rates it uses;
// rates: the player's `handling`, or the computer pilots' COMPUTER_HANDLING
export function steer(steering, stick, agility, skill = 1, rates = handling) {
    steering.lerp(stick, easing(rates.ease));
    const step = THREE.MathUtils.degToRad(stepSeconds() * skill * agility / BASE_ROLL_SPEED);
    return {
        pitch: steering.x * rates.climb * step,
        yaw: steering.y * rates.turn * step,
        roll: steering.z * rates.roll * step,
    };
}

const turnStep = new THREE.Quaternion();
export function turn(object, { pitch, yaw, roll }) {
    turnStep.set(pitch / 2, yaw / 2, roll / 2, 1).normalize();
    object.quaternion.multiply(turnStep);
}

// where the nose (-Z, where the bolts go) points
export const noseOf = object => new THREE.Vector3(0, 0, -1).applyQuaternion(object.quaternion);
