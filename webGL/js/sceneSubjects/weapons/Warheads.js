import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import eventBus from '../../eventBus/EventBus.js';
import eventBusEvents from '../../eventBus/events.js';
import {
    warheadSpeed, warheadMinSpeed, warheadTurnPerFrame, warheadSlowPerFrame,
    warheadLifetime, warheadDamage,
} from '../../data/warheadStats.js';
import { sizeClassDivisor } from '../../data/shipStats.js';
import { firstHit } from '../../utils/meshRaycast.js';
import { FX_LAYER, glowTexture } from '../../utils/glow.js';
import { boxOf } from "../../utils/shipBox.js";
import { warheadEffect } from "../../utils/originalSounds.js";

// Concussion missiles and proton torpedoes in flight, for every ship in the
// scene. Like LaserCannons it is a scene subject (update(elapsedTime)) and a
// weapon for WeaponsCollisionManager (checkCollision(mesh)).
//
// Steering follows the original (0x32448): a warhead fired with a lock
// quality above 0 turns toward its target each frame by at most its turn
// rate; while the target is outside that turn it sheds speed, down to a
// floor, and once it is back on line it speeds up again to its launch
// speed. Quality 0 (fired without a lock) flies straight, and so does a
// warhead whose target is destroyed.

// How each looks: missiles an orange flare, torpedoes a larger blue ball,
// both glowing (sizes are across, in game units; the TIE is 2 long) with an
// exhaust trail fading behind them for TRAIL_STEPS steps.
const LOOKS = {
    MISSILE:     { color: 0xffaa33, glow: 2.4, trail: 2.2 },
    ADV_MISSILE: { color: 0xffaa33, glow: 2.4, trail: 2.2 },
    TORPEDO:     { color: 0x66aaff, glow: 3.6, trail: 2.4 },
    ADV_TORPEDO: { color: 0x66aaff, glow: 3.6, trail: 2.4 },
    HEAVY_ROCKET: { color: 0xff5522, glow: 4.4, trail: 3.0 },
};
const TRAIL_STEPS = 28;
let glowMap = null;   // one texture for every warhead
const glow = () => glowMap || (glowMap = glowTexture());
const LAUNCH_OFFSET_SIDE = 0.6;     // launchers sit either side of the nose
const LAUNCH_OFFSET_AHEAD = 1.5;
const OUT_OF_PLAY = 5000;           // distance from the origin past which a warhead is dropped

function forwardOf(mesh) {
    // same convention as LaserCannons: built from .rotation, nose along -Z
    const matrix = new THREE.Matrix4().makeRotationFromEuler(mesh.rotation);
    return new THREE.Vector3(0, 0, -1).applyMatrix4(matrix).normalize();
}

function rightOf(mesh) {
    const matrix = new THREE.Matrix4().makeRotationFromEuler(mesh.rotation);
    return new THREE.Vector3(1, 0, 0).applyMatrix4(matrix).normalize();
}

function lookOf(type) {
    return LOOKS[type] || { color: 0xffffff, glow: 2.4, trail: 2.2 };
}

// a white-hot core in a glow of the warhead's colour; the glow is drawn
// on the effects layer, which the target computer does not show
function makeMesh(type) {
    const look = lookOf(type);
    const torpedo = type === 'TORPEDO' || type === 'ADV_TORPEDO' || type === 'HEAVY_ROCKET';
    const geometry = torpedo
        ? new THREE.SphereBufferGeometry(0.35, 12, 8)
        : new THREE.CylinderBufferGeometry(0.1, 0.1, 1.1, 6).rotateX(Math.PI / 2);
    const core = new THREE.Color(look.color).lerp(new THREE.Color(0xffffff), 0.6);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: core }));
    mesh.name = 'WARHEAD';

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow(), color: look.color, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false,
    }));
    halo.scale.setScalar(look.glow);
    halo.layers.set(FX_LAYER);
    mesh.add(halo);
    return mesh;
}

// the exhaust: the warhead's last TRAIL_STEPS positions, newest first, as
// glowing points that fade to nothing (additive, so black is invisible)
function makeTrail(type, position) {
    const look = lookOf(type);
    const color = new THREE.Color(look.color);
    const positions = new Float32Array(TRAIL_STEPS * 3);
    const colors = new Float32Array(TRAIL_STEPS * 3);
    for (let i = 0; i < TRAIL_STEPS; i++) {
        position.toArray(positions, i * 3);
        const fade = (1 - i / TRAIL_STEPS) ** 1.5 * 0.8;
        colors.set([color.r * fade, color.g * fade, color.b * fade], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const trail = new THREE.Points(geometry, new THREE.PointsMaterial({
        map: glow(), size: look.trail, vertexColors: true, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false,
    }));
    trail.name = 'WARHEAD_TRAIL';
    trail.frustumCulled = false;   // its points move every step; its bounds never do
    trail.layers.set(FX_LAYER);
    return trail;
}

// one step of exhaust: everything moves back a place and head is the newest
function advanceTrail(trail, head) {
    const attribute = trail.geometry.attributes.position;
    attribute.array.copyWithin(3, 0, (TRAIL_STEPS - 1) * 3);
    head.toArray(attribute.array, 0);
    attribute.needsUpdate = true;
}

// The point on the target a warhead steers for, in the target's own space so
// it moves and turns with the ship. The original aims at a point on the target
// (a component), never at empty space. It is where the shooter's line of fire
// meets the target or, if that line misses, the target's model vertex nearest
// to it. Never the model origin or bounding-box centre: on the ISD both lie
// outside the hull (the box centre floats above the deck, between the hull
// and the bridge tower), and a warhead steering for one circles it forever.
const surfaceCache = new WeakMap();
const MAX_SURFACE_POINTS = 20000;

// the target's vertices in its own space, read once per ship
function surfacePoints(target) {
    let points = surfaceCache.get(target);
    if (points) return points;
    target.updateMatrixWorld(true);
    const toTarget = new THREE.Matrix4().getInverse(target.matrixWorld);
    const toLocal = new THREE.Matrix4();
    const vertex = new THREE.Vector3();
    const list = [];
    target.traverse(child => {
        const position = child.isMesh && child.geometry && child.geometry.attributes.position;
        if (!position) return;
        toLocal.multiplyMatrices(toTarget, child.matrixWorld);
        const step = Math.max(1, Math.floor(position.count / MAX_SURFACE_POINTS));
        for (let i = 0; i < position.count; i += step) {
            vertex.fromBufferAttribute(position, i).applyMatrix4(toLocal);
            list.push(vertex.x, vertex.y, vertex.z);
        }
    });
    points = new Float32Array(list);
    surfaceCache.set(target, points);
    return points;
}

function aimPointFor(shooter, target, direction) {
    target.updateMatrixWorld(true);
    const hit = firstHit(target, new THREE.Raycaster(shooter.position, direction));
    if (hit) return target.worldToLocal(hit.point);

    // the vertex nearest the line of fire, measured in the target's space
    // (its scale is uniform, so "nearest" is the same there)
    const origin = target.worldToLocal(shooter.position.clone());
    const along = target.worldToLocal(shooter.position.clone().add(direction)).sub(origin).normalize();
    const points = surfacePoints(target);
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < points.length; i += 3) {
        const wx = points[i] - origin.x, wy = points[i + 1] - origin.y, wz = points[i + 2] - origin.z;
        const t = wx * along.x + wy * along.y + wz * along.z;
        if (t <= 0) continue;   // behind the shooter
        const distance = wx * wx + wy * wy + wz * wz - t * t;
        if (distance < bestDistance) {
            bestDistance = distance;
            best = i;
        }
    }
    if (best === -1) return target.worldToLocal(boxOf(target).getCenter(new THREE.Vector3()));
    return new THREE.Vector3(points[best], points[best + 1], points[best + 2]);
}

function aimPointWorld(warhead) {
    warhead.target.updateWorldMatrix(true, false);
    return warhead.target.localToWorld(warhead.aimPoint.clone());
}

// is this ship still something a warhead can chase
function alive(target) {
    return !!target && target.hull > 0 && !!target.parent;
}

// A warhead can be shot down, as the original's briefings say ("try shooting
// the torpedoes down with laser fire or even with your concussion
// missiles"): a laser bolt passing this close to it, or a missile launched at
// it (the player targets an incoming warhead with I: STRINGS.DAT 321, "Missile
// Warning! Key to Target?"; the AI's point defence, ai_states c08, aims
// its missiles at warheads homing on it).
export const INTERCEPT_RADIUS = 1.5;
let warheadCount = 0;

export default (scene, audio) => {
    const active = [];
    const fading = [];   // trails of warheads that are gone, burning out: { trail, at, steps }
    const intercepts = [];   // where warheads met warheads this step, for the flash
    // the warheads themselves, in a group of their own: something to target,
    // but never taken for a ship by whatever looks through the scene's ships
    const layer = new THREE.Group();
    layer.name = 'WARHEADS';
    const inPlay = () => { if (layer.parent !== scene) scene.add(layer); return layer; };
    let lastTime = null;

    // launch one warhead from shooter. target and quality come from the lock:
    // quality 0 flies straight. remote: replaying a shot fired on another
    // player's machine, so it neither needs nor spends that ship's ammo here.
    function launch(shooter, target, quality, { remote = false, type = shooter && shooter.warheadType } = {}) {
        if (!shooter || !type || shooter.hull <= 0) return null;
        if (!remote) {
            if (!(shooter.warheads > 0)) return null;
            shooter.warheads -= 1;
            // (the original's trigger for a resupply: Counter-Attack's Thor)
            if (shooter.warheads === 0) eventBus.post(eventBusEvents.WARHEADS_EMPTY, { designation: shooter.designation });
        }

        // alternate launchers, as the original does
        shooter.nextLauncher = shooter.nextLauncher === 1 ? -1 : 1;
        const direction = forwardOf(shooter);
        const position = shooter.position.clone()
            .addScaledVector(rightOf(shooter), LAUNCH_OFFSET_SIDE * shooter.nextLauncher)
            .addScaledVector(direction, LAUNCH_OFFSET_AHEAD);

        const mesh = makeMesh(type);
        mesh.position.copy(position);
        mesh.lookAt(position.clone().add(direction));
        // something to target and shoot: one hit and it is gone
        Object.assign(mesh, {
            isWarhead: true, name: type, designation: type, userId: `WARHEAD_${++warheadCount}`,
            faction: shooter.faction, hull: 1, maxHull: 1, shields: 0, maxShields: 0, identified: true, arrived: true,
        });
        inPlay().add(mesh);
        const trail = makeTrail(type, position);
        scene.add(trail);

        const speed = warheadSpeed(type);
        const warhead = {
            type, mesh, trail, direction,
            previous: position.clone(),
            speed, launchSpeed: speed,
            quality: target ? quality : 0,
            target: target || null,
            // (at a warhead: its middle; it has no hull to find)
            aimPoint: target ? (target.isWarhead ? new THREE.Vector3() : aimPointFor(shooter, target, direction)) : null,
            life: warheadLifetime(type),
            shooterId: shooter.userId,
            shooterName: shooter.name,
        };
        mesh.warhead = warhead;
        active.push(warhead);

        if (audio) audio.playSound(shooter.faction && shooter.faction !== 'IMPERIAL' && shooter.faction !== 'NEUTRAL' ? 'REBEL_BLAST' : 'BLAST', mesh, warheadEffect(type));
        if (warhead.target && warhead.quality > 0) {
            eventBus.post(eventBusEvents.WARHEAD_INCOMING, {
                targetUserId: warhead.target.userId,
                type,
                shooterDesignation: shooter.designation,
            });
        }
        return warhead;
    }

    function steer(warhead) {
        if (warhead.quality <= 0 || !alive(warhead.target)) return;
        const desired = aimPointWorld(warhead).sub(warhead.mesh.position);
        if (desired.lengthSq() === 0) return;
        desired.normalize();

        const maxTurn = warheadTurnPerFrame(warhead.type, warhead.quality);
        const angle = warhead.direction.angleTo(desired);
        if (angle <= maxTurn) {
            warhead.direction.copy(desired);
            warhead.speed = Math.min(warhead.launchSpeed,
                warhead.speed + warheadSlowPerFrame(warhead.type, warhead.quality));
        } else {
            const axis = new THREE.Vector3().crossVectors(warhead.direction, desired);
            if (axis.lengthSq() < 1e-12) {
                // pointing straight away: any perpendicular axis will do
                axis.set(0, 1, 0);
            }
            warhead.direction.applyAxisAngle(axis.normalize(), maxTurn).normalize();
            // (never below the floor, nor a slow warhead's own top speed: the heavy rocket)
            warhead.speed = Math.max(Math.min(warheadMinSpeed(), warheadSpeed(warhead.type)),
                warhead.speed - warheadSlowPerFrame(warhead.type, warhead.quality));
        }
    }

    // the warhead goes at once; its trail shrinks into where it ended
    function remove(warhead) {
        if (active.indexOf(warhead) === -1) return;
        // (anything targeting it lets go: WARHEAD_GONE)
        warhead.mesh.hull = 0;
        eventBus.post(eventBusEvents.WARHEAD_GONE, { userId: warhead.mesh.userId, mesh: warhead.mesh });
        layer.remove(warhead.mesh);
        warhead.mesh.geometry.dispose();
        warhead.mesh.material.dispose();
        warhead.mesh.children.forEach(child => child.material.dispose());
        fading.push({ trail: warhead.trail, at: warhead.mesh.position.clone(), steps: TRAIL_STEPS });
        const index = active.indexOf(warhead);
        if (index !== -1) active.splice(index, 1);
    }

    function burnOut() {
        fading.slice().forEach(left => {
            advanceTrail(left.trail, left.at);
            if (--left.steps > 0) return;
            scene.remove(left.trail);
            left.trail.geometry.dispose();
            left.trail.material.dispose();
            fading.splice(fading.indexOf(left), 1);
        });
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.max(0, elapsedTime - lastTime);
        lastTime = elapsedTime;

        burnOut();
        active.slice().forEach(warhead => {
            if (!active.includes(warhead)) return;   // (shot down this step by another)
            warhead.life -= dt;
            if (warhead.life <= 0 || warhead.mesh.position.length() > OUT_OF_PLAY) {
                remove(warhead);
                return;
            }
            steer(warhead);
            warhead.previous.copy(warhead.mesh.position);
            warhead.mesh.position.addScaledVector(warhead.direction, warhead.speed);
            warhead.mesh.lookAt(warhead.mesh.position.clone().add(warhead.direction));
            advanceTrail(warhead.trail, warhead.mesh.position);
            // a warhead sent after another: both go when it gets there
            const prey = warhead.target && warhead.target.isWarhead ? warhead.target.warhead : null;
            if (prey && active.includes(prey) && new THREE.Line3(warhead.previous, warhead.mesh.position)
                .closestPointToPoint(prey.mesh.position, true, new THREE.Vector3())
                .distanceTo(prey.mesh.position) < INTERCEPT_RADIUS + prey.speed) {
                intercepts.push({ at: prey.mesh.position.clone(), shooterId: warhead.shooterId });
                remove(prey);
                remove(warhead);
            }
        });
    }

    // the bolt from `from` to `to` (one step of its flight) has passed through
    // a warhead fired by another side: the warhead is gone. Its position, or null
    function strikeBy(from, to, { shooterId, faction } = {}) {
        const path = new THREE.Line3(from, to);
        const near = new THREE.Vector3();
        for (let i = 0; i < active.length; i++) {
            const warhead = active[i];
            if (warhead.shooterId === shooterId || (faction && warhead.mesh.faction === faction)) continue;
            const at = warhead.mesh.position;
            if (path.closestPointToPoint(at, true, near).distanceTo(at) > INTERCEPT_RADIUS + warhead.speed / 2) continue;
            const where = at.clone();
            remove(warhead);
            return where;
        }
        return null;
    }

    // where warheads met warheads since last asked
    const takeIntercepts = () => intercepts.splice(0, intercepts.length);

    // the warheads in flight homing on this craft (with a lock), nearest first
    function homingOn(mesh) {
        return active.filter(w => w.target === mesh && w.quality > 0)
            .sort((a, b) => a.mesh.position.distanceTo(mesh.position) - b.mesh.position.distanceTo(mesh.position));
    }

    // Did a warhead reach this ship during its last move? The swept segment
    // from its previous to its current position is tested, so a fast warhead
    // cannot step through a fighter. Fighter-sized targets are hit when the
    // segment enters their bounding box (a proximity fuse); capital ships
    // need the segment to meet their actual hull, so a torpedo can fly past
    // the ISD's wedge-shaped flanks. So does any ship that is not the
    // warhead's target: a missile at the shuttle docked beside a transport
    // must not go off in the empty corners of the transport's box.
    function checkCollision(mesh) {
        if (!mesh || !mesh.userId || !(mesh.hull > 0)) return { collision: false };

        let box = null;   // the ship's bounds, worked out once for all the warheads
        for (let i = 0; i < active.length; i++) {
            const warhead = active[i];
            if (warhead.shooterId === mesh.userId) continue;

            const start = warhead.previous;
            const end = warhead.mesh.position;
            const segment = end.clone().sub(start);
            const length = segment.length();
            if (length === 0) continue;
            const direction = segment.divideScalar(length);

            // proximity fuse: passing right by its aim point counts, so a
            // warhead aimed at an edge or corner cannot graze past it
            const aim = warhead.target === mesh && warhead.aimPoint ? aimPointWorld(warhead) : null;
            const fused = !!aim && new THREE.Line3(start, end)
                .closestPointToPoint(aim, true, new THREE.Vector3())
                .distanceTo(aim) < Math.max(1, warhead.speed);

            let hitPoint;
            if (fused) {
                hitPoint = aim;
            } else {
                if (!box) box = boxOf(mesh);
                const entry = box.containsPoint(start)
                    ? start.clone()
                    : new THREE.Ray(start, direction).intersectBox(box, new THREE.Vector3());
                if (!entry || entry.distanceTo(start) > length) continue;

                hitPoint = entry;
                if (sizeClassDivisor(mesh.name) > 1 || warhead.target !== mesh) {
                    const raycaster = new THREE.Raycaster(start, direction, 0, length + 0.5);
                    const hit = firstHit(mesh, raycaster);
                    if (!hit) continue;
                    hitPoint = hit.point;
                }
            }

            const result = {
                collision: true,
                name: 'Warhead-hit',
                hitPoint,
                damage: warheadDamage(warhead.type, mesh.name),
                shooterName: warhead.shooterName,
                shooterId: warhead.shooterId,
                weapon: warhead.type,
            };
            remove(warhead);
            return result;
        }
        return { collision: false };
    }

    // named launch, not fire: MultiPlayer replays remote laser shots by
    // calling fire() on every scene subject that has one
    return {
        launch,
        update,
        checkCollision,
        strikeBy,
        takeIntercepts,
        homingOn,
        active,
    };
};
