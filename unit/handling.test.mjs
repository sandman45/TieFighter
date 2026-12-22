// The game's own clock, and how the player's ship answers the controls.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { element, newElement } from './support/page.mjs';
import { THREE, makeShip, open } from './support/world.mjs';
import { handling, stepSeconds, PRESETS } from '../webGL/js/data/handling.js';
import { createStepper, createSmoothing } from '../webGL/js/utils/fixedStep.js';
import { applyHandling } from '../webGL/js/HUD/flightTuner.js';
import FlyControls from '../webGL/js/controls/FlyControls.js';

const close = (actual, expected, within = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);
const PLAIN = { pace: 1, speed: 1, turn: 90, climb: 60, roll: 120, accelerate: 0, brake: 0, ease: 0, bank: 0, lean: 0, viewRolls: 0, enemySkill: 1 };
const TOP = 0.6;

beforeEach(() => Object.assign(handling, PLAIN));

function cockpit({ rollSpeed = 0.009 } = {}) {
    const scene = new THREE.Scene();
    const ship = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', faction: 'IMPERIAL', maxShields: 0 });
    const model = ship.children[0];
    model.name = 'TIE_FIGHTER';
    const camera = new THREE.PerspectiveCamera();
    const controls = new FlyControls(ship, camera, newElement(), open, {}, { playSound() {} }, { speed: TOP, rollSpeed }, [ship], {});
    controls.updateMovementVector();
    let steps = 0;
    const fly = seconds => {
        for (let i = Math.round(seconds / stepSeconds()); i > 0; i--) {
            controls.update(++steps * stepSeconds());
            scene.updateMatrixWorld(true);
        }
    };
    const steer = (left, down = 0) => {
        controls.moveState.yawLeft = left;
        controls.moveState.pitchDown = down;
        controls.updateRotationVector();
    };
    const nose = () => new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
    fly(stepSeconds());
    controls.updateMovementVector();   // engines on, as any key press does once flying
    return { ship, model, camera, controls, fly, steer, nose };
}

test('the game takes the same number of steps in a second on any monitor', () => {
    for (const hertz of [30, 60, 75, 144, 165]) for (const step of [1 / 60, 1 / 165, 1 / 26]) {
        const { steps, share } = createStepper();
        let taken = 0;
        for (let frame = 0; frame < hertz * 10; frame++) {
            taken += steps(1 / hertz, step);
            assert.ok(share(step) >= 0 && share(step) <= 1);
        }
        close(taken, 10 / step, 1);
    }
    assert.equal(createStepper().steps(5, 1 / 60), 10);   // after a long stall it does not race to catch up
});

test('things are drawn part way through a step, then put back', () => {
    const ship = new THREE.Group(), placed = new THREE.Group(), added = new THREE.Group();
    ship.rotation.y = 3;      // an angle some ships are steered by adding to
    const smoothing = createSmoothing();
    smoothing.remember([ship, placed]);
    ship.position.x = 4;
    ship.rotation.y = 3.1;
    placed.position.x = 1000;
    added.position.x = 7;
    smoothing.show([ship, placed, added], 0.25);
    close(ship.position.x, 1);
    close(ship.quaternion.angleTo(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 3.025, 0))), 0, 1e-4);
    assert.deepEqual([placed.position.x, added.position.x], [1000, 7]);
    smoothing.restore();
    assert.equal(ship.position.x, 4);
    close(ship.rotation.y, 3.1);
});

test('stick hard over turns the ship at the set rate, whatever the pace, and less agile craft turn slower', () => {
    for (const pace of [0.5, 1, 2.75]) {
        handling.pace = pace;
        const { fly, steer, nose } = cockpit();
        steer(1);
        fly(1);
        close(THREE.MathUtils.radToDeg(nose().angleTo(new THREE.Vector3(0, 0, -1))), 90, 1.5);
        assert.ok(nose().x < 0, 'to the left');
    }
    handling.pace = 1;
    const { fly, steer, nose } = cockpit({ rollSpeed: 0.0045 });
    steer(0, 1);
    fly(1);
    close(THREE.MathUtils.radToDeg(nose().angleTo(new THREE.Vector3(0, 0, -1))), 30, 1);
    assert.ok(nose().y < 0, 'down');
});

test('arcade, the ship as it was: 0.018 radians and its full speed every step, at once', () => {
    Object.assign(handling, PRESETS.ARCADE);
    const { ship, controls, fly, steer, nose } = cockpit();
    controls.setThrottle(TOP);
    fly(stepSeconds());
    close(ship.position.length(), TOP);
    steer(1);
    fly(stepSeconds());
    close(nose().angleTo(new THREE.Vector3(0, 0, -1)), 0.018, 1e-4);
});

test('with weight, speed builds toward the throttle and bleeds away below it', () => {
    Object.assign(handling, { accelerate: 4, brake: 1 });
    const { controls, fly } = cockpit();
    controls.setThrottle(TOP);
    fly(2);
    close(controls.speed, TOP / 2, 0.01);
    assert.equal(element('speed-readout').textContent, '0.3');
    assert.equal(element('throttle-readout').textContent, '100%');
    fly(2.1);
    assert.equal(controls.speed, TOP);
    controls.setThrottle(0);
    fly(1);
    close(controls.speed, TOP / 2, 0.01);
    fly(8);
    assert.equal(controls.speed, 0);   // it does come to a stop
});

test('eased steering starts gently, gets there, and lets go gently', () => {
    handling.ease = 0.25;
    const { controls, fly, steer } = cockpit();
    steer(1);
    fly(stepSeconds());
    assert.ok(controls.steering.y > 0 && controls.steering.y < 0.25);
    fly(0.25);
    assert.ok(controls.steering.y > 0.93);
    steer(0);
    fly(0.1);
    assert.ok(controls.steering.y > 0.1 && controls.steering.y < 0.5);
});

test('a ship can roll into its turns, or only look as if it does', () => {
    handling.bank = 1;
    const real = cockpit();
    real.steer(1);
    real.fly(0.25);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(real.ship.quaternion);
    assert.ok(right.y > 0.3, 'left wing down');
    close(real.camera.up.y, 1);             // the view stays level unless told otherwise

    Object.assign(handling, { bank: 0, lean: 30, viewRolls: 1 });
    const { ship, model, fly, steer } = cockpit();
    steer(1);
    fly(1);
    close(new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quaternion).y, 0);
    close(THREE.MathUtils.radToDeg(model.rotation.z), 30, 0.5);
    steer(0);
    fly(2);
    close(model.rotation.z, 0, 0.01);
});

test('the view can roll with the ship', () => {
    handling.viewRolls = 1;
    const { ship, camera, controls, fly } = cockpit();
    controls.moveState.rollLeft = 1;
    controls.updateRotationVector();
    fly(1);
    controls.moveState.rollLeft = 0;
    controls.updateRotationVector();
    fly(1);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quaternion);
    assert.ok(up.y < 0);                    // 120 degrees over
    assert.ok(camera.up.angleTo(up) < 0.02);
});

test('saved tuning is kept within the sliders, and anything else in it ignored', () => {
    applyHandling({ pace: 99, turn: 'fast', climb: NaN, lean: 20, extra: 1 });
    assert.deepEqual({ ...handling }, { ...PLAIN, pace: 3, lean: 20 });
    applyHandling(null);
    for (const preset of Object.values(PRESETS)) {
        applyHandling(preset);
        assert.deepEqual({ ...handling }, preset);   // every preset fits its sliders
    }
});

test('flight tuning in Settings: off flies the standard handling, on brings back the sliders\' numbers', async () => {
    const { useTuning } = await import('../webGL/js/HUD/flightTuner.js');
    const settings = (await import('../webGL/js/settings/SettingsStore.js')).default;
    assert.equal(settings.getSettings().flightTuning, false);
    window.localStorage.setItem('FLIGHT_TUNING', JSON.stringify({ ...PRESETS.ORIGINAL }));
    useTuning(false);
    assert.deepEqual({ ...handling }, PRESETS.DEFAULT);
    useTuning(true);
    assert.deepEqual({ ...handling }, PRESETS.ORIGINAL);
    window.localStorage.removeItem('FLIGHT_TUNING');
});

test('smoothing leaves backdrops alone: what is placed from the camera as drawn keeps its place', () => {
    const smoothing = createSmoothing();
    const ship = new THREE.Object3D(), sky = new THREE.Object3D();
    sky.userData.backdrop = true;
    smoothing.remember([ship, sky]);
    ship.position.set(10, 0, 0);
    smoothing.show([ship, sky], 0.5);
    sky.position.set(500, 0, 0);   // moved to the camera before the draw
    assert.equal(ship.position.x, 5);
    smoothing.restore();
    assert.equal(ship.position.x, 10);
    assert.equal(sky.position.x, 500);
});
