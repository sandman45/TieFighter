// The mission builder's 3D preview: the mission as built, on its own canvas
// (made once and kept: WebGL contexts are few), lit by its sun, with its
// planets and every craft on its start (drawn larger than life, so a fighter
// can be seen across a 7000 map). Drag to turn the view, wheel to zoom; it
// looks at the picked craft. refresh(draft, selection) after any change.
// Engines glow as in the menus; it draws to 200000 and zooms out to 60000.

import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { craft, addEngines, flickerEngines } from '../campaignMenu/backdropModels.js';
import { buildPlanet, LENGTHS } from '../campaignMenu/battleScene.js';
import { planetsOf } from '../utils/mapBounds.js';
import { glowTexture } from '../utils/glow.js';
import { shipsOf } from './missionDraft.js';

const ENLARGE = 10;         // craft drawn this many times their backdrop length
const lengthOf = name => (LENGTHS[name] || 6) * ENLARGE;
// how far it draws, and how far back the view may go: past the biggest map's far corner
const FAR = 200000, FARTHEST = 60000;
// craft with no engines to glow (the menus' scenes light every other one)
const UNPOWERED = ['PLATFORM', 'MINE', 'CONTAINER', 'NAV_BUOY'];
// the sun's disc, kept this far off in its direction from the camera, the size
// a mission draws it (MissionOne#buildSunDisc: 260 and 1400 at 4800)
const SUN_DISTANCE = 50000, SUN_CORE = 260 * SUN_DISTANCE / 4800, SUN_GLOW = 1400 * SUN_DISTANCE / 4800;

export default function BuilderPreview(canvas) {
    // (a logarithmic depth buffer: a fighter up close and a planet far off both draw true)
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010205);
    const camera = new THREE.PerspectiveCamera(50, 1, 5, FAR);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    scene.add(sun);
    // and the sun itself, seen in the sky
    const sunDisc = new THREE.Group();
    const sunGlows = [[SUN_GLOW, 0.55, true], [SUN_CORE * 1.6, 0.9, true], [SUN_CORE, 1, false]].map(([size, opacity, tinted]) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTexture(), color: 0xffffff, opacity, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
        }));
        sprite.scale.setScalar(size);
        sprite.userData.tinted = tinted;
        sunDisc.add(sprite);
        return sprite;
    });
    scene.add(sunDisc);
    const sunWay = new THREE.Vector3(0.7, 0.45, -0.55).normalize();
    const starField = stars();   // (kept about the camera: never drawn past)
    scene.add(starField);

    const ships = new Map();            // designation → { name, group }
    let planets = [];
    let highlight = null;
    const orbit = { yaw: 0.6, pitch: 0.5, distance: 6000, target: new THREE.Vector3() };
    let running = false;
    let frame = null;

    function place() {
        const { yaw, pitch, distance, target } = orbit;
        camera.position.set(
            target.x + Math.sin(yaw) * Math.cos(pitch) * distance,
            target.y + Math.sin(pitch) * distance,
            target.z + Math.cos(yaw) * Math.cos(pitch) * distance);
        camera.lookAt(target);
    }

    function refresh(mission, selection) {
        const backdrop = mission.backdrop || {};
        // the sun
        const s = backdrop.sun || { color: 0xffffff, direction: [0.7, 0.45, -0.55] };
        sun.color.set(s.color || 0xffffff);
        sun.position.set(...(s.direction || [0.7, 0.45, -0.55])).normalize().multiplyScalar(10000);
        sunWay.copy(sun.position).normalize();
        sunGlows.forEach(sprite => { if (sprite.userData.tinted) sprite.material.color.set(s.color || 0xffffff); });
        // the planets, built again (few, and only on change)
        planets.forEach(planet => scene.remove(planet));
        planets = planetsOf(backdrop).map((spec, i) => {
            const planet = buildPlanet(spec, 3 + i);
            scene.add(planet);
            return planet;
        });
        // the craft: new ones loaded, gone ones taken away, the rest moved
        const wanted = new Map(shipsOf(mission).map(ship => [ship.designation, ship]));
        [...ships.keys()].forEach(designation => {
            const entry = ships.get(designation);
            if (!wanted.has(designation) || wanted.get(designation).name !== entry.name) {
                if (entry.group) scene.remove(entry.group);
                ships.delete(designation);
            }
        });
        wanted.forEach((ship, designation) => {
            if (!ships.has(designation)) {
                const entry = { name: ship.name, group: null };
                ships.set(designation, entry);
                craft(ship.name, lengthOf(ship.name)).then(group => {
                    if (ships.get(designation) !== entry) return;
                    // its engines aglow, as in the menus' scenes (on the stern, before it is turned)
                    if (!UNPOWERED.includes(ship.name)) addEngines(group, ship.name);
                    entry.group = group;
                    scene.add(group);
                    pose(entry, wanted.get(designation));
                    mark(selection);
                }).catch(() => {});
            }
            pose(ships.get(designation), ship);
        });
        mark(selection);
        const picked = selection && selection.kind === 'ship' && wanted.get(selection.designation);
        if (picked) orbit.target.set(picked.position.x, picked.position.y, picked.position.z);
        else if (!framed && wanted.size) frameOn([...wanted.values()]);
        place();
    }

    // the first view: on the middle of the craft, far enough back to see them all
    let framed = false;
    function frameOn(list) {
        const xs = list.map(ship => ship.position.x), zs = list.map(ship => ship.position.z);
        orbit.target.set((Math.min(...xs) + Math.max(...xs)) / 2, 40, (Math.min(...zs) + Math.max(...zs)) / 2);
        orbit.distance = Math.max(600, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * 1.1);
        framed = true;
    }

    function pose(entry, ship) {
        if (!entry || !entry.group) return;
        entry.group.position.set(ship.position.x, ship.position.y, ship.position.z);
        entry.group.rotation.y = ship.heading || 0;
        entry.group.visible = true;
        // a ship that starts disabled is dead in space
        (entry.group.userData.engines || []).forEach(glow => { glow.visible = !ship.disabled; });
    }

    function mark(selection) {
        if (highlight) { scene.remove(highlight); highlight = null; }
        const entry = selection && selection.kind === 'ship' && ships.get(selection.designation);
        if (entry && entry.group) {
            highlight = new THREE.BoxHelper(entry.group, 0xffffff);
            scene.add(highlight);
        }
    }

    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width) return;
        renderer.setSize(rect.width, rect.height, false);
        camera.aspect = rect.width / rect.height;
        camera.updateProjectionMatrix();
    }

    function loop() {
        if (!running) return;
        starField.position.copy(camera.position);
        sunDisc.position.copy(camera.position).addScaledVector(sunWay, SUN_DISTANCE);
        // the engines waver, their halos showing while the camera can see into the nozzles
        const time = performance.now() / 1000;
        let phase = 0;
        ships.forEach(({ group }) => { if (group) flickerEngines(group, time, (phase += 2.3), camera); });
        renderer.render(scene, camera);
        frame = requestAnimationFrame(loop);
    }

    // turning and zooming
    let drag = null;
    canvas.addEventListener('mousedown', event => { drag = { x: event.clientX, y: event.clientY, yaw: orbit.yaw, pitch: orbit.pitch }; });
    window.addEventListener('mousemove', event => {
        if (!drag) return;
        orbit.yaw = drag.yaw - (event.clientX - drag.x) * 0.008;
        orbit.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + (event.clientY - drag.y) * 0.008));
        place();
    });
    window.addEventListener('mouseup', () => { drag = null; });
    canvas.addEventListener('wheel', event => {
        event.preventDefault();
        orbit.distance = Math.max(80, Math.min(FARTHEST, orbit.distance * (event.deltaY < 0 ? 0.87 : 1.15)));
        place();
    }, { passive: false });

    return {
        // look at the whole mission again (a new or opened one)
        reframe() { framed = false; },
        refresh,
        resize,
        start() { if (running) return; running = true; resize(); loop(); },
        stop() { running = false; if (frame) cancelAnimationFrame(frame); },
    };
}

// a scatter of stars far off
function stars() {
    const positions = [];
    let seed = 11;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 1500; i++) {
        const u = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        positions.push(Math.cos(a) * r * 30000, u * 30000, Math.sin(a) * r * 30000);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0x8899aa, size: 1.5, sizeAttenuation: false }));
}
