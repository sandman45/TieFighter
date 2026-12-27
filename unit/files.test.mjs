// The configuration and the files it needs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, openSync, readSync, closeSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import sceneConfig from '../webGL/sceneConfig.js';
import portraits from '../webGL/js/pilot/portraits.js';
import { Model } from '../webGL/js/utils/ModelLoader.js';
import { parseConfiguration } from '../webGL/js/utils/SceneConfigUtils.js';
import { warheadLoadout } from '../webGL/js/data/warheadStats.js';
import { mapSize, PLANET_CLEARANCE } from '../webGL/js/utils/mapBounds.js';

// how near a ship, its route or its patrol may come to a map's edge
const EDGE_ROOM = 500;
import { namedIn } from '../webGL/js/scenes/campaign/missionTriggers.js';

const webGL = path => fileURLToPath(new URL(`../webGL/${path}`, import.meta.url));
const source = path => readFileSync(webGL(path), 'utf8');
const active = Object.entries(campaign).filter(([, mission]) => mission.active);

test('every ship model the game names is there', () => {
    const named = new Set([...Object.values(Model), ...source('js/utils/Manager.js').match(/models\/[^"']+\.glb/g),
        ...source('js/campaignMenu/backdropModels.js').match(/models\/[^"']+\.glb/g)]);
    for (const model of named) {
        const start = Buffer.alloc(4), file = openSync(webGL(model), 'r');
        readSync(file, start, 0, 4, 0);
        closeSync(file);
        assert.equal(start.toString('latin1'), 'glTF', model);
    }
});

test('every sound and pilot portrait the game names is there', () => {
    const sounds = source('js/utils/Audio.js').match(/assets\/audio\/[^"']+\.mp3/g);
    assert.ok(sounds.length > 10);
    for (const sound of sounds) assert.ok(statSync(webGL(sound)).size > 1000, sound);
    for (const { src } of portraits) assert.ok(existsSync(webGL(src)), src);
});

test('three.js is the same version here as in the game', () => {
    const { version } = JSON.parse(readFileSync(new URL('../node_modules/three/package.json', import.meta.url)));
    assert.equal(version.split('.')[1], source('js/HUD/hud.js').match(/threejs\/r(\d+)\//)[1]);
});

for (const [key, mission] of active) {
    const ships = [...mission.imperials, ...mission.rebels];
    const names = ships.map(ship => ship.designation);

    test(`${key}: every ship is complete and has its own designation`, () => {
        assert.equal(new Set(names).size, names.length);
        for (const ship of ships) {
            assert.ok(Model[ship.name], `${ship.designation}: model ${ship.name}`);
            for (const value of ['hull', 'shields', 'speed', 'rollSpeed', 'scale']) {
                assert.equal(typeof ship[value], 'number', `${ship.designation}: ${value}`);
            }
            if (ship.warhead && ship.warhead !== 'NONE') {
                assert.ok(warheadLoadout(ship.name, ship.warhead, ship.launchers).count > 0, `${ship.designation}: ${ship.warhead}`);
            }
        }
    });

    test(`${key}: objectives and scripts name ships that are in the mission`, () => {
        const { destroyDesignations = [], protectDesignations = [], inspectDesignations = [], escortDesignations = [],
            arriveDesignations = [], dockDesignation, secondary = [], bonus = [], noEscape = [], fallbackDock, keep = [], boarding = [], complete = [] } = mission.objectives;
        const goalNames = [...secondary, ...bonus].flatMap(goal =>
            ['destroy', 'inspect', 'survive', 'killedByPlayer', 'captured', 'aboard'].flatMap(kind => goal[kind] || []));
        const named = [mission.player.designation, dockDesignation, ...destroyDesignations, ...protectDesignations,
            ...inspectDesignations, ...escortDesignations, ...arriveDesignations, ...goalNames, ...noEscape,
            fallbackDock && fallbackDock.designation, ...[...keep, ...complete].flatMap(group => group.designations),
            ...boarding.flatMap(({ by, target }) => [by, target]),
            ...(mission.messages || []).flatMap(message => namedIn(message.when)),
            ...(mission.truces || []).flatMap(truce => namedIn(truce.until)),
            ...ships.flatMap(ship => [ship.homeDesignation, ship.dockTarget, ship.spawnTrigger, ship.escortTarget,
                ship.disableTarget, ship.board && ship.board.target, ship.rearm && ship.rearm.target,
                ship.arrival && ship.arrival.near && ship.arrival.near.target, ship.wingman && ship.wingman.leader, ship.dockAt, ship.arrival && ship.arrival.from,
                ship.escort && ship.escort.target, ship.escort && ship.escort.holdOff && ship.escort.holdOff.from,
                ...[].concat(ship.attackTarget || []),
                ...(ship.arrival ? namedIn(ship.arrival.when) : []), ...namedIn(ship.withdraw), ...(ship.hunt || []),
                ...(ship.arrival && typeof ship.arrival.toward === 'string' ? [ship.arrival.toward] : []),
                ...(ship.retreatIfLeaderLost ? [ship.retreatIfLeaderLost.leader, ...ship.retreatIfLeaderLost.wingmen] : [])])]
            .filter(Boolean);
        for (const name of named) assert.ok(names.includes(name), name);
    });

    test(`${key}: every ship starts and flies well inside the map, away from its edges`, () => {
        // a mission can have a bigger map, and one with a planet a lower ceiling
        const size = mapSize(sceneConfig.floor.size, mission);
        const room = ([x, y = 0, z]) => Math.min(size.x / 2 - Math.abs(x), size.y / 2 - Math.abs(z), size.z / 2 - Math.abs(y));
        for (const { designation, position, route = [], patrol = [] } of ships) {
            assert.ok(room([position.x, position.y, position.z]) >= EDGE_ROOM, `${designation}: ${room([position.x, position.y, position.z])} from an edge`);
            for (const point of [...route, ...patrol]) {
                const [x, y, z] = Array.isArray(point) ? point : [point.x, point.y, point.z];
                assert.ok(room([x, y, z]) >= EDGE_ROOM, `${designation} route: ${room([x, y, z])} from an edge`);
            }
        }
    });
}

test('a scene configuration is copied, and refused without its floor or weapons', () => {
    const copy = parseConfiguration(sceneConfig);
    copy.floor.size.x = 1;
    assert.notEqual(sceneConfig.floor.size.x, 1);
    assert.throws(() => parseConfiguration({ weapons: [] }), /floor not defined/);
    assert.throws(() => parseConfiguration({ floor: {} }), /weapons not defined/);
});

test('maps are 5000 across unless a mission sets its own, and never reach into a planet', () => {
    const base = sceneConfig.floor.size;
    assert.deepEqual(base, { x: 5000, y: 5000, z: 3000 });
    assert.deepEqual(mapSize(base, {}), base);
    assert.deepEqual(mapSize(base, { floor: { size: { x: 7000, y: 7000 } } }), { x: 7000, y: 7000, z: 3000 });
    // a planet below: the floor stops PLANET_CLEARANCE above its top
    const below = mapSize(base, { backdrop: { planet: { radius: 1000, at: [300, -1950, -900] } } });
    assert.equal(-below.z / 2, -1950 + 1000 + PLANET_CLEARANCE);
    // above, likewise under its bottom; and a far one changes nothing
    assert.equal(mapSize(base, { backdrop: { planet: { radius: 500, at: [0, 1300, 0] } } }).z, 2 * (800 - PLANET_CLEARANCE));
    assert.equal(mapSize(base, { backdrop: { planet: { radius: 500, at: [0, -9000, 0] } } }).z, 3000);
    // a distant planet (Battle 1's Hoth) keeps its distance from the camera, so the map keeps its height
    assert.equal(mapSize(base, { backdrop: { planet: { radius: 1100, at: [0, -1500, 0], distant: true } } }).z, 3000);
    for (const key of ['missionOne', 'missionRedAlert', 'missionCounterAttack', 'missionOutpostFallen']) {
        assert.equal(campaign[key].backdrop.planet.distant, true, key);
        const { at, radius } = campaign[key].backdrop.planet;
        assert.ok(Math.hypot(...at) + radius < 6000, 'inside what the cameras draw');
    }
    // the academy's missions all fly over Montross
    assert.equal(mapSize(base, campaign.missionAcademyExam).z, 1700);
});
