import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import eventBus from '../eventBus/EventBus.js';
import events from '../eventBus/events.js';
import { sizeClassDivisor } from '../data/shipStats.js';
import { buildChunks, cutShip, isCut, shipMeshes } from '../utils/shatterModel.js';

// A destroyed ship breaks apart: a fireball and sparks, then its own model in
// chunks that keep the ship's momentum, tumble away glowing hot, trail fire,
// cool down, and finally go off one by one in small blasts.
//
// A scene subject: it hears SHIP_DESTROYED (posted while the ship is still in
// the scene) and needs nothing from the code that removes the ship.

const FIGHTER = {
    chunks: 8,
    speed: [1.0, 2.2],    // how fast chunks fly apart, in ship radii per second
    spin: 3.5,            // rad per second, at most
    life: [2.5, 5],       // seconds until a chunk burns out
    blasts: 5,            // fireball puffs
    blastSpread: 0.5,     // seconds the puffs are spread over
};
// capital ships come apart slowly, with blasts running along the hull
const CAPITAL = {
    chunks: 14, speed: [0.05, 0.14], spin: 0.15, life: [9, 15], blasts: 24, blastSpread: 4,
};
const MAX_PUFFS = 160;         // fire sprites alive at once, over all ships
const SPARKS = 90;
// Wreckage is drawn on its own layer, which only the main camera shows: the
// target computer draws in wireframe, and building that for new debris stutters
const WRECK_LAYER = 1;
const COOL_SECONDS = 1.8;
const PLAYER_MOMENTUM = 0.15;  // share of its speed the player's own wreck keeps
const HOT = new THREE.Color(1, 0.32, 0.06);

const between = ([low, high]) => low + Math.random() * (high - low);
const randomDirection = () => new THREE.Vector3(
    Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();

// EventBus has no unsubscribe, so only the newest scene's breakup reacts
let latestRunId = 0;

function glowTexture() {
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const distance = Math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2);
            const glow = Math.max(0, 1 - distance) ** 1.6;
            data.set([255, 255, 255, Math.round(glow * 255)], (y * size + x) * 4);
        }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
}

export default (scene, audio, camera) => {
    camera.layers.enable(WRECK_LAYER);
    const runId = ++latestRunId;
    const texture = glowTexture();
    const lastPositions = new Map();   // ship uuid -> position last frame
    const velocities = new Map();      // ship uuid -> units per second
    const chunks = [];
    const puffs = [];
    const sparks = [];
    const pending = [];                // blasts still to go off
    let lastTime = null;
    let now = 0;

    function puff(position, size, seconds, velocity, color) {
        if (puffs.length >= MAX_PUFFS) return;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: texture, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        sprite.position.copy(position);
        sprite.scale.setScalar(size * 0.3);
        sprite.layers.set(WRECK_LAYER);
        scene.add(sprite);
        puffs.push({ sprite, size, seconds, age: 0, velocity });
    }

    function blast(position, size, velocity) {
        puff(position, size * 0.7, 0.18, velocity, 0xffffff);
        puff(position, size, 0.5, velocity, 0xffc060);
        puff(position, size * 1.4, 0.9, velocity, 0xff5a18);
    }

    function throwSparks(position, radius, velocity, seconds) {
        const positions = new Float32Array(SPARKS * 3);
        const directions = [];
        for (let i = 0; i < SPARKS; i++) {
            positions.set([position.x, position.y, position.z], i * 3);
            directions.push(randomDirection().multiplyScalar(radius * (1 + Math.random() * 4)).add(velocity));
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const points = new THREE.Points(geometry, new THREE.PointsMaterial({
            map: texture, color: 0xffd080, size: radius * 0.14,
            blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        points.frustumCulled = false;
        points.layers.set(WRECK_LAYER);
        scene.add(points);
        sparks.push({ points, directions, age: 0, seconds });
    }

    function breakApart(ship) {
        const capital = sizeClassDivisor(ship.name) > 1;
        const style = capital ? CAPITAL : FIGHTER;
        const box = new THREE.Box3().setFromObject(ship);
        if (box.isEmpty()) return;
        const centre = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const radius = size.length() / 2;
        const velocity = (velocities.get(ship.uuid) || new THREE.Vector3()).clone();
        // the camera stops where the player died: keep their wreck in front of it
        if (ship.powerManaged) velocity.multiplyScalar(PLAYER_MOMENTUM);

        // hot copies of the ship's materials, shared by all its chunks, so
        // other ships using the same materials are not affected
        const hot = new Map();
        const materialFor = material => {
            if (Array.isArray(material)) return material.map(materialFor);
            if (!hot.has(material)) {
                const copy = material.clone();
                copy.side = THREE.DoubleSide;   // the torn-open inside shows too
                if (copy.emissive) copy.emissive.copy(HOT);
                hot.set(material, copy);
            }
            return hot.get(material);
        };

        buildChunks(ship, style.chunks, materialFor).forEach(({ group, radius: chunkRadius }) => {
            const outward = group.position.clone().sub(centre);
            if (outward.lengthSq() < 1e-6) outward.copy(randomDirection());
            outward.normalize().addScaledVector(randomDirection(), 0.5).normalize();
            group.traverse(part => part.layers.set(WRECK_LAYER));
            scene.add(group);
            chunks.push({
                group,
                radius: chunkRadius,
                velocity: outward.multiplyScalar(radius * between(style.speed)).add(velocity),
                axis: randomDirection(),
                spin: style.spin * (0.3 + Math.random() * 0.7),
                age: 0,
                life: between(style.life),
                nextTrail: 0,
                materials: [...hot.values()],
                capital,
            });
        });

        blast(centre, capital ? radius * 0.5 : radius * 2.2, velocity);
        for (let i = 0; i < style.blasts; i++) {
            pending.push({
                at: now + Math.random() * style.blastSpread,
                position: centre.clone().add(new THREE.Vector3(
                    (Math.random() - 0.5) * size.x * 0.7,
                    (Math.random() - 0.5) * size.y * 0.7,
                    (Math.random() - 0.5) * size.z * 0.7)),
                size: radius * (capital ? 0.15 + Math.random() * 0.25 : 0.6 + Math.random() * 0.8),
                velocity,
                from: now,
            });
        }
        throwSparks(centre, capital ? radius * 0.2 : radius, velocity, capital ? 4 : 1.6);

        if (audio) {
            const source = new THREE.Object3D();
            source.position.copy(centre);
            source.updateMatrixWorld();
            audio.playSound(ship.faction === 'REBELLION' ? 'EXPLODE_REBEL' : 'EXPLODE_EMPIRE', source);
        }
    }

    eventBus.subscribe(events.SHIP_DESTROYED, ({ userId, designation } = {}) => {
        if (runId !== latestRunId) return;
        const ship = scene.children.find(child => child.userId && child.visible
            && (userId !== undefined ? child.userId === userId : child.designation === designation));
        if (!ship) return;
        try {
            breakApart(ship);
        } catch (error) {
            // only an effect: never let it stop the ship from being destroyed
            console.error('ship breakup failed', error);
        }
    });

    // ship velocities for momentum, and cut one new craft type per frame ahead
    // of time, so nothing has to be computed at the moment of an explosion
    function watchShips(dt) {
        let prepared = false;
        scene.children.forEach(ship => {
            if (!ship.userId) return;
            const last = lastPositions.get(ship.uuid);
            if (last && dt > 0) {
                velocities.set(ship.uuid, ship.position.clone().sub(last).divideScalar(dt));
                last.copy(ship.position);
            } else if (!last) {
                lastPositions.set(ship.uuid, ship.position.clone());
            }
            if (!prepared && ship.name && !isCut(ship.name) && shipMeshes(ship).length > 0) {
                cutShip(ship, (sizeClassDivisor(ship.name) > 1 ? CAPITAL : FIGHTER).chunks);
                prepared = true;
            }
        });
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.min(0.1, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;
        now += dt;
        watchShips(dt);

        for (let i = pending.length - 1; i >= 0; i--) {
            if (now < pending[i].at) continue;
            const { position, size, velocity, from } = pending.splice(i, 1)[0];
            blast(position.addScaledVector(velocity, now - from), size, velocity);
        }

        for (let i = chunks.length - 1; i >= 0; i--) {
            const chunk = chunks[i];
            chunk.age += dt;
            chunk.group.position.addScaledVector(chunk.velocity, dt);
            chunk.group.rotateOnWorldAxis(chunk.axis, chunk.spin * dt);
            const heat = Math.max(0, 1 - chunk.age / (chunk.capital ? COOL_SECONDS * 4 : COOL_SECONDS));
            chunk.materials.forEach(material => {
                if (material.emissive) material.emissive.copy(HOT).multiplyScalar(heat * heat);
            });
            if (heat > 0 && chunk.age >= chunk.nextTrail) {
                chunk.nextTrail = chunk.age + (chunk.capital ? 0.5 : 0.12);
                puff(chunk.group.position, chunk.radius * (0.5 + heat * 0.7), 0.6,
                    chunk.velocity.clone().multiplyScalar(0.5), 0xff6a20);
            }
            if (chunk.age >= chunk.life) {
                blast(chunk.group.position, chunk.radius * (chunk.capital ? 1 : 1.8), chunk.velocity);
                scene.remove(chunk.group);
                chunks.splice(i, 1);
                // materials are shared by the ship's chunks: free them with the
                // last one. The geometry is left alone, because disposing it
                // would also drop the vertex data other chunks still draw from
                if (!chunks.some(other => other.materials[0] === chunk.materials[0])) {
                    chunk.materials.forEach(material => material.dispose());
                }
            }
        }

        for (let i = puffs.length - 1; i >= 0; i--) {
            const item = puffs[i];
            item.age += dt;
            const progress = item.age / item.seconds;
            if (progress >= 1) {
                scene.remove(item.sprite);
                item.sprite.material.dispose();
                puffs.splice(i, 1);
                continue;
            }
            item.sprite.position.addScaledVector(item.velocity, dt);
            item.sprite.scale.setScalar(item.size * (0.3 + 0.7 * Math.sqrt(progress)));
            item.sprite.material.opacity = 1 - progress;
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
            const burst = sparks[i];
            burst.age += dt;
            if (burst.age >= burst.seconds) {
                scene.remove(burst.points);
                burst.points.geometry.dispose();
                burst.points.material.dispose();
                sparks.splice(i, 1);
                continue;
            }
            const position = burst.points.geometry.attributes.position;
            burst.directions.forEach((direction, s) => position.setXYZ(s,
                position.getX(s) + direction.x * dt,
                position.getY(s) + direction.y * dt,
                position.getZ(s) + direction.z * dt));
            position.needsUpdate = true;
            burst.points.material.opacity = 1 - burst.age / burst.seconds;
        }
    }

    return { update };
};
