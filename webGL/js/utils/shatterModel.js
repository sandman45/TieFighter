import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// Cuts a ship's model into chunks for ShipBreakup.
//
// The .glb models are divided by material, not by body part (one TIE mesh can
// hold both wings), so separating their meshes would not look like a ship
// coming apart. Instead every triangle is assigned to one of `count` clusters
// by position (k-means, weighted by area so tiny surface detail does not draw
// the clusters in). Each chunk then takes its own triangles from every mesh.

const SAMPLES = 3000;
const ITERATIONS = 8;

// cuts per craft type: every copy of a .glb has the same meshes in the same order
const cutsByCraft = new Map();

export function shipMeshes(ship) {
    const meshes = [];
    ship.traverse(child => {
        if (child.isMesh && child.geometry && child.geometry.attributes.position) meshes.push(child);
    });
    return meshes;
}

function triangles(ship, meshes) {
    const toShip = new THREE.Matrix4().getInverse(ship.matrixWorld);
    const local = new THREE.Matrix4();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    return meshes.map(mesh => {
        const position = mesh.geometry.attributes.position;
        const index = mesh.geometry.index;
        const count = Math.floor((index || position).count / 3);
        local.multiplyMatrices(toShip, mesh.matrixWorld);
        const data = new Float32Array(count * 4);   // centroid x, y, z and area
        for (let t = 0; t < count; t++) {
            const i = t * 3;
            a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(local);
            b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1).applyMatrix4(local);
            c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2).applyMatrix4(local);
            data[t * 4] = (a.x + b.x + c.x) / 3;
            data[t * 4 + 1] = (a.y + b.y + c.y) / 3;
            data[t * 4 + 2] = (a.z + b.z + c.z) / 3;
            data[t * 4 + 3] = b.sub(a).cross(c.sub(a)).length() / 2;
        }
        return data;
    });
}

function nearest(centres, x, y, z) {
    let best = 0, bestDistance = Infinity;
    for (let k = 0; k < centres.length; k++) {
        const dx = x - centres[k][0], dy = y - centres[k][1], dz = z - centres[k][2];
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance < bestDistance) { bestDistance = distance; best = k; }
    }
    return { best, bestDistance };
}

function clusterCentres(perMesh, count) {
    const total = perMesh.reduce((sum, data) => sum + data.length / 4, 0);
    const step = Math.max(1, Math.floor(total / SAMPLES));
    const samples = [];
    let n = 0;
    perMesh.forEach(data => {
        for (let i = 0; i < data.length; i += 4, n++) {
            if (n % step === 0) samples.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
        }
    });
    if (samples.length === 0) return [];

    // start from points spread as far apart as possible
    const centres = [samples[0].slice(0, 3)];
    while (centres.length < Math.min(count, samples.length)) {
        let far = samples[0], farDistance = -1;
        samples.forEach(s => {
            const { bestDistance } = nearest(centres, s[0], s[1], s[2]);
            if (bestDistance > farDistance) { farDistance = bestDistance; far = s; }
        });
        centres.push(far.slice(0, 3));
    }
    for (let round = 0; round < ITERATIONS; round++) {
        const sums = centres.map(() => [0, 0, 0, 0]);
        samples.forEach(s => {
            const sum = sums[nearest(centres, s[0], s[1], s[2]).best];
            const weight = s[3] + 1e-9;
            sum[0] += s[0] * weight; sum[1] += s[1] * weight; sum[2] += s[2] * weight; sum[3] += weight;
        });
        sums.forEach((sum, k) => {
            if (sum[3] > 0) centres[k] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]];
        });
    }
    return centres;
}

export function isCut(craftName) {
    return cutsByCraft.has(craftName);
}

// Work out (once per craft type) which triangles belong to which chunk:
// an array of chunks, each a list of { mesh: index into shipMeshes, index }.
export function cutShip(ship, count) {
    const known = cutsByCraft.get(ship.name);
    if (known) return known;

    ship.updateMatrixWorld(true);
    const meshes = shipMeshes(ship);
    if (meshes.length === 0) return [];   // model still loading: try again later
    const perMesh = triangles(ship, meshes);
    const centres = clusterCentres(perMesh, count);
    const chunks = centres.map(() => []);

    meshes.forEach((mesh, m) => {
        const index = mesh.geometry.index;
        const data = perMesh[m];
        const lists = centres.map(() => []);
        for (let t = 0; t < data.length / 4; t++) {
            const { best } = nearest(centres, data[t * 4], data[t * 4 + 1], data[t * 4 + 2]);
            for (let i = t * 3; i < t * 3 + 3; i++) lists[best].push(index ? index.getX(i) : i);
        }
        lists.forEach((list, k) => {
            if (list.length > 0) chunks[k].push({ mesh: m, index: new THREE.BufferAttribute(new Uint32Array(list), 1) });
        });
    });

    const cut = chunks.filter(chunk => chunk.length > 0);
    cutsByCraft.set(ship.name, cut);
    return cut;
}

// Build the chunks of this ship as it is right now (wings open or closed):
// one group per chunk, in world space, centred on the chunk so it tumbles
// about its own middle. materialFor(material) supplies each fragment's material.
// Fragments share the ship's vertex data, adding only an index each.
export function buildChunks(ship, count, materialFor) {
    const cut = cutShip(ship, count);
    ship.updateMatrixWorld(true);
    const meshes = shipMeshes(ship);
    const point = new THREE.Vector3();

    return cut.map(fragments => {
        const group = new THREE.Group();
        const bounds = new THREE.Box3();
        fragments.forEach(({ mesh: m, index }) => {
            const source = meshes[m];
            if (!source) return;
            const position = source.geometry.attributes.position;
            const step = 3 * Math.max(1, Math.floor(index.count / 600));
            for (let i = 0; i < index.count; i += step) {
                bounds.expandByPoint(point.fromBufferAttribute(position, index.getX(i)).applyMatrix4(source.matrixWorld));
            }
            const geometry = new THREE.BufferGeometry();
            Object.keys(source.geometry.attributes).forEach(name => {
                geometry.setAttribute(name, source.geometry.attributes[name]);
            });
            geometry.setIndex(index);   // one copy per craft type, reused by every wreck
            const fragment = new THREE.Mesh(geometry, materialFor(source.material));
            fragment.matrixAutoUpdate = false;
            fragment.matrix.copy(source.matrixWorld);
            group.add(fragment);
        });
        bounds.getCenter(group.position);
        const recentre = new THREE.Matrix4().makeTranslation(-group.position.x, -group.position.y, -group.position.z);
        group.children.forEach(fragment => fragment.matrix.premultiply(recentre));
        return { group, radius: bounds.getSize(point).length() / 2 };
    });
}
