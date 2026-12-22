// Computer-flown ships: hyperspace, fighters, the shuttle and the convoy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE, bus, controlClock, handIntervals, makeShip, open, record, silentAudio } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import NpcControls from '../webGL/js/controls/NpcControls.js';
import CollisionManager from '../webGL/js/controls/CollisionManager.js';
import TransportArrivalManager from '../webGL/js/controls/TransportArrivalManager.js';
import Hyperspace from '../webGL/js/sceneSubjects/Hyperspace.js';
import FlybySounds from '../webGL/js/sceneSubjects/FlybySounds.js';
import { TIE_CRAFT } from '../webGL/js/utils/Audio.js';
import FighterFSM from '../webGL/js/ai/FighterFSM.js';
import InterceptorFSM from '../webGL/js/ai/InterceptorFSM.js';
import ShuttleFSM from '../webGL/js/ai/ShuttleFSM.js';
import WingmanFSM, { slotOffset } from '../webGL/js/ai/WingmanFSM.js';
import { findPlayer, shipContact } from '../webGL/js/ai/shipContact.js';
import { flightOf } from '../webGL/js/controls/pilot.js';
import { stepSeconds } from '../webGL/js/data/handling.js';
import { createTracker, boltLead, onTarget } from '../webGL/js/ai/gunnery.js';
import { boxOf } from '../webGL/js/utils/shipBox.js';
import { homeShip, stationBy } from '../webGL/js/ai/home.js';
import { warheadLoadout } from '../webGL/js/data/warheadStats.js';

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

test('AI ships fly at the throttle asked for and reach their target', () => {
    const scene = new THREE.Scene();
    const ship = makeShip(scene), config = { speed: 1, rollSpeed: 0.009, throttle: 0.5 };
    const target = new THREE.Vector3(300, 100, -1200);
    let nearest = Infinity;
    for (let t = 0; t < 60 && nearest > 20; t += stepSeconds()) {
        NpcControls(scene, ship, config, 'fly', -1, open, null, null, target);
        nearest = Math.min(nearest, ship.position.distanceTo(target));
    }
    assert.ok(nearest <= 20, `got within ${nearest}`);
    assert.ok(Math.abs(flightOf(ship).speed - 0.5) < 0.01, `at ${flightOf(ship).speed}`);
});

test('the AI finds the player by name, not by side', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { designation: 'ALPHA_ONE', faction: 'IMPERIAL', playerName: 'PLAYER1' });
    makeShip(scene, { name: 'ISD', designation: 'VICTORIOUS', faction: 'IMPERIAL' });
    makeShip(scene, { name: 'SHUTTLE', designation: 'TYDERIAN', faction: 'IMPERIAL' });
    assert.equal(findPlayer(scene), player);
});

test('fighters touch a big ship where its hull is, not anywhere in its box', () => {
    const scene = new THREE.Scene();
    // a slab tilted 45 degrees: its box is mostly empty, as a Star Destroyer's is
    const big = makeShip(scene, { name: 'ISD', designation: 'VICTORIOUS', size: 1 });
    big.children[0].geometry = new THREE.BoxBufferGeometry(400, 10, 400);
    big.children[0].rotation.x = Math.PI / 4;
    const fighter = makeShip(scene, { designation: 'GOLD_LEADER', size: 8, y: 100, z: -40 });
    scene.updateMatrixWorld(true);
    assert.equal(shipContact(scene, fighter), null, 'deep in the box, far from the hull');

    // just above the slab, on its upper face
    const face = new THREE.Vector3(0, 1, 1).normalize();
    fighter.position.copy(face.clone().multiplyScalar(6.5)).add(new THREE.Vector3(30, 0, 0));
    scene.updateMatrixWorld(true);
    const away = shipContact(scene, fighter);
    assert.ok(away && away.angleTo(face) < 0.8, `pushed ${away && away.toArray()}`);
    // the shuttle flies into its Star Destroyer's hangar: it passes through
    assert.equal(shipContact(scene, fighter, [big]), null);

    // small ships still go by their boxes
    const other = makeShip(scene, { designation: 'GOLD_TWO', size: 8, x: 33, y: 4.6, z: 4.6 });
    big.visible = false;
    const fromOther = shipContact(scene, fighter);
    assert.ok(fromOther && fromOther.x < -0.5, `pushed ${fromOther && fromOther.toArray()}`);
    assert.equal(shipContact(scene, other).x > 0.5, true);
});

function fighter(t, Fsm, designation, overrides = {}) {
    const world = space(t);
    const { scene, hyperspace } = world;
    const config = fromRoster(designation);
    makeShip(scene, { name: 'ISD', designation: 'VICTORIOUS', faction: 'IMPERIAL', size: 60 });
    makeShip(scene, { name: 'TRANSPORT', designation: 'TRANSPORT_A', faction: 'NEUTRAL', size: 20, x: 900 });
    const shuttle = makeShip(scene, { name: 'SHUTTLE', designation: 'TYDERIAN', faction: 'IMPERIAL', size: 6, y: 50 });
    const start = new THREE.Vector3(-800, 0, -850);
    Object.assign(config, overrides, { position: start.clone() });
    const ship = makeShip(scene, { name: config.name, designation, x: start.x, y: start.y, z: start.z, arrived: !config.spawnTrigger });
    ship.visible = ship.arrived;
    const shots = [];
    const fsm = Fsm({
        scene, modelGroup: ship, modelConfiguration: config, hyperspace, warheads: null, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) }, wingsUp() {}, wingsDown() {},
    });
    const fly = seconds => world.run(seconds, () => fsm.update(), ship, start);
    return { ...world, ship, start, fsm, fly, shots, shuttle };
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
    assert.equal(scene.children.length, 4);   // streaks and flashes are cleaned up
});

test('Y-wings jump out once the Star Destroyer they attack is destroyed', t => {
    const departed = record('SHIP_DEPARTED');
    const { scene, ship, fsm, fly } = fighter(t, FighterFSM, 'GOLD_THREE');
    fly(20);
    assert.ok(['attack', 'evade', 'returnToAttack', 'form'].includes(fsm.state), fsm.state);
    const isd = scene.children.find(child => child.name === 'ISD');
    isd.hull = 0;
    scene.remove(isd);
    const before = ship.position.clone();
    fly(0.5);   // each waits 0.8 s or more before jumping
    assert.equal(fsm.state, 'withdraw');
    assert.ok(ship.position.distanceTo(before) > 5, 'keeps flying, not sat still');
    fly(8);
    assert.equal(fsm.state, 'departed');
    assert.deepEqual(departed.map(post => post.designation), ['GOLD_THREE']);
});


test('a TIE has no hyperdrive: with its targets gone it holds by its start, never jumps out', t => {
    const departed = record('SHIP_DEPARTED');
    const { scene, ship, start, fsm, fly } = fighter(t, FighterFSM, 'GOLD_THREE', { name: 'TIE_BOMBER', faction: 'IMPERIAL' });
    fly(20);
    const isd = scene.children.find(child => child.name === 'ISD');
    isd.hull = 0;
    scene.remove(isd);
    fly(40);
    assert.notEqual(fsm.state, 'withdraw');
    assert.notEqual(fsm.state, 'departed');
    assert.deepEqual(departed, []);
    assert.ok(ship.position.distanceTo(start) < 200, `${Math.round(ship.position.distanceTo(start))} from its start`);
});

test('with nothing left to attack, the player\'s side goes to the dock ship, then the fallback, then a Star Destroyer of its side', t => {
    const scene = new THREE.Scene();
    makeShip(scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'me' });
    const bomber = makeShip(scene, { name: 'TIE_BOMBER', designation: 'BETA_1', faction: 'IMPERIAL', x: 500 });
    const rebel = makeShip(scene, { name: 'Y_WING', designation: 'RED_1', faction: 'REBELLION', x: 500 });
    assert.equal(homeShip(scene, bomber), null);   // nowhere to go: its own station
    const isd = makeShip(scene, { name: 'ISD', designation: 'FAR', faction: 'IMPERIAL', size: 60, z: -2000 });
    makeShip(scene, { name: 'ISD', designation: 'REBEL_ISD', faction: 'REBELLION', size: 60, x: 600 });
    assert.equal(homeShip(scene, bomber), isd);
    const hammer = makeShip(scene, { name: 'ISD', designation: 'HAMMER', faction: 'IMPERIAL', size: 60, x: -900, arrived: false, dockRank: 1 });
    const fogger = makeShip(scene, { name: 'FRIGATE', designation: 'FOGGER', faction: 'IMPERIAL', size: 30, x: -800, dockRank: 0 });
    assert.equal(homeShip(scene, bomber), fogger);
    assert.equal(homeShip(scene, rebel), null);    // not the player's side
    fogger.hull = 0;
    assert.equal(homeShip(scene, bomber), isd);    // the Hammer isn't here yet
    hammer.arrived = true;
    assert.equal(homeShip(scene, bomber), hammer);
    // beside it, off the hull, on the bomber's side
    const station = stationBy(hammer, bomber);
    assert.ok(station.x > hammer.position.x + 30, `${station.x}`);
    assert.ok(boxOf(hammer).distanceToPoint(station) > 30);

    // more than one holding there: each its own place in a ring, none piled up,
    // even coming from the same side
    const flight = ['BETA_2', 'THETA_1', 'THETA_2', 'GAMMA_1'].map((designation, i) =>
        makeShip(scene, { name: 'TIE_BOMBER', designation, faction: 'IMPERIAL', x: 500 + i, z: i }));
    const places = [bomber, ...flight].map(ship => stationBy(hammer, ship, scene));
    places.forEach((place, i) => {
        assert.ok(boxOf(hammer).distanceToPoint(place) > 30, 'off the hull');
        places.slice(i + 1).forEach(other => assert.ok(place.distanceTo(other) > 50, `${Math.round(place.distanceTo(other))} apart`));
    });
    assert.ok(stationBy(hammer, bomber, scene).equals(stationBy(hammer, bomber, scene)), 'a place that stays put');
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

test('X-wings run down the shuttle on its way home and fire on it', t => {
    t.mock.method(console, 'log', () => {});
    const world = fighter(t, InterceptorFSM, 'RED_TWO');
    const { fsm, ship, shots } = world;
    const { shuttle } = world;
    shuttle.position.set(-200, 0, -500);
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    world.run(5, () => fsm.update());
    fsm.transition('attack');   // (its approach leg, to the transport, is not the point here)
    // the shuttle heads for home at its speed in the mission, 0.2 a step
    let nearest = Infinity, passes = 0, wasClose = false;
    world.run(120, () => {
        shuttle.position.x -= 0.2;
        fsm.update();
        const range = ship.position.distanceTo(shuttle.position);
        nearest = Math.min(nearest, range);
        if (range < 60 && !wasClose) passes++;
        wasClose = range < 60;
    });
    assert.ok(nearest < 40, `came within ${nearest}`);
    assert.ok(passes >= 2, `${passes} passes`);
    assert.ok(shots.length > 0, 'fired');
});

test('X-wings escape once the shuttle is destroyed', t => {
    t.mock.method(console, 'log', () => {});
    const { fsm, fly, scene, shuttle } = fighter(t, InterceptorFSM, 'RED_TWO');
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    fly(5);
    assert.equal(fsm.state, 'approach');
    shuttle.hull = 0;
    scene.remove(shuttle);
    fly(0.1);
    assert.ok(['withdraw', 'jumping'].includes(fsm.state), fsm.state);   // (its jump point is close by)
    streakedAway(fly(30));
    assert.equal(fsm.state, 'departed');
});

test('X-wings hold their fire while another ship is in the way', t => {
    t.mock.method(console, 'log', () => {});
    const { fsm, ship, shots, scene, shuttle, run } = fighter(t, InterceptorFSM, 'RED_TWO');
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    run(5, () => fsm.update());
    fsm.transition('attack');
    const transport = scene.children.find(child => child.designation === 'TRANSPORT_A');
    // the shuttle ahead, the transport between: then the transport moved aside
    const volley = besideBy => {
        shots.length = 0;
        shuttle.position.set(500, 300, 0);
        transport.position.set(500 + besideBy, 300, 50);
        ship.position.set(500, 300, 100);   // (within the original's fire range)
        ship.quaternion.identity();
        scene.updateMatrixWorld(true);
        run(1, () => fsm.update());
        return shots.length;
    };
    assert.equal(volley(0), 0);
    assert.ok(volley(200) > 0);
});

test('Y-wings break away from the hull and fly out before turning back in', t => {
    t.mock.method(console, 'log', () => {});
    const { ship, fly, scene } = fighter(t, FighterFSM, 'GOLD_LEADER');
    const isd = scene.children.find(child => child.name === 'ISD');
    let nearest = Infinity, outAfter = 0;
    fly(5);
    run: for (let second = 0; second < 240; second++) {
        fly(1);
        const range = ship.position.distanceTo(isd.position);
        if (range < nearest) { nearest = range; outAfter = 0; }
        outAfter = Math.max(outAfter, range);
        if (nearest < 200 && outAfter > 500) break run;
    }
    assert.ok(nearest < 200, `came within ${nearest}`);
    assert.ok(nearest > 30, 'never inside the hull');
    assert.ok(outAfter > 500, `then out to ${outAfter}`);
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
    clock.advance(600);   // the mission clock, not the wall's: a pause holds it
    assert.equal(fly(58).some(frame => frame.visible), false);
    const arrivals = record('SHIP_ARRIVED');
    streakedIn(fly(5));
    assert.deepEqual(arrivals.map(ship => ship.designation), ['TRANSPORT_A', 'TRANSPORT_B', 'TRANSPORT_C']);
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
    const { transports, departed, fly } = convoy(t);
    fly(66);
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
    const config = fromRoster('TYDERIAN');
    const fsm = ShuttleFSM({
        scene, modelGroup: shuttle, modelConfiguration: config,
        collisionManager: open, audio: silentAudio, laser: {}, wingsUp() {}, wingsDown() {},
    });
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    let lost = false, boarded = false, riseSpeed = null;
    const throttles = [];   // on the way to the transport, each change of throttle
    for (let frame = 0; frame < 60 * 600 && docked.length === 0; frame++) {
        clock.advance(1 / 60);
        const before = fsm.state;
        fsm.update();
        shuttle.updateMatrixWorld(true);
        if (!boarded && ['depart', 'return'].includes(fsm.state) && throttles.at(-1) !== config.throttle) throttles.push(config.throttle);
        if (riseSpeed === null && before !== 'rise' && fsm.state === 'rise') riseSpeed = flightOf(shuttle).speed;
        if (fsm.state === 'docked') boarded = true;
        const stage = fsm.state + (boarded && fsm.state !== 'docked' ? ' after boarding' : '');
        if (!lost && stage === loseAt) {
            lost = true;
            bus.post('SHIP_DESTROYED', { designation: 'TRANSPORT_A', name: 'TRANSPORT' });
            scene.remove(transport);
        }
    }
    return { lost, docked: docked.length, left: left.length, cargo: shuttle.cargo, fromISD: shuttle.position.distanceTo(isd.position),
        throttles, riseSpeed, up: new THREE.Vector3(0, 1, 0).applyQuaternion(shuttle.quaternion) };
}

test('the shuttle comes in to dock as in the original: full speed, half, a quarter, then stopped and level', t => {
    t.mock.method(console, 'log', () => {});
    const run = shuttleRun(t, null);
    assert.deepEqual(run.throttles, [1, 0.5, 0.25]);
    assert.equal(run.riseSpeed, 0);
    assert.ok(run.up.y > 0.999, `docked with up ${run.up.toArray()}`);
});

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

test('fighters of either side and shuttles are heard when they pass close by, not when keeping pace', () => {
    // plays out steps { at, z, ...changes to the ship }; the sounds so far after each
    function heard(name, steps, playerAlong = false) {
        const scene = new THREE.Scene();
        const player = makeShip(scene, { name: 'TIE_FIGHTER' }), ship = makeShip(scene, { name, z: -200 });
        if (playerAlong) player.position.z = -180;   // starting alongside
        let sounds = 0, moves = 0;
        const audio = { playFlyby: () => { sounds++; return { isPlaying: true }; }, moveSound: () => { moves++; } };
        const flybys = FlybySounds({ ships: [player, ship], player, audio });
        const counts = steps.map(({ at, z, ...changes }) => {
            Object.assign(ship, changes);
            ship.position.z = z;
            if (playerAlong) player.position.z = z + 20;   // flying with it, as a wingman in the V
            flybys.update(at);
            return sounds;
        });
        assert.equal(moves > 0, sounds > 0);   // the sound goes with the ship
        return counts;
    }
    const pass = [{ at: 0, z: -190 }, { at: 1, z: -50 }, { at: 2, z: -40 }, { at: 7, z: -30 }];
    // silent far off, heard on coming near, not again at once, then again later
    for (const name of ['Y_WING', 'X_WING', 'SHUTTLE', 'TIE_FIGHTER', 'TIE_INTERCEPTOR']) assert.deepEqual(heard(name, pass), [0, 1, 1, 2], name);
    assert.deepEqual(heard('ISD', pass), [0, 0, 0, 0]);
    // a TIE keeping station on the player is not going past
    assert.deepEqual(heard('TIE_FIGHTER', [{ at: 0, z: -190 }, { at: 6, z: -191 }, { at: 12, z: -192 }], true), [0, 0, 0]);
    // and TIEs scream as TIEs, whoever flies them; the rest sound as X-wings
    assert.ok(TIE_CRAFT.includes('TIE_INTERCEPTOR') && !TIE_CRAFT.includes('X_WING') && !TIE_CRAFT.includes('SHUTTLE'));
    assert.deepEqual(heard('SHUTTLE', [0, 10, 20].map(at => ({ at, z: -30 }))), [1, 1, 1]);   // parked: silent
    assert.deepEqual(heard('X_WING', [{ at: 0, z: -50, jumping: true }, { at: 10, z: -40 }]), [0, 0]);
    assert.deepEqual(heard('X_WING', [{ at: 0, z: -50, hull: 0 }, { at: 10, z: -40 }]), [0, 0]);
});

// Alpha Two or Three, with its leader (the player) at the origin
function wingman(t, designation = 'ALPHA_TWO') {
    const world = space(t);
    const { scene } = world;
    const config = fromRoster(designation);
    const leader = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', playerName: 'PLAYER1', faction: 'IMPERIAL' });
    const ship = makeShip(scene, { name: 'TIE_FIGHTER', designation, faction: 'IMPERIAL', x: -60, z: 80 });
    const shots = [];
    const fsm = WingmanFSM({
        scene, modelGroup: ship, modelConfiguration: config, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) },
    });
    return { ...world, config, leader, ship, fsm, shots };
}

test('Alpha Two and Three are in Mission One, flying on the player', () => {
    const wings = campaign.missionOne.imperials.filter(ship => ship.wingman);
    assert.deepEqual(wings.map(ship => ship.designation), ['ALPHA_TWO', 'ALPHA_THREE']);
    wings.forEach(ship => {
        assert.equal(ship.wingman.leader, campaign.missionOne.player.designation);
        assert.equal(ship.name, 'TIE_FIGHTER');
        // starting in their slots
        const slot = slotOffset(ship.wingman.slot).add(new THREE.Vector3(...Object.values(campaign.missionOne.player.position)));
        assert.ok(slot.distanceTo(new THREE.Vector3(ship.position.x, ship.position.y, ship.position.z)) < 1, ship.designation);
    });
    assert.notEqual(wings[0].wingman.slot, wings[1].wingman.slot);
});

test('a wingman holds its place in the V on a leader that flies and turns', t => {
    const { fsm, leader, ship, run, config } = wingman(t);
    const turnStep = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.002);
    const slotNow = () => slotOffset(config.wingman.slot).applyQuaternion(leader.quaternion).add(leader.position);
    const misses = [];
    run(40, time => {
        // the player: 80% of a TIE's top speed, in a long left turn after a while
        if (time > 10) leader.quaternion.multiply(turnStep);
        leader.position.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(leader.quaternion), config.speed * 0.8);
        fsm.update();
        if (time > 25) misses.push(ship.position.distanceTo(slotNow()));
    });
    assert.equal(fsm.state, 'form');
    assert.ok(Math.max(...misses) < 15, `as far as ${Math.max(...misses).toFixed(1)} from its place`);
    // on the left wing, behind
    const seen = ship.position.clone().sub(leader.position).applyQuaternion(leader.quaternion.clone().conjugate());
    assert.ok(seen.x < -10 && seen.z > 10, seen.toArray().join());
});

test('a wingman goes after a rebel near the flight, fires on it, and comes back to the V', t => {
    t.mock.method(console, 'log', () => {});
    const { fsm, leader, ship, run, shots, scene, config } = wingman(t);
    run(3, () => fsm.update());
    const yWing = makeShip(scene, { name: 'Y_WING', designation: 'GOLD_TWO', x: 0, y: 30, z: -400 });
    let nearest = Infinity;
    run(30, () => {
        yWing.position.x += 0.3;   // crossing the flight's nose at a Y-wing's speed
        fsm.update();
        nearest = Math.min(nearest, ship.position.distanceTo(yWing.position));
    });
    assert.ok(nearest < 80, `came within ${nearest.toFixed(0)}`);
    assert.ok(shots.length > 0, 'fired');
    assert.ok(shots.every(([from, , faction]) => from === ship && faction === 'IMPERIAL'));

    yWing.hull = 0;
    scene.remove(yWing);
    run(0.1, () => fsm.update());
    assert.equal(fsm.state, 'form');
    run(30, () => fsm.update());
    const slot = slotOffset(config.wingman.slot).applyQuaternion(leader.quaternion).add(leader.position);
    assert.ok(ship.position.distanceTo(slot) < 30, `${ship.position.distanceTo(slot).toFixed(0)} from its place`);
});

test('a wingman leaves rebels far from the flight alone, and never fires through its leader', t => {
    t.mock.method(console, 'log', () => {});
    const { fsm, leader, ship, run, shots, scene } = wingman(t);
    const far = makeShip(scene, { name: 'X_WING', designation: 'RED_LEADER', x: 2000 });
    run(2, () => fsm.update());
    assert.equal(fsm.state, 'form');

    // a rebel dead ahead, the leader between
    far.position.set(0, 0, -300);
    leader.position.set(0, 0, -150);
    ship.position.set(0, 0, 0);
    ship.quaternion.identity();
    scene.updateMatrixWorld(true);
    shots.length = 0;
    run(0.5, () => { leader.position.set(0, 0, -150); fsm.update(); });
    assert.equal(fsm.state, 'engage');
    assert.equal(shots.length, 0);
});

// Alpha Two and Three together, on their leader at the origin
function flight(t) {
    const world = wingman(t, 'ALPHA_TWO');
    const { scene } = world;
    const three = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_THREE', faction: 'IMPERIAL', x: 60, z: 80 });
    const fsm3 = WingmanFSM({
        scene, modelGroup: three, modelConfiguration: fromRoster('ALPHA_THREE'), audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire() {} },
    });
    return { ...world, two: world.ship, three, fsms: [world.fsm, fsm3] };
}

test('two wingmen go after two rebels, one each, rather than both after the nearer', t => {
    t.mock.method(console, 'log', () => {});
    const { run, scene, two, three, fsms } = flight(t);
    run(1, () => fsms.forEach(fsm => fsm.update()));
    // both nearer the first, the second not far behind it
    const first = makeShip(scene, { name: 'Y_WING', designation: 'GOLD_ONE', x: 0, y: 30, z: -300 });
    const second = makeShip(scene, { name: 'Y_WING', designation: 'GOLD_TWO', x: 120, y: 30, z: -420 });
    run(0.5, () => fsms.forEach(fsm => fsm.update()));
    assert.deepEqual(fsms.map(fsm => fsm.state), ['engage', 'engage']);
    assert.notEqual(two.userData.chasing, three.userData.chasing);
    assert.deepEqual(new Set([two.userData.chasing, three.userData.chasing]), new Set([first, second]));
    // and in the V nobody is chased
    first.hull = second.hull = 0;
    run(0.2, () => fsms.forEach(fsm => fsm.update()));
    assert.deepEqual([two.userData.chasing, three.userData.chasing], [null, null]);
});

test('two wingmen after the same rebel keep apart: they never fly into each other', t => {
    t.mock.method(console, 'log', () => {});
    const { run, scene, two, three, fsms } = flight(t);
    run(1, () => fsms.forEach(fsm => fsm.update()));
    const yWing = makeShip(scene, { name: 'Y_WING', designation: 'GOLD_ONE', x: 0, y: 30, z: -400 });
    let closest = Infinity, chasing = 0;
    run(40, time => {
        // weaving across the flight's nose
        yWing.position.x += 0.3 * Math.sin(time * 0.4);
        yWing.position.z -= 0.1;
        fsms.forEach(fsm => fsm.update());
        if (fsms.every(fsm => fsm.state === 'engage')) chasing++;
        closest = Math.min(closest, two.position.distanceTo(three.position));
    });
    assert.ok(chasing > 60, 'both went after it');
    assert.ok(closest > 12, `came within ${closest.toFixed(1)} of each other`);
});

test('a wingman given missiles never launches them at the fighter it chases: the original\'s AI keeps them for big ships', t => {
    t.mock.method(console, 'log', () => {});
    const flight = armed => {
        const world = wingman(t);
        const launched = [];
        if (armed) world.ship.warheads = 4;
        const fsm = WingmanFSM({
            scene: world.scene, modelGroup: world.ship, modelConfiguration: world.config, audio: silentAudio,
            collisionManager: CollisionManager([]), laser: { fire() {} },
            warheads: { launch: (from, at) => { from.warheads--; launched.push([from, at]); return {}; } },
        });
        const yWing = makeShip(world.scene, { name: 'Y_WING', designation: 'GOLD_' + armed, x: 0, y: 30, z: -400 });
        world.run(25, () => { yWing.position.z -= 0.2; fsm.update(); });
        return { launched, ship: world.ship, yWing };
    };
    const { launched, ship } = flight(true);
    assert.equal(launched.length, 0);
    assert.equal(ship.warheads, 4);
    assert.equal(flight(false).launched.length, 0);
});

test("Red Alert's wingmen carry Alpha's missiles, as the original's flight group does", () => {
    const alpha = campaign.missionRedAlert.imperials.filter(ship => ship.wingman);
    assert.deepEqual(alpha.map(ship => ship.designation), ['ALPHA_2', 'ALPHA_3']);
    alpha.forEach(ship => assert.deepEqual(warheadLoadout(ship.name, ship.warhead, ship.launchers), { type: 'MISSILE', count: 4 }));
});

test('wingmen wait in their slots while the player sits still at the start', t => {
    const { fsm, leader, ship, run, config } = wingman(t);
    ship.position.copy(slotOffset(config.wingman.slot).add(leader.position));
    run(5, () => fsm.update());
    assert.ok(ship.position.distanceTo(slotOffset(config.wingman.slot)) < 3, ship.position.toArray().join());
});

test('a dogfighting X-wing (the academy exam) attacks the nearest Imperial fighter from the start, and never withdraws', t => {
    const world = space(t);
    const { scene } = world;
    const player = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', faction: 'IMPERIAL', playerName: 'PLAYER1', z: -400 });
    makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_TWO', faction: 'IMPERIAL', x: 1100, z: -900 });
    makeShip(scene, { name: 'PLATFORM', designation: 'SKYSTRIKE', faction: 'IMPERIAL', size: 80, x: -1200 });   // not to be attacked
    const config = { ...campaign.missionAcademyExam.rebels.find(ship => ship.designation === 'SIM_RED_1') };
    config.position = new THREE.Vector3(0, 0, -1000);
    const ship = makeShip(scene, { name: 'X_WING', designation: 'SIM_RED_1', z: -1000 });
    const shots = [];
    const fsm = InterceptorFSM({
        scene, modelGroup: ship, modelConfiguration: config, hyperspace: world.hyperspace, warheads: null, audio: silentAudio,
        collisionManager: CollisionManager([]), laser: { fire: (...shot) => shots.push(shot) }, wingsUp() {}, wingsDown() {},
    });
    assert.equal(fsm.state, 'attack');
    const track = world.run(25, () => fsm.update(), ship, player.position);
    const closest = Math.min(...track.map(frame => frame.distance));
    assert.ok(closest < 150, `came within ${closest} of the player, the nearest`);
    assert.ok(shots.length > 0, 'and fired on it');
    // no shuttle to lose: it fights on
    assert.ok(['attack', 'evade', 'returnToAttack'].includes(fsm.state), fsm.state);

    // a dogfighter brought in later waits, unseen, until it is
    const later = makeShip(scene, { name: 'X_WING', designation: 'SIM_RED_2', z: -1200, arrived: false });
    const idle = InterceptorFSM({
        scene, modelGroup: later, modelConfiguration: { ...config, designation: 'SIM_RED_2' }, hyperspace: world.hyperspace, warheads: null,
        audio: silentAudio, collisionManager: CollisionManager([]), laser: { fire() {} }, wingsUp() {}, wingsDown() {},
    });
    world.run(2, () => idle.update());
    assert.equal(later.position.z, -1200);
});

test('a ship\'s box, cheaply: the same as three.js gives square to the axes, and around the whole ship when turned', () => {
    const scene = new THREE.Scene();
    const ship = makeShip(scene, { x: 10, y: -4, z: 30 });
    const nose = new THREE.Mesh(new THREE.BoxBufferGeometry(1, 1, 6));
    nose.position.z = -3;
    ship.add(nose);
    assert.deepEqual(boxOf(ship), new THREE.Box3().setFromObject(ship));
    ship.rotation.set(0.4, 1.1, -0.3);
    ship.position.x = 50;   // moved since the last updateMatrixWorld: as setFromObject, it goes by where it is now
    const exact = new THREE.Box3().setFromObject(ship);
    const cheap = boxOf(ship);
    assert.ok(cheap.containsBox(exact));
    assert.ok(cheap.getSize(new THREE.Vector3()).length() < exact.getSize(new THREE.Vector3()).length() * 1.5);
});

test('gunnery: fire where a crossing fighter will be when the bolts get there, not where it is', () => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, { name: 'TIE_FIGHTER' });   // nose down -Z
    const target = makeShip(scene, { z: -300 });
    const sight = createTracker();
    sight.update(target);
    target.position.x += 0.6;   // crossing at a TIE's top speed, a step
    scene.updateMatrixWorld(true);
    sight.update(target);
    // dead ahead now, but some 80 units on by the time a 2.2 bolt covers 300
    assert.equal(onTarget(shooter, target, sight.motion(), 2.2, 500), false);
    const lead = boltLead(shooter, target, sight.motion(), 2.2);
    assert.ok(Math.abs(lead.x - (0.6 + 0.6 * 300 / 2.2)) < 1, `lead at ${lead.x}`);
    shooter.lookAt(lead);
    shooter.rotateY(Math.PI);   // lookAt points +Z at it; the nose is -Z
    assert.equal(onTarget(shooter, target, sight.motion(), 2.2, 500), true);
    assert.equal(onTarget(shooter, target, sight.motion(), 2.2, 200), false);   // out of range
    sight.update(null);
    assert.equal(sight.motion().length(), 0);
});

test('wingmen pause less between bursts than other fighters, so they fire more often', t => {
    const timers = handIntervals(t);
    const clock = controlClock(t);
    const scene = new THREE.Scene();
    const fired = weapons => {
        const ship = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'T' + Math.random() });
        const config = { weapons };
        let shots = 0;
        const laser = { fire: () => { shots++; } };
        for (let ms = 0; ms < 6000; ms += 100) {
            NpcControls(scene, ship, config, 'burstFire', -1, null, silentAudio, laser, () => true);
            clock.advance(0.1);
            timers.tick(100);
        }
        return shots;
    };
    const wingman = { firing: false };
    WingmanFSM({ scene, modelGroup: makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_2' }),
        modelConfiguration: { speed: 0.6, weapons: wingman, wingman: { leader: 'ALPHA_1', slot: 1 } },
        collisionManager: CollisionManager([]), audio: silentAudio, laser: { fire() {} } });
    assert.deepEqual(wingman.burstPause, [400, 400]);
    const others = fired({}), wingmen = fired({ burstPause: wingman.burstPause });
    assert.ok(others >= 3 && others <= 9, `others ${others}`);
    assert.ok(wingmen >= 2 * others, `wingmen ${wingmen} against ${others}`);
});
