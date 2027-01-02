// The MODEL VIEWER screen: every craft in the game, by kind, with its numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { element } from './support/page.mjs';
import { URLS, PEOPLE, PERSONS } from '../webGL/js/campaignMenu/backdropModels.js';
import { CRAFT_NAMES } from '../webGL/js/missionBriefing/craftRoster.js';
import { saluteAt } from '../webGL/js/missionBriefing/craftViewer.js';
import ModelViewer, { MODEL_GROUPS, ALL_MODELS, craftDetails } from '../webGL/js/modelViewer/ModelViewerScreen.js';

test('the model viewer lists every model once, each with a name', () => {
    assert.deepEqual([...ALL_MODELS].sort(), Object.keys(URLS).sort());
    assert.equal(new Set(ALL_MODELS).size, ALL_MODELS.length);
    ALL_MODELS.forEach(name => assert.ok(PEOPLE.includes(name) || CRAFT_NAMES[name], name));
    assert.equal(MODEL_GROUPS[0].craft[0], 'TIE_FIGHTER');
});

test('a craft\'s numbers: hull, shields, MGLT, agility, size class, hyperdrive, warheads', () => {
    const rows = Object.fromEntries(craftDetails('TIE_FIGHTER').rows);
    assert.deepEqual(rows, { HULL: 100, SHIELDS: 'NONE', SPEED: '100 MGLT', AGILITY: '1.00', 'SIZE CLASS': 0, HYPERDRIVE: 'NO', WARHEADS: 'NONE' });
    assert.equal(craftDetails('TIE_FIGHTER').title, 'TIE/LN FIGHTER');
    assert.equal(craftDetails('TIE_FIGHTER').group, 'STARFIGHTERS');
    assert.equal(Object.fromEntries(craftDetails('TIE_BOMBER').rows).WARHEADS, '6 TORPEDOES');   // as RULES.md
    assert.equal(Object.fromEntries(craftDetails('GUN_BOAT').rows).WARHEADS, '16 MISSILES');
    // a station doesn't move: no speed, no agility
    const platform = Object.fromEntries(craftDetails('PLATFORM').rows);
    assert.equal(platform.SPEED, 'NONE');
    assert.equal(platform.AGILITY, undefined);
    assert.equal(Object.fromEntries(craftDetails('VSD').rows)['SIZE CLASS'], 4);
    // the Super Star Destroyer is in a class of her own, above the ISD and the platforms
    assert.equal(Object.fromEntries(craftDetails('EXECUTOR').rows)['SIZE CLASS'], 6);
    // MGLT from the original's table: the VSD's 8.9, not the rounded game speed's 8
    assert.equal(Object.fromEntries(craftDetails('VSD').rows).SPEED, '9 MGLT');
    assert.equal(Object.fromEntries(craftDetails('ISD').rows).SPEED, '11 MGLT');
});

test('people: a name and no numbers, a skeleton and a salute, in textures the game can read', () => {
    PEOPLE.forEach(name => {
        assert.deepEqual(craftDetails(name), { title: `IMPERIAL ${name.replace('_', ' ')}`, group: 'PERSONNEL', rows: [] });
    });
    // those of the cutscenes' ranks too
    Object.entries(PERSONS).forEach(([name, url]) => {
        const file = readFileSync(new URL(`../webGL/${url}`, import.meta.url));
        const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
        assert.deepEqual(gltf.animations.map(a => a.name).sort(), name.startsWith('officer') ? ['pin', 'salute'] : ['salute'], name);
        assert.equal(gltf.nodes.some(node => node.name === 'jaw'), name.startsWith('officer'), 'an officer speaks');
        assert.equal(gltf.nodes.some(node => node.name === 'lids'), !/^(pilot|trooper)/.test(name), 'all but the helmets blink');
        assert.equal(gltf.skins.length, 1, name);
        // r119's loader knows no WebP
        (gltf.images || []).forEach(image => assert.match(image.mimeType, /^image\/(png|jpeg)$/, name));
    });
    // at attention, up, held, and down again
    assert.deepEqual([0, 1.9, 3, 4.9, 6, 7].map(saluteAt), [0, 0, 1, 1, 0, 0]);
    assert.ok(saluteAt(2.2) > 0 && saluteAt(2.2) < 1);
});

test('the arrows step through every craft and wrap round; picking one shows its name and numbers', () => {
    ModelViewer.select('TIE_FIGHTER');
    ModelViewer.step(-1);
    assert.equal(ModelViewer.current(), ALL_MODELS[ALL_MODELS.length - 1]);
    ModelViewer.step(1);
    assert.equal(ModelViewer.current(), 'TIE_FIGHTER');
    ModelViewer.select('ESCORT_CARRIER');
    assert.equal(element('modelViewerName').textContent, 'ESCORT CARRIER');
    assert.equal(element('modelViewerGroup').textContent, 'CAPITAL SHIPS');
    assert.match(element('modelViewerStats').innerHTML, /HULL<\/span><span>900/);
    assert.equal(element('modelViewerCount').textContent, `${ALL_MODELS.indexOf('ESCORT_CARRIER') + 1} / ${ALL_MODELS.length}`);
    ModelViewer.select('NOT_A_CRAFT');
    assert.equal(ModelViewer.current(), 'ESCORT_CARRIER');
});
