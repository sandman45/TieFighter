import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { FX_LAYER, glowTexture } from '../utils/glow.js';
import { boxOf } from "../utils/shipBox.js";

// Ships jumping to and from hyperspace. A departing ship surges ahead along its
// nose, trailing streaks of light, and is gone in a flash; an arriving one
// flashes into view far off, streaks in and brakes to its normal speed (or to
// a stop). Every model's nose is its group's -Z.
//
// A scene subject. While ship.jumping is set this class moves the ship, nothing
// can hit it, and it is off the targeting scope (ship.arrived is false).

const DISTANCE = 2600;        // units covered by the surge (the camera sees 3000)
const SECONDS = 1.6;
const SURGE = 4;              // the power the surge grows with: higher is more sudden
const STREAKS = 14;
const STREAK_SECONDS = 0.14;  // a streak is as long as the distance flown in this time
const MAX_STREAK = 700;
const FLASH_SECONDS = 0.5;

export default (scene, audio) => {
    const texture = glowTexture();
    const jumps = [];
    const flashes = [];
    let lastTime = null;

    const noseOf = ship => new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);

    // lines are never thinner than a pixel, so the streaks show at any distance
    function buildStreaks(radius) {
        const positions = new Float32Array(STREAKS * 6);
        const colors = new Float32Array(STREAKS * 6);
        for (let i = 0; i < STREAKS; i++) {
            const angle = Math.random() * Math.PI * 2;
            const out = radius * Math.sqrt(Math.random()) * 0.7;
            const x = Math.cos(angle) * out, y = Math.sin(angle) * out;
            // from the ship (bright) back to a point behind it (dark)
            positions.set([x, y, 0, x, y, 0.5 + Math.random() * 0.5], i * 6);
            colors.set([0.75, 0.9, 1, 0, 0, 0], i * 6);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
            vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        lines.frustumCulled = false;
        lines.layers.set(FX_LAYER);
        return lines;
    }

    // one glow sized to the ship, and a small one that keeps its size on
    // screen, so a jump far away still shows as a twinkle
    function flash(position, radius) {
        [{ size: radius * 6, sizeAttenuation: true }, { size: 0.07, sizeAttenuation: false }].forEach(({ size, sizeAttenuation }) => {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
                map: texture, color: 0xbfe0ff, sizeAttenuation,
                blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
            }));
            sprite.position.copy(position);
            sprite.scale.setScalar(size);
            sprite.layers.set(FX_LAYER);
            scene.add(sprite);
            flashes.push({ sprite, size, age: 0 });
        });
    }

    function start(ship, arriving, { speed = 0, delay = 0 }, onDone) {
        const nose = noseOf(ship);
        ship.jumping = true;
        ship.arrived = false;
        ship.visible = !arriving;
        jumps.push({
            ship, arriving, speed, onDone, nose,
            age: -delay,
            started: false,
            from: ship.position.clone(),   // where it leaves from, or comes to
        });
    }

    // speed: what the ship flies at before the jump or after it, in units per second
    const depart = (ship, options, onDone) => start(ship, false, options, onDone);
    const arrive = (ship, options, onDone) => start(ship, true, options, onDone);

    function begin(jump) {
        jump.started = true;
        jump.ship.visible = true;
        jump.radius = boxOf(jump.ship).getSize(new THREE.Vector3()).length() / 2;
        jump.streaks = buildStreaks(jump.radius);
        jump.streaks.quaternion.copy(jump.ship.quaternion);
        scene.add(jump.streaks);
        if (audio) audio.playSound('REBEL_FLYBY', jump.ship, jump.arriving ? 'JUMP_IN' : 'JUMP_OUT');
    }

    function finish(jump) {
        const { ship, arriving, streaks } = jump;
        scene.remove(streaks);
        streaks.geometry.dispose();
        streaks.material.dispose();
        if (!arriving) flash(ship.position, jump.radius);
        ship.jumping = false;
        ship.visible = arriving;
        ship.arrived = arriving;
        if (jump.onDone) jump.onDone();
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.min(0.1, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        for (let i = jumps.length - 1; i >= 0; i--) {
            const jump = jumps[i];
            jump.age += dt;
            if (jump.age < 0) continue;
            const first = !jump.started;
            if (first) begin(jump);

            // an arrival is a departure played backwards
            const { ship, arriving, speed, nose } = jump;
            const time = Math.min(SECONDS, jump.age);
            const away = arriving ? SECONDS - time : time;   // seconds from the normal-speed end
            const offset = speed * away + DISTANCE * (away / SECONDS) ** SURGE;
            ship.position.copy(jump.from).addScaledVector(nose, arriving ? -offset : offset);
            if (first && arriving) flash(ship.position, jump.radius);

            const velocity = DISTANCE * SURGE * (away / SECONDS) ** (SURGE - 1) / SECONDS;
            jump.streaks.position.copy(ship.position);
            jump.streaks.scale.z = Math.max(0.001, Math.min(MAX_STREAK, velocity * STREAK_SECONDS));

            if (jump.age >= SECONDS) {
                jumps.splice(i, 1);
                finish(jump);
            }
        }

        for (let i = flashes.length - 1; i >= 0; i--) {
            const { sprite, size } = flashes[i];
            flashes[i].age += dt;
            const progress = flashes[i].age / FLASH_SECONDS;
            if (progress >= 1) {
                scene.remove(sprite);
                sprite.material.dispose();
                flashes.splice(i, 1);
                continue;
            }
            sprite.scale.setScalar(size * (1 - progress * progress));
            sprite.material.opacity = 1 - progress;
        }
    }

    return { depart, arrive, update };
};

// turn a ship's nose toward a point
export function faceToward(ship, point) {
    ship.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().lookAt(ship.position, point, new THREE.Vector3(0, 1, 0)));
}
