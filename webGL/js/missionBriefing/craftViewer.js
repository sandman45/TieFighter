import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { craft, addEngines, flickerEngines, PEOPLE } from '../campaignMenu/backdropModels.js';

// The briefing's craft display: one craft at a time, lit and turning slowly
// over a holographic ring, on its own small canvas. Make one and keep it
// (each makes a WebGL context); start and stop it with the briefing.

const SHOW_LENGTH = 6.5;         // a craft's longest side before it is sized for show
// every craft shown about as big as the TIE/ln: by bulk (the cube root of its
// box), which the TIE, near as tall and wide as long, has at this length; flat
// craft (X-wing, Y-wing) come out longer, up to MAX_LENGTH
export const SHOW_BULK = 5.7;
export const MAX_LENGTH = 12;
const TURN = 0.35;               // radians a second
const FLOOR = -3.6;              // the projector ring's height
const HOVER = 0.9;               // a craft's underside above it
export const SIDE_COLOURS = { player: 0xffffff, friendly: 0x00cc44, neutral: 0xcc9900, enemy: 0xcc2200 };

// how much to enlarge a craft of this size (at SHOW_LENGTH) to show it
export function showScale(size) {
    const longest = Math.max(size.x, size.y, size.z);
    const bulk = Math.cbrt(size.x * size.y * size.z) || longest;
    return Math.max(1, Math.min(SHOW_BULK / bulk, MAX_LENGTH / longest));
}

// someone on show salutes now and then: up quickly, held, and down
export function saluteAt(seconds) {
    const t = seconds % 7, ease = x => { const s = Math.min(1, Math.max(0, x)); return s * s * (3 - 2 * s); };
    return ease((t - 2) / 0.45) * (1 - ease((t - 5) / 0.6));
}

// `interactive`: drag to turn the craft (and tilt it), the wheel to zoom; it
// goes back to turning by itself a little after it is let go (the model viewer)
const RESUME_SECONDS = 3;
const MAX_TILT = 1.2;
const ZOOM = [0.45, 1.8];
const NEAR_FACE = 0.24;

export default function CraftViewer(canvas, { interactive = false } = {}) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    const VIEW = new THREE.Vector3(0, 6.5, 18.5), TARGET = new THREE.Vector3(0, -0.8, 0);
    camera.position.copy(VIEW);
    camera.lookAt(TARGET);

    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(-4, 6, 8);
    const rim = new THREE.DirectionalLight(0x66ffaa, 0.8);   // the display's green, from behind
    rim.position.set(5, 2, -8);
    scene.add(key, rim, new THREE.AmbientLight(0x8899aa, 0.6));

    // the projector's ring under the craft, in its side's colour
    const ring = new THREE.Mesh(new THREE.RingBufferGeometry(4.1, 4.35, 64).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x00cc44, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.position.y = FLOOR;
    const grid = new THREE.PolarGridHelper(4, 12, 4, 48, 0x00cc44, 0x0a4a1a);
    grid.position.y = FLOOR;
    grid.material.transparent = true;
    grid.material.opacity = 0.35;
    scene.add(ring, grid);

    const turntable = new THREE.Group();
    scene.add(turntable);
    const ships = new Map();   // name -> its seated craft (a promise, while it loads)
    let wanted = null;
    let frame = null, last = null;
    let held = false, idle = RESUME_SECONDS, zoom = 1;
    let person = false;        // someone, not a craft, is on show

    function resize() {
        const width = canvas.clientWidth || 300, height = canvas.clientHeight || 200;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function draw(now) {
        frame = requestAnimationFrame(draw);
        const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
        last = now;
        idle += seconds;
        if (!held && idle >= RESUME_SECONDS) turntable.rotation.y += TURN * seconds;
        // engine halos show only while the stern faces the camera
        turntable.children.forEach(seat => seat.children.forEach(ship => {
            flickerEngines(ship, now / 1000, 0, camera);
            if (ship.userData.salute) ship.userData.salute(saluteAt(now / 1000));
        }));
        ring.material.opacity = 0.5 + Math.sin(now / 400) * 0.15;
        renderer.render(scene, camera);
    }

    // the craft fitted and seated just above the ring, whatever its shape
    async function seatFor(name) {
        const ship = await craft(name, SHOW_LENGTH, { open: true });   // wings out, as in flight
        // engines first: they are placed from the unscaled hull, then grow with it
        if (['ISD', 'VSD', 'ESCORT_CARRIER', 'EXECUTOR', 'ASSAULT_TRANSPORT', 'PATROL_CRAFT', 'TUG'].includes(name)) {
            const engines = addEngines(ship, name);
            // hers are slung under the hull, so it must hide their halos from above
            if (name === 'EXECUTOR') engines.forEach(glow => { glow.material.depthTest = true; });
        }
        if (!PEOPLE.includes(name)) ship.scale.multiplyScalar(showScale(new THREE.Box3().setFromObject(ship.children[0]).getSize(new THREE.Vector3())));
        const seat = new THREE.Group();
        seat.add(ship);
        ship.position.y = FLOOR + (PEOPLE.includes(name) ? 0 : HOVER) - new THREE.Box3().setFromObject(ship).min.y;
        return seat;
    }

    // turn by a drag of (dx, dy) pixels; tilt is kept within MAX_TILT
    function spin(dx, dy) {
        idle = 0;
        turntable.rotation.y += dx * 0.01;
        turntable.rotation.x = Math.max(-MAX_TILT, Math.min(MAX_TILT, turntable.rotation.x + dy * 0.01));
    }
    // nearer (factor below 1) or further, within ZOOM
    function zoomBy(factor) {
        zoom = Math.max(person ? NEAR_FACE : ZOOM[0], Math.min(ZOOM[1], zoom * factor));
        camera.position.copy(VIEW).sub(TARGET).multiplyScalar(zoom).add(TARGET);
        // closing in on a person is closing in on the face, and from its height
        const near = person ? Math.min(1, Math.max(0, (1 - zoom) / (1 - NEAR_FACE))) : 0;
        const at = TARGET.clone().setY(TARGET.y + near * 2.9);
        camera.position.y += (at.y + 0.1 - camera.position.y) * near;
        camera.lookAt(at);
    }
    if (interactive) {
        let from = null;
        canvas.addEventListener('pointerdown', event => {
            from = { x: event.clientX, y: event.clientY };
            held = true;
            if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener('pointermove', event => {
            if (!from) return;
            spin(event.clientX - from.x, event.clientY - from.y);
            from = { x: event.clientX, y: event.clientY };
        });
        const release = () => { from = null; held = false; idle = 0; };
        canvas.addEventListener('pointerup', release);
        canvas.addEventListener('pointercancel', release);
        canvas.addEventListener('wheel', event => {
            event.preventDefault();
            zoomBy(event.deltaY > 0 ? 1.1 : 1 / 1.1);
        }, { passive: false });
    }

    return {
        spin,
        zoomBy,
        // back to the first view: level, as far as it was, turning
        resetView() {
            turntable.rotation.set(0, turntable.rotation.y, 0);
            zoom = 1;
            zoomBy(1);
            idle = RESUME_SECONDS;
        },
        get view() { return { yaw: turntable.rotation.y, tilt: turntable.rotation.x, zoom }; },
        // show a craft (by model name), in its side's colour; it appears when loaded
        async show(name, side = 'player') {
            wanted = name;
            if (PEOPLE.includes(name) !== person) {
                person = !person;
                if (person) turntable.rotation.y = -0.5;      // face to face
            }
            zoomBy(1);
            ring.material.color.setHex(SIDE_COLOURS[side] || 0x00cc44);
            turntable.children.slice().forEach(child => turntable.remove(child));
            // one seat per craft, however often it is asked for while loading
            if (!ships.has(name)) ships.set(name, seatFor(name));
            let seat;
            try {
                seat = await ships.get(name);
            } catch (error) {
                ships.delete(name);
                console.warn('craft viewer: no model for', name, error);
                return;
            }
            if (wanted !== name) return;   // another was picked meanwhile
            turntable.children.slice().forEach(child => turntable.remove(child));
            turntable.add(seat);
        },
        start() {
            if (frame !== null) return;
            resize();
            window.addEventListener('resize', resize);
            last = null;
            frame = requestAnimationFrame(draw);
        },
        stop() {
            if (frame !== null) cancelAnimationFrame(frame);
            frame = null;
            window.removeEventListener('resize', resize);
        },
    };
}
