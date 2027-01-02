import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { person } from '../../campaignMenu/backdropModels.js';
import { hangar } from '../../cutscene/hangars.js';
import { blinkAt } from '../../cutscene/peopleMoves.js';

// Where pilots register, behind the pilot screen, after the original's: a round hall
// seen from low down, before a tall desk with its keeper looking over it, and a door
// with two guards (tools/imperial-hangars.py's `registry`). The pilot screen's own
// lists lie over the desk's two screens (layDesk). CONTINUE opens the door, and the
// view goes through it. In metres, the eye over the origin, looking along -Z.

const EYE = 1.25, DESK = 2.02;                   // how high the eye is; how far off the glass is
const WIDE = 3.31, TALL = 1.86, LEVEL = 0.68;    // what is seen at the desk, at least; how far down the picture the eye's own height is
// what is on the desk's front, as in the tool: [left, right, foot, head]
export const DESKTOP = {
    left: [-1.30, -0.50, 0.916, 1.866], right: [-0.39, 0.41, 0.916, 1.866],
    'left-keys': [-1.30, -0.50, 0.79, 0.895], 'right-keys': [-0.39, 0.41, 0.79, 0.895],
};
const GATE = 45 * Math.PI / 180, MIDDLE = -5.5, WALL = 8.5, SLIDE = 1.72;
const OUT = new THREE.Vector3(Math.sin(GATE), 0, -Math.cos(GATE)), SIDE = new THREE.Vector3(OUT.x, 0, OUT.x);       // through the door; along its wall
const FOOT = OUT.clone().multiplyScalar(WALL).add(new THREE.Vector3(0, 0, MIDDLE));
// the way out: round the desk, and through
const PATH = new THREE.CatmullRomCurve3([[0, EYE, 0], [1.25, 1.4, -1.5], [3.3, 1.65, -6.4], [6.0, 1.7, -11.5], [7.6, 1.7, -13.1]].map(p => new THREE.Vector3(...p)));
export const LEAVING = 2.3;                      // seconds, from CONTINUE to the next room
const ease = (from, to, t) => THREE.MathUtils.smoothstep(t, from, to);

// (the screens would be too small to read in a narrow window: the pilot screen is then as it was)
export const deskFits = (width, height) => width >= 960 && height >= 540 && width / height >= 1.3;

// the view at the desk: level, so that its screens are true rectangles, the picture
// moved up instead; `share` of the way to an ordinary one
export function deskView(camera, width, height, share = 0) {
    const tall = Math.max(TALL, WIDE * height / width);
    camera.fov = THREE.MathUtils.lerp(2 * Math.atan(tall / 2 / DESK) * 180 / Math.PI, 62, share);
    camera.setViewOffset(width, height, 0, -(LEVEL - 0.5) * (1 - share) * height, width, height);
}

// where a part of the desk is on the screen, in shares of it
export function deskBox([x0, x1, y0, y1], camera) {
    // (the post stands a little before the glass, and hides the edge of it that is left of the eye)
    const a = new THREE.Vector3(x0, y1, -DESK).project(camera), b = new THREE.Vector3(x1, y0, -DESK).project(camera);
    if (x1 < 0) b.x = new THREE.Vector3(x1, y0, -DESK + 0.1).project(camera).x;
    return { left: (a.x + 1) / 2, top: (1 - a.y) / 2, width: (b.x - a.x) / 2, height: (a.y - b.y) / 2 };
}
// and the door
export function gateBox(camera) {
    const corners = [-1.9, 1.9].flatMap(u => [0, 3.4].map(h => FOOT.clone().addScaledVector(SIDE, u).setY(h).project(camera)));
    const xs = corners.map(c => (c.x + 1) / 2), ys = corners.map(c => (1 - c.y) / 2), left = Math.min(...xs), top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

// the pilot screen's parts over the desk's (pilot.css); `camera` null: as it was
export function layDesk(element, camera) {
    element.classList.toggle('desk', !!camera);
    if (!camera) return;
    const boxes = { ...Object.fromEntries(Object.entries(DESKTOP).map(([name, part]) => [name, deskBox(part, camera)])), gate: gateBox(camera) };
    Object.entries(boxes).forEach(([name, box]) => Object.entries(box).forEach(([side, share]) => element.style.setProperty(`--${name}-${side}`, `${(share * 100).toFixed(3)}%`)));
    // (the lists' letters go by the screens' size)
    element.style.setProperty('--letter', `${Math.min(boxes.left.width * element.clientWidth / 21, boxes.left.height * element.clientHeight / 24).toFixed(2)}px`);
}

// fetches it all, and gives { room, update(time, { leaving, pointed }) }; null without a room.
// `leaving`: seconds since CONTINUE, or null; `mouth`: how far open the keeper's is, or null
export async function createRegistry(scene, camera) {
    const room = new THREE.Group();
    const model = await hangar({ scene: room }, 'REGISTRY'), leaves = ['l', 'r'].map(side => model.getObjectByName(`door_0_${side}`));
    if (leaves.some(leaf => !leaf)) return null;

    // the glass is lit whether or not anything is written on it
    [DESKTOP.left, DESKTOP.right].forEach(([x0, x1, y0, y1]) => {
        const glass = new THREE.Mesh(new THREE.PlaneBufferGeometry(x1 - x0, y1 - y0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.0012, 0.0085, 0.0038) }));
        glass.position.set((x0 + x1) / 2, (y0 + y1) / 2, -DESK + 0.004);
        room.add(glass);
    });

    const [keeper, ...guards] = await Promise.all(['officer-c', 'trooper', 'trooper'].map(person));
    keeper.position.set(-0.46, 1.0, -3.04);
    keeper.rotation.x = 0.2;       // (leaning over: nodding as far as this puts the collar through the chin)
    guards.forEach((guard, i) => {
        guard.position.copy(FOOT).addScaledVector(SIDE, i ? 2.25 : -2.3).addScaledVector(OUT, -0.75);
        guard.rotation.y = Math.atan2(-OUT.x, -OUT.z) + (i ? -0.16 : 0.16);
    });
    [keeper, ...guards].forEach(one => room.add(one));

    const aim = new THREE.Vector3(), ahead = new THREE.Vector3();
    let open = 0, last = null, heed = 0;
    scene.add(room);
    return { room, update(time, { leaving = null, pointed = false, mouth = null, width, height } = {}) {
        const seconds = last === null ? 0 : Math.min(0.1, Math.max(0, time - last));
        last = time;
        const gone = leaving === null ? 0 : Math.min(1, leaving / LEAVING);

        // the keeper looks down at the pilot, and now and then at the desk (not while
        // speaking: `mouth`, how far it is open, else null); nods them through
        heed = Math.min(1, Math.max(0, heed + (mouth === null ? -1 : 3) * seconds));
        const read = ease(0, 1, Math.sin(time * 0.37) * 4 - 2.6) * (leaving === null ? 1 : 0) * (1 - heed), nod = leaving === null ? 0 : Math.sin(Math.min(1, leaving / 0.7) * Math.PI) * 0.1;
        keeper.act('salute', 0);
        keeper.look(0.10 + Math.sin(time * 0.31) * 0.05 - read * 0.22 - gone * 0.5, 0.12 + read * 0.08 + nod + Math.sin(time * 0.9) * 0.008);
        keeper.speak(0.55 * (mouth || 0));      // (seen from below: less of it)
        keeper.blink(blinkAt(time, 3));
        // the guards' rifles come up as the pilot goes between them
        guards.forEach((guard, i) => {
            guard.act('salute', leaving === null ? 0 : ease(0.1, 0.8, leaving));
            guard.look(Math.sin(time * 0.23 + i * 2.4) * 0.16 * (1 - gone), 0.02);
        });

        const want = leaving !== null || pointed ? 1 : 0;
        open = Math.min(1, Math.max(0, open + (want ? 1 : -1) * seconds * 1.5));
        leaves.forEach((leaf, i) => leaf.position.copy(SIDE).multiplyScalar((i ? 1 : -1) * SLIDE * ease(0, 1, open)));

        const on = leaving === null ? 0 : ease(0.1, LEAVING + 0.5, leaving);
        PATH.getPoint(on, camera.position);
        ahead.copy(camera.position).setZ(camera.position.z - 6);
        aim.copy(FOOT).addScaledVector(OUT, 5).setY(1.65);
        camera.lookAt(ahead.lerp(aim, ease(0, 0.45, on)));
        deskView(camera, width, height, ease(0, 0.4, on));
    } };
}
