// The MODEL VIEWER screen: every craft in the game, by kind, with its numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { URLS } from '../webGL/js/campaignMenu/backdropModels.js';
import { CRAFT_NAMES } from '../webGL/js/missionBriefing/craftRoster.js';
import ModelViewer, { MODEL_GROUPS, ALL_MODELS, craftDetails } from '../webGL/js/modelViewer/ModelViewerScreen.js';

test('the model viewer lists every model once, each with a name', () => {
    assert.deepEqual([...ALL_MODELS].sort(), Object.keys(URLS).sort());
    assert.equal(new Set(ALL_MODELS).size, ALL_MODELS.length);
    ALL_MODELS.forEach(name => assert.ok(CRAFT_NAMES[name], name));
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
