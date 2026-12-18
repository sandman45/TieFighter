// What is kept between visits, and the small shared pieces.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import pilots from '../webGL/js/pilot/PilotStore.js';
import settings from '../webGL/js/settings/SettingsStore.js';
import storage from '../webGL/js/localStorage/localStorage.js';
import sceneConfig from '../webGL/sceneConfig.js';
import bus from '../webGL/js/eventBus/EventBus.js';
import FiniteStateMachine from '../webGL/js/ai/FiniteStateMachine.js';

beforeEach(() => localStorage.clear());

test('storage keeps values under the game\'s name and survives damaged ones', t => {
    storage.setItem('A', { b: [1, 2] });
    assert.deepEqual(storage.getItem('A'), { b: [1, 2] });
    assert.notEqual(localStorage.getItem('TIE_FIGHTER:A'), null);
    storage.removeItem('A');
    assert.equal(storage.getItem('A'), null);
    t.mock.method(console, 'log', () => {});
    localStorage.setItem('TIE_FIGHTER:A', '{broken');
    assert.equal(storage.getItem('A'), null);
});

test('a first visit gets a default pilot, and keeps it', () => {
    const pilot = pilots.getActivePilot();
    assert.deepEqual([pilot.name, pilot.score, pilot.rank], ['ALPHA ONE', 0, 'FLT. CADET']);
    assert.equal(pilots.getActivePilot().id, pilot.id);
    assert.equal(pilots.getPilots().length, 1);
});

test('the original\'s six ranks, and score alone never promotes', () => {
    assert.deepEqual(pilots.RANKS, ['FLT. CADET', 'FLT. OFFICER', 'LIEUTENANT', 'CAPTAIN', 'COMMANDER', 'GENERAL']);
    for (let i = 0; i < 50; i++) pilots.awardKillScore();
    assert.equal(pilots.getActivePilot().rank, 'FLT. CADET');
});

test('score and missions go to the active pilot only', () => {
    const first = pilots.getActivePilot();
    const second = pilots.createPilot();   // and becomes active
    assert.equal(pilots.awardKillScore(), 100);
    assert.equal(pilots.awardMissionCompleteBonus(), 500);
    pilots.incrementMissionsFlown();
    const active = pilots.getActivePilot();
    assert.deepEqual([active.id, active.score, active.missionsFlown, active.rank], [second.id, 600, 1, 'FLT. CADET']);
    pilots.setActivePilotId(first.id);
    assert.equal(pilots.getActivePilot().score, 0);
});

test('a pilot can be renamed, to 20 letters at most, and given a portrait', () => {
    const { id } = pilots.getActivePilot();
    pilots.renamePilot(id, 'A'.repeat(30));
    pilots.setPilotPortrait(id, 'tie-pilot-3');
    assert.equal(pilots.getActivePilot().name, 'A'.repeat(20));
    assert.equal(pilots.getActivePilot().portraitId, 'tie-pilot-3');
    pilots.renamePilot('nobody', 'X');
    assert.equal(pilots.getPilots().length, 1);
});

test('deleting pilots: another takes over, and the last is replaced by a new one', () => {
    const first = pilots.getActivePilot();
    const second = pilots.createPilot();
    pilots.deletePilot(second.id);
    assert.equal(pilots.getActivePilot().id, first.id);
    pilots.deletePilot(first.id);
    const fresh = pilots.getActivePilot();
    assert.notEqual(fresh.id, first.id);
    assert.equal(fresh.name, 'ALPHA ONE');
});

test('sound settings are kept and scale the game\'s own volumes', () => {
    assert.equal(settings.getSettings().musicVolumePct, 50);
    settings.setMusicVolumePct(100);
    settings.setSfxVolumePct(25);
    settings.setSfxEnabled(false);
    const { musicVolume, sfxVolume } = sceneConfig.audio;
    assert.deepEqual(settings.getAudioConfig(), { music: true, musicVolume, sfx: false, sfxVolume: sfxVolume * 0.25 });
});

test('events reach every subscriber to that event, and no others', () => {
    const heard = [];
    bus.subscribe('TEST_A', value => heard.push(['first', value]));
    bus.subscribe('TEST_A', value => heard.push(['second', value]));
    bus.subscribe('TEST_B', () => heard.push('wrong'));
    bus.post('TEST_A', 7);
    bus.post('TEST_NOBODY');
    assert.deepEqual(heard, [['first', 7], ['second', 7]]);
});

test('a state machine runs exit, then enter, then the new state\'s update', () => {
    const calls = [];
    const state = name => ({
        enter() { calls.push(`${name} enter`); }, exit() { calls.push(`${name} exit`); }, update() { calls.push(`${name} update`); },
    });
    const machine = new FiniteStateMachine({ a: state('a'), b: state('b'), empty: {} }, 'a');
    machine.transition('b');
    machine.update();
    machine.transition('empty');
    machine.update();
    assert.deepEqual(calls, ['a enter', 'a exit', 'b enter', 'b update', 'b exit']);
    assert.equal(machine.state, 'empty');
});

test('the briefing layout is WIDE until set otherwise, and only to a layout there is', () => {
    assert.equal(settings.getSettings().briefingLayout, 'wide');
    settings.setBriefingLayout('classic');
    assert.equal(settings.getSettings().briefingLayout, 'classic');
    settings.setBriefingLayout('sideways');
    assert.equal(settings.getSettings().briefingLayout, 'wide');
});
