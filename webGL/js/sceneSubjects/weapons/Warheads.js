import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import eventBus from '../../eventBus/EventBus.js';
import eventBusEvents from '../../eventBus/events.js';
import {
    warheadSpeed, warheadMinSpeed, warheadTurnPerFrame, warheadSlowPerFrame,
    warheadLifetime, warheadDamage,
} from '../../data/warheadStats.js';
import { sizeClassDivisor } from '../../data/shipStats.js';
import { firstHit } from '../../utils/meshRaycast.js';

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

const COLORS = {
    MISSILE: 0xffaa33, ADV_MISSILE: 0xffaa33,
    TORPEDO: 0x66aaff, ADV_TORPEDO: 0x66aaff,
};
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

function makeMesh(type) {
    const color = COLORS[type] || 0xffffff;
    const torpedo = type === 'TORPEDO' || type === 'ADV_TORPEDO';
    // torpedoes are glowing balls of energy, missiles small streaks
    const geometry = torpedo
        ? new THREE.SphereBufferGeometry(0.35, 12, 8)
        : new THREE.CylinderBufferGeometry(0.08, 0.08, 0.9, 6).rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
    mesh.name = 'WARHEAD';
    return mesh;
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
    if (best === -1) return target.worldToLocal(new THREE.Box3().setFromObject(target).getCenter(new THREE.Vector3()));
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

export default (scene, audio) => {
    const active = [];
    let lastTime = null;

    // launch one warhead from shooter. target and quality come from the lock:
    // quality 0 flies straight. remote: replaying a shot fired on another
    // player's machine, so it neither needs nor spends that ship's ammo here.
    function launch(shooter, target, quality, { remote = false, type = shooter && shooter.warheadType } = {}) {
        if (!shooter || !type || shooter.hull <= 0) return null;
        if (!remote) {
            if (!(shooter.warheads > 0)) return null;
            shooter.warheads -= 1;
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
        scene.add(mesh);

        const speed = warheadSpeed(type);
        const warhead = {
            type, mesh, direction,
            previous: position.clone(),
            speed, launchSpeed: speed,
            quality: target ? quality : 0,
            target: target || null,
            aimPoint: target ? aimPointFor(shooter, target, direction) : null,
            life: warheadLifetime(type),
            shooterId: shooter.userId,
            shooterName: shooter.name,
        };
        active.push(warhead);

        if (audio) audio.playSound(shooter.faction === 'REBELLION' ? 'REBEL_BLAST' : 'BLAST', mesh);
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
            warhead.speed = Math.max(warheadMinSpeed(),
                warhead.speed - warheadSlowPerFrame(warhead.type, warhead.quality));
        }
    }

    function remove(warhead) {
        scene.remove(warhead.mesh);
        warhead.mesh.geometry.dispose();
        warhead.mesh.material.dispose();
        const index = active.indexOf(warhead);
        if (index !== -1) active.splice(index, 1);
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.max(0, elapsedTime - lastTime);
        lastTime = elapsedTime;

        active.slice().forEach(warhead => {
            warhead.life -= dt;
            if (warhead.life <= 0 || warhead.mesh.position.length() > OUT_OF_PLAY) {
                remove(warhead);
                return;
            }
            steer(warhead);
            warhead.previous.copy(warhead.mesh.position);
            warhead.mesh.position.addScaledVector(warhead.direction, warhead.speed);
            warhead.mesh.lookAt(warhead.mesh.position.clone().add(warhead.direction));
        });
    }

    // Did a warhead reach this ship during its last move? The swept segment
    // from its previous to its current position is tested, so a fast warhead
    // cannot step through a fighter. Fighter-sized targets are hit when the
    // segment enters their bounding box (a proximity fuse); capital ships
    // need the segment to meet their actual hull, so a torpedo can fly past
    // the ISD's wedge-shaped flanks.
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
                if (!box) box = new THREE.Box3().setFromObject(mesh);
                const entry = box.containsPoint(start)
                    ? start.clone()
                    : new THREE.Ray(start, direction).intersectBox(box, new THREE.Vector3());
                if (!entry || entry.distanceTo(start) > length) continue;

                hitPoint = entry;
                if (sizeClassDivisor(mesh.name) > 1) {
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
        active,
    };
};
