import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { glowTexture } from '../utils/glow.js';
import { bolts, blast, keyed, flyPath } from './spaceKit.js';

// The opening's gunfire: every bolt leaves the muzzle of a gun that is there,
// on its way to where its target will be (gunfireTimes.js says who and when).

// where each craft's guns are, as shares of its length, its nose to -Z
const MUZZLES = {
    TIE_INTERCEPTOR: [[[-0.42, 0.14, -0.46], [0.42, 0.14, -0.46]], [[-0.42, -0.14, -0.46], [0.42, -0.14, -0.46]]],
    TIE_FIGHTER: [[[-0.02, -0.03, -0.155], [0.02, -0.03, -0.155]], [[-0.02, -0.03, -0.155], [0.02, -0.03, -0.155]]],
    X_WING: [[[-0.41, 0.12, -0.2], [0.41, -0.12, -0.2]], [[-0.41, -0.12, -0.2], [0.41, 0.12, -0.2]]],
};

// a craft that flies a path: what gunfire needs of it
export const flier = (ship, length, path, roll) => ({
    ship,
    at(t) { return new THREE.Vector3().fromArray(keyed(path, t)); },
    muzzles(t, pair) {
        flyPath(ship, path, t, { roll, stay: true });
        ship.updateMatrixWorld(true);
        return MUZZLES[ship.name][pair % 2].map(place => ship.localToWorld(new THREE.Vector3(...place).multiplyScalar(length)));
    },
});
export const spot = place => ({ at: () => new THREE.Vector3(...place) });

// A gun emplacement `size` high or so, standing at `at`: a mount and twin
// barrels, which follow what it fires at and kick back as it does
export function emplacement(scene, at, size, { material, dark }) {
    const mount = new THREE.Group(), gun = new THREE.Group(), barrels = new THREE.Group();
    const add = (geometry, made, place, to, turned = 0) => {
        const mesh = new THREE.Mesh(geometry, made);
        mesh.position.set(...place);
        mesh.rotation.x = turned;
        to.add(mesh);
    };
    mount.name = 'GUN';
    mount.position.set(...at);
    mount.scale.setScalar(size / 14);
    scene.add(mount);
    add(new THREE.CylinderBufferGeometry(3.4, 4.2, 1.2, 12), material, [0, 0.6, 0], mount);
    add(new THREE.CylinderBufferGeometry(1.9, 2.8, 5, 8), dark, [0, 2.5, 0], mount);
    add(new THREE.CylinderBufferGeometry(1.5, 1.5, 5, 16), material, [0, 7, 0], mount);
    gun.position.y = 11;
    gun.rotation.order = 'YXZ';
    mount.add(gun);
    gun.add(barrels);
    add(new THREE.BoxBufferGeometry(4.4, 3.2, 5.4), material, [0, 0, 0.6], gun);
    add(new THREE.BoxBufferGeometry(3.2, 1, 4), dark, [0, 2, 0.8], gun);
    add(new THREE.BoxBufferGeometry(5.4, 1.4, 2), dark, [0, 0, 1.4], gun);
    [-1.1, 1.1].forEach(x => {
        add(new THREE.CylinderBufferGeometry(0.42, 0.52, 4, 14), dark, [x, 0, -3.6], barrels, Math.PI / 2);
        add(new THREE.CylinderBufferGeometry(0.24, 0.24, 6, 14), material, [x, 0, -7.4], barrels, Math.PI / 2);
        add(new THREE.CylinderBufferGeometry(0.36, 0.36, 0.9, 14), dark, [x, 0, -10], barrels, Math.PI / 2);
    });
    const aims = [];            // [when it fires, where at]
    const turnTo = place => {
        mount.updateMatrixWorld(true);
        const to = mount.worldToLocal(place.clone()).sub(gun.position);
        return [Math.atan2(-to.x, -to.z), Math.atan2(to.y, Math.hypot(to.x, to.z))];
    };
    let turns = null;
    const point = t => {
        if (!turns) {
            turns = [];
            aims.sort((a, b) => a[0] - b[0]).forEach(([when, place]) => {
                const [yaw, pitch] = turnTo(place), last = turns.length ? turns[turns.length - 1][1][0] : yaw;
                turns.push([when, [yaw + Math.round((last - yaw) / (2 * Math.PI)) * 2 * Math.PI, pitch]]);     // the short way round
            });
        }
        if (!turns.length) return;
        const [yaw, pitch] = keyed(turns, t);
        gun.rotation.set(pitch, yaw, 0);
        barrels.position.z = aims.reduce((kick, [when]) => kick + (t >= when ? 1.3 * Math.exp(-(t - when) * 9) : 0), 0);
    };
    return {
        aim(t, place) { aims.push([t, place]); },
        draw: point,
        at: () => new THREE.Vector3(...at),
        muzzles(t) {
            point(t);
            mount.updateMatrixWorld(true);
            return [-1.1, 1.1].map(x => gun.localToWorld(new THREE.Vector3(x, 0, -10.6)));
        },
    };
}

// `list`: the shot's part of GUNFIRE. `who`: what its names stand for, a list
// for each letter (flier, emplacement, spot). Gives draw(t, camera).
export function gunfire(scene, list, who, { length = 10, width = 0.2, flash = 4 } = {}) {
    const find = name => {
        const found = (who[name[0]] || [])[name.slice(1)];
        if (!found) throw new Error(`gunfire: no ${name}`);
        return found;
    };
    // the guns turn to all they fire at before any of them fires
    const shots = list.map(([at, shooter, target, seconds, wide, size], i) => {
        const to = find(target).at(at + seconds);
        if (wide) to.add(new THREE.Vector3(Math.sin(i * 2.4), Math.cos(i * 2.4), Math.sin(i * 1.3) * 0.5).multiplyScalar(wide));
        if (shooter[0] === 'G') find(shooter).aim(at, to);
        return { at, shooter, target, to, seconds, size, onward: wide > 0 || 'O'.includes(target[0]) };
    });
    const flying = [], flashes = [], blasts = [];
    const material = new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
    shots.forEach(({ at, shooter, to, seconds, size, onward }, i) => {
        const colour = shooter[0] === 'T' ? 'IMPERIAL' : 'REBELLION';
        const muzzles = find(shooter).muzzles(at, i), middle = muzzles.reduce((sum, m) => sum.add(m), new THREE.Vector3()).divideScalar(muzzles.length);
        // how far off its nose a craft fires, in radians (the tests keep it small)
        const craft = find(shooter).ship, off = craft ? to.clone().sub(middle).angleTo(new THREE.Vector3(0, 0, -1).applyQuaternion(craft.quaternion)) : 0;
        muzzles.forEach(from => {
            // side by side, closing in a little; those that miss fly on
            const end = from.clone().sub(middle).multiplyScalar(0.35).add(to), far = onward ? 2.2 : 1;
            flying.push({ at, from: from.toArray(), to: from.clone().lerp(end, far).toArray(), seconds: seconds * far, colour, shooter, off });
            const sprite = new THREE.Sprite(material.clone());
            sprite.material.color.setHex(colour === 'IMPERIAL' ? 0x80ff98 : 0xff7060);
            sprite.position.copy(from);
            sprite.scale.setScalar(flash);
            scene.add(sprite);
            flashes.push({ sprite, at });
        });
        if (size) blasts.push(blast(scene, { at: at + seconds, at3: to.toArray(), size, seconds: 1.2, puffs: 22, sparks: 110, ring: false, seed: i + 1 }));
    });
    const fire = bolts(scene, flying, { length, width });
    return Object.assign((t, camera) => {
        (who.G || []).forEach(gun => gun.draw(t));
        fire(t);
        flashes.forEach(({ sprite, at }) => { sprite.visible = t >= at && t < at + 0.07; });
        blasts.forEach(draw => draw(t, camera));
    }, { flying });
}
