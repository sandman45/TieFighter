// Battle 2's craft (The Sepan Civil War): the original's craft-table numbers,
// their models, and the Victory Star Destroyer treated as a Star Destroyer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shipStats, sizeClass, hasHyperdrive, isStarDestroyer, laserDamage, systemThreshold } from '../webGL/js/data/shipStats.js';
import { URLS } from '../webGL/js/campaignMenu/backdropModels.js';
import { CRAFT_NAMES } from '../webGL/js/missionBriefing/craftRoster.js';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { pilotFor, lightEngines } from '../webGL/js/utils/ModelLoader.js';

const NEW = ['Z_95', 'CIVILIAN_SHUTTLE', 'PATROL_CRAFT', 'TUG', 'MODULAR_CONVEYOR', 'MOD_CORVETTE', 'ESCORT_CARRIER', 'VSD'];

test('Battle 2 craft have the original craft table numbers', () => {
    // game units are a tenth of the original's hull and shields
    assert.deepEqual([shipStats('Z_95').shields, shipStats('Z_95').hull], [100, 150]);
    assert.deepEqual([shipStats('PATROL_CRAFT').shields, shipStats('PATROL_CRAFT').hull], [750, 600]);
    assert.deepEqual([shipStats('VSD').shields, shipStats('VSD').hull], [1000, 1000]);
    assert.deepEqual([shipStats('ESCORT_CARRIER').shields, shipStats('ESCORT_CARRIER').hull], [900, 900]);
    assert.equal(shipStats('MOD_CORVETTE').hull, shipStats('CORVETTE').hull);
    assert.equal(shipStats('TUG').shields, 0);
    // the Z-95 is as fast as a TIE (100 MGLT), the VSD slower than the ISD
    assert.equal(shipStats('Z_95').speed, shipStats('TIE_FIGHTER').speed);
    assert.ok(shipStats('VSD').speed < shipStats('ISD').speed);
    assert.equal(systemThreshold('VSD'), 800);
});

test('Battle 2 craft size classes, lasers and hyperdrives', () => {
    assert.deepEqual(['VSD', 'MOD_CORVETTE', 'ESCORT_CARRIER', 'MODULAR_CONVEYOR', 'PATROL_CRAFT', 'Z_95'].map(sizeClass), [4, 3, 3, 1, 1, 0]);
    assert.equal(laserDamage('Z_95'), laserDamage('X_WING'));
    assert.equal(hasHyperdrive('TUG'), false);
    assert.equal(hasHyperdrive('PATROL_CRAFT'), true);
    assert.ok(isStarDestroyer('VSD') && isStarDestroyer('ISD') && !isStarDestroyer('FRIGATE'));
});

test('every Battle 2 craft has a model on disk and a name', () => {
    NEW.forEach(name => {
        assert.ok(URLS[name], name);
        assert.ok(fs.existsSync(new URL(`../webGL/${URLS[name]}`, import.meta.url)), URLS[name]);
        assert.ok(CRAFT_NAMES[name], name);
    });
    assert.notEqual(URLS.VSD, URLS.ISD);   // a model of its own
});

test('Battle 2 capital ships fly no AI of their own; the Z-95 does', () => {
    ['VSD', 'MOD_CORVETTE', 'MODULAR_CONVEYOR', 'ESCORT_CARRIER'].forEach(name => assert.equal(pilotFor({ name }), null, name));
    assert.equal(pilotFor({ name: 'Z_95' }), 'fighter');
    assert.equal(pilotFor({ name: 'Z_95', dogfight: true }), 'interceptor');
});

test('in a mission, engines glow at the stern even of a model whose file faces the other way', () => {
    // a long box, as the mission turns it (rotation.y 3.15 for a file with its nose to +Z)
    const model = () => new THREE.Mesh(new THREE.BoxGeometry(2, 1, 8));
    const carrier = model();
    carrier.rotation.y = 3.15;
    const glows = lightEngines(carrier, 'ESCORT_CARRIER');
    assert.equal(glows.length, 16);   // eight engines, a core and a halo each
    // the escort carrier's file has its engines at -Z (its open hangar is the bow)
    glows.forEach(glow => assert.ok(glow.position.z < 0 && glow.position.z > -4, 'at the file\'s -Z end, set in'));
    assert.equal(carrier.rotation.y, 3.15, 'turned back as the mission had it');
    // the Star Destroyers' files face as the game does: their engines at +Z
    const isd = model();
    lightEngines(isd, 'ISD').forEach(glow => assert.ok(glow.position.z > 0));
});
