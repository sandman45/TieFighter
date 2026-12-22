// A computer pilot's power settings, as the original's AI sets them: shields
// and lasers by their charge, and the speed that recharging costs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, makeShip } from './support/world.mjs';
import { createAiPower, laserSettingFor, AI_CHARGE_MAX } from '../webGL/js/ai/aiPower.js';

const UPDATE = 236 / 250;
const run = (power, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) power.update(1 / 60); };

test('lasers: 4 below 32 of charge, 3 below 96, else 2; an AI volley costs 1', () => {
    assert.deepEqual([0, 31, 32, 95, 96, 127].map(laserSettingFor), [4, 4, 3, 3, 2, 2]);
    const scene = new THREE.Scene();
    const power = createAiPower(makeShip(scene, { name: 'TIE_FIGHTER' }));
    assert.equal(power.charge(), AI_CHARGE_MAX);
    for (let i = 0; i < 40; i++) assert.ok(power.trySpend());
    assert.equal(power.charge(), AI_CHARGE_MAX - 40);
    run(power, UPDATE);   // it notices at the next update, and recharges at 3
    assert.equal(power.laserSetting(), 3);
    assert.equal(power.speedFactor(), 0.875);
    const before = power.charge();
    run(power, 5);
    assert.ok(Math.abs(power.charge() - before - 2 * 5 / UPDATE) < 3, `${power.charge()}`);
    // drained, nothing fires
    while (power.trySpend());
    assert.equal(power.trySpend(), false);
});

test('shields: 4 below a quarter of the cap, 3 below it, 2 when full; recharging costs speed', () => {
    const scene = new THREE.Scene();
    const xwing = makeShip(scene, { name: 'X_WING', shields: 100, shieldCap: 100, shieldRechargeRate: 4 });
    const power = createAiPower(xwing);
    run(power, UPDATE);
    assert.deepEqual([power.shieldSetting(), power.speedFactor()], [2, 1]);
    xwing.shields = 60;
    run(power, UPDATE);
    assert.deepEqual([power.shieldSetting(), power.speedFactor()], [3, 0.875]);
    xwing.shields = 10;
    run(power, UPDATE);
    assert.deepEqual([power.shieldSetting(), power.speedFactor()], [4, 0.75]);
    // both at once
    for (let i = 0; i < 110; i++) power.trySpend();
    run(power, UPDATE);
    assert.deepEqual([power.laserSetting(), power.speedFactor()], [4, 0.5]);
    // the generator knocked out by ion fire: nothing to recharge with
    xwing.ionDamage = 5;
    run(power, UPDATE);
    assert.equal(power.shieldSetting(), 2);
});

test('the TIE Advanced loses a sixteenth a step, not an eighth; capital ships have no power update', () => {
    const scene = new THREE.Scene();
    const advanced = makeShip(scene, { name: 'TIE_ADVANCED', shields: 10, shieldCap: 100, shieldRechargeRate: 4 });
    const power = createAiPower(advanced);
    run(power, UPDATE);
    assert.equal(power.speedFactor(), 1 - 2 / 16);
    assert.equal(createAiPower(makeShip(scene, { name: 'ISD' })), null);
    assert.equal(createAiPower(makeShip(scene, { name: 'CORVETTE' })), null);
    assert.ok(createAiPower(makeShip(scene, { name: 'TRANSPORT' })));
});
