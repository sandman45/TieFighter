import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { firstHit } from '../utils/meshRaycast.js';
import { keyed, flyPath, aim, world, blast, seeded } from './spaceKit.js';
import { space, several, quick, TIE_SPEED, seenFrom, deckAt, destroyer, COLD } from './shotKit.js';
import { city } from './cityShot.js';
import { logo } from './titleShot.js';
import { ACADEMY_SHOTS } from './academyShots.js';
import { CEREMONY_SHOTS, clearHalls } from './ceremonyShots.js';
import { HANGAR_SHOTS } from './hangars.js';
import { lensFor } from './lens.js';
import { WELCOME_SHOTS, clearBay } from './welcomeShots.js';
import { gunfire, flier, spot, emplacement } from './gunfire.js';
import { GUNFIRE } from './gunfireTimes.js';

// The opening's space shots, built again from the original's with the game's
// own ships: same subject, framing and length, and what happens in them
// happens when the original's does, as its sounds are laid under them (the
// times below are the film's frames, ten a second). SHOTS: name → a builder,
// given { width, height, pictures, shot }, that resolves to { scene, camera,
// draw(t) }; the names are the `space` of the tool's SCENES.

const deg = THREE.MathUtils.degToRad;
const PINK = 0xff70c0;
// the X-wing's four engines, its S-foils open
const X_WING_ENGINES = [[-0.12, 0.28], [0.12, 0.28], [-0.12, -0.28], [0.12, -0.28]].map(([u, v]) => ({ u, v, r: 0.022, d: 0.004 }));

const xWing = (set, length) => set.ship('X_WING', length, { engines: true, color: PINK, nozzles: X_WING_ENGINES });

const gunMetal = () => ({
    material: new THREE.MeshStandardMaterial({ color: 0x8a8f98, roughness: 0.55, metalness: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x3c4048, roughness: 0.7, metalness: 0.3 }),
});

// "A long time ago...", the title shrinking away and the text going up into the distance
async function crawl({ pictures, shot }) {
    const { scene, camera, done } = space();
    const DISTANCE = 10, high = 2 * DISTANCE * Math.tan(deg(45 / 2)), wide = high * 4 / 3;
    const card = name => {
        const { image, x, y, w, h } = pictures[name];
        const texture = new THREE.Texture(image);
        texture.minFilter = THREE.LinearFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        const mesh = new THREE.Mesh(new THREE.PlaneBufferGeometry(w / 320 * wide, h / 200 * high),
            new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
        mesh.position.set(((x + w / 2) / 320 - 0.5) * wide, (0.5 - (y + h / 2) / 200) * high, -DISTANCE);
        scene.add(mesh);
        return mesh;
    };
    const title = card('starwars');
    title.position.set(0, 0, -DISTANCE);
    const said = document.createElement('canvas'), pen = said.getContext('2d');
    said.width = 1024; said.height = 256;
    pen.font = '64px "Franklin Gothic Book", "News Gothic", Arial, sans-serif';
    pen.fillStyle = '#4bd0f0';
    shot.along.forEach((line, i) => pen.fillText(line, 60, 90 + i * 84));
    const along = new THREE.Mesh(new THREE.PlaneBufferGeometry(8.6, 2.15), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(said), transparent: true, depthWrite: false }));
    along.position.set(0, 0.4, -DISTANCE);
    scene.add(along);

    const page = document.createElement('canvas'), ink = page.getContext('2d');
    const WIDE = 1024, SIZE = 66, LINE = 86;
    page.width = WIDE; page.height = 2048;
    const FONT = `bold ${SIZE}px "Franklin Gothic Medium", "News Gothic", "Arial Narrow", Arial, sans-serif`;
    ink.font = FONT;
    ink.fillStyle = '#ffd22e';
    let row = SIZE;
    shot.crawl.forEach(paragraph => {
        const lines = [[]];
        paragraph.split(' ').forEach(word => {
            const line = lines[lines.length - 1];
            if (line.length && ink.measureText([...line, word].join(' ')).width > WIDE) lines.push([word]);
            else line.push(word);
        });
        lines.forEach((words, i) => {
            // set to both margins, but for a paragraph's last line
            const gap = i < lines.length - 1 && words.length > 1
                ? (WIDE - words.reduce((sum, word) => sum + ink.measureText(word).width, 0)) / (words.length - 1) : ink.measureText(' ').width;
            let at = 0;
            words.forEach(word => { ink.fillText(word, at, row); at += ink.measureText(word).width + gap; });
            row += LINE;
        });
        row += LINE * 0.7;
    });
    const texture = new THREE.CanvasTexture(page);
    texture.anisotropy = 16;
    const PAGE = 7.6, LONG = PAGE * page.height / WIDE;
    const text = new THREE.Mesh(new THREE.PlaneBufferGeometry(PAGE, LONG), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    const slope = new THREE.Group();
    slope.rotation.x = -deg(66);
    slope.position.set(0, -3.4, -5.6);
    slope.add(text);
    scene.add(slope);

    return { scene, camera, draw(t) {
        along.material.opacity = keyed([[0.4, 0], [1.4, 1], [4.6, 1], [5.4, 0]], t);
        along.visible = t < 5.4;
        const gone = (t - 6) / 8;
        title.visible = gone > 0 && gone < 1;
        title.scale.setScalar(1.5 / (1 + Math.max(0, gone) * 16));
        title.material.opacity = Math.min(1, gone * 30, (1 - gone) * 4);
        const up = (t - 10.5) * 0.52;
        text.visible = up > 0;
        text.position.y = up - LONG / 2;
        // out of sight as it gets far away
        text.material.opacity = keyed([[shot.seconds - 3.5, 1], [shot.seconds - 0.8, 0]], t);
        done(t);
    } };
}

// A Super Star Destroyer goes by, a Star Destroyer crossing over her; the camera
// follows them round to Coruscant (a city all over, where the original had a blue
// world like the Rebel base's) and the waiting fleet, and another Star Destroyer
// passes close by on its way there. Camera, paths and places are the original's,
// worked out from where her nose, wings, tower and tail are in its frames
// (ASTREAM/OS1-V3.WRK). Only the sizes are not: she is twelve times a Star
// Destroyer's length (19 km to 1.6 km), where the original has about five, so they
// are where they were on the screen but smaller.
// Everything is as from the camera, which stays put: [ahead, right, up], `ahead`
// being the way she flies, and turns are to the left of that.
const FLAGSHIP = 400, ISD = FLAGSHIP / 12;
async function fleet() {
    const COURSE = 159.5;
    const set = space({ sun: [0.42, 0.6, 0.4], tint: 0x9dacff, light: 3.2, shade: 0x5560b0, shadeLight: 0.45, near: 1 });
    const { scene, camera, ship } = set;
    const way = left => new THREE.Vector3(-Math.sin(deg(COURSE + left)), 0, -Math.cos(deg(COURSE + left)));
    const course = way(0), right = way(-90);
    const put = (s, [ahead, across, up]) => s.position.copy(course).multiplyScalar(ahead).addScaledVector(right, across).setY(up);
    const point = (s, to) => s.lookAt(s.position.clone().sub(to));
    scene.add(world({ radius: 6000, at: way(-66.5).multiplyScalar(8500).setY(-530).toArray(), sun: [0.2, 0.4, 0.79], cover: 0.4, seed: 4, city: true, air: 0x9db4dc }));

    const flagship = await ship('EXECUTOR', FLAGSHIP, { engines: true, color: 0xffb030, glow: 1.5 });
    // (hers is a darker hull than theirs, as in the original; her own copies, as other scenes share the model's)
    flagship.traverse(part => {
        if (!part.isMesh) return;
        part.material = part.material.clone();
        part.material.color.multiplyScalar(0.27);
    });
    const escort = await destroyer(set, ISD), late = await destroyer(set, ISD, 1.1);
    point(flagship, course);
    point(escort, course);
    point(late, way(-20));
    // the fleet, as it is near the end: [degrees left, up, distance, heading]
    const waiting = await Promise.all([[-0.8, 6.9, 470, 66], [-9, 8.4, 470, 62], [-10.4, 7.3, 800, 150], [-10.9, 1.8, 675, 70], [-1.6, -3.3, 540, 64], [-6.5, -10.7, 320, 58], [-9.2, -12.6, 800, 66],
        [-48.3, 10.3, 770, 72], [-51.5, -3.3, 770, 60], [-42.8, -13.9, 400, 64], [-47, -11.8, 770, 70], [-60, -14.6, 850, 58], [-44.9, 8, 450, -105], [-46.4, 1.3, 770, 75], [-83.7, 3.5, 1200, 66]]
        .map(async ([left, up, distance, heading]) => {
            const s = await destroyer(set, ISD), to = way(heading);
            point(s, to);
            return { s, to, at: way(left).multiplyScalar(distance * Math.cos(deg(up))).setY(distance * Math.sin(deg(up))) };
        }));

    return { scene, camera, draw(t) {
        put(flagship, [keyed([[0, -487], [1.5, -374], [3, -271], [4.5, -186], [6, -113], [8, -33], [10, 32], [12, 104], [14, 172], [16, 228], [17.5, 290], [19, 360], [20, 399], [21.5, 441], [23, 480], [25.3, 541]], t), 118, -21]);
        put(escort, keyed([[0, [-400, 24, 7]], [1.5, [-325, 32, 8]], [3, [-255, 40, 7]], [4.5, [-165, 42, 3]], [7, [-95, 50, 2]], [9, [-38, 56, 2]], [10, [-10, 61, 1]], [11, [22, 60, 2]],
            [13, [90, 66, 3]], [15, [165, 76, 4]], [17.5, [240, 88, 5]], [20, [315, 92, 5]], [23, [400, 92, 5]], [25.3, [462, 92, 5]]], t));
        late.visible = t > 14.5;
        put(late, keyed([[14.5, [-34, -10, -16]], [16, [-10, 3, -11]], [17.5, [12, 13, -5.5]], [19, [31, 23, -2.5]], [20, [48, 32, -2]], [21.5, [84, 54, -6]], [23, [130, 82, -13]], [25.3, [205, 124, -23]]], t));
        waiting.forEach(({ s, at, to }) => s.position.copy(at).addScaledVector(to, (t - 24) * 3));
        const turn = keyed([[0, -159.2], [1.5, -154.2], [3, -148.3], [4.5, -140.5], [6, -131.7], [8, -118.4], [10, -104], [12, -91], [14, -77], [16, -62], [17.5, -48.5], [19, -37.5], [20, -32.5], [21.5, -27.8], [23, -25.1], [25.3, -23.4]], t);
        const pitch = keyed([[0, -7.7], [3, -9.1], [6, -11.6], [10, -10.1], [14, -10.1], [16, -8.4], [17.5, -5.7], [19, -2.6], [21.5, 0.5], [25.3, 3.5]], t);
        camera.rotation.set(deg(pitch), deg(COURSE + turn), 0, 'YXZ');
        set.done(t);
    } };
}

// The armada: past a Star Destroyer's bridge, with its fighters all round it
async function swarm() {
    const set = space({ sun: [0.25, 1, 0.5], tint: COLD, shade: 0x3050d0, shadeLight: 0.42, light: 2, near: 1 });
    const { scene, camera, ship } = set;
    const big = await destroyer(set, 1000);
    big.updateMatrixWorld(true);
    const random = seeded(21);
    const craftOf = i => (i % 6 === 5 ? ['TIE_BOMBER', 7.5] : i % 6 === 4 ? ['SHUTTLE', 14] : i % 9 === 0 ? ['TIE_FIGHTER', 6] : ['TIE_INTERCEPTOR', 7.5]);
    // Each flight has a lane of its own along the ship, one way or the other: as
    // wide and high as it is with its swaying, clear of every other lane and of the hull
    const lanes = [], half = (name, size) => (name === 'SHUTTLE' ? [size / 2 + 6, size / 2 + 4] : [size * 2 + 6, size + 4]);
    const clear = ([x, y], [w, h]) => lanes.every(({ at, room }) => Math.abs(at[0] - x) > room[0] + w || Math.abs(at[1] - y) > room[1] + h)
        && [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]].every(([a, b]) => !firstHit(big, new THREE.Raycaster(new THREE.Vector3(x + a * w, y + b * h, 620), new THREE.Vector3(0, 0, -1), 0, 1300)));
    const from = [[0, [285, 212, 62]], [7, [236, 200, 130]]], to = [[0, [10, 72, 262]], [7, [-22, 82, 330]]];
    // a few close by the camera: [seconds it passes, right, up, towards the bow]
    const seen = seenFrom(from, to);
    const close = await several(5, async i => {
        const wing = await several(3, () => ship('TIE_INTERCEPTOR', 7.5)), bow = i % 2 === 0, at = [0.7, 1.9, 3.3, 4.6, 6.1][i];
        const middle = seen(at, [bow ? 25 : -14, bow ? -5 - i : 7 - i, 62]);
        lanes.push({ at: middle, room: [18, 10] });
        return { wing, at, middle, bow };
    });
    lanes.push({ at: [260, 206], room: [45, 24] });      // the camera's own way
    const flights = (await several(34, async i => {
        const [name, size] = craftOf(i), bow = i % 3 !== 0, room = half(name, size);
        let lane = null;
        for (let tries = 0; tries < 220 && !lane; tries++) {
            const found = i % 3 ? [-40 + random() * 300, 50 + random() * 230] : [-520 + random() * 480, 110 + random() * 230];
            if (clear(found, room)) lane = found;
        }
        const speed = (55 + random() * 45) * TIE_SPEED, start = random() * 900, sway = random() * 6;
        if (!lane) return null;
        lanes.push({ at: lane, room });
        // two flights to a lane, well apart
        return several(2, async k => ({ wing: await several(name === 'SHUTTLE' ? 1 : 3, () => ship(name, size)), size, bow, lane, speed, from: start + k * 450, sway }));
    })).filter(Boolean).flat();
    const places = [[0, 0, 0], [1.5, 0.4, 1.4], [-1.5, 0.5, 1.4]];
    const put = (s, [x, y, z], bow, bank) => { s.position.set(x, y, z); s.rotation.set(0, bow ? 0 : Math.PI, bank, 'YXZ'); };
    return { scene, camera, draw(t) {
        aim(camera, from, to, t);
        flights.forEach(({ wing, size, bow, lane, speed, from: start, sway }) => {
            const run = (start + speed * t) % 900, z = bow ? 520 - run : -380 + run;
            wing.forEach((s, i) => {
                const [a, b, c] = places[i];
                put(s, [lane[0] + a * size + Math.sin(t * 0.8 + sway) * 5, lane[1] + b * size + Math.sin(t * 0.6 + sway * 2) * 3, z + c * size * (bow ? 1 : -1)], bow, Math.sin(t * 0.8 + sway) * 0.25);
            });
        });
        close.forEach(({ wing, at, middle, bow }) => {
            wing.forEach((s, i) => {
                const [a, b, c] = places[i], z = (t - at) * 95 * TIE_SPEED * (bow ? -1 : 1);
                put(s, [middle[0] + a * 8, middle[1] + b * 8, middle[2] + z + c * 8 * (bow ? 1 : -1)], bow, bow ? 0.2 : -0.2);
                s.visible = Math.abs(z) < 190;
            });
        });
        set.done(t);
    } };
}

// Out of a Star Destroyer's hangar, past its keel and away
async function launch() {
    const set = space({ sun: [0.75, -0.55, 0.3], tint: COLD, shade: 0x5068d8, shadeLight: 0.35, light: 1.5, near: 1 });
    const { scene, camera, ship } = set;
    await destroyer(set, 1000);
    const away = new THREE.Vector3(0.36, -0.42, -0.83).normalize();
    scene.add(world({ radius: 1150, at: [1450, -4300, -7000], sun: [0.3, 0.3, 0.9], cover: 0.45, seed: 9 }));
    const far = await destroyer(set, 420);
    far.position.set(1010, -1400, -1780);
    far.rotation.y = -0.95;
    const above = new THREE.DirectionalLight(COLD, 1.1);        // on its decks: the big one shows only its keel
    above.position.set(-0.4, 1, 0.5);
    scene.add(above);
    const wing = await several(6, i => ship('TIE_INTERCEPTOR', 11).then(s => {
        // two rows of three waiting in the hangar, under its ceiling (at -86)
        const row = Math.floor(i / 3), late = 0.15 + row * 1.1, [a, b] = [[0, 0], [17, 6], [-17, 8]][i % 3];
        const back = row ? -12 : -60, start = [a, -98, back + b], out = [a, -150, back - 4 + b], turnAt = [30 + a, -235, -30 + b];
        const on = d => [turnAt[0] + away.x * d, turnAt[1] + away.y * d, turnAt[2] + away.z * d];
        return { s, path: quick([[late, start], [late + 1.1, out], [late + 2.1, turnAt], [late + 3.6, on(130)], [late + 6, on(370)], [late + 9, on(700)], [late + 13, on(1170)]]) };
    }));
    return { scene, camera, draw(t) {
        aim(camera, [[0, [-60, -285, 190]], [8.2, [-40, -330, 170]]], [[0, [0, -110, 45]], [1.4, [10, -140, 0]], [3.4, [90, -290, -110]], [5.4, [215, -510, -420]], [8.2, [235, -560, -480]]], t);
        wing.forEach(({ s, path }, i) => flyPath(s, path, t, { stay: true, roll: [[1, 0], [2.3, i % 2 ? 0.7 : 0.4], [4, 0]] }));
        set.done(t);
    } };
}

// The Rebels' platform, attacked: two X-wings get away as the Interceptors come in
async function platform() {
    const set = space({ sun: [-0.9, 0.8, 0.55], light: 1.9 });
    const { scene, camera, ship } = set;
    const base = await ship('PLATFORM', 300), TURN = 0.42;
    base.rotation.y = TURN;
    // a place on its deck, from one in the platform's own frame
    const onDeck = (x, z, above = 0) => {
        const at = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), TURN);
        return [at.x, deckAt(base, at.x, at.z) + above, at.z];
    };
    const spots = [[-26, 124, 0.3], [-10, 112, 0.1], [26, 124, -0.4], [12, 110, -0.2], [-112, -78, 2.2], [-122, -98, 1.9], [-96, -96, 2], [108, -80, -2], [120, -98, -2.6]];
    const wings = await several(spots.length, () => ship('X_WING', 12, { open: false }));
    wings.forEach((s, i) => {
        s.position.fromArray(onDeck(spots[i][0], spots[i][1], 2));
        s.rotation.y = spots[i][2] + TURN;
    });
    const from = [[0, [-34, 178, 296]], [5.8, [-22, 170, 284]]], to = [[0, [12, -2, -2]], [5.8, [14, 0, -4]]];
    const seen = seenFrom(from, to), path = keys => keys.map(([t, at]) => [t, seen(t, at)]);
    const leaving = await several(2, () => xWing(set, 12));
    const away = [0, 1].map(i => path([[0.1 + i * 0.4, [-62 - i * 12, -14, 235]], [1 + i * 0.4, [-58 - i * 8, 6, 190]], [1.9 + i * 0.4, [-46 - i * 4, 22, 110]], [2.8 + i * 0.4, [-34, 28, 40]]]));
    const attackers = await several(5, () => ship('TIE_INTERCEPTOR', 12));
    const lean = run => [[run[0][0], 0.5], [run[2][0], -0.4], [run[3][0], 0.1]];
    const runs = [
        path([[0.8, [-22, 5, 14]], [1.5, [-15, 6, 38]], [2.5, [-4, 14, 120]], [3.8, [45, 56, 300]], [6.2, [150, 120, 600]]]),
        path([[1.2, [-26, 14, 16]], [2, [-20, 13, 46]], [3, [-12, 22, 130]], [4.4, [30, 66, 310]], [6.6, [90, 130, 600]]]),
        path([[2.5, [-20, -9, 12]], [3.3, [-11, -1, 34]], [4.3, [6, 12, 120]], [5.6, [76, 50, 300]], [7, [170, 90, 500]]]),
        path([[3.2, [-8, 16, 14]], [4, [-6, 9, 40]], [5, [8, 16, 130]], [6.4, [60, 60, 320]]]),
        path([[4.1, [-24, 0, 16]], [4.9, [-16, 5, 46]], [5.9, [0, 20, 150]], [7, [40, 60, 300]]])].map(run => quick(run, 1));
    const metal = gunMetal();
    const guns = [[-51, 113], [51, 113], [-138, -64], [-110, -110], [138, -64], [110, -110]].map(([x, z]) => emplacement(scene, onDeck(x, z), 9, metal));
    const fire = gunfire(scene, GUNFIRE.platform, {
        T: attackers.map((s, i) => flier(s, 12, runs[i], lean(runs[i]))), X: leaving.map((s, i) => flier(s, 12, away[i], 0.5)), G: guns,
        S: [[-20, 122], [24, 116], [108, -84], [-104, -84], [4, 80]].map(([x, z]) => spot(onDeck(x, z))),
        O: [[-170, 50, 190], [-110, -110, 190], [170, 90, 260], [190, -50, 300]].map(place => spot(seen(1, place))),
    }, { length: 12, width: 0.3, flash: 4 });
    return { scene, camera, fire, draw(t) {
        aim(camera, from, to, t);
        leaving.forEach((s, i) => flyPath(s, away[i], t, { roll: 0.5 }));
        attackers.forEach((s, i) => flyPath(s, runs[i], t, { roll: lean(runs[i]) }));
        fire(t, camera);
        set.done(t);
    } };
}

// On its deck: an X-wing on its gear, a gun over it, and what comes for both
async function deck() {
    const set = space({ sun: [-0.5, 0.75, 0.5], light: 1.8, shade: 0x6070a0, near: 0.2 });
    const { scene, camera, ship } = set;
    scene.add(world({ radius: 3600, at: [5200, 500, -6200], sun: [-0.5, 0.5, 0.75], cover: 0.5, seed: 14 }));
    const base = await ship('PLATFORM', 600);
    const FLOOR = deckAt(base, 0, 262);
    const parked = await ship('X_WING', 26, { open: false });
    parked.position.set(-6.5, FLOOR + 6.3, 256);
    parked.rotation.set(0, -Math.PI / 2 - 0.05, 0);        // its nose to the right
    const { material: metal, dark } = gunMetal();
    const add = (geometry, material, at, turned = [0, 0, 0], to = scene) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(...at);
        mesh.rotation.set(...turned);
        to.add(mesh);
        return mesh;
    };
    // its landing gear
    [[-14, 253], [-14, 259], [-1, 256]].forEach(([x, z]) => {
        add(new THREE.CylinderBufferGeometry(0.22, 0.22, 5.4, 12), metal, [x, FLOOR + 2.9, z]);
        add(new THREE.CylinderBufferGeometry(0.36, 0.36, 2, 12), dark, [x, FLOOR + 4.8, z]);
        add(new THREE.CylinderBufferGeometry(0.12, 0.12, 3.6, 8), metal, [x + 0.9, FLOOR + 3.3, z], [0, 0, 0.55]);
        add(new THREE.BoxBufferGeometry(1.7, 0.3, 1.2), metal, [x, FLOOR + 0.2, z]);
    });
    // the guns: one close by, two further up the deck
    const guns = [[[15.5, 262], 14], [[-37, 203], 11], [[40, 188], 11]].map(([[x, z], size]) => emplacement(scene, [x, deckAt(base, x, z), z], size, { material: metal, dark }));

    const attackers = await several(7, () => ship('TIE_INTERCEPTOR', 9));
    const over = FLOOR + 6;
    const runs = [
        [[6.1, [-150, over + 150, -330]], [7, [-46, over + 72, 70]], [7.7, [-6, over + 44, 230]], [8.3, [40, over + 52, 330]]],
        [[6.3, [-120, over + 170, -350]], [7.3, [-22, over + 80, 60]], [8, [14, over + 52, 226]], [8.6, [60, over + 62, 330]]],
        [[9.4, [330, over + 90, -420]], [12.4, [104, over + 28, 20]], [14.4, [22, over + 15, 215]], [15.2, [-14, over + 20, 300]]],
        [[10.2, [390, over + 120, -430]], [13.2, [120, over + 44, 10]], [15, [34, over + 24, 215]], [15.8, [6, over + 34, 310]]],
        // at the tower, one after another, and away over the camera
        ...[[-1, -0.6], [1, 0.7], [-1.25, 1.9]].map(([side, at]) => [[at, [side * 190, over + 150, -430]], [at + 1.3, [side * 66, over + 88, -140]], [at + 2.1, [side * 22, over + 78, 30]], [at + 2.9, [side * -44, over + 92, 210]], [at + 3.5, [side * -90, over + 120, 340]]])].map((run, i) => quick(run, i < 4 ? 2 : 1, i === 2 || i === 3));
    const lean = run => [[run[0][0], 0.6], [run[2][0], -0.3]];
    const at3 = (x, y, z) => [x, FLOOR + y, z];
    const tower = [at3(-24, 34, 40), at3(8, 24, 50), at3(-6, 42, 34), at3(20, 34, 46)];
    const blasts = [
        ...[1.1, 2.4, 3.6, 3.8].map((at, i) => blast(scene, { at, at3: tower[i], size: i === 1 ? 13 : 9, seconds: 1.4, puffs: 26, sparks: 120, seed: i + 2 })),
        blast(scene, { at: 10.5, at3: at3(20, 3, 196), size: 4, seconds: 1.2, puffs: 22, sparks: 200, seed: 7 }),
        blast(scene, { at: 11.6, at3: at3(12, 2, 212), size: 3.4, seconds: 1.2, puffs: 22, sparks: 200, seed: 8 }),
        blast(scene, { at: 12.6, at3: at3(6, 2, 226), size: 3.4, seconds: 1.3, puffs: 22, sparks: 220, seed: 9 }),
        blast(scene, { at: 13.9, at3: at3(5, 7, 252), size: 3, seconds: 1.4, puffs: 26, sparks: 240, seed: 10 }),
        blast(scene, { at: 15, at3: at3(-5, 6.5, 257), size: 15, seconds: 2.6, puffs: 95, sparks: 520, wreck: 26, seed: 12 }),
    ];
    const fire = gunfire(scene, GUNFIRE.deck, {
        T: attackers.map((s, i) => flier(s, 9, runs[i], lean(runs[i]))), G: guns,
        S: [...tower, at3(20, 3, 196), at3(12, 2, 212), at3(6, 2, 226), at3(5, 7, 252), at3(-5, 6.5, 257), at3(30, 1, 206)].map(spot),
        O: [at3(150, 130, 60), at3(-120, 150, 120)].map(spot),
    }, { length: 7, width: 0.13, flash: 3.2 });
    return { scene, camera, fire, draw(t) {
        const shake = t > 15 ? Math.exp(-(t - 15) * 2) * 0.35 : 0;
        aim(camera, [[0, [2.5, FLOOR + 2.3, 283]], [16.6, [1.2, FLOOR + 2.7, 281]]], [[0, [2.5, FLOOR + 9.2, 240]], [16.6, [2.2, FLOOR + 9.4, 240]]], t);
        camera.position.x += Math.sin(t * 71) * shake;
        camera.position.y += Math.sin(t * 57) * shake;
        attackers.forEach((s, i) => flyPath(s, runs[i], t, { roll: lean(runs[i]) }));
        parked.visible = t < 15.18;
        fire(t);
        blasts.forEach(draw => draw(t, camera));
        set.done(t);
    } };
}

// From below as it burns: the last Rebels get out past the camera, hunted
async function escape() {
    const set = space({ sun: [-0.55, -0.12, 0.8], light: 1.6, shade: 0x4080b0, shadeLight: 0.3 });
    const { scene, camera, ship } = set;
    scene.add(world({ radius: 4300, at: [5900, -500, -6400], sun: [-0.75, 0.25, 0.6], cover: 0.44, seed: 23 }));
    const base = await ship('PLATFORM', 300);
    base.rotation.y = 0.5;
    const from = [[0, [-34, -66, 205]], [3, [-24, -72, 300]], [10.2, [-6, -68, 432]]], to = [[0, [8, 14, 0]], [10.2, [34, 2, 0]]];
    const seen = seenFrom(from, to), path = keys => keys.map(([t, at]) => [t, seen(t, at)]);
    const chase = [[20, 96, 400], [13, 36, 190], [7, 8, 74], [8, 1, 28], [15, -5, -8]];
    const flying = [
        { s: await xWing(set, 11), path: path([[2, [-70, 62, 330]], [3.4, [-36, 18, 170]], [4.3, [-13, 2, 62]], [4.9, [-5, -5, 24]], [5.4, [5, -11, -8]]]), roll: [[2.2, 0], [3.8, 0.9], [5, 0.3]] },
        { s: await ship('A_WING', 9, { engines: true, color: 0xff9050 }), path: path([[4.6, [-40, 40, 330]], [5.8, [-12, 18, 150]], [6.5, [2, 5, 62]], [7, [7, -1, 24]], [7.4, [13, -5, -8]]]), roll: [[4.6, 0], [6, -1], [7.1, -0.4]] },
        // one after the X-wing, one after the A-wing, and the rest of the hunt
        ...await several(5, async i => ({ s: await ship('TIE_INTERCEPTOR', 10), roll: i < 3 ? [[6, 0.2], [8, 0.7], [9.4, -0.2]] : [[3.3, 0], [5, 0.7], [7.5, -0.4]],
            path: path(i < 3 ? chase.map(([x, y, z], k) => [6.2 + i * 0.55 + [0, 1.5, 2.4, 2.9, 3.4][k], [x + i * [14, 8, 6, 6, 9][k], y - i * [0, 2, 3, 4, 5][k], z]])
                : i === 3 ? [[2.7, [-82, 76, 360]], [4.3, [-37, 20, 185]], [5.2, [-17, 9, 70]], [5.8, [-12, 6, 26]], [6.3, [-18, 12, -8]]]
                    : [[5.2, [-54, 66, 350]], [6.6, [-17, 25, 165]], [7.4, [-3, 12, 66]], [7.9, [2, 8, 26]], [8.3, [4, 14, -8]]]) }))];
    flying.slice(2).forEach(tie => { tie.path = quick(tie.path, 3); });
    const craft = list => list.map(({ s, path: run, roll }) => flier(s, s.name === 'TIE_INTERCEPTOR' ? 10 : 11, run, roll));
    const around = (x, z) => { const at = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.5); return [at.x, deckAt(base, at.x, at.z), at.z]; };
    const guns = [[-51, 113], [51, 113], [-138, -64]].map(([x, z]) => emplacement(scene, around(x, z), 11, gunMetal()));
    const fire = gunfire(scene, GUNFIRE.escape, { X: craft(flying.slice(0, 1)), A: craft(flying.slice(1, 2)), T: craft(flying.slice(2)), G: guns,
        O: [spot(seen(2, [-120, 150, 120])), spot(seen(2, [140, 130, 160])), spot(seen(8, [3, -9, -10])), spot(seen(8.6, [12, -9, -10]))] },
    { length: 9, width: 0.15, flash: 5 });
    const arm = [-46, 16, 26];
    const blasts = [
        blast(scene, { at: 0, at3: arm, size: 8, seconds: 1.3, puffs: 30, sparks: 260, seed: 3 }),
        blast(scene, { at: 1.3, at3: [arm[0] - 6, arm[1] - 3, arm[2]], size: 26, seconds: 2.8, puffs: 80, sparks: 800, wreck: 24, seed: 4 }),
        blast(scene, { at: 3.4, at3: [arm[0] - 16, arm[1], arm[2] + 6], size: 14, seconds: 1.8, puffs: 44, sparks: 300, ring: false, seed: 5 }),
    ];
    return { scene, camera, fire, draw(t) {
        aim(camera, from, to, t);
        flying.forEach(({ s, path, roll }) => flyPath(s, path, t, { roll }));
        fire(t);
        blasts.forEach(draw => draw(t, camera));
        set.done(t);
    } };
}

// An X-wing and an A-wing run down in open space
async function kill() {
    const set = space({ sun: [-0.7, 0.8, 0.8], light: 2.1, shadeLight: 0.2, starSeed: 12 });
    const { scene, camera, ship } = set;
    const X = [16, -5, -128], A = [-12, 3, -138];
    const xwing = await xWing(set, 11), awing = await ship('A_WING', 8, { engines: true, color: 0xff9050 });
    const prey = {
        X: [[0.1, [20, 22, 12]], [1, [25, 12, -34]], [2.1, [20, 0, -86]], [3.1, X], [4, [12, -10, -165]]],
        A: [[0.4, [-24, 24, 12]], [1.4, [-20, 15, -36]], [2.8, [-15, 7, -92]], [4.1, A], [5, [-10, 0, -170]]],
    };
    const hunters = await several(2, () => ship('TIE_INTERCEPTOR', 10));
    const runs = [
        [[1, [-22, 26, 14]], [2.1, [-18, 15, -24]], [3.5, [-13, 8, -74]], [4.8, [-34, 20, -150]], [6.7, [-58, -24, -262]], [9.1, [-36, 10, -240]], [10.9, [-9, 11, -90]], [11.8, [2, 6, 20]]],
        [[0.4, [28, 24, 12]], [1.5, [25, 14, -20]], [2.8, [20, 0, -72]], [4.3, [40, -17, -175]], [6.3, [66, -17, -265]], [8.9, [42, 17, -255]], [11.2, [14, 12, -95]], [12.3, [10, 8, 26]]]];
    const lean = i => [[0, 0.3], [3, -0.2], [5, 1.1], [7.5, 1.3], [9.5, 0.3], [11, i ? -0.5 : 0.5]];
    const fire = gunfire(scene, GUNFIRE.kill, { T: hunters.map((s, i) => flier(s, 10, runs[i], lean(i))), X: [flier(xwing, 11, prey.X, 0)], A: [flier(awing, 8, prey.A, 0)] }, { length: 8, width: 0.15, flash: 4 });
    const blasts = [
        blast(scene, { at: 3.1, at3: X, size: 27, seconds: 3.6, puffs: 100, sparks: 760, wreck: 30, seed: 6, drift: [1.5, 1, -3] }),
        blast(scene, { at: 4.1, at3: A, size: 22, seconds: 3.8, puffs: 90, sparks: 620, wreck: 24, seed: 9, drift: [-1.5, 1.4, -3] })];
    return { scene, camera, fire, draw(t) {
        camera.position.set(0, 0, 0);
        camera.rotation.set(Math.sin(t * 0.3) * 0.012, Math.sin(t * 0.21) * 0.015, 0);
        flyPath(xwing, prey.X, t, { roll: [[0, 0.3], [1.2, 1.2], [2.4, 2.6], [3.2, 3.5]] });
        flyPath(awing, prey.A, t, { roll: [[0, -0.2], [1.6, -1.1], [3, 0.5], [4, -0.6]] });
        if (t > 3.18) xwing.visible = false;
        if (t > 4.18) awing.visible = false;
        hunters.forEach((s, i) => flyPath(s, runs[i], t, { roll: lean(i) }));
        fire(t);
        blasts.forEach(draw => draw(t, camera));
        set.done(t);
    } };
}

export const SHOTS = { crawl, fleet, city, swarm, launch, platform, deck, escape, kill, logo, ...ACADEMY_SHOTS, ...CEREMONY_SHOTS, ...WELCOME_SHOTS, ...HANGAR_SHOTS };

// The renderer for a cutscene's 3D shots, on a canvas of its own. build() makes
// every shot named and draws each a few times over, so that nothing is left to
// load or compile once it plays (`stopped` says to leave off); draw() shows
// one at a moment. `wide`: through the lens (lens.js), and as wide as the canvas is.
export async function createSpace(canvas, { shots, pictures, wide = false, onShot = () => {}, stopped = () => false }) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.outputEncoding = THREE.sRGBEncoding;      // as the missions
    renderer.shadowMap.enabled = true;                 // for the lights that ask for it (the ceremony's)
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const lens = wide ? lensFor(renderer, canvas.width, canvas.height) : null;
    const built = new Map();
    const draw = (name, t, playing = true) => {
        const { scene, camera, draw: place, lens: how } = built.get(name);
        place(t);
        if (lens) lens.render(scene, camera, how, playing);
        else renderer.render(scene, camera);
    };
    for (const shot of shots) {
        if (stopped()) break;
        const mine = Object.fromEntries(Object.entries(shot.pictures || {}).map(([name, index]) => [name, pictures(index)]));
        const made = await SHOTS[shot.space]({ shot, pictures: mine });
        if (wide) {
            made.camera.aspect = canvas.width / canvas.height;
            // (one laid out for the old shape comes in a little, as its picture is less tall)
            if (!made.lens) made.camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(made.camera.fov / 2)) * 0.84));
            made.camera.updateProjectionMatrix();
        }
        built.set(shot.name, made);
        for (let i = 0; i <= 4; i++) draw(shot.name, shot.seconds * i / 4, false);
        onShot();
        await new Promise(resolve => setTimeout(resolve));       // the page keeps answering
    }
    return {
        draw,
        dispose() {
            // what is only this renderer's; the models themselves are shared (backdropModels)
            built.clear();
            clearHalls();
            clearBay();
            if (lens) lens.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
        },
    };
}
