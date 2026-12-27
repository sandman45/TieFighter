// Winning and losing a mission, what the HUD and debrief show, and ships breaking up.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { bar, element, litSegments, logLines, newElement } from './support/page.mjs';
import { THREE, bus, makeShip, record } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import pilots from '../webGL/js/pilot/PilotStore.js';
import MissionObjectives, { getMissionScore } from '../webGL/js/scenes/campaign/MissionObjectives.js';
import MissionFailureManager from '../webGL/js/controls/MissionFailureManager.js';
import ShipBreakup from '../webGL/js/sceneSubjects/ShipBreakup.js';
import { buildChunks } from '../webGL/js/utils/shatterModel.js';
import { initHUD, logMessage, showToast } from '../webGL/js/HUD/hud.js';
import { initDebrief } from '../webGL/js/missionBriefing/missionDebrief.js';

const mission = campaign.missionOne;
const { objectives } = mission;
const met = record('MISSION_OBJECTIVES_MET'), failed = record('MISSION_FAILED');
beforeEach(() => { localStorage.clear(); met.length = failed.length = 0; });

const start = () => MissionObjectives({ config: objectives, playerDesignation: mission.player.designation });
const lose = designation => bus.post('SHIP_DESTROYED', { designation });

test('Mission One is won once the bombers are gone, the transport identified and the shuttle home', () => {
    start();
    lose('GOLD_LEADER');
    bus.post('SHIP_DEPARTED', { designation: 'GOLD_TWO' });
    bus.post('SHIP_DEPARTED', { designation: 'GOLD_THREE' });
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_B' });
    bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
    assert.equal(met.length, 0);
    bus.post('SHUTTLE_DOCKED', { designation: 'TYDERIAN' });
    assert.equal(met.length, 1);
    assert.match(element('mission-toast').textContent, /TYDERIAN|Tyderian/);
    assert.match(element('mission-toast').textContent, /RETURNED WITH THE PRISONERS/);
});

test('kills score, retreats do not, and a replay starts again from nothing', () => {
    start();
    lose('GOLD_LEADER');
    lose('GOLD_LEADER');
    lose('RED_LEADER');   // not one of the objectives
    bus.post('SHIP_DEPARTED', { designation: 'GOLD_TWO' });
    assert.equal(getMissionScore(), 100);
    assert.equal(pilots.getActivePilot().score, 100);
    start();
    assert.equal(getMissionScore(), 0);
    lose('GOLD_LEADER');
    assert.equal(getMissionScore(), 100);   // counted once, not once per play
});

for (const [designation, reason] of [['ALPHA_ONE', 'Your craft was destroyed.'], ['VICTORIOUS', 'Victorious was destroyed.'],
    ['TYDERIAN', 'Tyderian was destroyed.'], ['TRANSPORT_A', 'Transport A was destroyed.']]) {
    test(`losing ${designation} fails the mission, once`, () => {
        start();
        lose('TRANSPORT_B');
        assert.equal(failed.length, 0);
        lose(designation);
        lose('TRANSPORT_A');
        assert.deepEqual(failed, [{ reason, designation }]);
    });
}

test('destroying a craft on your own side is called out, as in the original', () => {
    start();
    const last = () => logLines().at(-1);
    bus.post('SHIP_DESTROYED', { designation: 'ALPHA_TWO', faction: 'IMPERIAL', killedBy: 'ALPHA_ONE' });
    assert.equal(last(), 'YOU HAVE DESTROYED A CRAFT ON YOUR OWN SIDE');
    assert.equal(element('mission-toast').textContent, 'YOU HAVE DESTROYED A CRAFT ON YOUR OWN SIDE');
    showToast('');
    logMessage('MARK');
    bus.post('SHIP_DESTROYED', { designation: 'GOLD_LEADER', faction: 'REBELLION', killedBy: 'ALPHA_ONE' });   // an enemy
    bus.post('SHIP_DESTROYED', { designation: 'ALPHA_THREE', faction: 'IMPERIAL', killedBy: 'GOLD_TWO' });     // not by the player
    bus.post('SHIP_DESTROYED', { designation: 'ALPHA_FOUR', faction: 'IMPERIAL' });                            // nobody's doing
    assert.equal(last(), 'MARK');
    assert.equal(element('mission-toast').textContent, '');
});

test('losing the Star Destroyer after the mission has failed still ends it: there is nowhere left to dock', () => {
    start();
    lose('TYDERIAN');
    lose('VICTORIOUS');
    lose('VICTORIOUS');
    assert.deepEqual(failed.map(post => post.designation), ['TYDERIAN', 'VICTORIOUS']);
    failed.length = 0;
    start();
    lose('ALPHA_ONE');   // the player already gone: nothing more to end
    lose('VICTORIOUS');
    assert.deepEqual(failed.map(post => post.designation), ['ALPHA_ONE']);
    failed.length = 0;
    start();
    bus.post('MISSION_COMPLETE');   // docked and home
    lose('VICTORIOUS');
    assert.equal(failed.length, 0);
});

test('losing the dock ship strands the player, once and unharmed; a mission before this one has no say', () => {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', faction: 'IMPERIAL' });
    const destroyed = record('SHIP_DESTROYED'), stranded = record('PLAYER_STRANDED');
    MissionFailureManager({ playerMesh: player, isdDesignation: 'TYDERIAN' });   // an earlier mission's
    MissionFailureManager({ playerMesh: player, isdDesignation: 'VICTORIOUS' });
    bus.post('MISSION_FAILED', { designation: 'TYDERIAN' });
    assert.equal(stranded.length, 0);
    bus.post('MISSION_FAILED', { designation: 'VICTORIOUS' });
    bus.post('MISSION_FAILED', { designation: 'VICTORIOUS' });
    assert.deepEqual(stranded.map(({ designation, dock }) => [designation, dock]), [['ALPHA_ONE', 'VICTORIOUS']]);
    assert.equal(player.hull, 100);
    assert.equal(destroyed.length, 0);
    // a mission with no dock ship (a jump home) strands nobody
    MissionFailureManager({ playerMesh: player, isdDesignation: undefined });
    bus.post('MISSION_FAILED', {});
    assert.equal(stranded.length, 1);
});

test('HUD bars flash for a hit, not for recharging, and only once however many missions were played', () => {
    const shields = bar('target-shield-bar');
    bar('target-hull-bar');
    for (let mission = 0; mission < 3; mission++) initHUD({ shields: 0, hull: 100 });
    // reading offsetWidth restarts the flash, and makes a browser lay out the page
    let flashes = 0;
    Object.defineProperty(shields, 'offsetWidth', { configurable: true, get: () => { flashes++; return 0; } });
    const target = { userId: 'F1', designation: 'FLASH_ONE', maxShields: 100, hull: 100, maxHull: 100 };
    bus.post('TARGET_CHANGED', { ...target, shields: 50 });
    for (let charge = 50; charge < 60; charge += 0.1) bus.post('TARGET_DAMAGED', { ...target, shields: charge });
    for (let charge = 60; charge > 55; charge -= 0.1) bus.post('TARGET_DAMAGED', { ...target, shields: charge });
    assert.equal(flashes, 0);
    bus.post('TARGET_DAMAGED', { ...target, shields: 35 });
    assert.equal(flashes, 1);
    assert.equal(shields.classList.contains('hit'), true);
    assert.equal(litSegments('target-shield-bar'), 4);
    bus.post('TARGET_CHANGED', { ...target, shields: 10 });   // another ship, not a hit
    assert.equal(flashes, 1);
});

test('HUD bars light one segment per tenth and warn as the hull goes', () => {
    ['shield-bar', 'hull-bar', 'laser-bar', 'target-shield-bar', 'target-hull-bar'].forEach(bar);
    initHUD({ shields: 0, hull: 100 });
    assert.deepEqual([litSegments('shield-bar'), litSegments('hull-bar'), litSegments('laser-bar')], [0, 10, 10]);
    const damage = hull => {
        bus.post('PLAYER_DAMAGED', { shields: 0, maxShields: 0, hull, maxHull: 100 });
        const { classList } = element('hull-bar').children[0];
        return [litSegments('hull-bar'), classList.contains('warning'), classList.contains('critical')];
    };
    assert.deepEqual(damage(71), [8, false, false]);
    assert.deepEqual(damage(50), [5, true, false]);
    assert.deepEqual(damage(1), [1, false, true]);
    assert.deepEqual(damage(0)[0], 0);
    bus.post('WEAPON_ENERGY_CHANGED', { energy: 30, maxEnergy: 100 });
    assert.equal(litSegments('laser-bar'), 3);

    // the target's panel
    const target = { userId: 'R1', designation: 'RED_ONE', faction: 'REBELLION', shields: 50, maxShields: 100, hull: 100, maxHull: 100, speed: 0.25 };
    bus.post('TARGET_CHANGED', target);
    assert.equal(element('target-name').textContent, 'RED_ONE');
    assert.equal(element('target-cargo-readout').textContent, 'UNKNOWN');
    assert.equal(litSegments('target-shield-bar'), 5);
    bus.post('TARGET_DAMAGED', { ...target, userId: 'R2', designation: 'RED_TWO', hull: 10 });
    assert.equal(litSegments('target-hull-bar'), 10);   // some other ship
    bus.post('TARGET_DAMAGED', { ...target, hull: 40 });
    assert.equal(litSegments('target-hull-bar'), 4);
    bus.post('TARGET_IDENTIFIED', { ...target, cargo: 'Spice' });
    assert.equal(element('target-cargo-readout').textContent, 'SPICE');
    assert.equal(element('target-name').classList.contains('hostile'), true);
    bus.post('TARGET_CHANGED', { mesh: null });
    assert.equal(element('target-name').textContent, 'NO TARGET');

    bus.post('WARHEADS_CHANGED', { type: 'TORPEDO', count: 4 });
    assert.equal(element('warhead-readout').textContent, 'TORP 4');
    bus.post('WARHEADS_CHANGED', { type: null, count: 0 });
    assert.equal(element('warhead-readout').textContent, 'NONE');
    bus.post('MISSION_OBJECTIVES_MET');
    assert.match(logLines().at(-1), /RETURN TO ISD VICTORIOUS AND DOCK/);
});

test('notices show for a while and stay in the log, which keeps the last 20', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    for (let i = 1; i <= 25; i++) showToast(`MESSAGE ${i}`, 1000);
    const toast = element('mission-toast');
    assert.equal(toast.textContent, 'MESSAGE 25');
    assert.equal(toast.classList.contains('visible'), true);
    t.mock.timers.tick(1001);
    assert.equal(toast.classList.contains('visible'), false);
    assert.deepEqual([logLines().length, logLines()[0], logLines().at(-1)], [20, 'MESSAGE 6', 'MESSAGE 25']);
});

test('the debrief tells how it ended', () => {
    const button = element('debriefReturnBtn');
    button.cloneNode = () => newElement();
    button.replaceWith = fresh => { button.shown = fresh; };
    let returned = 0;
    initDebrief(mission, 'failure', 'Victorious was destroyed.', { pilotName: 'ALPHA ONE', scoreEarned: 200, totalScore: 900, rank: 'ENSIGN', missionsFlown: 3 }, () => returned++);
    assert.equal(element('debrief-result-header').textContent, 'MISSION FAILED');
    assert.match(element('debrief-text').innerHTML, /Victorious was destroyed\./);
    assert.deepEqual(['score-earned', 'total-score', 'rank', 'missions-flown'].map(id => element(`debrief-${id}`).textContent), ['+200', 900, 'ENSIGN', 3]);
    button.shown.listeners.click[0]();
    assert.equal(returned, 1);
    initDebrief(mission, 'success');
    assert.equal(element('debrief-result-header').textContent, 'MISSION SUCCESSFUL');
    assert.match(element('debrief-text').innerHTML, /interrogated the prisoners/);
});

test('a model is cut into chunks that together have every one of its triangles', () => {
    const ship = new THREE.Group();
    ship.name = 'KNOT';
    ship.add(new THREE.Mesh(new THREE.TorusKnotBufferGeometry(10, 3, 100, 8), new THREE.MeshBasicMaterial()));
    ship.position.set(5, 6, 7);
    const chunks = buildChunks(ship, 8, material => material);
    assert.ok(chunks.length > 1 && chunks.length <= 8);
    const corners = chunks.flatMap(({ group }) => group.children.map(part => part.geometry.index.count)).reduce((a, b) => a + b);
    assert.equal(corners, ship.children[0].geometry.index.count);
    // and they start out where the ship was
    const all = new THREE.Box3();
    chunks.forEach(({ group }) => { group.updateMatrixWorld(true); all.expandByObject(group); });
    assert.ok(all.getCenter(new THREE.Vector3()).distanceTo(new THREE.Box3().setFromObject(ship).getCenter(new THREE.Vector3())) < 0.5);
});

// the destroyed player ship either explodes at once or spins out of control first, at random
function playerDies(t, roll) {
    const scene = new THREE.Scene();
    const player = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_ONE', powerManaged: true });
    const sounds = [];
    const breakup = ShipBreakup(scene, { playSound: name => sounds.push(name) }, new THREE.PerspectiveCamera(), { playerSpins: true });
    const spins = record('SHIP_SPINNING');
    let time = 0;
    const run = seconds => { for (const end = time + seconds; time < end; time += 1 / 30) breakup.update(time); };
    run(0.5);
    const next = [roll, 0], random = Math.random;   // the choice, then the shortest spin
    t.mock.method(Math, 'random', () => (next.length ? next.shift() : random()));
    t.mock.method(console, 'error', message => assert.fail(message));
    lose('ALPHA_ONE');
    scene.remove(player);
    return { scene, sounds, spins, run };
}

test('the destroyed player ship can explode at once', t => {
    const { scene, sounds, spins, run } = playerDies(t, 0.99);
    assert.equal(spins.length, 0);
    assert.equal(sounds.length, 1);
    assert.ok(scene.children.filter(child => child.isGroup).length > 1);   // its pieces
    run(12);
    assert.equal(scene.children.length, 0);   // all burnt out and cleared away
});

test('or spin out of control first, for the time it announces', t => {
    const { sounds, spins, run } = playerDies(t, 0);
    assert.deepEqual(spins, [{ designation: 'ALPHA_ONE', seconds: 4 }]);
    run(3.8);
    assert.equal(sounds.length, 0);
    run(0.4);
    assert.equal(sounds.length, 1);
});
