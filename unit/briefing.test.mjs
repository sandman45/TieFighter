// The mission briefing: the plan played on the map, and the craft shown in 3D.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointAlong, timelineAt, loopLength, clockText, iconNear, HOLD } from '../webGL/js/missionBriefing/tacticalMap.js';
import { craftRoster, craftFacts, CRAFT_NAMES } from '../webGL/js/missionBriefing/craftRoster.js';
import { URLS } from '../webGL/js/campaignMenu/backdropModels.js';
import { showScale, SHOW_BULK, MAX_LENGTH } from '../webGL/js/missionBriefing/craftViewer.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';

const near = (a, b) => Math.abs(a - b) < 1e-9;
const waypoints = { a: { x: 0, y: 0 }, b: { x: 0.3, y: 0 }, c: { x: 0.3, y: 0.1 } };

test('a craft moves along its path at an even speed over every leg, heading the way it goes', () => {
    assert.deepEqual(pointAlong(['a', 'b', 'c'], waypoints, 0), { x: 0, y: 0, angle: 0 });
    const end = pointAlong(['a', 'b', 'c'], waypoints, 1);
    assert.ok(near(end.x, 0.3) && near(end.y, 0.1) && near(end.angle, Math.PI / 2));
    // the path is 0.4 long: halfway is 0.2 along the first leg, three quarters is on the second
    const half = pointAlong(['a', 'b', 'c'], waypoints, 0.5);
    assert.ok(near(half.x, 0.2) && near(half.y, 0));
    const most = pointAlong(['a', 'b', 'c'], waypoints, 0.875);
    assert.ok(near(most.x, 0.3) && near(most.y, 0.05));
    // it waits at the ends before and after, and copes with one waypoint or none
    assert.deepEqual(pointAlong(['a', 'b'], waypoints, -1), { x: 0, y: 0, angle: 0 });
    assert.ok(near(pointAlong(['a', 'b'], waypoints, 2).x, 0.3));
    assert.deepEqual(pointAlong(['c'], waypoints, 0.5), { x: 0.3, y: 0.1, angle: 0 });
    assert.equal(pointAlong(['nowhere'], waypoints, 0.5), null);
});

test('the plan plays on a loop: craft wait for their start, possible ones appear only then', () => {
    const list = Object.entries(waypoints).map(([id, point]) => ({ id, ...point }));
    const timeline = [
        { label: 'FIRST', path: ['a', 'b'], start: 0, duration: 4 },
        { label: 'LATER', path: ['b', 'c'], start: 3, duration: 2, possible: true },
    ];
    assert.equal(loopLength(timeline), 5 + HOLD);
    const at = seconds => timelineAt(timeline, list, seconds);
    assert.deepEqual(at(0).map(icon => icon.entry.label), ['FIRST']);
    assert.ok(near(at(2)[0].x, 0.15) && at(2)[0].moving);
    const appearing = at(3.4).find(icon => icon.entry.label === 'LATER');
    assert.ok(appearing.alpha > 0 && appearing.alpha < 1);
    assert.equal(at(4.5).find(icon => icon.entry.label === 'LATER').alpha, 1);
    assert.ok(near(at(6).find(icon => icon.entry.label === 'FIRST').x, 0.3));   // at its end
    assert.ok(near(at(loopLength(timeline) + 2)[0].x, 0.15));                    // and round again

    assert.equal(clockText(0), 'T+00:00');
    assert.equal(clockText(75.9), 'T+01:15');
    const icons = at(2);
    assert.equal(iconNear(icons, 150 + 5, 3, 1000, 100), icons[0]);   // 0.15 of 1000 wide
    assert.equal(iconNear(icons, 400, 50, 1000, 100), null);
});

test('Mission One\'s briefing: its plan uses its own waypoints and craft, and every craft has a model', () => {
    const { briefing } = campaign.missionOne;
    const ids = new Set(briefing.mapWaypoints.map(waypoint => waypoint.id));
    const roster = craftRoster(campaign.missionOne);
    assert.equal(roster, briefing.craft);
    assert.equal(roster[0].side, 'player');
    assert.equal(roster[0].name, campaign.missionOne.player.name);
    briefing.timeline.forEach(entry => {
        entry.path.forEach(id => assert.ok(ids.has(id), `${entry.label}: ${id}`));
        assert.ok(roster.some(craft => craft.name === entry.craft), entry.label);
    });
    roster.forEach(craft => {
        assert.ok(URLS[craft.name] && CRAFT_NAMES[craft.name], craft.name);
        assert.ok(['player', 'friendly', 'neutral', 'enemy'].includes(craft.side));
    });
    // the escort is possible, and comes after Gold Squadron
    const escort = briefing.timeline.find(entry => entry.craft === 'X_WING');
    assert.ok(escort.possible && escort.start > 0);
});

test('a mission that lists no craft gets them from its ships: its own, its side, then the enemy, possible ones marked', () => {
    const config = { ...campaign.missionOne, briefing: { ...campaign.missionOne.briefing, craft: undefined } };
    const roster = craftRoster(config);
    assert.deepEqual(roster[0], { name: 'TIE_FIGHTER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' });
    const find = (name, status) => roster.find(entry => entry.name === name && (!status || entry.status === status));
    assert.equal(find('Y_WING', 'CONFIRMED').count, 3);
    assert.equal(find('X_WING', 'POSSIBLE').count, 3);
    assert.equal(find('ISD').side, 'friendly');
    assert.equal(find('TRANSPORT').count, 5);
    assert.ok(!roster.slice(1).some(entry => entry.label === 'ALPHA ONE'), 'the pilot once only');
    const sides = roster.map(entry => entry.side);
    assert.deepEqual(sides, [...sides].sort((a, b) => ['player', 'friendly', 'neutral', 'enemy'].indexOf(a) - ['player', 'friendly', 'neutral', 'enemy'].indexOf(b)));

    assert.deepEqual(craftFacts({ name: 'TIE_FIGHTER' }), { title: 'TIE/LN FIGHTER', speed: 100, hull: 100, shields: 0 });
    assert.equal(craftFacts({ name: 'Y_WING' }).speed, 80);
    assert.equal(craftFacts({ name: 'FRIGATE' }).speed, null);   // not in the original's fighter table
});

test('the craft viewer shows flat fighters about as big as the TIE, and nothing longer than fits', () => {
    const bulk = ([x, y, z], scale) => Math.cbrt(x * y * z) * scale;
    const size = ([x, y, z]) => ({ x, y, z });
    // at 6.5 long: a TIE (near a cube), an X-wing (flat, wide), a Y-wing (long and narrow)
    const tie = [5.1, 6.5, 5.6], xwing = [5.6, 1.6, 6.5], ywing = [3.0, 1.3, 6.5];
    assert.ok(Math.abs(bulk(tie, showScale(size(tie))) - SHOW_BULK) < 0.05);
    assert.ok(Math.abs(bulk(xwing, showScale(size(xwing))) - SHOW_BULK) < 0.05);
    assert.ok(showScale(size(xwing)) > 1.3);
    assert.ok(Math.abs(6.5 * showScale(size(ywing)) - MAX_LENGTH) < 1e-9);   // capped
    assert.ok(showScale(size([6.5, 6.5, 6.5])) >= 1);                       // never shrunk
});
