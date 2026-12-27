import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// How a laser bolt looks, in missions (LaserCannons) and behind the menus
// (battleScene.js#createGunfire): a glowing streak along its path.

// as seen on screen
export const BOLT_COLOURS = {
    IMPERIAL: 0x50ff70,    // green
    REBELLION: 0xff4040,   // red, and everyone else's
    ION: 0x4080ff,         // blue
};

// a streak along its own z, its middle where the mesh is
export function boltGeometry(length, radius) {
    const geometry = new THREE.CylinderBufferGeometry(radius, radius, length, 6);
    geometry.rotateX(Math.PI / 2);
    return geometry;
}

// lit by nothing, and brightening what is behind it
export const boltMaterial = color => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
});
