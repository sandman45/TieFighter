// The academy prologue: the instructor's script, the course rings, target
// drones and the six missions' configs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE, bus, makeShip, open, record } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import battles from '../webGL/js/campaignMenu/battles.js';
import sceneConfig from '../webGL/sceneConfig.js';
import { mapSize } from '../webGL/js/utils/mapBounds.js';
import TrainingScript from '../webGL/js/scenes/campaign/TrainingScript.js';
import TrainingGates, { crossedGate, markerPlace } from '../webGL/js/sceneSubjects/TrainingGates.js';
import TrainingPanel from '../webGL/js/HUD/trainingPanel.js';
import DroneFSM from '../webGL/js/ai/DroneFSM.js';
import { stepSeconds } from '../webGL/js/data/handling.js';

const ACADEMY = battles[0].missions.map(mission => mission.key);

// a gate across the -z axis at z = -100, radius 10
const gate = { centre: new THREE.Vector3(0, 0, -100), facing: new THREE.Vector3(0, 0, -1), radius: 10 };
const v = (x, y, z) => new THREE.Vector3(x, y, z);

test('a ring is passed by crossing its plane inside it, either way, and not by going round it', () => {
    assert.equal(crossedGate(gate, v(0, 0, -99), v(0, 0, -101)), true);
    assert.equal(crossedGate(gate, v(5, 5, -101), v(5, 5, -99)), true);   // back through it
    assert.equal(crossedGate(gate, v(11, 0, -99), v(11, 0, -101)), false);   // outside it
    assert.equal(crossedGate(gate, v(0, 0, -90), v(0, 0, -99)), false);   // short of it
    // a fast step that crosses the plane inside, from well off to well past
    assert.equal(crossedGate(gate, v(-20, 0, -80), v(20, 0, -120)), true);
});

test('the ring marker sits on the ring when it is in view, and at the edge toward it when it is not', () => {
    const inView = markerPlace({ x: 0.2, y: -0.3, z: 0.9 });
    assert.deepEqual([inView.x, inView.y, inView.onScreen], [0.2, -0.3, true]);
    const right = markerPlace({ x: 3, y: 0, z: 0.9 });
    assert.equal(right.onScreen, false);
    assert.ok(Math.abs(right.x - 0.92) < 1e-9 && right.y === 0);
    assert.ok(Math.abs(right.angle) < 1e-9);   // pointing right
    // behind: the other way round, so the arrow points the way to turn
    const behindLeft = markerPlace({ x: 0.5, y: 0, z: 1.2 });
    assert.equal(behindLeft.onScreen, false);
    assert.ok(behindLeft.x < -0.9);
});

test('rings count in order: the next one lit, a missed one holds the course up', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { designation: 'ALPHA_ONE', faction: 'IMPERIAL' });
    const sets = { course: [{ at: [0, 0, -100], radius: 10 }, { at: [0, 0, -200], radius: 10 }, { at: [0, 0, -300], radius: 10 }] };
    const gates = TrainingGates({ scene, sets, player });
    const fly = z => { player.position.z = z; gates.update(); };
    gates.start('course');
    const rings = scene.children.at(-1).children;
    assert.deepEqual(rings.map(ring => ring.visible), [true, true, false]);
    assert.ok(rings[0].material.opacity > rings[1].material.opacity);

    // off to the side of the first ring: it doesn't count, nor do the later ones
    player.position.x = 50;
    for (let z = -5; z >= -310; z -= 5) fly(z);
    assert.equal(gates.passed('course'), 0);

    // back, and through them in order
    player.position.set(0, 0, 0);
    gates.update();
    for (let z = -5; z >= -310; z -= 5) fly(z);
    assert.equal(gates.passed('course'), 3);
    assert.equal(gates.done('course'), true);
    assert.equal(scene.children.at(-1).visible, false);

    // the marker shows the way to the next ring, and goes once they are done
    const marker = { style: { setProperty() {} }, classList: { toggle() {} } };
    const camera = new THREE.PerspectiveCamera();
    const fresh = TrainingGates({ scene, sets, player, camera, marker });
    player.position.set(0, 0, 0);
    fresh.start('course');
    camera.updateMatrixWorld(); camera.matrixWorldInverse.getInverse(camera.matrixWorld);
    fresh.beforeDraw();
    assert.equal(marker.style.display, '');
    assert.equal(marker.style.left, '50%');
    for (let z = -5; z >= -310; z -= 5) { player.position.z = z; fresh.update(); }
    fresh.beforeDraw();
    assert.equal(marker.style.display, 'none');
});

// a script and its world, run step by step
function lesson(steps, { power = null, gates = null, ships = [] } = {}) {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { designation: 'ALPHA_ONE', faction: 'IMPERIAL', playerName: 'PLAYER1' });
    ships.forEach(ship => makeShip(scene, ship));
    const panel = TrainingPanel(document, 'INSTRUCTOR GORAN');
    const script = TrainingScript({ training: { steps, complete: 'Dock now.' }, scene, player, gates,
        controls: power ? { power } : null, panel, instructor: 'INSTRUCTOR GORAN' });
    let time = 0;
    const run = seconds => { for (const end = time + seconds; time < end; time += stepSeconds()) script.update(time); };
    return { scene, script, run };
}

test('the instructor\'s steps run in order, each until it is done, then the objectives are met', () => {
    const met = record('MISSION_OBJECTIVES_MET');
    const { script, run, scene } = lesson([
        { say: 'Wait.', until: { seconds: 2 } },
        { say: 'Destroy the drones.', until: { destroyed: ['D1', 'D2'] } },
        { say: 'Inspect.', until: { identified: ['T1'] } },
    ]);
    run(0.1);
    assert.equal(script.step, 0);
    assert.equal(element('training-say').textContent, 'Wait.');
    assert.equal(element('training-instructor').textContent, 'INSTRUCTOR GORAN');
    assert.match(element('mission-toast').textContent, /^INSTRUCTOR GORAN: Wait\./);
    run(2);
    assert.equal(script.step, 1);
    assert.equal(element('training-progress').textContent, '0 / 2');
    bus.post('SHIP_DESTROYED', { designation: 'D1' });
    run(0.1);
    assert.equal(element('training-progress').textContent, '1 / 2');
    bus.post('SHIP_DESTROYED', { designation: 'D2' });
    run(0.1);
    assert.equal(script.step, 2);
    assert.equal(met.length, 0);
    bus.post('TARGET_IDENTIFIED', { designation: 'T1' });
    run(0.1);
    assert.equal(met.length, 1);
    assert.equal(script.finished, true);
    assert.equal(element('training-say').textContent, 'Dock now.');
    run(1);
    assert.equal(met.length, 1);   // once
    assert.ok(scene);
});

test('a step with a time limit fails the mission when it runs out, and the clock counts down', () => {
    const failed = record('MISSION_FAILED');
    const { script, run } = lesson([{ say: 'Sprint.', until: { seconds: 99 }, within: 10, failReason: 'Too slow.' }]);
    run(1.5);
    assert.equal(element('training-clock').textContent, '0:09');   // whole seconds, rounded up
    run(8.6);
    assert.deepEqual(failed.at(-1), { reason: 'Too slow.', designation: 'TRAINING' });
    assert.equal(script.finished, true);
});

test('power steps wait for the laser setting, and for a full charge', () => {
    const power = { setting: 2, charge: 10, getLaserSetting() { return this.setting; }, getLaserCharge() { return this.charge; }, getMaxLaserCharge: () => 100 };
    const { script, run } = lesson([
        { say: 'Lasers to 0.', until: { power: { lasers: 0 } } },
        { say: 'Lasers to 4.', until: { power: { lasers: 4 } } },
        { say: 'Charge.', until: { power: { charged: true } } },
        { say: 'Wait.', until: { seconds: 60 } },
    ], { power });
    run(0.5);
    assert.equal(script.step, 0);
    power.setting = 0;
    run(0.1);
    assert.equal(script.step, 1);
    power.setting = 4;
    run(0.1);
    assert.equal(script.step, 2);
    power.charge = 100;
    run(0.1);
    assert.equal(script.step, 3);
});

test('a step brings in hidden craft, and a course step lights its rings', () => {
    const started = [];
    const gates = { start: name => started.push(name), passed: () => 0, count: () => 4, done: () => false };
    const { scene, run } = lesson([
        { say: 'Moving drones.', reveal: ['D4'], until: { gates: 'sprint' } },
    ], { gates, ships: [{ designation: 'D4', arrived: false, visible: false }] });
    const drone = scene.children.find(ship => ship.designation === 'D4');
    run(0.1);
    assert.equal(drone.arrived, true);
    assert.equal(drone.visible, true);
    assert.deepEqual(started, ['sprint']);
    assert.equal(element('training-progress').textContent, '0 / 4');
});

test('a target drone holds still, or flies its loop, and never fires', () => {
    const scene = new THREE.Scene();
    const still = makeShip(scene, { designation: 'DRONE_1' });
    const holding = DroneFSM({ modelGroup: still, modelConfiguration: { speed: 0.6 }, collisionManager: open });
    for (let i = 0; i < 120; i++) holding.update();
    assert.equal(still.position.length(), 0);

    const route = [[0, 0, -200], [200, 0, -200], [200, 0, 0]];
    const moving = makeShip(scene, { designation: 'DRONE_4' });
    const loop = DroneFSM({ modelGroup: moving, modelConfiguration: { speed: 0.6, route, throttle: 1 }, collisionManager: open });
    const reached = new Set();
    for (let i = 0; i < 60 * 60; i++) {
        loop.update();
        route.forEach(([x, y, z], n) => { if (moving.position.distanceTo(v(x, y, z)) < 30) reached.add(n); });
    }
    assert.deepEqual([...reached].sort(), [0, 1, 2]);
    // hidden, it waits where it is
    const hidden = makeShip(scene, { designation: 'DRONE_5', arrived: false });
    const waiting = DroneFSM({ modelGroup: hidden, modelConfiguration: { speed: 0.6, route }, collisionManager: open });
    for (let i = 0; i < 60; i++) waiting.update();
    assert.equal(hidden.position.length(), 0);
});

test('the six academy missions: flown from Skystrike and docked there, each with its lesson', () => {
    assert.equal(ACADEMY.length, 6);
    ACADEMY.forEach(key => {
        const mission = campaign[key];
        assert.ok(mission && mission.active, key);
        assert.ok(mission.briefing.officer.name === 'INSTRUCTOR GORAN', key);
        assert.ok(mission.training.steps.length > 0, key);
        Object.entries(mission.briefing.topics).forEach(([topic, { header, text }]) =>
            assert.ok(header && text && !text.includes('undefined'), `${key}: ${topic}`));
        assert.equal(mission.objectives.scripted, true, key);
        assert.equal(mission.objectives.dockDesignation, 'SKYSTRIKE', key);
        const ships = [...mission.imperials, ...mission.rebels];
        assert.equal(new Set(ships.map(ship => ship.designation)).size, ships.length, `${key}: designations unique`);
        assert.equal(ships.filter(ship => ship.playerName).length, 1, key);
        assert.ok(ships.some(ship => ship.designation === 'SKYSTRIKE' && ship.name === 'PLATFORM'), key);
        // every craft a step waits for or reveals is in the mission
        const named = new Set(ships.map(ship => ship.designation));
        mission.training.steps.forEach(({ until, reveal }) => {
            [...(until.destroyed || []), ...(until.identified || [])].forEach(d => assert.ok(named.has(d), `${key}: ${d}`));
            const revealed = !reveal ? [] : Array.isArray(reveal) ? reveal : reveal.designations;
            revealed.forEach(d => assert.ok(ships.find(ship => ship.designation === d).hidden, `${key}: ${d} hidden until revealed`));
            if (until.gates) assert.ok(mission.training.gates[until.gates].length > 0, `${key}: ${until.gates}`);
        });
        // drones are unarmed and easy kills
        mission.rebels.filter(ship => ship.drone).forEach(drone => {
            assert.equal(drone.weapons.firing, false);
            assert.equal(drone.shields, 0);
        });
    });
    // the bomber mission flies a bomber with torpedoes; the exam has wingmen and Skerris
    assert.equal(campaign.missionAcademyWarheads.player.name, 'TIE_BOMBER');
    assert.equal(campaign.missionAcademyWarheads.player.warhead, 'TORPEDO');
    const exam = campaign.missionAcademyExam;
    assert.deepEqual(exam.imperials.filter(ship => ship.wingman).map(ship => ship.designation), ['ALPHA_TWO', 'ALPHA_THREE']);
    const skerris = exam.rebels.find(ship => ship.designation === 'SKERRIS');
    assert.equal(skerris.name, 'TIE_INTERCEPTOR');
    assert.ok(exam.rebels.every(ship => ship.dogfight));
    // simulator pilots set for cadets; Skerris flies a little better
    assert.ok(exam.rebels.filter(ship => ship !== skerris).every(ship => ship.skill === 'NOVICE'));
    assert.equal(skerris.skill, 'OFFICER');
    // room to fight, 2500 out each way, and no flying down into the planet
    const examMap = mapSize(sceneConfig.floor.size, exam);
    assert.deepEqual([examMap.x, examMap.y], [5000, 5000]);
    const planet = exam.backdrop.planet;
    assert.ok(-examMap.z / 2 >= planet.at[1] + planet.radius + 100, 'the floor stays 100 above the planet');
    // the inspection line has one smuggler
    const cargo = campaign.missionAcademyInspection.objectives.inspectDesignations
        .map(d => campaign.missionAcademyInspection.imperials.find(ship => ship.designation === d).cargo);
    assert.equal(cargo.filter(c => /contraband/i.test(c)).length, 1);
    // the course's rings are all inside the play area (the Floor: 1500 each way)
    Object.values(campaign.missionAcademyCourse.training.gates).flat()
        .forEach(({ at }) => assert.ok(at.every(c => Math.abs(c) < 1400)));
});
