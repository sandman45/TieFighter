// Computer-flown ships: hyperspace, fighters, the shuttle and the convoy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE, bus, controlClock, makeShip, open, record, silentAudio } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import NpcControls from '../webGL/js/controls/NpcControls.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import TransportArrivalManager from '../webGL/js/controls/TransportArrivalManager.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import FlybySounds from '../webGL/js/sceneSubjects/FlybySounds.js';
import FighterFSM from '../webGL/js/ai/FighterFSM.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import ShuttleFSM from '../webGL/js/ai/ShuttleFSM.js';

const roster = [...campaign.missionOne.imperials, ...campaign.missionOne.rebels];
const fromRoster = designation => JSON.parse(JSON.stringify(roster.find(ship => ship.designation === designation)));

// a scene with hyperspace, run by hand
function space(t) {
    const scene = new THREE.Scene();
    const hyperspace = Hyperspace(scene, null);
    const clock = controlClock(t);
    let time = 0;
    // runs for some seconds; returns how far the ship was from a point in each frame
    const run = (seconds, update = () => {}, ship, from) => {
        const track = [];
        for (const end = time + seconds; time < end; time += 1 / 60) {
            clock.advance(1 / 60);
            update(time);
            hyperspace.update(time);
            scene.updateMatrixWorld(true);
            if (ship) track.push({ distance: ship.position.distanceTo(from), visible: ship.visible, jumping: !!ship.jumping, arrived: ship.arrived });
        }
        return track;
    };
    return { scene, hyperspace, run, clock };
}

function streakedIn(track) {
    const seen = track.find(frame => frame.visible), out = track.find(frame => frame.visible && !frame.jumping);
    assert.ok(seen.distance > 2000, `first seen ${seen.distance} away`);
    assert.ok(out && out.distance < 5, 'comes out at its place');
    assert.equal(out.arrived, true);   // and can be targeted from then on
    assert.equal(track.at(-1).visible, true);
}
function streakedAway(track) {
    assert.ok(Math.max(...track.map(frame => frame.distance)) > 2500);
    assert.equal(track.at(-1).visible, false);
}

test('ships move along their nose and stop where something is in the way', () => {
    const scene = new THREE.Scene();
    const ship = makeShip(scene);
    const move = manager => NpcControls(scene, ship, { speed: 2 }, 'moveForward', -1, manager);
    move(open);
    assert.equal(ship.position.z, -2);
    const bumps = record('COLLISION');
    move(CollisionManager([{ checkCollision: () => ({ collision: true, name: 'floor-border' }) }]));
    assert.equal(ship.position.z, -2);
    assert.deepEqual(bumps, [{ target: 'floor-border', source: 'X_WING' }]);
});

test('AI flight turns the nose onto the flight path and reaches its target', () => {
    const scene = new THREE.Scene();
    const ship = makeShip(scene), config = { speed: 1, rollSpeed: 0.009 };
    const target = new THREE.Vector3(300, 100, -1200);
    let nearest = Infinity;
    for (let frame = 0; frame < 2000 && nearest > 20; frame++) {
        NpcControls(scene, ship, config, 'flightUpdate', -1, open, null, null, target);
        scene.updateMatrixWorld(true);
        nearest = Math.min(nearest, ship.position.distanceTo(target));
        const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
        assert.ok(nose.angleTo(config.flight.velocity) < 0.01, `frame ${frame}`);
        assert.ok(config.flight.velocity.length() <= 1 + 1e-9);
    }
    assert.ok(nearest <= 20, `got within ${nearest}`);
});

function fighter(t, Fsm, designation) {
    const world = space(t);
    const { scene, hyperspace } = world;
    const config = fromRoster(designation);
    makeShip(scene, { name: 'ISD', designation: 'VICTORIOUS', faction: 'IMPERIAL', size: 60 });
    makeShip(scene, { name: 'TRANSPORT', designation: 'TRANSPORT_A', faction: 'NEUTRAL', size: 20, x: 900 });
    const start = new THREE.Vector3(-800, 0, -850);
    Object.assign(config, { position: start.clone() });
    const ship = makeShip(scene, { name: config.name, designation, x: start.x, y: start.y, z: start.z, arrived: !config.spawnTrigger });
    ship.visible = ship.arrived;
    const shots = [];
    const fsm = Fsm({
        scene, modelGroup: ship, modelConfiguration: config, hyperspace, warheads: null, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) }, wingsUp() {}, wingsDown() {},
    });
    const fly = seconds => world.run(seconds, () => fsm.update(), ship, start);
    return { ...world, ship, start, fsm, fly, shots };
}

test('a Y-wing streaks in, and retreats to hyperspace when its leader falls', t => {
    const departed = record('SHIP_DEPARTED');
    const { scene, fsm, fly } = fighter(t, FighterFSM, 'GOLD_TWO');
    streakedIn(fly(5));
    bus.post('SHIP_DESTROYED', { designation: 'GOLD_THREE' });
    assert.notEqual(fsm.state, 'withdraw');
    bus.post('SHIP_DESTROYED', { designation: 'GOLD_LEADER' });
    streakedAway(fly(4));
    assert.equal(fsm.state, 'departed');
    assert.deepEqual(departed.map(ship => ship.designation), ['GOLD_TWO']);
    assert.equal(scene.children.length, 3);   // streaks and flashes are cleaned up
});

test('a Y-wing closes on the Star Destroyer', t => {
    const { ship, start, fly } = fighter(t, FighterFSM, 'GOLD_LEADER');
    fly(40);
    assert.ok(ship.position.length() < start.length() - 200, `still ${ship.position.length()} away`);
});

test('an X-wing waits out of sight for the transport to be identified, and leaves once the shuttle is home', t => {
    const { fsm, fly, ship } = fighter(t, InterceptorFSM, 'RED_TWO');
    assert.equal(fly(1).some(frame => frame.visible), false);
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_B' });
    assert.equal(fsm.state, 'holding');
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    streakedIn(fly(5));
    assert.equal(ship.arrived, true);
    bus.post('SHUTTLE_DOCKED', { designation: 'TYDERIAN' });
    streakedAway(fly(4));
    assert.equal(fsm.state, 'departed');
});

function convoy(t) {
    const world = space(t);
    const places = ['A', 'B', 'C'].map((letter, i) => new THREE.Vector3(1000, 50, 100 * i));
    const transports = places.map(({ x, y, z }, i) =>
        makeShip(world.scene, { name: 'TRANSPORT', designation: `TRANSPORT_${'ABC'[i]}`, size: 20, x, y, z }));
    const { update } = TransportArrivalManager({ transports, escortTrigger: 'TYDERIAN', boardedTransport: 'TRANSPORT_A', hyperspace: world.hyperspace });
    const departed = record('SHIP_DEPARTED');
    return { ...world, transports, places, departed, fly: seconds => world.run(seconds, update, transports[1], places[1]) };
}

test('the convoy arrives after a minute and leaves 15 seconds after the shuttle does', t => {
    const { scene, clock, transports, places, departed, fly } = convoy(t);
    assert.equal(fly(1).some(frame => frame.visible), false);
    clock.advance(60);
    streakedIn(fly(5));
    transports.forEach((ship, i) => assert.ok(ship.position.distanceTo(places[i]) < 0.001));   // braked to a stop
    bus.post('SHUTTLE_LEFT_TRANSPORT', { designation: 'SOMEONE_ELSE' });
    fly(16);
    bus.post('SHUTTLE_LEFT_TRANSPORT', { designation: 'TYDERIAN' });
    assert.ok(fly(14.5).every(frame => frame.distance < 0.001));
    streakedAway(fly(5));
    assert.deepEqual(departed.map(ship => ship.designation), ['TRANSPORT_A', 'TRANSPORT_B', 'TRANSPORT_C']);
    assert.equal(scene.children.length, 3);
});

test('the convoy flees when the transport being boarded is destroyed, but not for another one', t => {
    const { clock, transports, departed, fly } = convoy(t);
    clock.advance(61);
    fly(5);
    transports[2].hull = 0;
    bus.post('SHIP_DESTROYED', { designation: 'TRANSPORT_C' });
    fly(5);
    assert.equal(departed.length, 0);
    transports[0].hull = 0;
    bus.post('SHIP_DESTROYED', { designation: 'TRANSPORT_A' });
    fly(8);
    assert.match(element('mission-toast').textContent, /CONVOY FLEEING/);
    assert.deepEqual(departed.map(ship => ship.designation), ['TRANSPORT_B']);   // the one still flying
});

// Flies the shuttle's whole run, losing the transport at one stage of it
// ("after boarding" is the way home), or never
function shuttleRun(t, loseAt) {
    const clock = controlClock(t);
    const scene = new THREE.Scene();
    const [isd, transport, shuttle] = ['VICTORIOUS', 'TRANSPORT_A', 'TYDERIAN'].map(designation => {
        const { name, position } = fromRoster(designation);
        const ship = Object.assign(new THREE.Group(), { name, designation, userId: designation, hull: 100 });
        ship.position.copy(position);
        scene.add(ship);
        return ship;
    });
    shuttle.rotation.y = 3.15;
    const docked = record('SHUTTLE_DOCKED'), left = record('SHUTTLE_LEFT_TRANSPORT');
    const fsm = ShuttleFSM({
        scene, modelGroup: shuttle, modelConfiguration: fromRoster('TYDERIAN'),
        collisionManager: open, audio: silentAudio, laser: {}, wingsUp() {}, wingsDown() {},
    });
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    let lost = false, boarded = false;
    for (let frame = 0; frame < 60 * 600 && docked.length === 0; frame++) {
        clock.advance(1 / 60);
        fsm.update();
        shuttle.updateMatrixWorld(true);
        if (fsm.state === 'docked') boarded = true;
        const stage = fsm.state + (boarded && fsm.state !== 'docked' ? ' after boarding' : '');
        if (!lost && stage === loseAt) {
            lost = true;
            bus.post('SHIP_DESTROYED', { designation: 'TRANSPORT_A', name: 'TRANSPORT' });
            scene.remove(transport);
        }
    }
    return { lost, docked: docked.length, left: left.length, cargo: shuttle.cargo, fromISD: shuttle.position.distanceTo(isd.position) };
}

for (const loseAt of [null, 'lower', 'turnToDepart', 'depart', 'return', 'slowDown', 'rise', 'docked',
    'lower after boarding', 'turnToDepart after boarding', 'depart after boarding', 'return after boarding']) {
    const boarded = loseAt === null || loseAt.endsWith('after boarding');
    test(`the shuttle gets home ${boarded ? 'with the prisoners' : 'empty'}${loseAt ? ` when its transport is lost at "${loseAt}"` : ''}`, t => {
        t.mock.method(console, 'log', () => {});
        const run = shuttleRun(t, loseAt);
        assert.equal(run.lost, loseAt !== null);
        assert.equal(run.docked, 1);
        assert.ok(run.fromISD < 200, `${run.fromISD} from the ISD`);
        // only a finished boarding brings prisoners back and sends the convoy on its way
        assert.equal(run.cargo === 'Captured Rebels', boarded);
        assert.equal(run.left, boarded ? 1 : 0);
    });
}

test('rebel fighters and shuttles are heard when they pass close by', () => {
    // plays out steps { at, z, ...changes to the ship }; the sounds so far after each
    function heard(name, steps) {
        const scene = new THREE.Scene();
        const player = makeShip(scene, { name: 'TIE_FIGHTER' }), ship = makeShip(scene, { name, z: -200 });
        let sounds = 0, moves = 0;
        const audio = { playFlyby: () => { sounds++; return { isPlaying: true }; }, moveSound: () => { moves++; } };
        const flybys = FlybySounds({ ships: [player, ship], player, audio });
        const counts = steps.map(({ at, z, ...changes }) => {
            Object.assign(ship, changes);
            ship.position.z = z;
            flybys.update(at);
            return sounds;
        });
        assert.equal(moves > 0, sounds > 0);   // the sound goes with the ship
        return counts;
    }
    const pass = [{ at: 0, z: -190 }, { at: 1, z: -50 }, { at: 2, z: -40 }, { at: 7, z: -30 }];
    // silent far off, heard on coming near, not again at once, then again later
    for (const name of ['Y_WING', 'X_WING', 'SHUTTLE']) assert.deepEqual(heard(name, pass), [0, 1, 1, 2], name);
    for (const name of ['ISD', 'TIE_FIGHTER']) assert.deepEqual(heard(name, pass), [0, 0, 0, 0], name);
    assert.deepEqual(heard('SHUTTLE', [0, 10, 20].map(at => ({ at, z: -30 }))), [1, 1, 1]);   // parked: silent
    assert.deepEqual(heard('X_WING', [{ at: 0, z: -50, jumping: true }, { at: 10, z: -40 }]), [0, 0]);
    assert.deepEqual(heard('X_WING', [{ at: 0, z: -50, hull: 0 }, { at: 10, z: -40 }]), [0, 0]);
});
