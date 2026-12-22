import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { handling, stepSeconds, COMPUTER_HANDLING } from '../data/handling.js';
import { gainSpeed, steer, turn, noseOf } from './flight.js';

// A computer pilot: works the stick and throttle of the same flight model the
// player flies (flight.js), the way the original's AI does. Far off its line,
// it rolls the target overhead and pulls; near it, it fine-tunes with the
// stick and comes back level.

const GAIN = 2;          // stick per radian off: full stick from about 30 degrees
const ROLL_GAIN = 2;
const FINE = 0.2;        // radians off the nose: from here in, fine-tuning only
const PULL = 0.6;        // radians off the nose: from here out, roll and pull
const CLEAR_SECONDS = 1; // after a bump, flying away from what it hit
const clamp = value => THREE.MathUtils.clamp(value, -1, 1);

// the ship's flight: its speed (units per step), stick and steering
export function flightOf(ship, top) {
    if (!ship.userData.flight) {
        ship.userData.flight = {
            speed: top, stick: new THREE.Vector3(), steering: new THREE.Vector3(), clear: null,
        };
    }
    return ship.userData.flight;
}

// fly away along `direction` for a moment: after running into something
export function steerClear(ship, direction, top) {
    flightOf(ship, top).clear = { direction: direction.clone().normalize(), left: CLEAR_SECONDS };
}

// the stick that brings the nose onto `point`
export function aimStick(ship, point, stick = new THREE.Vector3()) {
    const toShip = ship.quaternion.clone().conjugate();
    const seen = point.clone().sub(ship.position).applyQuaternion(toShip);   // as seen from the cockpit
    const level = new THREE.Vector3(0, 1, 0).applyQuaternion(toShip);         // which way is up, likewise
    const off = seen.angleTo(new THREE.Vector3(0, 0, -1));

    // roll that puts the target overhead, and roll that brings the wings level
    const overhead = Math.atan2(-seen.x, seen.y);
    const upright = Math.abs(noseOf(ship).y) < 0.9 ? Math.atan2(-level.x, level.y) : 0;
    const far = THREE.MathUtils.smoothstep(off, FINE, PULL);

    const fine = new THREE.Vector2(Math.atan2(seen.y, -seen.z), Math.atan2(-seen.x, -seen.z));
    const pull = Math.max(0, Math.cos(overhead)) * off;
    stick.set(
        clamp(GAIN * THREE.MathUtils.lerp(fine.x, pull, far)),
        clamp(GAIN * THREE.MathUtils.lerp(fine.y, Math.sin(overhead) * off * 0.5, far)),
        clamp(ROLL_GAIN * THREE.MathUtils.lerp(upright * 0.5, overhead, far)),
    );
    return stick;
}

// One step toward `point` at `throttle` (share of top speed `top`), with the
// craft's agility. Returns true if the collision manager stopped the move.
export function flyToward(ship, point, { top, agility, throttle = 1, collisionManager = null }) {
    // recharging lasers or shields costs a computer pilot speed (ai/aiPower.js)
    if (ship.aiPower && !ship.powerManaged) top *= ship.aiPower.speedFactor();
    const flight = flightOf(ship, top);
    let goal = point;
    if (flight.clear) {
        goal = ship.position.clone().addScaledVector(flight.clear.direction, 200);
        flight.clear.left -= stepSeconds();
        if (flight.clear.left <= 0) flight.clear = null;
    }

    aimStick(ship, goal, flight.stick);
    // its own skill (data/pilotSkill.js), else the game's
    const skill = typeof ship.skill === 'number' ? ship.skill : handling.enemySkill;
    turn(ship, steer(flight.steering, flight.stick, agility, skill, COMPUTER_HANDLING));
    flight.speed = gainSpeed(flight.speed, top * throttle, top, COMPUTER_HANDLING);

    const next = ship.position.clone().addScaledVector(noseOf(ship), flight.speed);
    if (collisionManager && collisionManager.checkCollision({ position: next, name: ship.name })) {
        // at the map's edge (the floor's border, the only thing it checks):
        // turn back in toward the middle for a moment, or a goal out past the
        // edge (a point beyond the target on a pass) would hold it there
        if (!flight.clear) steerClear(ship, new THREE.Vector3().sub(ship.position).setY(-ship.position.y * 0.5), top);
        return true;
    }
    ship.position.copy(next);
    return false;
}
