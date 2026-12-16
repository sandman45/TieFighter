import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// TIEs flying past behind the menus. A flight of one to three follows a curve
// that starts and ends out of the camera's view, banking into the turn; now and
// then one sweeps in from far off, or from behind, and passes close by.

const FLIGHTS_AT_ONCE = 3;
const FIRST_AFTER = 0.5;                // seconds
const PAUSE = { min: 0.8, max: 2.5 };   // seconds between launches
const SPEED = { min: 26, max: 44 };     // units a second; the TIE/ln does 36 in a mission
const APPROACH = 1.8;                   // times that for the long run past the camera
const FORMATION = [[0, 0, 0], [-5, -0.6, 5], [5, 0.8, 6]];   // right, up, back from the leader
const OUT_OF_VIEW = 25;                 // how far past the edge of the view a path starts and ends
const LOOK_AHEAD = 0.25;                // seconds; how sharply the path turns over this sets the bank
const BANK = 7;
const MAX_BANK = 1;

// ships: a list per craft, e.g. [[tie, tie, tie], [interceptor, ...]], each ship
// with its nose along -Z. random is for tests.
export default ({ camera, ships, random = Math.random }) => {
    const flights = [];
    let wait = FIRST_AFTER;
    let lastTime = null;
    ships.forEach(craft => craft.forEach(ship => { ship.visible = false; }));

    const between = (min, max) => min + random() * (max - min);
    const side = () => (random() < 0.5 ? -1 : 1);

    // half the width and height of the view this far ahead of the camera
    function viewAt(depth) {
        const height = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        return { width: height * camera.aspect, height };
    }

    // Paths, as the camera sees them: x right, y up, -z ahead.

    // from one side to the other
    function across() {
        const from = side();
        const point = (x, depth) => {
            const view = viewAt(depth);
            return new THREE.Vector3(x * (view.width + OUT_OF_VIEW), between(-0.75, 0.75) * view.height, -depth);
        };
        return [point(-from, between(14, 45)), point(0, between(12, 40)), point(from, between(14, 45))];
    }

    // from a far corner of the view to close by the camera, and on behind it
    function closePass() {
        const far = between(90, 150);
        const passing = side();
        const x = passing * between(13, 17), y = between(-4, 4);
        return [
            new THREE.Vector3(-passing * (viewAt(far).width + OUT_OF_VIEW), between(-0.4, 0.4) * viewAt(far).height, -far),
            // it has lined up well before it gets here, so the whole flight misses
            // the camera however wide the window is
            new THREE.Vector3(x, y, -far * 0.8),
            new THREE.Vector3(x, y, 25),
        ];
    }

    function nextPath() {
        const roll = random();
        if (roll < 0.65) return { points: across(), pace: 1 };
        // reversed: overtaking the camera
        return { points: roll < 0.83 ? closePass() : closePass().reverse(), pace: APPROACH };
    }

    function launch() {
        const ready = ships.map(craft => craft.filter(ship => !ship.visible)).filter(craft => craft.length > 0);
        if (ready.length === 0) return;
        const craft = ready[Math.floor(random() * ready.length)];
        camera.updateMatrixWorld();
        const { points, pace } = nextPath();
        const path = new THREE.QuadraticBezierCurve3(...points.map(point => point.applyMatrix4(camera.matrixWorld)));
        const flight = {
            path,
            length: path.getLength(),
            flown: 0,
            speed: between(SPEED.min, SPEED.max) * pace,
            ships: craft.slice(0, 1 + Math.floor(random() * FORMATION.length)),
        };
        flight.ships.forEach(ship => { ship.visible = true; });
        place(flight);
        flights.push(flight);
    }

    function place({ path, length, flown, speed, ships: flying }) {
        const at = flown / length;
        const heading = path.getTangentAt(at);
        const next = path.getTangentAt(Math.min(1, at + speed * LOOK_AHEAD / length));
        const turn = heading.z * next.x - heading.x * next.z;   // above zero: to the left
        const yaw = Math.atan2(-heading.x, -heading.z);
        const pitch = Math.asin(THREE.MathUtils.clamp(heading.y, -1, 1));
        const bank = THREE.MathUtils.clamp(turn * BANK, -MAX_BANK, MAX_BANK);
        const level = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        const leader = path.getPointAt(at);
        flying.forEach((ship, i) => {
            // the formation itself stays level, so banking does not swing the wingmen round
            ship.position.set(...FORMATION[i]).applyQuaternion(level).add(leader);
            ship.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, bank, 'YXZ'));
        });
    }

    function update(time) {
        // a tab left in the background picks up where it was
        const dt = lastTime === null ? 0 : Math.min(0.1, time - lastTime);
        lastTime = time;

        wait -= dt;
        if (wait <= 0 && flights.length < FLIGHTS_AT_ONCE) {
            launch();
            wait = between(PAUSE.min, PAUSE.max);
        }

        for (let i = flights.length - 1; i >= 0; i--) {
            const flight = flights[i];
            flight.flown += flight.speed * dt;
            if (flight.flown < flight.length) {
                place(flight);
            } else {
                flight.ships.forEach(ship => { ship.visible = false; });
                flights.splice(i, 1);
            }
        }
    }

    return { update };
};
