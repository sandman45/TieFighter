import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { hostile } from "../data/sides.js";
import { sizeClass } from "../data/shipStats.js";
import { GUN_RANGE } from "../ai/turrets.js";
import { markerPlace } from "../sceneSubjects/TrainingGates.js";
import { showToast } from "./hud.js";
import { warningTone } from "../utils/Audio.js";
import { playEffect } from "../utils/originalSounds.js";

// Who is after the player, as the original warned of it: "An enemy craft is
// attempting missile lock" while one locks on, and "Missile Warning!" with one
// homing in (STRINGS.DAT 320 and 321; I targets it). Ours adds the guns: an
// enemy fighter with its nose on you inside its gun range, and one sitting on
// your tail. Lights over the ship status, a beep for the warheads, and a
// marker on each threat (an arrow at the screen's edge when off screen).

const SIGHTS_CONE = THREE.MathUtils.degToRad(10);   // its nose this close to you: its guns are on you
const TAIL_CONE = THREE.MathUtils.degToRad(45);     // this close to straight behind you
const TAIL_NOSE = THREE.MathUtils.degToRad(30);     // and its nose about on you
const TAIL_RANGE = GUN_RANGE * 2.5;
const LOCK_FRESH_MS = 600;                          // a lock not kept up this long is given up

const forward = (ship, into = new THREE.Vector3()) => into.set(0, 0, -1).applyQuaternion(ship.quaternion);
const angleTo = (from, dir, point) => {
    const to = point.clone().sub(from.position);
    const length = to.length();
    return length < 1e-6 ? 0 : dir.angleTo(to.divideScalar(length));
};

// the threats to the player now: { locking, missiles, inSights, onTail }
// (lists of meshes; missiles are the warheads' meshes, nearest first)
export function threatsTo(scene, player, { homing = [], now = performance.now() } = {}) {
    const none = { locking: [], missiles: [], inSights: [], onTail: [] };
    if (!scene || !player || !(player.hull > 0)) return none;
    const result = { ...none, locking: [], inSights: [], onTail: [] };
    result.missiles = homing.map(warhead => warhead.mesh || warhead).filter(mesh => mesh && mesh.hull !== 0);
    const tail = forward(player).negate();
    scene.children.forEach(ship => {
        if (ship === player || !ship.userId || !(ship.hull > 0) || ship.arrived === false || ship.visible === false) return;
        if (!hostile(player.faction, ship.faction) || ship.disabled) return;
        const lock = ship.userData && ship.userData.warheadLock;
        if (lock && lock.target === player && now - lock.at < LOCK_FRESH_MS) result.locking.push(ship);
        // the guns: fighters (size class 0) flown by a computer pilot
        if (!ship.piloted || sizeClass(ship.name) !== 0) return;
        const distance = ship.position.distanceTo(player.position);
        const noseOff = angleTo(ship, forward(ship), player.position);
        if (distance <= GUN_RANGE && noseOff <= SIGHTS_CONE) result.inSights.push(ship);
        const behind = angleTo(player, tail, ship.position) <= TAIL_CONE;
        const after = (ship.userData && ship.userData.chasing === player) || noseOff <= TAIL_NOSE;
        if (distance <= TAIL_RANGE && behind && after) result.onTail.push(ship);
    });
    const near = (a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position);
    result.inSights.sort(near);
    result.onTail.sort(near);
    return result;
}

// the original's warning, sounded twice as there
function warnOfMissile() {
    if (playEffect('MISSILE_WARNING')) setTimeout(() => playEffect('MISSILE_WARNING'), 500);
}

// what the panel says: the worst threat first
export function threatText(threats) {
    const name = ship => String(ship.designation || ship.name || '').replace(/_/g, ' ');
    if (threats.missiles.length) return `MISSILE WARNING! (I TO TARGET IT)`;
    if (threats.locking.length) return `${name(threats.locking[0])} IS ATTEMPTING MISSILE LOCK`;
    if (threats.inSights.length) return `${name(threats.inSights[0])} HAS YOU IN ITS SIGHTS`;
    if (threats.onTail.length) return `${name(threats.onTail[0])} ON YOUR TAIL`;
    return '';
}

export default ({ scene, player, warheads, camera, doc = document }) => {
    const panel = doc.getElementById('threat-panel');
    const lights = {
        lock: doc.getElementById('threat-lock'),
        missile: doc.getElementById('threat-missile'),
        sights: doc.getElementById('threat-sights'),
        tail: doc.getElementById('threat-tail'),
    };
    const text = doc.getElementById('threat-text');
    const markerBox = doc.getElementById('threat-markers');
    if (panel) panel.style.display = '';
    if (markerBox) markerBox.innerHTML = '';
    let threats = threatsTo(null, null);
    let was = { lock: false, missile: false };
    let lastBeep = 0;
    const markers = [];

    const light = (el, on, colour, blink = false) => {
        if (!el) return;
        el.classList.toggle('on', on);
        el.classList.toggle('red', on && colour === 'red');
        el.classList.toggle('amber', on && colour === 'amber');
        el.classList.toggle('blink', on && blink);
    };

    function update() {
        const homing = warheads && warheads.homingOn ? warheads.homingOn(player) : [];
        threats = threatsTo(scene, player, { homing });
        const now = performance.now();
        const lock = threats.locking.length > 0;
        const missile = threats.missiles.length > 0;
        // as the original says it, once each time it starts
        if (lock && !was.lock && !missile) { showToast('AN ENEMY CRAFT IS ATTEMPTING MISSILE LOCK', 3000); }
        if (missile && !was.missile) { showToast('MISSILE WARNING! PRESS I TO TARGET IT', 3000); warnOfMissile(); }
        was = { lock, missile };
        // beeps: quick and high with a warhead coming, slower while one locks on
        if (missile && now - lastBeep > 250) { lastBeep = now; warningTone(1320, 0.08); }
        else if (lock && !missile && now - lastBeep > 700) { lastBeep = now; warningTone(880, 0.1); }

        light(lights.lock, lock, 'amber', true);
        light(lights.missile, missile, 'red', true);
        light(lights.sights, threats.inSights.length > 0, 'red');
        light(lights.tail, threats.onTail.length > 0, 'amber');
        if (text) {
            const said = threatText(threats);
            if (text.textContent !== said) text.textContent = said;
        }
    }

    // a marker on each threat, placed where it is drawn
    function beforeDraw() {
        if (!markerBox || !camera) return;
        const marked = [
            ...threats.missiles.map(mesh => ({ mesh, kind: 'missile' })),
            ...threats.locking.map(mesh => ({ mesh, kind: 'amber' })),
            ...threats.inSights.map(mesh => ({ mesh, kind: 'red' })),
            ...threats.onTail.map(mesh => ({ mesh, kind: 'amber' })),
        ].filter((entry, i, all) => all.findIndex(other => other.mesh === entry.mesh) === i).slice(0, 8);
        while (markers.length < marked.length) {
            const marker = doc.createElement('div');
            markerBox.appendChild(marker);
            markers.push(marker);
        }
        if (marked.length) {
            camera.updateMatrixWorld();
            camera.matrixWorldInverse.getInverse(camera.matrixWorld);
        }
        markers.forEach((marker, i) => {
            const entry = marked[i];
            marker.style.display = entry ? '' : 'none';
            if (!entry) return;
            const place = markerPlace(entry.mesh.position.clone().project(camera));
            marker.className = `threat-marker ${entry.kind === 'missile' ? 'missile' : entry.kind}${place.onScreen ? '' : ' offscreen'}`;
            marker.style.left = `${(place.x + 1) * 50}%`;
            marker.style.top = `${(1 - place.y) * 50}%`;
            marker.style.setProperty('--angle', `${place.angle}rad`);
        });
    }

    return { name: 'THREAT_WARNING', update, beforeDraw, threats: () => threats };
};
