// How big each craft's model is in a mission, read from its .glb (the boxes of
// its meshes, as placed by its nodes), and whether two craft put down
// somewhere are in each other.
import { readFileSync } from 'node:fs';
import { THREE } from './world.mjs';

const webGL = path => new URL(`../../webGL/${path}`, import.meta.url);
const models = Object.fromEntries([...readFileSync(webGL('js/utils/ModelLoader.js'), 'utf8')
    .matchAll(/^ {4}([A-Z_0-9]+): "(models\/[^"]+)"/gm)].map(([, name, path]) => [name, path]));
const boxes = new Map();

function modelBox(name) {
    if (boxes.has(name)) return boxes.get(name);
    const data = readFileSync(webGL(models[name]));
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
    const box = new THREE.Box3();
    const visit = (index, parent) => {
        const node = gltf.nodes[index];
        const local = new THREE.Matrix4();
        if (node.matrix) local.fromArray(node.matrix);
        else local.compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])),
            new THREE.Vector3(...(node.scale || [1, 1, 1])));
        local.premultiply(parent);
        if (node.mesh !== undefined) for (const { attributes } of gltf.meshes[node.mesh].primitives) {
            const { min, max } = gltf.accessors[attributes.POSITION];
            box.union(new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max)).applyMatrix4(local));
        }
        (node.children || []).forEach(child => visit(child, local));
    };
    gltf.scenes[gltf.scene || 0].nodes.forEach(node => visit(node, new THREE.Matrix4()));
    boxes.set(name, box);
    return box;
}

// its box as the mission puts it down: centre, half sizes and heading
function placed(ship) {
    const box = modelBox(ship.name);
    const half = box.getSize(new THREE.Vector3()).multiplyScalar(ship.scale / 2);
    // (centred on the ship's position across and along; its height as modelled)
    const y = ship.position.y + box.getCenter(new THREE.Vector3()).y * ship.scale;
    return { x: ship.position.x, z: ship.position.z, y, half, turn: ship.heading || 0 };
}

// apart along any side of either box: apart (`gap` more between them asked for)
export function overlap(a, b, gap = 0) {
    const p = placed(a), q = placed(b);
    if (Math.abs(p.y - q.y) > p.half.y + q.half.y + gap) return false;
    const axes = [p.turn, p.turn + Math.PI / 2, q.turn, q.turn + Math.PI / 2].map(turn => [Math.cos(turn), -Math.sin(turn)]);
    const reach = ({ half, turn }, [ax, az]) => half.x * Math.abs(Math.cos(turn) * ax - Math.sin(turn) * az)
        + half.z * Math.abs(Math.sin(turn) * ax + Math.cos(turn) * az);
    return axes.every(axis => Math.abs((p.x - q.x) * axis[0] + (p.z - q.z) * axis[1]) <= reach(p, axis) + reach(q, axis) + gap);
}
