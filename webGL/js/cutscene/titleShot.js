import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { glowTexture } from '../utils/glow.js';
import { keyed, flyPath, seeded } from './spaceKit.js';
import { space, several, quick, COLD } from './shotKit.js';

// The title, in the original's shape but solid: bronze letters in a frame, on
// dark violet blocks. Four Interceptors go by and away; TIE comes up out of the
// distance where they went, and the rest joins it in a red flash.

// Outlines as they stand on the original's screen, 1920 by 1440, down from the top left
const TIE = [
    [[620, 453], [975, 453], [880, 490], [800, 490], [778, 607], [650, 662], [695, 490], [563, 487]],
    [[918, 487], [1008, 450], [1018, 612], [912, 612]],
    [[1042, 487], [1105, 455], [1365, 455], [1290, 490], [1143, 490], [1146, 507], [1330, 507], [1262, 544], [1156, 544], [1160, 565], [1387, 565], [1310, 612], [1057, 612]],
];
const FIGHTER = [
    [[285, 700], [355, 670], [528, 670], [445, 706], [357, 706], [348, 720], [468, 720], [405, 757], [328, 757], [298, 815], [190, 873]],
    [[475, 703], [557, 667], [510, 822], [434, 822]],
    [[563, 703], [625, 670], [828, 670], [745, 706], [632, 706], [612, 770], [684, 770], [688, 756], [622, 756], [697, 718], [765, 718], [757, 780], [690, 822], [527, 822]],
    [[785, 703], [851, 667], [848, 728], [932, 728], [932, 670], [998, 670], [1003, 822], [930, 822], [931, 768], [847, 768], [843, 822], [770, 822]],
    [[1003, 706], [1065, 670], [1270, 670], [1205, 706], [1167, 706], [1184, 822], [1106, 822], [1096, 706]],
    [[1237, 703], [1295, 672], [1462, 672], [1405, 704], [1310, 704], [1313, 720], [1432, 720], [1385, 755], [1325, 755], [1330, 772], [1467, 772], [1400, 822], [1255, 822]],
    [[1440, 703], [1500, 672], [1640, 672], [1702, 800], [1650, 860], [1598, 755], [1535, 757], [1554, 822], [1482, 822]],
];
const IN_THE_R = [[1508, 704], [1583, 704], [1578, 720], [1512, 720]];
// the frame's corners, and how round they are
const OUTSIDE = [[372, 425], [1548, 425], [1872, 922], [78, 922]], INSIDE = [[395, 448], [1525, 448], [1812, 887], [138, 887]];

const SCALE = 1 / 100, CENTRE = [972, 660];
const place = ([x, y]) => new THREE.Vector2((x - CENTRE[0]) * SCALE, (CENTRE[1] - y) * SCALE);

// a closed outline through the corners given, each rounded off by `round`
function outline(corners, round = 0, into = new THREE.Shape()) {
    const points = corners.map(place), count = points.length;
    points.forEach((corner, i) => {
        if (!round) return i ? into.lineTo(corner.x, corner.y) : into.moveTo(corner.x, corner.y);
        const before = points[(i + count - 1) % count].clone().sub(corner).normalize().multiplyScalar(round).add(corner);
        const after = points[(i + 1) % count].clone().sub(corner).normalize().multiplyScalar(round).add(corner);
        if (i) into.lineTo(before.x, before.y); else into.moveTo(before.x, before.y);
        return into.quadraticCurveTo(corner.x, corner.y, after.x, after.y);
    });
    into.closePath();
    return into;
}

// metal brushed crosswise: fine streaks
function brushed() {
    const size = 256, random = seeded(17), data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        let light = 205 + random() * 40;
        for (let x = 0; x < size; x++) {
            light += (random() - 0.5) * 7 + (222 - light) * 0.03;
            data.set([light, light, light, 255], (y * size + x) * 4);
        }
    }
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(0.35, 0.9);
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 8;
    map.needsUpdate = true;
    return map;
}

export async function logo() {
    const set = space({ sun: [-0.6, 0.9, 0.9], tint: COLD, light: 0.55, shade: 0x6a5a90, shadeLight: 0.35, starSeed: 30, near: 0.2 });
    const { scene, camera, ship } = set;
    // four Interceptors, one after another, at the film's own fly-by sounds: [when, where past the camera, where to]
    const flight = await several(4, () => ship('TIE_INTERCEPTOR', 7));
    const passes = [[0.1, [3, -6.5], [7, -3]], [0.7, [-2, 7.5], [-3, 8]], [1.5, [-9, 5], [-14, 4]], [2.3, [-8, -4.5], [-12, -7]]];
    const ways = passes.map(([at, [x, y], [u, v]]) => quick([[at, [x, y, 12]], [at + 0.9, [x * 0.9, y * 0.75, -14]], [at + 2, [(x + u) / 2, (y + v) / 2, -60]],
        [at + 3.4, [u, v, -240]], [at + 4.8, [u, v, -900]]]));
    const turns = passes.map(([at, [x]]) => [[at + 0.3, 0], [at + 1.5, x > 0 ? 0.3 : -0.35], [at + 3, 0]]);

    const map = brushed();
    const bronze = () => new THREE.MeshStandardMaterial({ color: 0xb35c1e, map, roughness: 0.48, metalness: 0.4, emissive: 0x000000 });
    const block = new THREE.MeshStandardMaterial({ color: 0x1c0a38, roughness: 0.6, metalness: 0.2, emissive: 0x050110 });
    // bronze face with its edges cut, on a block going back behind it
    const solid = (shapes, metal) => {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(new THREE.ExtrudeBufferGeometry(shapes, { depth: 0.10, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.035, bevelOffset: -0.035, bevelSegments: 3, curveSegments: 20 }), metal));
        const back = new THREE.Mesh(new THREE.ExtrudeBufferGeometry(shapes, { depth: 1.15, bevelEnabled: false, curveSegments: 20 }), block);
        back.position.z = -1.2;
        group.add(back);
        return group;
    };
    const frame = outline(OUTSIDE, 0.95);
    frame.holes.push(outline(INSIDE, 0.75, new THREE.Path()));
    const letters = FIGHTER.map(corners => outline(corners));
    letters[letters.length - 1].holes.push(outline(IN_THE_R, 0, new THREE.Path()));
    const first = bronze(), rest = bronze();
    const tie = solid(TIE.map(corners => outline(corners)), first), fighter = solid([...letters, frame], rest);
    const title = new THREE.Group();
    title.add(tie, fighter);
    title.name = 'TITLE';
    scene.add(title);

    // its own lights: a warm one from the upper left, a glint that passes over it
    const warm = new THREE.PointLight(0xffd0a0, 1, 30, 1), glint = new THREE.PointLight(0xffe2b8, 0, 9, 1.6), under = new THREE.PointLight(0x7040ff, 0.35, 0);
    scene.add(warm, glint, under);
    const glow = (colour, wide, high) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: colour, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false }));
        sprite.scale.set(wide, high, 1);
        scene.add(sprite);
        return sprite;
    };
    const red = glow(0xff2818, 30, 14), white = glow(0xfff0e0, 40, 20);

    const FORMED = 9;            // when the whole title is there (the film's 17.1, but for what the tool's `keep` leaves out)
    const AWAY = -23;            // where it comes to rest
    return { scene, camera, draw(t) {
        camera.position.set(0, 0, 0);
        camera.rotation.set(0, 0, 0);
        flight.forEach((tie, i) => flyPath(tie, ways[i], t, { roll: turns[i] }));
        // (TIE at 4.4 s, the power gathering from 6, as its sound does, the rest at FORMED)
        const near = keyed([[FORMED, AWAY], [23, AWAY + 2.6]], t) + keyed([[4.4, -420], [4.8, -150], [5.3, -34], [5.9, -2], [6.4, 0]], t);
        title.position.set(0, 0.35, near);
        title.rotation.set(-0.17, keyed([[4.4, -0.5], [6.4, -0.06], [FORMED, 0.02], [23, -0.05]], t), 0);
        tie.visible = t > 4.4;
        fighter.visible = t > FORMED - 0.35;
        fighter.position.z = keyed([[FORMED - 0.35, 19], [FORMED, 0]], t);
        const charge = keyed([[6, 0], [7.4, 0.14], [8.4, 0.5], [FORMED, 1], [FORMED + 1.5, 0.18], [FORMED + 2.9, 0]], t) * (1 + Math.sin(t * 31) * 0.07);
        first.emissive.setRGB(charge * 0.9, charge * 0.07, charge * 0.03);
        rest.emissive.copy(first.emissive);
        red.position.set(0, keyed([[FORMED - 1.1, 1.3], [FORMED, 0.2]], t), near - 2);
        red.material.opacity = Math.min(1, charge * 0.75);
        red.visible = charge > 0.01;
        white.position.set(0, 0.3, near + 1);
        white.material.opacity = keyed([[FORMED - 0.15, 0], [FORMED, 0.95], [FORMED + 0.8, 0]], t);
        white.visible = t > FORMED - 0.15 && t < FORMED + 0.8;
        warm.position.set(-12, 7, near + 9);
        under.position.set(6, -12, near + 3);
        // every so often a gleam goes across
        const pass = [[FORMED + 1.5, FORMED + 3.9], [FORMED + 8, FORMED + 10.6]].find(([a, b]) => t > a && t < b), share = pass ? (t - pass[0]) / (pass[1] - pass[0]) : 0;
        glint.intensity = pass ? 1.5 * Math.sin(share * Math.PI) : 0;
        glint.position.set(-11 + share * 22, 2.2, near + 2.6);
        set.done(t);
    } };
}
