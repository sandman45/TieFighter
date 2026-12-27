// The debrief's mission statistics: every craft's kills, hits and fate
// (scenes/campaign/MissionStats.js) and how the debrief shows them
// (missionBriefing/missionStatsView.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, bus, makeShip } from './support/world.mjs';
import MissionStats, { missionStats } from '../webGL/js/scenes/campaign/MissionStats.js';
import { missionStatsMarkup, fateText } from '../webGL/js/missionBriefing/missionStatsView.js';

function battle() {
    const scene = new THREE.Scene();
    const ship = (designation, name, faction, fields = {}) => makeShip(scene, { designation, name, faction, maxHull: 100, ...fields });
    const ships = [
        ship('ALPHA_1', 'TIE_FIGHTER', 'IMPERIAL', { playerName: 'PLAYER1' }),
        ship('ALPHA_2', 'TIE_FIGHTER', 'IMPERIAL'),
        ship('PROTECTOR', 'VSD', 'IMPERIAL'),
        ship('RED_1', 'X_WING', 'REBELLION'),
        ship('RED_2', 'X_WING', 'REBELLION'),
        ship('RED_3', 'X_WING', 'REBELLION'),
        ship('GOLD_1', 'Y_WING', 'REBELLION', { arrived: false, visible: false }),
        ship('ASBO_1', 'FREIGHTER', 'NEUTRAL'),
    ];
    const stats = MissionStats({ ships, player: ships[0] });
    return { ships, stats };
}

test('it keeps who destroyed whom, the hits each landed, and how each one ended', () => {
    const { ships, stats } = battle();
    stats.update(10);
    bus.post('SHOT_HIT', { shooterId: 'ALPHA_1', designation: 'RED_1' });
    bus.post('SHOT_HIT', { shooterId: 'ALPHA_1', designation: 'RED_1' });
    bus.post('SHOT_HIT', { shooterId: 'RED_2', designation: 'ALPHA_2' });
    bus.post('SHIP_DESTROYED', { designation: 'RED_1', faction: 'REBELLION', killedBy: 'ALPHA_1', killer: 'ALPHA_1' });
    bus.post('SHIP_DESTROYED', { designation: 'ALPHA_2', faction: 'IMPERIAL', killedBy: 'RED_2', killer: 'RED_2' });
    bus.post('SHIP_DESTROYED', { designation: 'RED_2', faction: 'REBELLION', killedBy: 'PROTECTOR', killer: 'PROTECTOR' });
    bus.post('SHIP_DEPARTED', { designation: 'RED_3', faction: 'REBELLION' });
    bus.post('SHIP_DESTROYED', { designation: 'ASBO_1', faction: 'NEUTRAL', crashed: true });
    ships[0].hull = 60;
    stats.update(130);

    const summary = missionStats();
    assert.equal(summary.seconds, 120);
    assert.deepEqual(summary.enemy, { total: 3, destroyed: 2, byPlayer: 1, fled: 1, captured: 0, disabled: 0 });
    assert.deepEqual(summary.allies, { total: 2, lost: 1, lostNames: ['ALPHA_2'] });
    assert.deepEqual(summary.neutral, { total: 1, destroyed: 1 });
    const by = designation => summary.craft.find(entry => entry.designation === designation);
    assert.deepEqual(by('ALPHA_1').kills, ['RED_1']);
    assert.equal(by('ALPHA_1').hits, 2);
    assert.deepEqual(by('PROTECTOR').kills, ['RED_2']);
    assert.equal(by('GOLD_1').fate, 'absent', 'never came: not counted');
    assert.equal(fateText({ ...by('ALPHA_2') }), 'DESTROYED BY RED 2');
    assert.equal(fateText({ ...by('RED_1'), youAre: 'ALPHA_1' }), 'DESTROYED BY YOU');
    assert.equal(fateText(by('ASBO_1')), 'DESTROYED IN A COLLISION');
    assert.equal(fateText(by('RED_3')), 'JUMPED OUT');
    assert.equal(fateText(by('ALPHA_1')), 'SURVIVED (HULL 60%)');

    const html = missionStatsMarkup(summary, { laserShots: 10, laserHits: 4 });
    assert.match(html, /ENEMY CRAFT DESTROYED \(BY YOU\)[^]*2 \(1\) OF 3/);
    assert.match(html, /FRIENDLY CRAFT LOST[^]*1 OF 2 — ALPHA 2/);
    assert.match(html, /4 OF 10 \(40%\)/);
    assert.match(html, /KILLS/);
    assert.match(html, /EVERY CRAFT \(7\)/);
    assert.ok(!html.includes('GOLD 1'), 'the Y-wing that never came is left out');
    assert.equal(missionStatsMarkup(null), '');
});

test('a captured or docked craft is counted so, and one destroyed later stays destroyed', () => {
    const { stats } = battle();
    bus.post('SHIP_DISABLED', { designation: 'RED_1' });
    bus.post('SHIP_CAPTURED', { designation: 'RED_1', faction: 'IMPERIAL' });
    bus.post('SHIP_DEPARTED', { designation: 'ALPHA_2', faction: 'IMPERIAL', docked: 'PROTECTOR' });
    bus.post('SHIP_DESTROYED', { designation: 'RED_2', faction: 'REBELLION', killedBy: 'ALPHA_1', killer: 'ALPHA_1' });
    bus.post('SHIP_DEPARTED', { designation: 'RED_2', faction: 'REBELLION' });
    const summary = stats.summary();
    const by = designation => summary.craft.find(entry => entry.designation === designation);
    assert.equal(by('RED_1').fate, 'captured');
    assert.equal(fateText(by('ALPHA_2')), 'DOCKED WITH PROTECTOR');
    assert.equal(by('RED_2').fate, 'destroyed');
    assert.equal(summary.enemy.captured, 1);
});

test('the player\'s own fate says what with, what they hit, or that they were stranded', () => {
    const fate = post => { const { stats } = battle(); post(); return fateText({ ...stats.summary().player, youAre: 'ALPHA_1' }); };
    const lost = fields => () => bus.post('SHIP_DESTROYED', { designation: 'ALPHA_1', faction: 'IMPERIAL', ...fields });
    const strand = () => bus.post('PLAYER_STRANDED', { designation: 'ALPHA_1', dock: 'FOGGER', dockName: 'FRG FOGGER' });
    assert.equal(fate(lost({ killedBy: 'RED_1', killer: 'RED_1', weapon: 'TORPEDO' })), 'DESTROYED BY RED 1 (PROTON TORPEDO)');
    assert.equal(fate(lost({ crashed: true, collidedWith: 'PROTECTOR' })), 'DESTROYED IN A COLLISION WITH PROTECTOR');
    assert.equal(fate(strand), 'STRANDED: FOGGER LOST');
    assert.equal(fate(() => { strand(); lost({ killedBy: 'RED_1', killer: 'RED_1', weapon: 'LASER' })(); }), 'DESTROYED BY RED 1 (LASER)');
});
