import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { craft, person, flickerEngines, addEngines } from '../../campaignMenu/backdropModels.js';
import { hangar } from '../../cutscene/hangars.js';
import { world } from '../../cutscene/spaceKit.js';
import { walk, wayThrough, goneBy, blinkAt } from '../../cutscene/peopleMoves.js';

// The concourse behind the main menu, after the original's: a round well of a room
// (tools/imperial-hangars.py's `concourse`), whose doors are the menu's items. A door
// opens when its item is pointed at, or as someone comes to it. In metres; `a` is
// degrees from straight ahead (-Z), clockwise, `r` from the middle of the room, as in
// the tool, which has the same doors and walkways.

const WALL = 20, LOW = 0, MIDDLE = 5.6, TOP = 10.6;
// the menu item each door is for, in the tool's order
export const DOORS = [
    { item: 'pilot', a: -60, y: LOW }, { item: 'settings', a: -35, y: LOW },
    { item: 'campaign', a: -15, y: MIDDLE }, { item: 'shipselect', a: 35, y: MIDDLE }, { item: 'models', a: 55, y: MIDDLE },
];
const WIDE = 2.9, HIGH = 4.1, SLIDE = 1.72;        // a door and its frame: half its width, its height; how far a leaf goes
const HOME = [-3, 9, 17], LOOK = [-0.5, 5.5, -3];   // where the player stands, and looks
const LEAN = 0.42;                                 // how far toward a door the view goes when the player is through it
const ease = (from, to, t) => THREE.MathUtils.smoothstep(t, from, to);

export const at = (a, r, y = 0) => new THREE.Vector3(Math.sin(a * Math.PI / 180) * r, y, -Math.cos(a * Math.PI / 180) * r);

// as wide a view as takes in every door, whatever the window's shape
export const fovFor = aspect => Math.max(58, 2 * Math.atan(Math.tan(40.5 * Math.PI / 180) / aspect) * 180 / Math.PI);
// (there is no room for the doors' names in a narrow window: the menu is then a list)
export const doorsFit = (width, height) => width >= 900 && width / height >= 1.25;

// where a door is on the screen, in shares of it: { left, top, width, height }
export function doorBox({ a, y }, camera) {
    const middle = at(a, WALL - 0.5, y), side = at(a + 90, WIDE);
    const corners = [-1, 1].flatMap(s => [0, HIGH].map(h => middle.clone().addScaledVector(side, s).setY(y + h).project(camera)));
    const [xs, ys] = [corners.map(c => (c.x + 1) / 2), corners.map(c => (1 - c.y) / 2)];
    const left = Math.min(...xs), top = Math.min(...ys);
    return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

// The ways people go, door to door, as [a, r] places: round the walkways, over the bridges
const round = (from, to, r, step = 9) => {
    const count = Math.ceil(Math.abs(to - from) / step);
    return Array.from({ length: count + 1 }, (_, i) => [from + (to - from) * i / count, r]);
};
export const WAYS = {
    // out of the second door, over the floor about the column, and in at the first
    low: { y: LOW, doors: [1, 0], points: [[-35, 24], [-35, 20.5], ...round(-37.5, -46, 18.2), [-47.5, 15.5], [-47.5, 9], ...round(-52, -113, 6.2, 20), [-118, 9], [-118, 15.5], ...round(-116, -63, 18.2), [-60, 20.5], [-60, 24]] },
    // out of the third, round the collar, and in at the last
    middle: { y: MIDDLE, doors: [2, 4], points: [[-15, 24], [-15, 20.5], ...round(-11, 42, 18.4), [45, 15.5], [45, 6.2], ...round(55, 108, 3.95, 18), [118, 6.2], [118, 15.5], ...round(114, 58, 18.4), [55, 20.5], [55, 24]] },
    // up and down the gallery
    top: { y: TOP, doors: [], points: round(-8, 88, 18.7) },
};

const PEOPLE = [
    { who: ['officer-a'], way: 'low', pause: 9, start: -14 },
    { who: ['cadet-a', 'cadet-c'], way: 'middle', pause: 12, start: -6 },
    { who: ['pilot-a'], way: 'top', pause: 7, start: -20, back: true },
];
// two talking by the column, and one at the window
const STANDING = [
    { who: 'officer-b', a: -158, r: 5.6, y: LOW, turn: 1.25 },
    { who: 'pilot-a', a: -171, r: 5.55, y: LOW, turn: -1.5 },
    { who: 'cadet-b', a: -44, r: 18.9, y: TOP, turn: Math.PI + 44 * Math.PI / 180 },
];
const PACE = 1.15;

// a place outside as it is seen from home
const sky = (a, far, rise) => at(a, far).add(new THREE.Vector3(HOME[0], HOME[1] + far * Math.tan(rise * Math.PI / 180), HOME[2]));
export const planet = () => world({ radius: 2600, at: sky(-36, 5400, -17).toArray(), sun: [0.75, 0.45, -0.62], sea: 0x03101f, land: 0x10160c, cloud: 0x56646f, air: 0x1c5496, cover: 0.42, seed: 7 });

// fetches it all, and gives { scene, update(time, { pointed, through }) }; null without a room
export async function createConcourse(scene, camera) {
    const room = new THREE.Group(), set = { scene: room };
    const model = await hangar(set, 'CONCOURSE'), leaves = DOORS.map((_, i) => ['l', 'r'].map(side => model.getObjectByName(`door_${i}_${side}`)));
    if (leaves.flat().some(leaf => !leaf)) return null;
    const open = DOORS.map(() => 0);

    // outside, past the gallery's window, which goes all the way round: a world, a Star
    // Destroyer on station, warships on patrol about us both, and small craft going by
    const heading = (ship, a) => { ship.rotation.y = -a * Math.PI / 180; };        // (level, its nose the way `a` is)
    room.add(planet());
    // (the engines' halos are usually drawn over everything: here the room and the hulls hide them)
    const powered = [];
    const light = (ship, name) => {
        addEngines(ship, name, { color: 0x40a8ff }).forEach(glow => { glow.material.depthTest = true; });
        powered.push(ship);
    };
    const big = async (name, long) => {
        const ship = await craft(name, long);
        light(ship, name);
        room.add(ship);
        return ship;
    };
    const destroyer = await big('ISD', 1600);
    destroyer.position.copy(sky(29, 4300, 8.8));
    heading(destroyer, 29 - 90 - 36);
    // (nearer than she is, so that nobody meets)
    const patrol = await Promise.all([['VSD', 620, -30], ['ESCORT_CARRIER', 420, 95], ['VSD', 620, 215]].map(async ([name, long, first]) => ({ ship: await big(name, long), first })));
    const FLIGHTS = [       // who, how many, which way, how far off, how high, metres a second, every so many seconds
        { name: 'TIE_FIGHTER', count: 3, way: 1, far: 105, up: 19, pace: 46, every: 23, late: 3 },
        { name: 'TIE_INTERCEPTOR', count: 2, way: -1, far: 75, up: 13, pace: 56, every: 29, late: 12 },
        { name: 'TIE_BOMBER', count: 2, way: -1, far: 145, up: 27, pace: 34, every: 41, late: 20 },
        { name: 'SHUTTLE', count: 1, way: 1, far: 190, up: 33, pace: 26, every: 53, late: 9, long: 20 },
    ];
    const flights = await Promise.all(FLIGHTS.map(async flight => {
        const ships = await Promise.all(Array.from({ length: flight.count }, () => craft(flight.name, flight.long || 7.4, { open: true })));      // (the shuttle's wings down, as it flies)
        ships.forEach(ship => {
            if (flight.name === 'SHUTTLE') light(ship, flight.name);
            room.add(ship);
        });
        return { ...flight, ships };
    }));
    const SPAN = 420;       // (from out of sight on one side to out of sight on the other)
    const fly = time => {
        flights.forEach(({ ships, way, far, up, pace, every, late }) => {
            const round = Math.max(every, SPAN * 2 / pace), run = ((time + round - late + SPAN / pace) % round) * pace - SPAN;
            ships.forEach((ship, k) => {
                const on = (run - k * 13) * way;
                ship.position.set(HOME[0] + on, HOME[1] + up + (k % 2 ? 4 : -1) * k + on * 0.01, HOME[2] - far - k * 9);
                ship.rotation.set(0, -way * Math.PI / 2, way * 0.12, 'YXZ');
                ship.visible = run < SPAN;
            });
        });
        patrol.forEach(({ ship, first }, i) => {
            const a = first + time * 0.55;
            ship.position.copy(sky(a, 2700, 8.6 + i * 0.9));
            heading(ship, a + 90);
        });
    };

    // who is about
    const walkers = (await Promise.all(PEOPLE.map(async ({ who, way: name, pause, start, back }) => {
        const { y, points, doors } = WAYS[name];
        return Promise.all(who.map(async (kind, k) => {
            const one = await person(kind), side = (k - (who.length - 1) / 2) * 0.7;
            const places = points.map(([a, r]) => { const p = at(a, r); return [p.x, p.z]; });
            // (two abreast: each a little to their side of the way)
            const beside = places.map(([x, z], i) => {
                const [x0, z0] = places[Math.max(0, i - 1)], [x1, z1] = places[Math.min(places.length - 1, i + 1)], long = Math.hypot(x1 - x0, z1 - z0);
                return [x + (z1 - z0) / long * side, z - (x1 - x0) / long * side];
            });
            room.add(one);
            const there = wayThrough(beside);
            return { one, y, doors, pause, start: start + k * 0.35, ways: back ? [there, wayThrough([...beside].reverse())] : [there], seed: k * 5 + start };
        }));
    }))).flat();
    const standing = await Promise.all(STANDING.map(async ({ who, a, r, y, turn }, i) => {
        const one = await person(who);
        one.position.copy(at(a, r, y));
        one.rotation.y = turn;
        room.add(one);
        return { one, seed: i * 7 + 2 };
    }));
    const live = (one, time, seed) => {
        one.look(Math.sin(time * 0.4 + seed) * 0.12, Math.sin(time * 0.7 + seed * 2) * 0.03);
        one.blink(blinkAt(time, seed));
    };
    // moves them, and says which doors they want open
    const people = time => {
        const wanted = new Set();
        walkers.forEach(({ one, y, doors, pause, start, ways, seed }) => {
            const spans = ways.map(({ length }) => length / PACE + 0.5 + pause), round = spans.reduce((a, b) => a + b);
            let since = (((time - start) % round) + round) % round, i = 0;
            while (since >= spans[i]) since -= spans[i++];
            const way = ways[i], gone = goneBy(since, way.length, PACE), left = way.length - gone;
            // (between one way and the next, those behind a door are out of sight)
            one.visible = !doors.length || (gone > 0.01 && left > 0.01);
            if (!one.visible) return;
            one.act('salute', 0);
            walk(one, way, gone, { ground: () => y, faced: ways.length > 1 ? ways[1 - i].at(way.length)[2] : null });
            live(one, time, seed);
            if (doors.length && gone < 7.5) wanted.add(doors[0]);
            if (doors.length && left < 7.5) wanted.add(doors[1]);
        });
        standing.forEach(({ one, seed }) => live(one, time, seed));
        return wanted;
    };

    // the view: from home, swaying a little; toward a door once the player is through it
    const from = new THREE.Vector3(...HOME), to = new THREE.Vector3(...LOOK), lean = { share: 0, door: DOORS[2] }, eye = new THREE.Vector3(), aim = new THREE.Vector3();
    const look = (time, seconds, through) => {
        const door = DOORS.find(({ item }) => item === through);
        if (door) lean.door = door;
        lean.share += ((door ? 1 : 0) - lean.share) * (1 - Math.exp(-seconds * 2.2));
        const share = lean.share * LEAN, { a, y } = lean.door;
        eye.copy(from).lerp(at(a, 13.5, y + 2.4), share);
        aim.copy(to).lerp(at(a, WALL, y + 1.8), Math.min(1, share * 1.6));
        eye.x += Math.sin(time * 0.11) * 0.35;
        eye.y += Math.sin(time * 0.083) * 0.14;
        camera.position.copy(eye);
        camera.lookAt(aim);
    };

    scene.add(room);
    let last = null;
    return { room, update(time, { pointed = null, through = null } = {}) {
        const seconds = last === null ? 0 : Math.min(0.1, Math.max(0, time - last));
        last = time;
        fly(time);
        const wanted = people(time);
        DOORS.forEach(({ item, a }, i) => {
            const want = item === pointed || item === through || wanted.has(i) ? 1 : 0;
            open[i] = Math.min(1, Math.max(0, open[i] + (want ? 1 : -1) * seconds * 1.9));
            const way = at(a + 90, SLIDE * ease(0, 1, open[i]));
            leaves[i][0].position.copy(way).negate();
            leaves[i][1].position.copy(way);
        });
        look(time, seconds, through);
        powered.forEach((ship, i) => flickerEngines(ship, time, i, camera));
    } };
}
