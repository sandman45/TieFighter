import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// Shared by the fire effects (ShipBreakup, HitEffects).

// Fire and wreckage are drawn on their own layer, which only the main camera
// shows: the target computer draws in wireframe, and building that for new
// debris stutters
export const FX_LAYER = 1;

// a soft round glow, tinted by each material's color
export function glowTexture() {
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
