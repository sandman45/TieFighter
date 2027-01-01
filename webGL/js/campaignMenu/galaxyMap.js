import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { glowTexture } from '../utils/glow.js';
import { STATE } from './campaignProgress.js';
import GalaxyFleet from './galaxyFleet.js';
import { buildBattleScene } from './battleScene.js';
import { missionSetting } from './battles.js';

const FADE_MS = 350;   // the canvas fades out and in between the galaxy and a battle (campaignMenu.css)

// The campaign's galaxy map: a spiral galaxy with each battle a star system on
// one of its arms, joined in order by a dashed route. It draws on its own
// canvas with its own loop (the menu's scene stays loaded behind it), and
// names the systems with HTML labels laid over the canvas.
//
// buildGalaxy makes the scene and nothing else, so it can be checked without
// a browser; GalaxyMap adds the renderer, camera, labels and pointer. Make
// one GalaxyMap and keep it: each makes a WebGL context, and a page gets few.

const ARMS = 3;
const ARM_STARS = 2600;
const CORE_STARS = 1400;
const FAR_STARS = 1500;
const DISC_RADIUS = 260;
const DISC_TURN = 0.006;     // radians a second
const OVERVIEW = { position: new THREE.Vector3(0, 230, 300), target: new THREE.Vector3(0, 0, 0) };
const CLOSE = new THREE.Vector3(0, 95, 150);  // camera from a selected system: its neighbours in view
const NEAR = new THREE.Vector3(0, 30, 55);    // and from the system of a battle being entered
const EASE = 2.5;            // share of the way to the wanted view per second, as a rate

const DIM = 0x46525e;

// a repeatable random sequence, so the galaxy is the same every visit
function seeded(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function points(positions, colors, size, map) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.Points(geometry, new THREE.PointsMaterial({
        size, map, vertexColors: true, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
}

function galaxyDisc(map) {
    const random = seeded(1977);
    const positions = [], colors = [];
    const core = new THREE.Color(0xffe2b0), arm = new THREE.Color(0x7fa8ff), pink = new THREE.Color(0xff88cc);
    const color = new THREE.Color();
    for (let i = 0; i < ARM_STARS; i++) {
        const along = Math.pow(random(), 0.7);              // more stars inward
        const radius = 30 + along * DISC_RADIUS;
        const armAngle = (i % ARMS) / ARMS * Math.PI * 2;
        const angle = armAngle + along * 3.4 + (random() - 0.5) * 0.5;
        const spread = 6 + along * 18;
        positions.push(
            Math.cos(angle) * radius + (random() - 0.5) * spread,
            (random() - 0.5) * (8 - along * 5),
            Math.sin(angle) * radius + (random() - 0.5) * spread);
        color.copy(core).lerp(arm, Math.min(1, along * 1.4));
        if (random() < 0.06) color.copy(pink);              // star-forming knots
        const bright = 0.35 + random() * 0.55;
        colors.push(color.r * bright, color.g * bright, color.b * bright);
    }
    for (let i = 0; i < CORE_STARS; i++) {
        const radius = Math.pow(random(), 2) * 70;
        const angle = random() * Math.PI * 2;
        positions.push(Math.cos(angle) * radius, (random() - 0.5) * 7 * (1 - radius / 80), Math.sin(angle) * radius);
        const bright = 0.5 + random() * 0.5;
        colors.push(core.r * bright, core.g * bright, core.b * bright);
    }
    const disc = points(positions, colors, 1.7, map);
    disc.name = 'GALAXY_DISC';
    return disc;
}

// stars all round, far beyond the galaxy
function farStars() {
    const random = seeded(4242);
    const positions = [], colors = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < FAR_STARS; i++) {
        v.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(1400 + random() * 400);
        positions.push(v.x, v.y, v.z);
        const bright = 0.3 + random() * 0.7;
        colors.push(bright, bright, bright);
    }
    const stars = new THREE.Points(new THREE.BufferGeometry()
        .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        .setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)),
        new THREE.PointsMaterial({ size: 1.6, vertexColors: true, sizeAttenuation: false }));
    stars.name = 'FAR_STARS';
    return stars;
}

// what a system looks like in each state: open battles in their own colour,
// completed ones gold-ringed, the rest dim
export function markerLook(battle, state) {
    switch (state) {
        case STATE.AVAILABLE: return { color: battle.system.color, glow: 1, size: 16 };
        case STATE.COMPLETED: return { color: 0xffd27a, glow: 0.9, size: 14 };
        default: return { color: DIM, glow: 0.45, size: 10 };
    }
}

export function systemPosition(battle) {
    const { x, y, z } = battle.system.position;
    return new THREE.Vector3(x, y, z);
}

// `outposts` are systems off the route (the custom missions'), always open; their
// markers come after the battles'
export function buildGalaxy(battles, states, outposts = []) {
    const map = glowTexture();
    const group = new THREE.Group();
    const disc = galaxyDisc(map);
    group.add(disc, farStars());

    const core = new THREE.Sprite(new THREE.SpriteMaterial({
        map, color: 0xffd9a0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.45,
    }));
    core.scale.setScalar(130);
    group.add(core);

    // the route from one battle to the next
    const route = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(battles.map(systemPosition)),
        new THREE.LineDashedMaterial({ color: 0x3f6f9f, dashSize: 4, gapSize: 3, transparent: true, opacity: 0.6 }));
    route.computeLineDistances();
    route.name = 'ROUTE';
    group.add(route);

    const markers = [...battles, ...outposts].map((battle, index) => {
        const state = index < battles.length ? states[index] : STATE.AVAILABLE;
        const look = markerLook(battle, state);
        const position = systemPosition(battle);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map, color: look.color, blending: THREE.AdditiveBlending, transparent: true,
            depthWrite: false, opacity: look.glow,
        }));
        sprite.scale.setScalar(look.size);
        sprite.position.copy(position);
        sprite.userData.index = index;

        const ring = new THREE.Mesh(
            new THREE.RingBufferGeometry(4.2, 4.6, 48).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: look.color, transparent: true, opacity: look.glow * 0.7, side: THREE.DoubleSide }));
        ring.position.copy(position);
        group.add(sprite, ring);
        return { battle, index, state, sprite, ring, position, size: look.size };
    });

    return { group, disc, markers, route };
}

// where the camera sits to look at a system, from `offset`
export function viewOf(position, offset = CLOSE) {
    return { position: position.clone().add(offset), target: position.clone() };
}

export default function GalaxyMap(canvas, labelLayer, { battles, states, outposts = [], onPick }) {
    const scene = new THREE.Scene();
    const { group, disc, markers } = buildGalaxy(battles, states, outposts);
    scene.add(group);
    const fleet = GalaxyFleet(scene);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setClearColor(0x010205);
    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 4000);

    // the view eases toward `wanted` each frame
    const view = { position: OVERVIEW.position.clone(), target: OVERVIEW.target.clone() };
    let wanted = { position: OVERVIEW.position.clone(), target: OVERVIEW.target.clone() };
    let selected = -1;
    let hovered = -1;
    let frame = null;
    let last = null;
    let time = 0;
    // a battle's setting, drawn instead of the galaxy while its missions are listed
    const battleScenes = new Map();
    let battle = null;
    let fadeTimer = null;

    // one label per system, laid over the canvas
    labelLayer.innerHTML = '';
    const labels = markers.map(({ battle, index }) => {
        const label = document.createElement('div');
        label.innerHTML = `<span class="galaxy-label-number">${battle.mark || battle.number || 'P'}</span>${battle.title}`;
        label.addEventListener('click', () => onPick && onPick(index));
        label.addEventListener('pointerenter', () => { hovered = index; });
        label.addEventListener('pointerleave', () => { if (hovered === index) hovered = -1; });
        labelLayer.appendChild(label);
        return label;
    });

    // how each system looks for the pilot's progress (refreshed on each visit)
    function setStates(newStates) {
        markers.forEach((marker, index) => {
            const state = index < battles.length ? newStates[index] : STATE.AVAILABLE;
            const look = markerLook(marker.battle, state);
            marker.state = state;
            marker.size = look.size;
            marker.sprite.material.color.setHex(look.color);
            marker.sprite.material.opacity = look.glow;
            marker.ring.material.color.setHex(look.color);
            marker.ring.material.opacity = look.glow * 0.7;
            labels[index].className = `galaxy-label state-${state}`;
        });
    }
    setStates(states);

    // the outposts are on the map only while there is something at them
    function showOutposts(shown) {
        markers.slice(battles.length).forEach(({ sprite, ring }) => { sprite.visible = ring.visible = shown; });
    }

    function resize() {
        const width = canvas.clientWidth || window.innerWidth;
        const height = canvas.clientHeight || window.innerHeight;
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        battleScenes.forEach(setting => setting.resize(width, height));
    }

    // one scene for each setting shown (a battle's, or a mission's own), made
    // the first time; the seed is the battle's, so its sky and planet don't
    // change from mission to mission
    function sceneOf(name, spec, seed) {
        if (!battleScenes.has(name)) {
            const setting = buildBattleScene(spec, { seed });
            setting.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
            battleScenes.set(name, setting);
        }
        return battleScenes.get(name);
    }

    // fade to a battle's setting (index) with one of its missions picked, or
    // back to the galaxy (-1)
    function showBattle(index, missionIndex = 0) {
        const shown = index >= 0 && battles[index].setting;
        const mission = shown && battles[index].missions[missionIndex];
        fadeTo(shown ? sceneOf(mission && mission.setting ? `${index}/${missionIndex}` : `${index}`,
            missionSetting(battles[index], missionIndex), index + 11) : null);
    }

    // fade to a setting that is not a battle's (a custom mission's, customScene.js);
    // kept by what is in it, so a mission that has been edited gets a new one
    const showSetting = spec => fadeTo(sceneOf(JSON.stringify(spec), spec, battles.length + 11));

    function fadeTo(next) {
        if (next === battle && !fadeTimer) return;
        clearTimeout(fadeTimer);
        canvas.style.opacity = '0';
        fadeTimer = setTimeout(() => {
            fadeTimer = null;
            battle = next;
            labelLayer.style.visibility = battle ? 'hidden' : '';
            canvas.style.opacity = '1';
        }, FADE_MS);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    function pick(event) {
        if (battle) return -1;
        const rect = canvas.getBoundingClientRect();
        pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects(markers.map(marker => marker.sprite).filter(sprite => sprite.visible))[0];
        return hit ? hit.object.userData.index : -1;
    }
    const onMove = event => {
        hovered = pick(event);
        canvas.style.cursor = hovered >= 0 ? 'pointer' : '';
    };
    const onClick = event => {
        const index = pick(event);
        if (index >= 0 && onPick) onPick(index);
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('click', onClick);

    function placeLabels() {
        const width = canvas.clientWidth, height = canvas.clientHeight;
        const point = new THREE.Vector3();
        markers.forEach((marker, index) => {
            point.copy(marker.position).project(camera);
            const label = labels[index];
            const visible = marker.sprite.visible && point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1;
            label.style.display = visible ? '' : 'none';
            if (!visible) return;
            label.style.transform = `translate(${(point.x + 1) / 2 * width}px, ${(1 - point.y) / 2 * height}px)`;
            label.classList.toggle('selected', index === selected);
            label.classList.toggle('hovered', index === hovered);
        });
    }

    function draw(now) {
        frame = requestAnimationFrame(draw);
        const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
        last = now;
        time += seconds;

        if (battle) {
            battle.update(seconds);
            renderer.render(battle.scene, battle.camera);
            return;
        }

        disc.rotation.y += DISC_TURN * seconds;
        fleet.update(seconds, camera);
        const share = 1 - Math.exp(-EASE * seconds);
        view.position.lerp(wanted.position, share);
        view.target.lerp(wanted.target, share);
        camera.position.copy(view.position);
        camera.lookAt(view.target);

        // the selected system pulses, a hovered one swells
        markers.forEach((marker, index) => {
            const pulse = index === selected ? 1 + Math.sin(time * 3) * 0.15 : 1;
            const swell = index === hovered ? 1.25 : 1;
            marker.sprite.scale.setScalar(marker.size * pulse * swell);
            marker.ring.scale.setScalar(index === selected ? 1.15 + Math.sin(time * 3) * 0.08 : 1);
            marker.ring.rotation.y += seconds * 0.4;
        });

        renderer.render(scene, camera);
        placeLabels();
    }

    return {
        // look at a system (a battle's, or an outpost's: they come after the battles); close: the battle is being entered
        select(index, { close = false } = {}) {
            selected = index;
            if (index >= 0) fleet.moveTo(markers[index].position);
            wanted = index < 0 ? { position: OVERVIEW.position.clone(), target: OVERVIEW.target.clone() }
                : viewOf(markers[index].position, close ? NEAR : CLOSE);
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
        setStates,
        showOutposts,
        showBattle,
        showSetting,
    };
}
