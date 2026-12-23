import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as ships from '../webGL/js/data/shipStats.js';
import * as warheads from '../webGL/js/data/warheadStats.js';
import { resolveShieldRechargeRate } from '../webGL/js/utils/shipRechargeConfig.js';

const close = (actual, expected, within = 1e-6) =>
    assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);

test('craft stats keep the original ratios, anchored on the TIE Fighter', () => {
    assert.deepEqual(ships.shipStats('TIE_FIGHTER'), { hull: 100, shields: 0, speed: 0.6, rollSpeed: 0.009, scale: 0.25 });
    const yWing = ships.shipStats('Y_WING');
    assert.deepEqual([yWing.hull, yWing.shields, yWing.speed], [420, 375, 0.48]);
    assert.equal('scale' in ships.shipStats('ISD'), false);   // sized by the mission
    assert.equal(ships.shipStats('DEATH_STAR'), null);
});

test('a ship config keeps its own values and gets the rest from the table', () => {
    const config = ships.withShipStats({ name: 'X_WING', speed: 0.25, shields: 0 });
    assert.equal(config.speed, 0.25);
    assert.equal(config.shields, 0);
    assert.equal(config.hull, 210);
    assert.deepEqual(ships.withShipStats({ name: 'UNKNOWN' }), { name: 'UNKNOWN' });
});

test('laser damage goes by who fires, and big ships shrug most of it off', () => {
    assert.equal(ships.hitDamage('TIE_FIGHTER', 'X_WING'), 20);
    assert.equal(ships.hitDamage('X_WING', 'TIE_FIGHTER'), 25);
    assert.equal(ships.hitDamage('SHUTTLE', 'TIE_FIGHTER'), 25);
    assert.equal(ships.hitDamage('X_WING', 'TRANSPORT'), 25);
    assert.equal(ships.hitDamage('X_WING', 'ISD'), 25 / 16);
    assert.equal(ships.laserDamage('UNKNOWN'), ships.DEFAULT_LASER_DAMAGE);
});

test('shielded small craft recharge; capital ships and unshielded craft do not', () => {
    for (const name of ['X_WING', 'Y_WING', 'SHUTTLE', 'TRANSPORT']) close(ships.shieldRecharge(name), 4.24);
    for (const name of ['TIE_FIGHTER', 'ISD', 'UNKNOWN']) assert.equal(ships.shieldRecharge(name), 0);
    assert.equal(resolveShieldRechargeRate({ name: 'X_WING', shieldRechargeRate: 9 }), 9);
    close(resolveShieldRechargeRate({ name: 'X_WING' }), 4.24);
});

test('warhead loadouts follow each craft\'s launchers', () => {
    const { warheadLoadout } = warheads;
    assert.deepEqual(warheadLoadout('X_WING'), { type: 'TORPEDO', count: 4 });
    assert.deepEqual(warheadLoadout('X_WING', 'MISSILE'), { type: 'MISSILE', count: 6 });
    assert.deepEqual(warheadLoadout('Y_WING', 'TORPEDO'), { type: 'TORPEDO', count: 6 });
    assert.deepEqual(warheadLoadout('A_WING'), { type: 'MISSILE', count: 12 });
    for (const [craft, type] of [['TIE_FIGHTER', 'MISSILE'], ['X_WING', null], ['X_WING', 'NONE']]) {
        assert.deepEqual(warheadLoadout(craft, type), { type: null, count: 0 });
    }
});

test('warhead lock: time, quality, range and cone', () => {
    close(warheads.LOCK_SECONDS, 4.72);
    assert.equal(warheads.lockQuality(0), 0);
    assert.equal(warheads.lockQuality(warheads.LOCK_SECONDS), 5);
    assert.equal(warheads.lockQuality(1000), 6);
    assert.ok(warheads.lockRange('ISD') > warheads.lockRange('X_WING') * 2);
    // ours: transports and freighters between the two, so a bomber can lock outside their turrets
    assert.deepEqual(['X_WING', 'SHUTTLE', 'TRANSPORT', 'CARGO_FERRY', 'CONTAINER_TRANSPORT', 'FRIGATE'].map(warheads.lockRange), [356, 356, 600, 600, 600, 855]);
    assert.equal(warheads.lockCone(1, 1e6), warheads.MIN_LOCK_CONE);      // far off: never tighter
    assert.equal(warheads.lockCone(50, 1), 0x65 / 256);                   // close up: never wider
    // ours: a transport or freighter locks within about 6 degrees at any range; a fighter keeps the original's 2
    assert.equal(warheads.lockCone(6, 600, 'TRANSPORT'), warheads.MEDIUM_LOCK_CONE);
    assert.equal(warheads.lockCone(6, 600, 'X_WING'), warheads.MIN_LOCK_CONE);
});

test('warhead damage and steering', () => {
    assert.equal(warheads.warheadDamage('MISSILE', 'X_WING'), 300);
    assert.equal(warheads.warheadDamage('TORPEDO', 'ISD'), 62.5);
    for (const type of Object.keys(warheads.WARHEADS)) {
        assert.equal(warheads.warheadTurnPerFrame(type, 0), 0);           // fired without a lock: flies straight
        for (let quality = 1; quality <= 6; quality++) {
            assert.ok(warheads.warheadTurnPerFrame(type, quality) > warheads.warheadTurnPerFrame(type, quality - 1));
        }
        // (the heavy rocket is slower than the floor: it never slows at all)
        assert.ok(warheads.warheadSpeed(type) >= warheads.warheadMinSpeed() || type === 'HEAVY_ROCKET');
    }
});
