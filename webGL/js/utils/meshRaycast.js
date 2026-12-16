import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// Fast ray tests against a ship's real triangles.
//
// THREE.Raycaster tries every triangle of every mesh whose bounds the ray
// enters, and the ship models have 35,000 to 78,000. That is too slow for the
// aim crosshair, which casts up to 18 rays at a ship every frame. Here each
// geometry's triangles are sorted once into a tree of boxes, so a ray only
// tries the few near its path. The answer is the same as the raycaster's.

const LEAF = 8;   // triangles in a box that is not divided further

const trees = new WeakMap();   // geometry -> tree

function buildTree(geometry) {
    const position = geometry.attributes.position;
    const index = geometry.index;
    const count = Math.floor((index || position).count / 3);
    const corners = new Float32Array(count * 9);
    const low = new Float32Array(count * 3), high = new Float32Array(count * 3);
    for (let t = 0; t < count; t++) {
        for (let axis = 0; axis < 3; axis++) { low[t * 3 + axis] = Infinity; high[t * 3 + axis] = -Infinity; }
        for (let k = 0; k < 3; k++) {
            const v = index ? index.getX(t * 3 + k) : t * 3 + k;
            const point = [position.getX(v), position.getY(v), position.getZ(v)];
            for (let axis = 0; axis < 3; axis++) {
                const value = corners[t * 9 + k * 3 + axis] = point[axis];
                if (value < low[t * 3 + axis]) low[t * 3 + axis] = value;
                if (value > high[t * 3 + axis]) high[t * 3 + axis] = value;
            }
        }
    }
    const order = new Uint32Array(count);
    for (let t = 0; t < count; t++) order[t] = t;

    function build(start, end) {
        const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        const middles = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let i = start; i < end; i++) {
            for (let axis = 0; axis < 3; axis++) {
                const lo = low[order[i] * 3 + axis], hi = high[order[i] * 3 + axis], middle = (lo + hi) / 2;
                if (lo < box[axis]) box[axis] = lo;
                if (hi > box[axis + 3]) box[axis + 3] = hi;
                if (middle < middles[axis]) middles[axis] = middle;
                if (middle > middles[axis + 3]) middles[axis + 3] = middle;
            }
        }
        const node = { box, start, end, left: null, right: null };
        if (end - start <= LEAF) return node;

        // divide across the longest side
        const sizes = [0, 1, 2].map(axis => middles[axis + 3] - middles[axis]);
        const axis = sizes.indexOf(Math.max(...sizes));
        const cut = (middles[axis] + middles[axis + 3]) / 2;
        let split = start;
        for (let i = start; i < end; i++) {
            const t = order[i];
            if ((low[t * 3 + axis] + high[t * 3 + axis]) / 2 < cut) {
                order[i] = order[split];
                order[split++] = t;
            }
        }
        if (split === start || split === end) return node;   // all in one spot
        node.left = build(start, split);
        node.right = build(split, end);
        return node;
    }

    return { corners, order, root: count > 0 ? build(0, count) : null };
}

// Every ship is loaded as its own copy of its model, so a convoy has the same
// shape several times over: copies share one tree. Kept between missions.
const known = new Map();   // vertex and index counts -> [{ position, index, tree }]

const rawArray = attribute => attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array;

function sameValues(a, b) {
    if (!a || !b) return a === b;
    if (a.count !== b.count || a.itemSize !== b.itemSize || a.offset !== b.offset || a.normalized !== b.normalized) return false;
    const first = rawArray(a), second = rawArray(b);
    if (first.constructor !== second.constructor || first.length !== second.length) return false;
    for (let i = 0; i < first.length; i++) if (first[i] !== second[i]) return false;
    return true;
}

function sharedTree(geometry) {
    const position = geometry.attributes.position, index = geometry.index;
    const key = `${position.count}/${index ? index.count : 0}`;
    if (!known.has(key)) known.set(key, []);
    const shapes = known.get(key);
    let shape = shapes.find(other => sameValues(other.position, position) && sameValues(other.index, index));
    if (!shape) {
        shape = { position, index, tree: buildTree(geometry) };
        shapes.push(shape);
    }
    return shape.tree;
}

function treeOf(geometry) {
    let tree = trees.get(geometry);
    if (!tree) {
        tree = sharedTree(geometry);
        trees.set(geometry, tree);
    }
    return tree;
}

// Distance along the ray at which it enters the box, or Infinity
function enterBox(box, o, inverse, far) {
    let near = 0;
    for (let axis = 0; axis < 3; axis++) {
        let a = (box[axis] - o[axis]) * inverse[axis], b = (box[axis + 3] - o[axis]) * inverse[axis];
        if (a > b) { const swap = a; a = b; b = swap; }
        // (written so that NaN, from a ray lying in the box's face, changes nothing)
        if (a > near) near = a;
        if (b < far) far = b;
    }
    // a hair of tolerance for rounding
    return near <= far * 1.000001 + 1e-9 ? near : Infinity;
}

// Moller-Trumbore. facing: 1 counts front faces only, -1 back faces only, 0 both
function hitTriangle(c, i, o, d, facing) {
    const e1x = c[i + 3] - c[i], e1y = c[i + 4] - c[i + 1], e1z = c[i + 5] - c[i + 2];
    const e2x = c[i + 6] - c[i], e2y = c[i + 7] - c[i + 1], e2z = c[i + 8] - c[i + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;   // positive: the front face is toward the ray
    if (det === 0 || det * facing < 0) return Infinity;
    const sx = o[0] - c[i], sy = o[1] - c[i + 1], sz = o[2] - c[i + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (!(u >= 0 && u <= 1)) return Infinity;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (!(v >= 0 && u + v <= 1)) return Infinity;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    return t >= 0 ? t : Infinity;
}

let nearestTriangle = -1;   // where nearestInTree's last answer is in tree.corners

function nearestInTree(tree, o, d, far, facing) {
    if (!tree.root) return Infinity;
    const inverse = [1 / d[0], 1 / d[1], 1 / d[2]];
    let best = Infinity;
    const stack = [tree.root], enters = [enterBox(tree.root.box, o, inverse, far)];
    while (stack.length > 0) {
        const node = stack.pop(), enter = enters.pop();
        if (enter === Infinity || enter > best) continue;
        if (node.left) {
            // the nearer half goes on top, so a hit there can rule out the other
            const limit = Math.min(far, best);
            const left = enterBox(node.left.box, o, inverse, limit);
            const right = enterBox(node.right.box, o, inverse, limit);
            if (left < right) { stack.push(node.right, node.left); enters.push(right, left); }
            else { stack.push(node.left, node.right); enters.push(left, right); }
            continue;
        }
        for (let i = node.start; i < node.end; i++) {
            const t = hitTriangle(tree.corners, tree.order[i] * 9, o, d, facing);
            if (t < best && t <= far) { best = t; nearestTriangle = tree.order[i] * 9; }
        }
    }
    return best;
}

// shapes the tree does not describe: leave those to three.js
const isPlain = mesh => !mesh.isSkinnedMesh && !Array.isArray(mesh.material)
    && !mesh.geometry.morphAttributes.position && mesh.geometry.attributes.position
    && mesh.geometry.drawRange.start === 0 && mesh.geometry.drawRange.count === Infinity;

// the way a triangle's surface points, on the side the ray came from
function surfaceNormal(corners, matrixWorld, direction) {
    const [a, b, c] = corners.map(corner => corner.applyMatrix4(matrixWorld));
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    return normal.dot(direction) > 0 ? normal.negate() : normal;
}
const treeCorners = (tree, i) => [0, 3, 6].map(k => new THREE.Vector3().fromArray(tree.corners, i + k));
const faceCorners = ({ object, face }) => [face.a, face.b, face.c].map(v =>
    new THREE.Vector3().fromBufferAttribute(object.geometry.attributes.position, v));

const inverseMatrix = new THREE.Matrix4();
const localRay = new THREE.Ray();
const sphere = new THREE.Sphere();

// The nearest hit on object or its descendants, { distance, point, object },
// or null: the same as raycaster.intersectObject(object, true)[0]. Its normal
// is the direction the surface faces, in the world, toward the ray.
export function firstHit(object, raycaster) {
    const { ray, far, near } = raycaster;
    let best = null;
    object.traverse(mesh => {
        if (!mesh.isMesh || !mesh.material || !mesh.layers.test(raycaster.layers)) return;
        if (!isPlain(mesh) || near > 0) {
            const hit = raycaster.intersectObject(mesh, false)[0];
            if (hit && (!best || hit.distance < best.distance)) {
                best = hit;
                best.normal = surfaceNormal(faceCorners(hit), mesh.matrixWorld, ray.direction);
            }
            return;
        }
        const geometry = mesh.geometry;
        if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
        if (!ray.intersectsSphere(sphere.copy(geometry.boundingSphere).applyMatrix4(mesh.matrixWorld))) return;

        // The direction is moved into the mesh's space without making it unit
        // length again, so distances along it are still world distances
        inverseMatrix.getInverse(mesh.matrixWorld);
        const e = inverseMatrix.elements, { x, y, z } = ray.direction;
        localRay.origin.copy(ray.origin).applyMatrix4(inverseMatrix);
        const o = [localRay.origin.x, localRay.origin.y, localRay.origin.z];
        const d = [e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z];
        const side = mesh.material.side;
        const facing = side === THREE.DoubleSide ? 0 : side === THREE.BackSide ? -1 : 1;
        const tree = treeOf(geometry);
        const distance = nearestInTree(tree, o, d, best ? Math.min(far, best.distance) : far, facing);
        if (distance < Infinity && (!best || distance < best.distance)) {
            best = {
                distance,
                point: ray.origin.clone().addScaledVector(ray.direction, distance),
                object: mesh,
                normal: surfaceNormal(treeCorners(tree, nearestTriangle), mesh.matrixWorld, ray.direction),
            };
        }
    });
    return best;
}

// Build the trees of everything under object now, so the first shot at it
// does not have to
export function prepareForRays(object) {
    object.traverse(mesh => {
        if (mesh.isMesh && mesh.geometry && isPlain(mesh)) treeOf(mesh.geometry);
    });
}
