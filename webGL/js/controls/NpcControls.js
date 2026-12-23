import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { flyToward } from './pilot.js';
import { handling } from '../data/handling.js';
import { combatFor } from '../data/pilotSkill.js';

// a computer pilot's fighting by its skill (pilotSkill.js#combatFor)
export const combatOf = mesh => combatFor(typeof mesh.skill === 'number' ? mesh.skill : handling.enemySkill);

export default (scene, gameObjMesh, config, command, direction, collisionManager, audio, laser, target) => {
    let collision = false;

    if(command === "patrol") {
        config.direction = direction;
        collision = moveObject(gameObjMesh, config, collisionManager, audio);
    } else if(command === "turnAround") {
        rotate(gameObjMesh, Math.PI, "y", 200, config);
    } else if(command === "fire") {
        fireWeapon(gameObjMesh, config, laser);
    } else if(command === "burstFire") {
        // `target`, when supplied, is a () => boolean re-aim check run before
        // each shot in the burst — without it, a burst keeps firing on its
        // 300ms timer even after the ship has turned away mid-burst
        burstFire(gameObjMesh, config, laser, target);
    } else if(command === "moveToward") {
        collision = moveToward(gameObjMesh, config, target, collisionManager);
    } else if(command === "lookAtTarget") {
        lookAtTarget(gameObjMesh, target, config);
    } else if(command === "moveForward") {
        collision = moveForward(gameObjMesh, config, collisionManager);
    } else if(command === "fly") {
        // fighters and the shuttle: the flight model the player flies (pilot.js), at
        // config.throttle (share of top speed, default full)
        if(target) {
            const point = target.isVector3 ? target : target.position;
            collision = flyToward(gameObjMesh, point, { top: config.speed, agility: config.rollSpeed || 0.009,
                throttle: config.throttle === undefined ? 1 : config.throttle, collisionManager });
        }
    }

    return collision;
}

/**
 * moveObject
 * original patrol movement — moves forward along facing direction
 */
function moveObject(mesh, config, collisionManager, audio) {
    if(mesh.name === "Y_WING" || mesh.name === "SHUTTLE"){
        const matrix = new THREE.Matrix4();
        matrix.extractRotation(mesh.matrix);
        const directionVector = new THREE.Vector3(0, 0, 1);
        directionVector.applyMatrix4(matrix);

        const direction = -1;
        const stepVector = directionVector.multiplyScalar(config.speed * direction);
        const tPosition = mesh.position.clone().add(stepVector);
        let collision = false;
        if(collisionManager){
            collision = collisionManager.checkCollision({ position: tPosition, name: mesh.name });
        }
        if(!collision){
            mesh.position.add(stepVector);
        }
        return collision;
    }
}

/**
 * moveForward
 * moves any mesh forward along its current facing direction
 */
function moveForward(mesh, config, collisionManager) {
    const matrix = new THREE.Matrix4();
    matrix.extractRotation(mesh.matrix);
    const directionVector = new THREE.Vector3(0, 0, -1);
    directionVector.applyMatrix4(matrix);

    const stepVector = directionVector.multiplyScalar(config.speed);
    const tPosition = mesh.position.clone().add(stepVector);
    let collision = false;
    if(collisionManager){
        collision = collisionManager.checkCollision({ position: tPosition, name: mesh.name });
    }
    if(!collision){
        mesh.position.add(stepVector);
    }
    return collision;
}

/**
 * moveToward
 * steers the mesh toward a world-space position or mesh
 */
function moveToward(mesh, config, target, collisionManager) {
    if(!target) return false;

    const targetPos = target.isVector3 ? target : target.position.clone();

    // step toward target
    const direction = new THREE.Vector3()
        .subVectors(targetPos, mesh.position)
        .normalize();

    const stepVector = direction.multiplyScalar(config.speed);
    const tPosition = mesh.position.clone().add(stepVector);

    let collision = false;
    if(collisionManager){
        collision = collisionManager.checkCollision({ position: tPosition, name: mesh.name });
    }
    if(!collision){
        mesh.position.add(stepVector);
    }
    return collision;
}

/**
 * lookAtTarget
 * smoothly rotates mesh to face a target position or mesh
 */
function lookAtTarget(mesh, target, config) {
    if(!target) return;
    if(config.rotation && config.rotation.rotating) return;

    const targetPos = target.isVector3 ? target : target.position.clone();

    // get the angle to the target on the Y axis
    const direction = new THREE.Vector3()
        .subVectors(targetPos, mesh.position)
        .normalize();

    const targetAngle = Math.atan2(direction.x, direction.z);
    const currentAngle = mesh.rotation.y;
    const diff = targetAngle - currentAngle;

    // only tween if the difference is significant
    if(Math.abs(diff) > 0.05) {
        if(config.rotation) config.rotation.rotating = true;
        new TWEEN.Tween(mesh.rotation)
            .to({ y: targetAngle }, 800)
            .easing(TWEEN.Easing.Quadratic.InOut)
            .onComplete(() => {
                if(config.rotation) config.rotation.rotating = false;
            })
            .start();
    }
}

/**
 * fireWeapon
 * single shot fire
 */
function fireWeapon(mesh, config, laser) {
    if(!config.weapons.firing){
        config.weapons.firing = true;
        laser.fire(mesh, 2, mesh.faction, { spread: combatOf(mesh).spread });
        config.weapons.firing = false;
    }
}

/**
 * burstFire
 * fires a burst of shots with a cooldown between bursts
 */
function burstFire(mesh, config, laser, canFireNow) {
    if(!laser) return;

    // initialise burst state on config if not present
    if(config.weapons.burstCooldown === undefined) {
        config.weapons.burstCooldown = 0;
        config.weapons.burstCount = 0;
        config.weapons.inBurst = false;
    }

    const now = Date.now();

    if(!config.weapons.inBurst && now > config.weapons.burstCooldown) {
        // start a new burst — 3 shots 300ms apart (more for an ace, its pauses shorter)
        const combat = combatOf(mesh);
        config.weapons.inBurst = true;
        config.weapons.burstCount = 0;

        // fire the first shot immediately — setInterval doesn't invoke its
        // callback until after the first 300ms delay, which was letting a
        // fast-moving fighter fly past the target before even the first
        // shot of the burst went out
        laser.fire(mesh, 2, mesh.faction, { spread: combatOf(mesh).spread });
        config.weapons.burstCount++;

        const burstInterval = setInterval(() => {
            if(mesh.hull <= 0) {
                clearInterval(burstInterval);
                config.weapons.inBurst = false;
                return;
            }

            // the ship may have turned away since the burst started (e.g.
            // banking off toward an egress waypoint) — bail out rather than
            // firing the remaining shots off into space
            if(canFireNow && !canFireNow()) {
                clearInterval(burstInterval);
                config.weapons.inBurst = false;
                // short retry cooldown so it can resume firing as soon as it
                // lines back up, instead of waiting the full burst cooldown
                config.weapons.burstCooldown = Date.now() + 300;
                return;
            }

            laser.fire(mesh, 2, mesh.faction, { spread: combatOf(mesh).spread });
            config.weapons.burstCount++;
            if(config.weapons.burstCount >= combat.burst) {
                clearInterval(burstInterval);
                config.weapons.inBurst = false;
                // cooldown between bursts, at random for variety: 2-4 seconds
                // (ours: the player's side 1-2, so allied TIEs pull their weight),
                // unless the ship's weapons say otherwise (burstPause: [least, more] ms)
                const [least, more] = config.weapons.burstPause || burstPauseFor(mesh);
                config.weapons.burstCooldown = now + (least + Math.random() * more) * combat.pause;
            }
        }, 300);
    }
}

export const BURST_PAUSE = { IMPERIAL: [1000, 1000], other: [2000, 2000] };
export const burstPauseFor = mesh => BURST_PAUSE[mesh.faction] || BURST_PAUSE.other;

/**
 * rotate
 * rotate game object by angle on axis
 */
function rotate(mesh, angle, axis = "y", duration = 300, config) {
    duration -= 50;
    let finalAngle;
    let tweenObj;
    if(!config.rotation.rotating) {
        if(axis === "y"){
            finalAngle = mesh.rotation.y + angle;
            tweenObj = { y: finalAngle };
        } else if(axis === "x") {
            finalAngle = mesh.rotation.x + angle;
            tweenObj = { x: finalAngle };
        } else if(axis === "z") {
            finalAngle = mesh.rotation.z + angle;
            tweenObj = { z: finalAngle };
        }
        config.rotation.rotating = true;
        new TWEEN.Tween(mesh.rotation)
            .to(tweenObj, duration)
            .easing(TWEEN.Easing.Quadratic.InOut)
            .onComplete(() => config.rotation.rotating = false)
            .start();
    }
}