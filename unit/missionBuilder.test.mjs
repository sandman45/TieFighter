// The mission builder (webGL/js/missionBuilder/): its document is a mission
// config, so every hand-made mission must survive being opened and saved; its
// checks; AUTO's briefing and radio; where custom missions are kept; and the
// engine pieces it added (several planets, the survive objective).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bus, record } from './support/world.mjs';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import {
    newDraft, fromMission, toMission, validate, withShips, shipsOf, craftTemplates, newCraft, freeDesignation,
    namedCraft, isCustomKey, keyFor, CUSTOM_PREFIX, removeCraft,
} from '../webGL/js/missionBuilder/missionDraft.js';
import writer, { briefing, radio, groups, label, arrivalTime, standingOf } from '../webGL/js/missionBuilder/missionWriter.js';
import customMissions from '../webGL/js/missionBuilder/customMissions.js';
import { craftRoster } from '../webGL/js/missionBriefing/craftRoster.js';
import { mapSize, planetsOf } from '../webGL/js/utils/mapBounds.js';
import MissionObjectives from '../webGL/js/scenes/campaign/MissionObjectives.js';
import events from '../webGL/js/eventBus/events.js';

const handMade = Object.entries(campaign).filter(([key]) => !isCustomKey(key));
const templates = craftTemplates(Object.fromEntries(handMade));
const strip = mission => { const { builder, key, ...rest } = mission; return rest; };

test('every hand-made mission opens in the builder and saves back unchanged', () => {
    assert.ok(handMade.length >= 14);
    for (const [key, mission] of handMade) {
        const draft = fromMission(mission, { title: mission.title });
        assert.ok(isCustomKey(draft.key), key);
        assert.equal(draft.builder.auto.briefing, false, key);
        assert.equal(draft.builder.auto.radio, false, key);
        // compiled with the writer too: AUTO is off, and a hand-made briefing has all it needs
        for (const compiled of [toMission(draft), toMission(draft, writer)]) {
            assert.deepEqual(strip(compiled), strip({ ...mission, key: draft.key }), key);
        }
    }
});

test('a new mission is complete and passes its own checks', () => {
    const draft = newDraft({ title: 'Ambush at Nav 1', templates });
    assert.equal(draft.key, `${CUSTOM_PREFIX}ambush_at_nav_1`);
    const mission = toMission(draft, writer);
    const { ok, errors } = validate(mission);
    assert.ok(ok, errors.join('\n'));
    assert.equal(mission.player.designation, 'ALPHA_1');
    assert.ok(mission.imperials.every(ship => ship.faction === 'IMPERIAL'));
    assert.ok(mission.rebels.every(ship => ship.faction !== 'IMPERIAL'));
    // the VSD the campaign's size (learned from the hand-made missions)
    assert.equal(shipsOf(mission).find(ship => ship.name === 'VSD').scale, templates.VSD.scale);
    // and it plays through the briefing's roster
    assert.ok(craftRoster(mission).some(entry => entry.side === 'player' && entry.name === 'TIE_FIGHTER'));
});

test('the checks catch a missing player, a repeated designation, a craft named but not there, and the map edge', () => {
    const base = toMission(newDraft({ templates }), writer);
    const ships = shipsOf(base);
    const without = withShips(base, ships.map(ship => { const { playerName, ...rest } = ship; return rest; }));
    assert.ok(validate(without).errors.some(error => /player/.test(error)));
    const twice = withShips(base, [...ships, { ...ships[3] }]);
    assert.ok(validate(twice).errors.some(error => /Two craft are called RED_1/.test(error)));
    const ghost = withShips(base, ships.map(ship => (ship.designation === 'RED_1' ? { ...ship, arrival: { when: { destroyed: ['GHOST'] } } } : ship)));
    assert.ok(validate(ghost).errors.some(error => /GHOST/.test(error)));
    const far = withShips(base, ships.map(ship => (ship.designation === 'NAV_1' ? { ...ship, position: { x: 3400, y: 40, z: 0 } } : ship)));
    assert.ok(validate(far).errors.some(error => /NAV_1 is less than 500/.test(error)));
    const endless = { ...base, objectives: { ...base.objectives, dockDesignation: undefined } };
    assert.ok(validate(endless).errors.some(error => /no ending/.test(error)));
    const aimless = { ...base, objectives: { ...base.objectives, destroyDesignations: [] } };
    assert.ok(validate(aimless).errors.some(error => /no primary/.test(error)));
    assert.ok(validate({ ...aimless, objectives: { ...aimless.objectives, surviveSeconds: 120 } }).ok);
    // every craft a hand-made mission names is in it
    for (const [key, mission] of handMade) {
        const names = new Set(shipsOf(mission).map(ship => ship.designation));
        namedCraft(mission).forEach(({ name, where }) => assert.ok(names.has(name), `${key}: ${where} ${name}`));
    }
});

test('new craft and flight groups get free designations and their type\'s size', () => {
    const ships = [{ designation: 'RED_1' }, { designation: 'RED_2' }];
    assert.equal(freeDesignation(ships, 'red'), 'RED_3');
    assert.equal(freeDesignation(ships, 'Blue Squadron'), 'BLUE_SQUADRON_1');
    const isd = newCraft('ISD', { faction: 'IMPERIAL', templates });
    assert.equal(isd.scale, templates.ISD.scale);
    assert.equal(isd.faction, 'IMPERIAL');
    assert.equal(keyFor('Hello, World!'), 'missionCustom_hello_world');
});

test('AUTO writes the briefing from what was built: map, plan and pages', () => {
    const draft = newDraft({ templates });
    // Red flight jumps in at 30 s; a neutral freighter is at peace with us
    const ships = shipsOf(draft).map(ship => (ship.designation.startsWith('RED_') ? { ...ship, arrival: { when: { at: 30 }, toward: 'ALPHA_1' } } : ship));
    const mission = withShips({ ...draft, truces: [{ sides: ['IMPERIAL', 'RIPOBLUS'], until: { attacked: ['ASBO_1'] } }] },
        [...ships, { ...newCraft('FREIGHTER', { designation: 'ASBO_1', faction: 'RIPOBLUS', templates }), position: { x: 300, y: 40, z: 0 } }]);
    const written = briefing(mission);
    assert.ok(written.mapWaypoints.every(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1));
    const byId = Object.fromEntries(written.mapWaypoints.map(point => [point.id, point]));
    assert.equal(byId.start.type, 'player');
    assert.equal(byId.red.type, 'target');
    assert.equal(byId.red.primary, true);
    assert.equal(byId.protector.type, 'friendly');
    assert.equal(byId.nav.type, 'nav');
    assert.equal(byId.asbo.type, 'neutral');
    assert.equal(written.flightPath[0], 'start');
    assert.ok(written.flightPath.includes('red'));
    assert.equal(written.flightPath[written.flightPath.length - 1], 'protector');
    // Red comes at 30 s: a minute is two seconds of the plan
    const red = written.timeline.find(entry => entry.craft === 'X_WING');
    assert.equal(red.start, 1);
    assert.equal(red.possible, true);
    assert.match(written.topics.objectives.text, /Destroy .*X-W RED.*\(3\)/);
    assert.match(written.topics.objectives.text, /VSD PROTECTOR/);
    assert.match(written.topics.threats.text, /arriving after 30 s/);
    assert.match(written.topics.situation.text, /FRT ASBO/);
    assert.match(written.topics.craft.text, /TIE\/LN FIGHTER/);
    // a new draft has its officer; the writer gives one only to a mission without
    assert.equal(draft.briefing.officer.name, 'ADM. THRAWN');
    assert.equal(written.officer, undefined);
    assert.equal(briefing({ ...mission, briefing: {} }).officer.name, 'ADM. THRAWN');
    // the groups and their names as the original's CMD gives them
    assert.equal(label({ name: 'MOD_CORVETTE', designation: 'FALX' }), 'M/CRV FALX');
    assert.equal(groups(mission).find(group => group.id === 'red').ships.length, 3);
    assert.equal(arrivalTime({ arrival: { when: { at: 30, delay: 5 } } }), 35);
    assert.equal(arrivalTime({ arrival: { when: { destroyed: ['X'] } } }), null);
    assert.equal(standingOf(mission, 'RIPOBLUS'), 'neutral');
    assert.equal(standingOf(mission, 'REBELLION'), 'enemy');
});

test('AUTO radio: arrivals, a protected ship in trouble, losses and the way home', () => {
    const draft = newDraft({ templates });
    const ships = shipsOf(draft).map(ship => (ship.designation.startsWith('RED_') ? { ...ship, arrival: { when: { at: 30 } } } : ship));
    const mission = withShips({ ...draft, objectives: { ...draft.objectives, destroyDesignations: ['RED_1', 'RED_2', 'RED_3', 'NAV_1'] } }, ships);
    const messages = radio(mission);
    const said = when => messages.filter(message => JSON.stringify(message.when) === JSON.stringify(when)).map(message => message.text);
    assert.deepEqual(said({ arrived: ['RED_1'] }), ['Enemy X-W RED entering the area!']);
    assert.deepEqual(said({ attacked: ['PROTECTOR'] }), ['VSD PROTECTOR is under attack!']);
    assert.deepEqual(said({ destroyed: ['RED_1', 'RED_2', 'RED_3', 'NAV_1'], count: 2 }), ['Enemy forces have taken 50% losses']);
    assert.deepEqual(said({ objectivesMet: true, delay: 4 }), ['Return to VSD PROTECTOR and dock']);
    // AUTO's radio, then the builder's own lines
    const compiled = toMission({ ...mission, builder: { ...mission.builder, radio: [{ text: 'Mine', when: { at: 5 } }] } }, writer);
    assert.equal(compiled.messages[compiled.messages.length - 1].text, 'Mine');
    assert.ok(validate(compiled).ok, validate(compiled).errors.join('\n'));
    // and off AUTO, the mission's own messages stay as they are
    const manual = toMission({ ...mission, messages: [{ text: 'Hand', when: { at: 1 } }], builder: { ...mission.builder, auto: { briefing: true, radio: false } } }, writer);
    assert.deepEqual(manual.messages.map(message => message.text), ['Hand']);
});

test('deleting the only craft a trigger names leaves it met at once: a warning says so', () => {
    const draft = newDraft({ templates });
    const ships = shipsOf(draft).map(ship => (ship.designation === 'RED_1' ? { ...ship, arrival: { when: { destroyed: ['NAV_1'] } } } : ship));
    const mission = toMission(withShips(draft, ships), writer);
    assert.deepEqual(validate(mission).warnings.filter(text => /empty list/.test(text)), []);
    const without = removeCraft(mission, 'NAV_1');
    assert.deepEqual(without.rebels.find(ship => ship.designation === 'RED_1').arrival.when, { destroyed: [] });
    assert.deepEqual(validate(without).warnings.filter(text => /empty list/.test(text)), ["RED_1's arrival waits on an empty list of craft, so it happens at once."]);
});

test('custom missions are kept in the browser and in the repo, and the game finds them by key', async () => {
    localStorage.clear();
    const mission = toMission(newDraft({ title: 'Kept', templates }), writer);
    customMissions.saveInBrowser(mission);
    assert.equal(campaign[mission.key].title, 'Kept');
    // filled in from the craft table, as campaign.js fills its own; the saved copy is left as it was
    const player = campaign[mission.key].imperials.find(ship => ship.playerName);
    assert.equal(player.hull, 100);
    assert.equal(campaign[mission.key].player.hull, 100);
    assert.equal(customMissions.get(mission.key).imperials.find(ship => ship.playerName).hull, undefined);
    assert.deepEqual(customMissions.list().map(entry => [entry.key, entry.browser, entry.repo]), [[mission.key, true, false]]);
    // the repo's, from its index
    const repoMission = { ...toMission(newDraft({ title: 'Shipped', templates }), writer) };
    const files = { './missions/index.json': { missions: [repoMission.key] }, [`./missions/${repoMission.key}.json`]: repoMission };
    const fetchFile = async url => ({ ok: !!files[url], json: async () => files[url] });
    await customMissions.loadRepo(fetchFile);
    assert.deepEqual(customMissions.list().map(entry => entry.title), ['Kept', 'Shipped']);
    assert.equal(campaign[repoMission.key].title, 'Shipped');
    // the server says no (the live site): the save stays in the browser only
    assert.equal(await customMissions.saveInRepo(mission, async () => ({ ok: false })), false);
    const sent = [];
    assert.equal(await customMissions.saveInRepo(mission, async (url, options) => { sent.push([url, options.method]); return { ok: true }; }), true);
    assert.deepEqual(sent, [[`/dev/missions/${mission.key}`, 'PUT']]);
    customMissions.removeFromBrowser(mission.key);
    assert.equal(campaign[mission.key].title, 'Kept');   // still the repo's
    await customMissions.removeFromRepo(mission.key, async () => ({ ok: true }));
    assert.equal(campaign[mission.key], undefined);
    delete campaign[repoMission.key];
});

test('a survive objective is met once the mission clock reaches it', () => {
    const met = record(events.MISSION_OBJECTIVES_MET);
    const objectives = MissionObjectives({ config: { surviveSeconds: 60 }, playerDesignation: 'ALPHA_1' });
    objectives.update(100);
    objectives.update(159);
    assert.equal(met.length, 0);
    objectives.update(160);
    assert.equal(met.length, 1);
    objectives.update(200);
    assert.equal(met.length, 1);
});

test('a backdrop can have several planets, and the map stops short of the nearest', () => {
    const backdrop = { planet: { radius: 500, at: [0, -9000, 0] }, planets: [{ radius: 400, at: [0, -1300, 0] }, { radius: 900, at: [0, 0, -8000], distant: true }] };
    assert.equal(planetsOf(backdrop).length, 3);
    assert.equal(planetsOf({}).length, 0);
    assert.equal(mapSize({ x: 5000, y: 5000, z: 3000 }, { backdrop }).z, 2 * (900 - 100));
});

// the builder's missions in the repo (webGL/missions) ship with the game
test('every mission in webGL/missions is listed, named by its key, and fit to fly', async () => {
    const fs = await import('node:fs');
    const dir = new URL('../webGL/missions/', import.meta.url);
    const { missions } = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8'));
    const files = fs.readdirSync(dir).filter(name => name !== 'index.json');
    assert.deepEqual(files.map(name => name.replace(/\.json$/, '')).sort(), [...missions].sort());
    missions.forEach(key => {
        const mission = JSON.parse(fs.readFileSync(new URL(`${key}.json`, dir), 'utf8'));
        assert.equal(mission.key, key);
        assert.ok(isCustomKey(key), key);
        const { ok, errors } = validate(mission);
        assert.ok(ok, `${key}: ${errors.join('; ')}`);
    });
});
