import { here } from '../utils/originalSounds.js';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import eventType from '../eventBus/events.js';
import { FX_LAYER, glowTexture } from '../utils/glow.js';
import { boxOf } from "../utils/shipBox.js";

// What a laser bolt or warhead does where it lands: a flash, and sparks thrown
// off the surface. Bare hull burns orange and throws embers; a shield flares
// blue-green and scatters the bolt. Effects ride along with the ship they hit.
//
// A scene subject: WeaponsCollisionManager finds it by name and calls trigger().

const LASER = { size: 3.2, sparks: 18, speed: [5, 16], seconds: 0.5, sparkSize: 0.35 };
const WARHEAD = { size: 9, sparks: 80, speed: [8, 34], seconds: 1.1, sparkSize: 0.4 };

const HULL = { core: 0xffffff, flare: 0xffb050, fade: 0xff4a10, sparks: 0xffc070 };
const SHIELD = { core: 0xe8ffff, flare: 0x60d8ff, fade: 0x1a78ff, sparks: 0xa0f0ff };

const MAX_HITS = 24;   // effects alive at once; the oldest makes way for a new one

const randomDirection = () => new THREE.Vector3(
    Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();

export default (scene, audio, camera) => {
    camera.layers.enable(FX_LAYER);
    const texture = glowTexture();
    const hits = [];
    let lastTime = null;

    function glow(color, size, seconds, delay = 0) {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: texture, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        sprite.layers.set(FX_LAYER);
        sprite.visible = false;
        return { sprite, size, seconds, delay };
    }

    // sparks fly off the surface, away from the middle of the ship
    function sparkBurst(style, color, outward) {
        const directions = [];
        for (let i = 0; i < style.sparks; i++) {
            const speed = style.speed[0] + Math.random() * (style.speed[1] - style.speed[0]);
            directions.push(randomDirection().addScaledVector(outward, 0.8).normalize().multiplyScalar(speed));
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(style.sparks * 3), 3));
        const points = new THREE.Points(geometry, new THREE.PointsMaterial({
            map: texture, color, size: style.sparkSize,
            blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        points.frustumCulled = false;
        points.layers.set(FX_LAYER);
        return { points, directions, seconds: style.seconds };
    }

    function remove(hit) {
        scene.remove(hit.group);
        hit.glows.forEach(({ sprite }) => sprite.material.dispose());
        hit.burst.points.geometry.dispose();
        hit.burst.points.material.dispose();
    }

    // ship: the mesh that was hit; shielded: its shields took the hit
    function trigger(position, { ship = null, shielded = false, warhead = false } = {}) {
        if (audio) {
            // the original's: the player's own craft struck is heard in the cockpit, another's from where it is
            const own = ship && ship.playerName;
            const place = own || !here('HIT_OTHER') ? null : { getWorldPosition: into => into.copy(position) };
            audio.playSound("HIT", place, own ? (shielded ? 'HIT_SHIELDS' : 'HIT_HULL') : 'HIT_OTHER');
        }
        if (hits.length >= MAX_HITS) remove(hits.shift());

        const style = warhead ? WARHEAD : LASER;
        const colors = shielded ? SHIELD : HULL;
        const outward = ship
            ? boxOf(ship).getCenter(new THREE.Vector3()).sub(position).negate()
            : new THREE.Vector3();
        outward.normalize();

        const glows = [
            glow(colors.core, style.size * 0.6, style.seconds * 0.3),
            glow(colors.flare, style.size, style.seconds * 0.6),
            glow(colors.fade, style.size * 1.5, style.seconds),
        ];
        // a warhead goes off in several blasts around the point of impact
        if (warhead) {
            for (let i = 0; i < 5; i++) {
                const extra = glow(i % 2 ? colors.fade : colors.flare,
                    style.size * (0.4 + Math.random() * 0.4), 0.5, Math.random() * 0.35);
                extra.sprite.position.copy(randomDirection()).multiplyScalar(style.size * 0.3);
                glows.push(extra);
            }
        }
        const burst = sparkBurst(style, colors.sparks, outward);

        const group = new THREE.Group();
        group.position.copy(position);
        glows.forEach(({ sprite }) => group.add(sprite));
        group.add(burst.points);
        scene.add(group);
        hits.push({
            group, glows, burst, ship,
            shipPosition: ship && ship.position.clone(),
            age: 0,
            seconds: Math.max(style.seconds, ...glows.map(({ delay, seconds }) => delay + seconds)),
        });
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.min(0.1, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        for (let i = hits.length - 1; i >= 0; i--) {
            const hit = hits[i];
            hit.age += dt;
            if (hit.age >= hit.seconds) {
                remove(hit);
                hits.splice(i, 1);
                continue;
            }
            // keep up with the ship, for as long as it is there
            if (hit.ship && hit.ship.parent) {
                hit.group.position.add(hit.ship.position).sub(hit.shipPosition);
                hit.shipPosition.copy(hit.ship.position);
            }
            hit.glows.forEach(({ sprite, size, seconds, delay }) => {
                const progress = (hit.age - delay) / seconds;
                sprite.visible = progress >= 0 && progress < 1;
                if (!sprite.visible) return;
                sprite.scale.setScalar(size * (0.4 + 0.6 * Math.sqrt(progress)));
                sprite.material.opacity = 1 - progress;
            });
            // sparks start fast and slow down
            const progress = Math.min(1, hit.age / hit.burst.seconds);
            const reach = hit.burst.seconds * (progress - progress * progress / 2);
            const points = hit.burst.points;
            hit.burst.directions.forEach((direction, s) => points.geometry.attributes.position.setXYZ(s,
                direction.x * reach, direction.y * reach, direction.z * reach));
            points.geometry.attributes.position.needsUpdate = true;
            points.material.opacity = 1 - progress;
        }
    }

    return { name: eventType.EXPLOSION, update, trigger };
};
