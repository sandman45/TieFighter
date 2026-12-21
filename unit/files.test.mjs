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
            arriveDesignations = [], dockDesignation, secondary = [], bonus = [], noEscape = [], fallbackDock } = mission.objectives;
        const goalNames = [...secondary, ...bonus].flatMap(goal =>
            ['destroy', 'inspect', 'survive', 'killedByPlayer', 'captured'].flatMap(kind => goal[kind] || []));
        const named = [mission.player.designation, dockDesignation, ...destroyDesignations, ...protectDesignations,
            ...inspectDesignations, ...escortDesignations, ...arriveDesignations, ...goalNames, ...noEscape,
            fallbackDock && fallbackDock.designation,
            ...(mission.messages || []).flatMap(message => namedIn(message.when)),
            ...ships.flatMap(ship => [ship.homeDesignation, ship.dockTarget, ship.spawnTrigger, ship.escortTarget,
                ship.disableTarget, ship.board && ship.board.target, ship.rearm && ship.rearm.target,
                ship.arrival && ship.arrival.near && ship.arrival.near.target, ship.wingman && ship.wingman.leader,
                ...[].concat(ship.attackTarget || []),
                ...(ship.arrival ? namedIn(ship.arrival.when) : []),
                ...(ship.arrival && typeof ship.arrival.toward === 'string' ? [ship.arrival.toward] : []),
                ...(ship.retreatIfLeaderLost ? [ship.retreatIfLeaderLost.leader, ...ship.retreatIfLeaderLost.wingmen] : [])])]
            .filter(Boolean);
        for (const name of named) assert.ok(names.includes(name), name);
    });

    test(`${key}: every ship starts inside the map, where it can move`, () => {
        const edge = (mission.floor || sceneConfig.floor).size.x / 2;   // a mission can have a bigger map
        for (const { designation, position, route = [], patrol = [] } of ships) {
            assert.ok(Math.abs(position.x) < edge && Math.abs(position.z) < edge, designation);
            // and flies only inside it
            for (const [x, , z] of [...route, ...patrol]) assert.ok(Math.abs(x) < edge && Math.abs(z) < edge, `${designation} route`);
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
