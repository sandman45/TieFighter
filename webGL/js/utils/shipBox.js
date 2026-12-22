import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// A ship's bounding box, cheaply. three r119's Box3.setFromObject visits every
// vertex of every mesh and recomputes every node's matrix, every call; in
// flight the AI, the bolts, the warheads and the HUD ask for boxes many times
// a step, and a battle of twenty ships spent most of its time there. This
// works out the model's box in its own frame once, then puts it where the
// ship is now: the same box as setFromObject for a ship square to the axes, a
// little looser for one turned. (A model's parts are taken as fixed: wings
// that fold change it by little.) One-off fits (a model sized for a menu, a
// wreck broken up) still use setFromObject.

const ownBoxes = new WeakMap();   // object -> { box, shape }: its box in its own frame
const part = new THREE.Box3();
const inverse = new THREE.Matrix4();
const relative = new THREE.Matrix4();
const placed = new THREE.Matrix4();

// what changes when a model loads in, or a part is put on or taken off
const shape = object => object.children.reduce((count, child) => count + 1 + child.children.length, 0);

function ownBox(object) {
    const known = ownBoxes.get(object);
    // (worked out again if parts were added or taken away: a model loading in)
    if (known && known.shape === shape(object)) return known.box;
    object.updateWorldMatrix(false, true);
    if (object.matrixWorld.determinant() === 0) return null;   // squashed flat: no frame to work in
    inverse.getInverse(object.matrixWorld);
    const box = new THREE.Box3();
    object.traverse(node => {
        const geometry = node.geometry;
        if (!geometry || node.isSprite) return;   // (an engine's glow is no part of the hull)
        if (geometry.boundingBox === null) geometry.computeBoundingBox();
        if (geometry.boundingBox.isEmpty()) return;
        box.union(part.copy(geometry.boundingBox).applyMatrix4(relative.multiplyMatrices(inverse, node.matrixWorld)));
    });
    ownBoxes.set(object, { box, shape: shape(object) });
    return box;
}

export function boxOf(object, box = new THREE.Box3()) {
    const own = ownBox(object);
    if (!own) return box.setFromObject(object);
    // where the object is now, as setFromObject goes by
    object.updateMatrix();
    placed.copy(object.matrix);
    if (object.parent) placed.premultiply(object.parent.matrixWorld);
    return box.copy(own).applyMatrix4(placed);
}
