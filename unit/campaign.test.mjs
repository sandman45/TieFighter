// The campaign: its battles, what a pilot may fly, the galaxy map and the campaign screen.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE } from './support/world.mjs';
import battles, { battleOfMission, missionSetting, BATTLE_COUNT } from '../webGL/js/campaignMenu/battles.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { STATE, battleState, missionState, currentBattleIndex, setAllMissionsOpen } from '../webGL/js/campaignMenu/campaignProgress.js';
import { buildGalaxy, markerLook, viewOf, systemPosition } from '../webGL/js/campaignMenu/galaxyMap.js';
import { customScene } from '../webGL/js/campaignMenu/customScene.js';
import customMissions from '../webGL/js/missionBuilder/customMissions.js';
import { newDraft } from '../webGL/js/missionBuilder/missionDraft.js';
import { CUSTOM_SYSTEM } from '../webGL/js/campaignMenu/battles.js';
import GalaxyFleet, { fleetSlots, sail, settle, stationOf, SHIP_LENGTH } from '../webGL/js/campaignMenu/galaxyFleet.js';
import { URLS, craft, fitModel, setModelLoader, addEngines, flickerEngines } from '../webGL/js/campaignMenu/backdropModels.js';
import { CAMERA, buildBattleScene, patrolRoute, patrolPoint, poseOnPatrol, poseFormation, wingSlot, LENGTHS, createFerry, trainingRings, lightRings, createGunfire } from '../webGL/js/campaignMenu/battleScene.js';

// stand-in models: a long box per file, nose to +Z like most of the real ones
let fetched = [];
setModelLoader(async url => { fetched.push(url); return { scene: new THREE.Mesh(new THREE.BoxGeometry(1, 1, 8)) }; });
import CampaignMenu from '../webGL/js/campaignMenu/CampaignMenu.js';
import pilots from '../webGL/js/pilot/PilotStore.js';
import storage from '../webGL/js/localStorage/localStorage.js';

beforeEach(() => localStorage.clear());

const ACADEMY = ['missionAcademyCourse', 'missionAcademyGunnery', 'missionAcademyPower',
    'missionAcademyWarheads', 'missionAcademyInspection', 'missionAcademyExam'];

test('the campaign is the academy prologue, then the original\'s 13 battles, in order, each with its missions', () => {
    assert.equal(battles.length, 14);
    assert.equal(BATTLE_COUNT, 13);
    assert.equal(battles[0].prologue, true);
    assert.equal(battles[0].title, 'SKYSTRIKE ACADEMY');
    assert.equal(battles[0].number, null);
    assert.equal(battles[0].name, 'PROLOGUE');
    assert.deepEqual(battles.slice(1).map(battle => battle.number), battles.slice(1).map((battle, i) => i + 1));
    assert.equal(battles[1].name, 'BATTLE 1');
    assert.equal(new Set(battles.map(battle => battle.id)).size, 14);
    battles.forEach(battle => {
        assert.ok(battle.title && battle.summary, battle.id);
        assert.ok(battle.missions.length >= 4, battle.id);
        battle.missions.forEach(mission => assert.ok(mission.title && mission.craft, `${battle.id} ${mission.title}`));
    });
    assert.equal(battles[1].title, 'AFTERMATH OF HOTH');
    // every playable mission is a mission that exists, and is switched on;
    // SceneManager knows a mission by "mission" in its key
    const keys = battles.flatMap(battle => battle.missions.filter(mission => mission.key && !mission.comingSoon).map(mission => mission.key));
    assert.deepEqual(keys, [...ACADEMY, 'missionOne', 'missionRedAlert', 'missionCounterAttack', 'missionOutpostFallen', 'missionAttackCruiser',
        'missionDestroyLulsla', 'missionRespondSOS', 'missionInterceptAttack']);
    // built, but COMING SOON until they have been flown by hand
    const held = battles.flatMap(battle => battle.missions.filter(mission => mission.comingSoon).map(mission => mission.key));
    assert.deepEqual(held, ['missionRescueRefugees', 'missionCaptureEnemies', 'missionGuardResupply']);
    held.forEach(key => assert.equal(campaign[key] && campaign[key].active, true, key));
    // Counter-Attack is built but COMING SOON in the menu until it has been flown
    assert.equal(campaign.missionCounterAttack.active, true);
    keys.forEach(key => assert.equal(campaign[key] && campaign[key].active, true, key));
    keys.forEach(key => assert.ok(key.search('mission') >= 0, key));
    assert.equal(battleOfMission('missionOne'), battles[1]);
    assert.equal(battleOfMission('missionAcademyExam'), battles[0]);
    assert.equal(battleOfMission('nothing'), null);
    // the systems are spread out on the map, not on top of each other
    const positions = battles.map(systemPosition);
    positions.forEach((a, i) => positions.slice(i + 1).forEach(b => assert.ok(a.distanceTo(b) > 8)));
});

test("the DEVELOPER panel's ALL MISSIONS OPEN opens every battle and built mission, the coming-soon ones too; off, the rules are back", () => {
    const b2 = battles.findIndex(battle => battle.id === 'B2');
    const unbuilt = battles.findIndex(battle => battle.missions.some(m => !m.key));
    const row = battles[unbuilt].missions.findIndex(m => !m.key);
    assert.equal(battleState(battles, b2, []), STATE.COMING_SOON);
    setAllMissionsOpen(true);
    try {
        assert.equal(battleState(battles, b2, []), STATE.AVAILABLE);
        assert.equal(missionState(battles, b2, 1, []), STATE.AVAILABLE);
        assert.equal(missionState(battles, unbuilt, row, []), STATE.COMING_SOON);
    } finally { setAllMissionsOpen(false); }
    assert.equal(battleState(battles, b2, []), STATE.COMING_SOON);
});

test('Battle 2 is COMING SOON for now (devOnly), it and its missions, even for a pilot who has done Battle 1 or flown its missions, until ALL MISSIONS OPEN', () => {
    const b1 = battles.findIndex(battle => battle.id === 'B1');
    const b2 = battles.findIndex(battle => battle.id === 'B2');
    const veteran = [...ACADEMY, ...battles[b1].missions.map(mission => mission.key).filter(Boolean), 'missionRespondSOS'];
    assert.equal(battleState(battles, b1, veteran), STATE.COMPLETED);
    assert.equal(battleState(battles, b2, veteran), STATE.COMING_SOON);
    assert.deepEqual(battles[b2].missions.map((mission, i) => missionState(battles, b2, i, veteran)), battles[b2].missions.map(() => STATE.COMING_SOON));
    assert.equal(currentBattleIndex(battles, veteran), b1);
    setAllMissionsOpen(true);
    try {
        assert.equal(missionState(battles, b2, 0, []), STATE.AVAILABLE);
    } finally { setAllMissionsOpen(false); }
});

test('missions open in order, and a battle opens once the one before it is done', () => {
    const made = [
        { missions: [{ title: 'a', key: 'a' }, { title: 'b', key: 'b' }, { title: 'later' }] },
        { missions: [{ title: 'c', key: 'c' }] },
        { missions: [{ title: 'not yet' }] },
    ];
    const missions = (battle, done) => made[battle].missions.map((mission, i) => missionState(made, battle, i, done));
    const all = done => made.map((battle, i) => battleState(made, i, done));

    assert.deepEqual(all([]), [STATE.AVAILABLE, STATE.LOCKED, STATE.COMING_SOON]);
    assert.deepEqual(missions(0, []), [STATE.AVAILABLE, STATE.LOCKED, STATE.COMING_SOON]);
    assert.deepEqual(missions(1, []), [STATE.LOCKED]);
    assert.deepEqual(missions(0, ['a']), [STATE.COMPLETED, STATE.AVAILABLE, STATE.COMING_SOON]);
    assert.equal(currentBattleIndex(made, ['a']), 0);
    // the missions not made yet don't hold the next battle back
    assert.deepEqual(all(['a', 'b']), [STATE.COMPLETED, STATE.AVAILABLE, STATE.COMING_SOON]);
    assert.deepEqual(missions(1, ['a', 'b']), [STATE.AVAILABLE]);
    assert.equal(currentBattleIndex(made, ['a', 'b']), 1);

    // a battle the pilot has already flown a mission of stays open, whatever came before
    assert.deepEqual(all(['c']), [STATE.AVAILABLE, STATE.COMPLETED, STATE.COMING_SOON]);

    // the real campaign, for a new pilot: the academy's first mission; Battle 1 shut until it is done
    assert.equal(currentBattleIndex(battles, []), 0);
    assert.equal(battleState(battles, 0, []), STATE.AVAILABLE);
    assert.equal(missionState(battles, 0, 0, []), STATE.AVAILABLE);
    assert.equal(missionState(battles, 0, 1, []), STATE.LOCKED);
    assert.equal(battleState(battles, 1, []), STATE.LOCKED);
    assert.equal(battleState(battles, 2, []), STATE.COMING_SOON);
    battles.slice(3).forEach((battle, i) => assert.equal(battleState(battles, i + 3, []), STATE.COMING_SOON));
    assert.equal(battleState(battles, 1, ACADEMY.slice(0, 5)), STATE.LOCKED);
    assert.equal(battleState(battles, 1, ACADEMY), STATE.AVAILABLE);
    assert.equal(battleState(battles, 0, ACADEMY), STATE.COMPLETED);
    assert.equal(currentBattleIndex(battles, ACADEMY), 1);
    // a pilot who flew Mission One before the academy existed keeps Battle 1
    assert.equal(battleState(battles, 1, ['missionOne']), STATE.AVAILABLE);
    assert.equal(missionState(battles, 1, 0, ['missionOne']), STATE.COMPLETED);
    // Red Alert follows Mission One; the battle is done with both, the missions made so far
    assert.equal(missionState(battles, 1, 1, ACADEMY), STATE.LOCKED);
    assert.equal(missionState(battles, 1, 1, [...ACADEMY, 'missionOne']), STATE.AVAILABLE);
    // Counter-Attack follows Red Alert, Outpost D-34 Has Fallen Counter-Attack
    assert.equal(missionState(battles, 1, 2, [...ACADEMY, 'missionOne']), STATE.LOCKED);
    assert.equal(missionState(battles, 1, 2, [...ACADEMY, 'missionOne', 'missionRedAlert']), STATE.AVAILABLE);
    const throughThree = [...ACADEMY, 'missionOne', 'missionRedAlert', 'missionCounterAttack'];
    assert.equal(missionState(battles, 1, 3, throughThree), STATE.AVAILABLE);
    const throughFour = [...throughThree, 'missionOutpostFallen'];
    // Mission 5 follows Counter-Attack (Mission 4, still COMING SOON, holds it
    // back no longer), and Mission 6 follows Mission 5
    assert.equal(missionState(battles, 1, 4, [...ACADEMY, 'missionOne', 'missionRedAlert']), STATE.LOCKED);
    assert.equal(missionState(battles, 1, 4, throughThree), STATE.LOCKED);
    assert.equal(missionState(battles, 1, 4, throughFour), STATE.AVAILABLE);
    assert.equal(missionState(battles, 1, 5, throughFour), STATE.LOCKED);
    assert.equal(missionState(battles, 1, 5, [...throughFour, 'missionAttackCruiser']), STATE.AVAILABLE);
    const throughSix = [...throughFour, 'missionAttackCruiser', 'missionDestroyLulsla'];
    assert.equal(battleState(battles, 1, ['missionOne']), STATE.AVAILABLE);
    assert.equal(battleState(battles, 1, throughThree.slice(ACADEMY.length)), STATE.AVAILABLE);
    assert.equal(battleState(battles, 1, throughSix.slice(ACADEMY.length)), STATE.COMPLETED);
    // and that would open Battle 2, where the campaign then opens (Battle 2 is
    // devOnly for now: the rule on a copy without that)
    assert.equal(battleState(battles, 2, throughSix), STATE.COMING_SOON);
    const unlocked = battles.map(battle => ({ ...battle, devOnly: false }));
    assert.equal(battleState(unlocked, 2, throughSix), STATE.AVAILABLE);
    assert.equal(missionState(unlocked, 2, 0, throughSix), STATE.AVAILABLE);
    assert.equal(missionState(unlocked, 2, 1, throughSix), STATE.LOCKED);
    assert.equal(currentBattleIndex(unlocked, throughSix), 2);
    // its missions not flown by hand yet stay shut even then, until ALL MISSIONS OPEN
    const throughTwo = [...throughSix, 'missionRespondSOS', 'missionInterceptAttack'];
    [2, 3, 4].forEach(mission => assert.equal(missionState(unlocked, 2, mission, throughTwo), STATE.COMING_SOON));
    setAllMissionsOpen(true);
    try {
        [2, 3, 4].forEach(mission => assert.equal(missionState(battles, 2, mission, []), STATE.AVAILABLE));
    } finally { setAllMissionsOpen(false); }
});

test('each pilot keeps the missions they have completed, once each', () => {
    const first = pilots.getActivePilot();
    assert.deepEqual(pilots.getCompletedMissions(), []);
    pilots.completeMission('missionOne');
    pilots.completeMission('missionOne');
    pilots.completeMission(null);
    assert.deepEqual(pilots.getCompletedMissions(), ['missionOne']);
    pilots.createPilot();   // and becomes active
    assert.deepEqual(pilots.getCompletedMissions(), []);
    pilots.setActivePilotId(first.id);
    assert.deepEqual(pilots.getCompletedMissions(), ['missionOne']);

    // a pilot saved before completions were kept
    storage.setItem('PILOTS', [{ id: 'old', name: 'OLD', score: 0, missionsFlown: 3 }]);
    pilots.setActivePilotId('old');
    assert.deepEqual(pilots.getCompletedMissions(), []);
});

test('the galaxy map has a system for each battle, joined in order, lit by how far the pilot has got', () => {
    const states = battles.map((battle, i) => battleState(battles, i, []));
    const { group, disc, markers, route } = buildGalaxy(battles, states);
    assert.equal(markers.length, 14);
    assert.ok(group.children.includes(disc) && group.children.includes(route));
    assert.ok(disc.geometry.attributes.position.count > 3000);
    assert.equal(route.geometry.attributes.position.count, 14);
    markers.forEach((marker, i) => {
        assert.ok(marker.sprite.position.equals(systemPosition(battles[i])));
        assert.equal(marker.sprite.userData.index, i);
    });
    // open in its own colour; done in gold; not yet open, dim and small
    assert.equal(markers[0].sprite.material.color.getHex(), battles[0].system.color);
    assert.ok(markers[1].sprite.material.opacity < markers[0].sprite.material.opacity);
    assert.ok(markerLook(battles[1], STATE.COMING_SOON).size < markerLook(battles[1], STATE.AVAILABLE).size);
    assert.equal(markerLook(battles[0], STATE.COMPLETED).color, 0xffd27a);

    // the custom missions have a system too: after the battles, open, off the
    // route, left of the core and clear of every battle's
    const withCustom = buildGalaxy(battles, states, [CUSTOM_SYSTEM]);
    const custom = withCustom.markers[14];
    assert.equal(withCustom.markers.length, 15);
    assert.equal(withCustom.route.geometry.attributes.position.count, 14);
    assert.equal(custom.state, STATE.AVAILABLE);
    assert.equal(custom.sprite.userData.index, 14);
    assert.ok(custom.position.x < -40);
    battles.forEach(battle => assert.ok(custom.position.distanceTo(systemPosition(battle)) > 40, battle.id));

    const { position, target } = viewOf(new THREE.Vector3(10, 0, 20));
    assert.ok(target.equals(new THREE.Vector3(10, 0, 20)));
    assert.ok(position.y > target.y && position.distanceTo(target) > 20);
});

test('the campaign screen: the galaxy, a battle\'s missions, the briefing button and back', t => {
    t.mock.method(console, 'warn', () => {});   // no WebGL here: the screen works without its map
    CampaignMenu.open();
    assert.equal(element('campaign-menu').style.visibility, 'visible');
    assert.equal(element('campaign-menu').dataset.mode, 'galaxy');
    // a new pilot starts at the academy
    assert.equal(element('galaxyBattleTitle').textContent, 'SKYSTRIKE ACADEMY');
    assert.equal(element('galaxyBattleNumber').textContent, 'PROLOGUE · FLIGHT TRAINING');
    assert.equal(element('galaxyBattleState').textContent, 'AVAILABLE');
    assert.equal(element('campaignEnterBtn').disabled, false);
    CampaignMenu.onKeyDown(13);
    assert.equal(element('campaign-menu').dataset.mode, 'battle');
    assert.equal(element('campaignMissionList').children.length, 6);
    assert.ok(element('campaignMissionList').children[1].className.includes('state-locked'));
    CampaignMenu.onKeyDown(8);

    // Battle 1 waits for the academy
    CampaignMenu.onKeyDown(39);
    assert.equal(element('galaxyBattleTitle').textContent, 'AFTERMATH OF HOTH');
    assert.equal(element('galaxyBattleNumber').textContent, 'BATTLE 1 OF 13');
    assert.equal(element('galaxyBattleState').textContent, 'LOCKED');
    assert.equal(element('campaignEnterBtn').disabled, true);
    CampaignMenu.close();
    pilots.getActivePilot();
    ACADEMY.forEach(key => pilots.completeMission(key));
    CampaignMenu.open();
    assert.equal(element('galaxyBattleTitle').textContent, 'AFTERMATH OF HOTH');
    assert.equal(element('galaxyBattleState').textContent, 'AVAILABLE');
    assert.equal(element('campaignEnterBtn').disabled, false);

    // the next battle waits for this one
    CampaignMenu.onKeyDown(39);
    assert.equal(element('galaxyBattleTitle').textContent, 'THE SEPAN CIVIL WAR');
    // (devOnly for now: COMING SOON, not LOCKED)
    assert.equal(element('galaxyBattleState').textContent, 'COMING SOON');
    assert.equal(element('campaignEnterBtn').disabled, true);
    CampaignMenu.onKeyDown(13);
    assert.equal(element('campaign-menu').dataset.mode, 'galaxy');

    // Battle 1: its missions, the first ready for its briefing
    CampaignMenu.onKeyDown(37);
    CampaignMenu.onKeyDown(13);
    assert.equal(element('campaign-menu').dataset.mode, 'battle');
    const rows = element('campaignMissionList').children;
    assert.equal(rows.length, 6);
    assert.match(rows[0].innerHTML, /Patrol Jump Point D-34/);
    assert.ok(rows[0].className.includes('state-available') && rows[0].className.includes('selected'));
    assert.ok(rows[1].className.includes('state-locked'));   // Red Alert, after Mission One
    assert.ok(rows[2].className.includes('state-locked'));   // Counter-Attack, after Red Alert
    assert.ok(rows[3].className.includes('state-locked'));   // Outpost D-34 Has Fallen, after Counter-Attack
    assert.equal(element('campaignJoinBtn').disabled, false);
    let named = null;
    element('campaignJoinBtn').setAttribute = (name, value) => { named = value; };
    CampaignMenu.onKeyDown(40);   // down to a mission not open yet: no briefing
    assert.equal(element('campaignJoinBtn').disabled, true);
    CampaignMenu.onKeyDown(38);
    assert.equal(named, 'missionOne');

    CampaignMenu.onKeyDown(8);   // back to the galaxy
    assert.equal(element('campaign-menu').dataset.mode, 'galaxy');
    CampaignMenu.openBattle(1);   // back from a briefing
    assert.equal(element('campaign-menu').dataset.mode, 'battle');
    CampaignMenu.close();
    assert.equal(CampaignMenu.isOpen(), false);
});

test('the galaxy\'s Star Destroyers: a wedge, sized to the map, that sails to a battle bow first and settles facing the core', async () => {
    const slots = fleetSlots(5);
    assert.equal(slots.length, 5);
    assert.ok(slots[0].equals(new THREE.Vector3()));
    slots.slice(1).forEach(slot => assert.ok(slot.z > 0));                    // behind the flagship (nose is -Z)
    assert.ok(slots[1].x * slots[2].x < 0);                                    // on either side
    slots.forEach((a, i) => slots.slice(i + 1).forEach(b => assert.ok(a.distanceTo(b) > SHIP_LENGTH * 0.8)));

    // a model of any size comes out SHIP_LENGTH long, centred
    const fitted = fitModel(new THREE.Mesh(new THREE.BoxGeometry(10, 20, 400).translate(50, 0, 0)), SHIP_LENGTH);
    const box = new THREE.Box3().setFromObject(fitted);
    assert.ok(Math.abs(box.getSize(new THREE.Vector3()).z - SHIP_LENGTH) < 1e-6);
    assert.ok(box.getCenter(new THREE.Vector3()).length() < 1e-6);

    // sailing along +X: gets there, and on the way its nose turns to +X
    const group = new THREE.Group();
    const goal = new THREE.Vector3(100, 0, 0);
    let steps = 0;
    while (!sail(group, goal, 1 / 60) && steps < 60 * 20) steps++;
    assert.ok(group.position.equals(goal));
    assert.ok(steps > 60, 'it takes its time');
    group.position.set(0, 0, 0);
    group.quaternion.identity();
    for (let i = 0; i < 90; i++) sail(group, goal, 1 / 60);
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(group.quaternion);
    assert.ok(nose.x > 0.9, `nose ${nose.toArray()}`);
    // and at rest turns to face the core, the origin
    group.position.set(100, 0, 0);
    for (let i = 0; i < 60 * 10; i++) settle(group, 1 / 60);
    assert.ok(new THREE.Vector3(0, 0, -1).applyQuaternion(group.quaternion).x < -0.9);

    // the fleet itself, from a stand-in model: hidden until a battle is picked, then by that battle
    const scene = new THREE.Scene();
    const fleet = GalaxyFleet(scene, { count: 4 });
    await fleet.ready;
    assert.equal(fleet.group.children.length, 4);
    assert.equal(fleet.group.visible, false);
    const system = new THREE.Vector3(30, 0, 40);
    fleet.moveTo(system);
    assert.equal(fleet.group.visible, true);
    assert.ok(fleet.group.position.equals(stationOf(system)));
    fleet.moveTo(new THREE.Vector3(-60, 0, 0));
    fleet.update(1 / 60);
    assert.ok(fleet.group.position.distanceTo(stationOf(system)) > 0);
});

test('backdrop craft: each file fetched once, every craft its own, at its length, nose to -Z', async () => {
    fetched = [];
    const [a, b] = await Promise.all([craft('CORVETTE', 45), craft('CORVETTE', 20)]);
    assert.deepEqual(fetched, [URLS.CORVETTE]);
    assert.notEqual(a, b);
    const size = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3());
    assert.ok(Math.abs(size.z - 45) < 1e-6);
    // the stand-in's nose is +Z, as the corvette's is: turned round. The ISD's is -Z already
    assert.ok(Math.abs(Math.abs(a.children[0].rotation.y) - Math.PI) < 1e-6);
    assert.equal((await craft('ISD', 10)).children[0].rotation.y, 0);
    await assert.rejects(craft('DEATH_STAR', 10));
});

test('each battle has a setting made of craft the game has, which builds with every ship in it; so does each mission\'s own', async () => {
    const settings = battles.flatMap(battle => [
        { battle, setting: battle.setting },
        ...battle.missions.filter(mission => mission.setting).map(mission => ({ battle: { id: `${battle.id} ${mission.title}` }, setting: { ...battle.setting, ...mission.setting } })),
    ]);
    for (const { battle, setting } of settings) {
        assert.ok(setting && setting.sky && setting.ships.length >= 2, battle.id);
        setting.ships.forEach(ship => {
            assert.ok(URLS[ship.model] && LENGTHS[ship.model], `${battle.id} ${ship.model}`);
            assert.ok(['station', 'patrol', 'ferry', undefined].includes(ship.behaviour));
        });
        assert.ok(setting.ships.some(ship => ship.behaviour === 'patrol'), `${battle.id} has fighters about`);

        const built = buildBattleScene(setting);
        await built.ready;
        const expected = setting.ships.reduce((n, ship) => n + (ship.behaviour === 'patrol' ? ship.count || 3 : 1), 0);
        const ships = built.scene.children.filter(child => URLS[child.name]);
        assert.equal(ships.length, expected, battle.id);
        assert.equal(!!built.scene.getObjectByName('PLANET'), !!setting.planet, battle.id);
        built.resize(1600, 900);
        for (let i = 0; i < 120; i++) built.update(1 / 60);
        ships.forEach(ship => assert.ok(Number.isFinite(ship.position.x) && ship.position.length() < 1000, battle.id));
    }
});

test('Battle 1\'s scene shows the picked mission: its own ships under the battle\'s sky, the Star Destroyer in each', () => {
    const b1 = battles[1];
    const models = i => missionSetting(b1, i).ships.map(ship => ship.model);
    // Mission One's are the battle's own
    assert.equal(missionSetting(b1, 0), b1.setting);
    b1.missions.forEach((mission, i) => {
        assert.ok(i === 0 || mission.setting, mission.title);
        const setting = missionSetting(b1, i);
        assert.equal(setting.sky, b1.setting.sky);
        assert.equal(setting.planet, b1.setting.planet);
        assert.ok(models(i).includes('ISD'), mission.title);
    });
    // Red Alert: Outpost D-34 and the corvettes at it; Counter-Attack: Fogger and a bomber squadron
    assert.ok(models(1).includes('PLATFORM') && models(1).includes('CORVETTE'));
    assert.ok(models(2).includes('FRIGATE') && models(2).filter(model => model === 'TIE_BOMBER').length >= 2);
    assert.ok(models(3).includes('TIE_INTERCEPTOR'));
    assert.ok(models(4).includes('GUN_BOAT') && models(5).includes('GUN_BOAT'));
    // the Rebel light cruisers (the original's CRL), the Lulsla among them
    assert.ok(models(4).includes('LIGHT_CRUISER') && models(5).includes('LIGHT_CRUISER'));
    // Battle 2's after the first: Youst under the raid, the refugees' Glas, the
    // two frigates of the rendezvous, the escort carrier; all under Sepan's sky
    const b2 = battles[2];
    const b2models = i => missionSetting(b2, i).ships.map(ship => ship.model);
    assert.equal(missionSetting(b2, 0), b2.setting);
    assert.ok(b2models(1).includes('PLATFORM') && b2models(1).includes('TIE_BOMBER'));
    assert.ok(b2models(2).includes('PATROL_CRAFT') && b2models(2).includes('TIE_INTERCEPTOR'));
    assert.equal(b2models(3).filter(model => model === 'FRIGATE').length, 2);
    assert.ok(b2models(3).includes('GUN_BOAT'));
    assert.ok(b2models(4).includes('ESCORT_CARRIER') && b2models(4).includes('TIE_ADVANCED'));
    b2.missions.forEach((mission, i) => assert.equal(missionSetting(b2, i).planet, b2.setting.planet));
    // a battle without missions of its own shows its setting for any of them
    assert.equal(missionSetting(battles[3], 2), battles[3].setting);
});

test('a custom mission\'s scene is made of its own: home ship, enemies, planet, sun and flights', async () => {
    const { ships, planet, sun } = customScene(campaign.missionRedAlert);
    assert.equal(ships[0].model, 'ISD');                                  // its home ship, close by
    assert.ok(ships.some(ship => ship.model === 'CORVETTE'));
    assert.deepEqual(ships.filter(ship => ship.behaviour === 'patrol').map(ship => ship.model).slice(0, 2), ['TIE_FIGHTER', 'Y_WING']);
    assert.equal(planet.color, campaign.missionRedAlert.backdrop.planet.color);
    assert.equal(sun.color, campaign.missionRedAlert.backdrop.sun.color);
    // every mission there is makes one that builds; so does one with nothing in it
    for (const mission of [...Object.values(campaign).filter(entry => entry.imperials), {}]) {
        const setting = customScene(mission);
        setting.ships.forEach(ship => assert.ok(URLS[ship.model] && LENGTHS[ship.model], ship.model));
        const built = buildBattleScene(setting);
        await built.ready;
        built.update(1 / 60);
        assert.ok(built.scene.children.some(child => URLS[child.name]), mission.key);
    }
});

test('a custom mission\'s scene: whatever big ships stand in it, no flight goes through one, nor they into each other', () => {
    const big = Object.keys(BOX_SHARE).filter(name => LENGTHS[name] > 9);
    const craftOf = (name, faction, designation = name) => ({ name, faction, designation });
    big.forEach(name => {
        const friends = [1, 2].map(i => craftOf(name, 'IMPERIAL', `F${i}`)), foes = [1, 2].map(i => craftOf(name, 'REBELLION', `E${i}`));
        for (const others of [foes.concat(friends[1]), [friends[1], craftOf(name, 'IMPERIAL', 'F3'), craftOf(name, 'IMPERIAL', 'F4')]]) {
            const { ships } = customScene({
                imperials: [friends[0], { ...craftOf('GUN_BOAT', 'IMPERIAL'), playerName: 'P' }, craftOf('GUN_BOAT', 'IMPERIAL', 'G2'), craftOf('GUN_BOAT', 'IMPERIAL', 'G3'),
                    ...[1, 2, 3].map(i => craftOf('SHUTTLE', 'IMPERIAL', `S${i}`))],
                rebels: [...others, ...[1, 2, 3].map(i => craftOf('Y_WING', 'REBELLION', `Y${i}`))],
            });
            const stations = ships.filter(ship => ship.behaviour !== 'patrol');
            assert.equal(stations.length, 4);
            const reach = station => LENGTHS[station.model] * 0.53 * Math.hypot(1, BOX_SHARE[station.model][0]);
            stations.forEach((a, i) => stations.slice(i + 1).forEach(b =>
                assert.ok(new THREE.Vector3(...a.at).distanceTo(new THREE.Vector3(...b.at)) > reach(a) + reach(b), `${name}: two together`)));
            ships.filter(ship => ship.behaviour === 'patrol').forEach(entry => {
                const length = LENGTHS[entry.model], patrol = { ...patrolRoute(entry), spacing: length * 1.6 };
                const vee = Array.from({ length: entry.count }, () => new THREE.Object3D());
                for (let i = 0; i < 300; i++) {
                    poseFormation(vee, patrol, i / 300);
                    vee.forEach(ship => stations.forEach(station => {
                        const room = clearance(ship.position, station) - length / 2 - LENGTHS[name] * 0.03;
                        assert.ok(room > 2, `a ${entry.model} through the ${name} at ${station.at} (${room.toFixed(1)}), at ${ship.position.toArray().map(Math.round)}`);
                    }));
                }
            });
        }
    });
});

test('the custom missions are a stop on the map after the last battle: pick them, enter, back', t => {
    t.mock.method(console, 'warn', () => {});
    const mission = newDraft({ title: 'Ambush' });
    customMissions.saveInBrowser(mission);
    CampaignMenu.open();
    for (let i = 0; i < 20; i++) CampaignMenu.onKeyDown(39);
    assert.equal(element('galaxyBattleTitle').textContent, 'CUSTOM MISSIONS');
    assert.equal(element('galaxyBattleMissions').textContent, '1 MISSION');
    assert.equal(element('campaignPageIndicator').textContent, '15 / 15');
    assert.equal(element('campaignEnterBtn').disabled, false);
    CampaignMenu.onKeyDown(13);
    assert.equal(element('campaign-menu').dataset.mode, 'custom');
    assert.equal(element('campaignMissionList').children.length, 1);
    CampaignMenu.onKeyDown(8);
    assert.equal(element('campaign-menu').dataset.mode, 'galaxy');
    assert.equal(element('galaxyBattleTitle').textContent, 'CUSTOM MISSIONS');
    CampaignMenu.onKeyDown(37);
    assert.equal(element('galaxyBattleNumber').textContent, 'BATTLE 13 OF 13');
    // back from one's briefing: straight to its list
    CampaignMenu.openCustom(mission.key);
    assert.equal(element('campaign-menu').dataset.mode, 'custom');
    // the last one deleted: the map ends at Battle 13 again
    customMissions.removeFromBrowser(mission.key);
    CampaignMenu.onKeyDown(8);
    assert.equal(element('galaxyBattleNumber').textContent, 'BATTLE 13 OF 13');
    CampaignMenu.close();
});

// a parked ship's box, as shares of its length (measured from the models:
// fitModel makes the largest side the length)
const BOX_SHARE = {
    ISD: [0.656, 0.297, 1], FRIGATE: [0.243, 0.557, 1], LIGHT_CRUISER: [0.446, 0.217, 1],
    CORVETTE: [0.323, 0.216, 1], PLATFORM: [1, 0.418, 0.932], SHUTTLE: [0.726, 1, 0.844],
    // (the X-wing with its S-foils open)
    VSD: [0.608, 0.343, 1], MOD_CORVETTE: [0.422, 0.267, 1], PATROL_CRAFT: [0.474, 0.509, 1], ESCORT_CARRIER: [0.41, 0.33, 1], ASSAULT_TRANSPORT: [0.485, 0.275, 1],
    X_WING: [0.906, 0.4, 1], Y_WING: [0.49, 0.143, 1], TRANSPORT: [0.307, 0.202, 1], FREIGHTER: [0.638, 0.287, 1], LITE_FREIGHTER: [1, 0.283, 0.624],
};

// how far a point is outside a parked ship's box (negative: inside it)
function clearance(point, station) {
    const length = station.length || LENGTHS[station.model];
    const half = BOX_SHARE[station.model].map(share => share * length / 2);
    const local = point.clone().sub(new THREE.Vector3(...station.at))
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -THREE.MathUtils.degToRad(station.heading || 0));
    const out = [local.x, local.y, local.z].map((v, i) => Math.abs(v) - half[i]);
    const outside = Math.hypot(...out.map(v => Math.max(v, 0)));
    return outside > 0 ? outside : Math.max(...out);
}

test('in the missions\' own scenes, no patrol flies through a ship on station (its wingmen neither)', () => {
    for (const battle of battles) {
        battle.missions.filter(mission => mission.setting).forEach(mission => {
            const { ships } = mission.setting;
            const stations = ships.filter(ship => !['patrol', 'ferry'].includes(ship.behaviour));
            ships.filter(ship => ship.behaviour === 'patrol').forEach(entry => {
                const length = entry.length || LENGTHS[entry.model];
                const patrol = { ...patrolRoute(entry), spacing: length * 1.6 };
                const vee = Array.from({ length: entry.count || 3 }, () => new THREE.Object3D());
                for (let i = 0; i < 400; i++) {
                    poseFormation(vee, patrol, i / 400);
                    vee.forEach(ship => stations.forEach(station => {
                        // room for the fighter itself, and the station's easing to and fro
                        const room = clearance(ship.position, station) - length / 2 - (station.length || LENGTHS[station.model]) * 0.03;
                        assert.ok(room > 2, `${mission.title}: a ${entry.model} through the ${station.model} (${room.toFixed(1)})`);
                    }));
                }
            });
        });
    }
});

test("Battle 2's scenes: no patrol turns tight where it can be seen, and none flies into Sepan", () => {
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 1, 5000);
    camera.position.copy(CAMERA.position);
    camera.lookAt(CAMERA.target);
    camera.updateMatrixWorld();
    const seen = point => { const p = point.clone().project(camera); return Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && p.z < 1; };
    const b2 = battles.find(battle => battle.id === 'B2');
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    b2.missions.forEach((mission, i) => {
        const { ships, planet } = missionSetting(b2, i);
        ships.filter(ship => ship.behaviour === 'patrol').forEach(entry => {
            const route = patrolRoute(entry);
            const steps = 2000;
            for (let k = 0; k < steps; k++) {
                [a, b, c].forEach((point, j) => patrolPoint(route, (k + j) / steps, point));
                const turn = b.clone().sub(a).normalize().angleTo(c.clone().sub(b).normalize());
                const radius = turn > 1e-9 ? b.distanceTo(a) / turn : Infinity;
                // (a wide turn round, a radius of 25 or more; a tight one only behind the camera)
                assert.ok(radius >= 25 || !seen(b), `${mission.title}: a ${entry.model} turns at radius ${radius.toFixed(1)} at ${b.toArray().map(Math.round)}`);
                const above = b.distanceTo(new THREE.Vector3(...planet.at)) - planet.radius;
                assert.ok(above >= 30, `${mission.title}: a ${entry.model} ${above.toFixed(0)} from Sepan`);
            }
        });
    });
});

test('patrols fly a V round their route, out and back, nose first, banked into the turns', () => {
    // a plain loop: closed, and it turns right all the way (x toward +z, clockwise from above)
    const loop = patrolRoute({ around: [10, 5, 0], radius: 40 });
    assert.ok(patrolPoint(loop, 0).distanceTo(patrolPoint(loop, 1)) < 1e-6);
    assert.ok(patrolPoint(loop, 0.25).distanceTo(patrolPoint(loop, 1.25)) < 1e-6);
    const ship = new THREE.Object3D();
    for (const share of [0, 0.2, 0.5, 0.8]) {
        poseOnPatrol(ship, loop, share);
        const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion);
        const way = patrolPoint(loop, share + 0.001).sub(patrolPoint(loop, share)).normalize();
        assert.ok(nose.dot(way) > 0.99, `nose at ${share}`);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quaternion);
        assert.ok(right.y < -0.05, `banked at ${share}`);   // right wing down
    }

    // the V: the leader ahead, a wingman behind on each side, holding station through the turns
    assert.ok(wingSlot(0, 6).equals(new THREE.Vector3()));
    assert.ok(wingSlot(1, 6).x < 0 && wingSlot(2, 6).x > 0 && wingSlot(1, 6).z > 0 && wingSlot(2, 6).z > 0);
    const patrol = { ...loop, spacing: 6 };
    const vee = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()];
    for (const share of [0, 0.3, 0.6]) {
        poseFormation(vee, patrol, share);
        const [leader, port, starboard] = vee;
        leader.updateMatrixWorld();
        const local = ship => leader.worldToLocal(ship.position.clone());
        assert.ok(local(port).x < -5 && local(port).z > 5, `port wingman at ${share}`);
        assert.ok(local(starboard).x > 5 && local(starboard).z > 5, `starboard wingman at ${share}`);
        assert.ok(port.quaternion.equals(leader.quaternion));
    }

    // Battle 1's TIEs fly out to the transports and back
    const b1 = battles[1].setting;
    const ties = b1.ships.find(ship => ship.model === 'TIE_FIGHTER');
    const route = patrolRoute(ties);
    const transports = b1.ships.filter(ship => ship.model === 'TRANSPORT').map(ship => new THREE.Vector3(...ship.at));
    const isd = new THREE.Vector3(...b1.ships.find(ship => ship.model === 'ISD').at);
    const along = Array.from({ length: 200 }, (_, i) => patrolPoint(route, i / 200));
    const nearest = to => Math.min(...along.map(point => point.distanceTo(to)));
    transports.forEach(transport => assert.ok(nearest(transport) < 70, 'by the transports'));
    assert.ok(nearest(isd) < 70, 'back by the Star Destroyer');
    // and under it: the route's lowest point is below its keel, beneath it
    const lowest = along.reduce((low, point) => (point.y < low.y ? point : low));
    assert.ok(lowest.y < isd.y - LENGTHS.ISD * 0.2 && Math.hypot(lowest.x - isd.x, lowest.z - isd.z) < LENGTHS.ISD / 2);
    // the transports flee Hoth: their noses point away from the planet
    b1.ships.filter(ship => ship.model === 'TRANSPORT').forEach(ship => {
        const heading = THREE.MathUtils.degToRad(ship.heading);
        const nose = new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));
        const away = new THREE.Vector3(...ship.at).sub(new THREE.Vector3(...b1.planet.at)).setY(0).normalize();
        assert.ok(nose.dot(away) > 0.5);
    });
});

test('Star Destroyers have a glow on each of their seven engines, on the stern', async () => {
    const ship = await craft('ISD', 100);
    const engines = addEngines(ship, 'ISD');
    assert.equal(engines.length, 14);   // a bright core and a halo each
    const box = new THREE.Box3().setFromObject(ship.children[0]);
    engines.forEach(glow => {
        assert.ok(glow.position.z > box.max.z - 0.1 * 100 && glow.position.z < box.max.z, 'in the nozzles, set into the stern');
        assert.ok(glow.position.y < (box.min.y + box.max.y) / 2, 'low on it, where the nozzles are');
    });
    // the halos bloom only while the camera looks into the nozzles: none through the hull from ahead
    const halos = engines.filter(glow => glow.userData.halo);
    assert.equal(halos.length, 7);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 10, 300);   // behind (the stern is +Z)
    flickerEngines(ship, 1, 0, camera);
    halos.forEach(halo => assert.ok(halo.material.opacity > 0.3));
    camera.position.set(0, 10, -300);  // ahead
    flickerEngines(ship, 1, 0, camera);
    halos.forEach(halo => assert.equal(halo.material.opacity, 0));
    const one = await craft('CORVETTE', 45);
    assert.equal(addEngines(one, 'CORVETTE').length, 2);
});

test('a ferry shuttle lowers out of the hangar wings up, flies across wings down, lands wings up, waits, and rises back in', () => {
    // its two ships, turned and placed: its points are in their own frames
    const isd = new THREE.Object3D(), platform = new THREE.Object3D();
    isd.position.set(-25, -8, -40); isd.rotation.y = -0.5;
    platform.position.set(110, 0, -230); platform.rotation.y = 0.3;
    [isd, platform].forEach(ship => ship.updateMatrixWorld());
    const named = { ISD: isd, PLATFORM: platform };
    const ship = new THREE.Group();
    const wings = [];
    ship.userData.wings = share => wings.push(share);
    const entry = { model: 'SHUTTLE', behaviour: 'ferry', wait: 4,
        from: { ship: 'ISD', bay: [12, -5, 15], drop: 20, out: [55, -24, 10] },
        to: { ship: 'PLATFORM', pad: [0, 8.5, 28], above: 12 } };
    const ferry = createFerry(entry, ship, name => named[name]);
    const world = (host, point) => host.localToWorld(new THREE.Vector3(...point));
    const bay = world(isd, [12, -5, 15]), drop = world(isd, [12, -25, 15]), pad = world(platform, [0, 8.5, 28]);

    const seen = [];
    let waited = 0, landed = null, yaw = null, fastest = 0;
    for (let i = 0; i < 60 * 120; i++) {
        ferry.update(1 / 60);
        const part = ferry.part;
        // it comes out facing the Star Destroyer's way and turns smoothly from there, never snaps
        if (yaw === null) assert.ok(Math.abs(ship.rotation.y - isd.rotation.y) < 1e-6);
        else fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(ship.rotation.y - yaw), Math.cos(ship.rotation.y - yaw))) * 60);
        yaw = ship.rotation.y;
        if (seen[seen.length - 1] !== part) seen.push(part);
        if (part === 'wait') { waited += 1 / 60; landed = landed || ship.position.distanceTo(pad); }
        if (part === 'wingsDown') assert.ok(ship.position.distanceTo(drop) < 1e-6, 'it hovers below the hangar');
        // its engines are out while it is in the hangar or going in or out: they glow through the hull
        assert.equal(ferry.lit(), !['lower', 'rise', 'inside'].includes(part));
        if (part === 'inside') assert.equal(ship.visible, false);
        else assert.equal(ship.visible, true);
        if (seen.length > 10) break;
    }
    assert.deepEqual(seen.slice(0, 11),
        ['lower', 'wingsDown', 'out', 'land', 'wait', 'lift', 'back', 'wingsUp', 'rise', 'inside', 'lower']);
    assert.ok(landed < 0.05, 'it sits on the pad');
    assert.ok(fastest <= 0.5 + 1e-6, `it turns at most 0.5 rad/s (${fastest.toFixed(2)})`);
    assert.ok(Math.abs(waited - 4) < 0.1, `it waits 4 s (${waited.toFixed(2)})`);
    // from the hangar's mouth it starts again inside
    ferry.update(0);
    assert.ok(ship.position.distanceTo(bay) < 0.5);
    // wings: up coming out, down across, up again to land
    assert.equal(wings[0], 0);
    assert.ok(wings.includes(1));
    assert.ok(wings.every(share => share >= 0 && share <= 1));
});

test('a ferry shuttle keeps with its ships as they drift, and never jumps (on the way back, say)', () => {
    const isd = new THREE.Object3D(), platform = new THREE.Object3D();
    isd.rotation.y = -0.5; platform.rotation.y = 0.3;
    // both drifting, faster than the battle scenes' ships ease to and fro
    const drift = seconds => {
        isd.position.set(-25 + Math.sin(seconds * 0.3) * 8, -8, -40 + Math.cos(seconds * 0.2) * 6);
        platform.position.set(110 + Math.sin(seconds * 0.25) * 6, 0, -230);
        [isd, platform].forEach(ship => ship.updateMatrixWorld());
    };
    drift(0);
    const named = { ISD: isd, PLATFORM: platform };
    const ship = new THREE.Group();
    const ferry = createFerry({ model: 'SHUTTLE', behaviour: 'ferry',
        from: { ship: 'ISD', bay: [0, -5, 24], drop: 22, out: [55, -26, 14] },
        to: { ship: 'PLATFORM', pad: [0, 8.5, 28] } }, ship, name => named[name]);
    let last = null, biggest = 0, laps = 0, part = ferry.part;
    for (let i = 1; i < 60 * 240 && laps < 2; i++) {
        drift(i / 60);
        ferry.update(1 / 60);
        if (ferry.part !== part && ferry.part === 'lower') laps++;
        part = ferry.part;
        if (last && part !== 'inside') biggest = Math.max(biggest, ship.position.distanceTo(last));
        last = part === 'inside' ? null : ship.position.clone();
    }
    assert.equal(laps, 2);
    // flying across at most 1.5 times its 18 a second (eased in and out): 0.45 a step
    assert.ok(biggest < 0.6, `it moved ${biggest.toFixed(2)} in one step`);
});

test('the academy\'s scenes: rings along the course facing the way it goes, the next one lit; drones dark; chasers behind the chased', async () => {
    const patrol = patrolRoute({ route: [[0, 0, 0], [100, 0, 0], [100, 0, -100], [0, 0, -100]] });
    const rings = trainingRings(patrol, { count: 4, radius: 8 });
    assert.equal(rings.length, 4);
    rings.forEach(({ ring, share }) => {
        assert.ok(ring.position.distanceTo(patrolPoint(patrol, share)) < 1e-6, 'on the route');
        const along = patrolPoint(patrol, share + 0.01).sub(patrolPoint(patrol, share)).normalize();
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.quaternion);
        assert.ok(Math.abs(facing.dot(along)) > 0.95, 'facing along it');
    });
    // the one the leader comes to next is the bright one
    assert.equal(lightRings(rings, 0.3), rings[1]);
    assert.ok(rings[1].ring.material.opacity > rings[0].ring.material.opacity);
    assert.equal(lightRings(rings, 0.95), rings[0]);   // round again

    // each prologue mission has its own scene; the drones' engines are dark
    const prologue = battles.find(battle => battle.prologue);
    prologue.missions.forEach(mission => assert.ok(mission.setting, mission.title));
    const gunnery = buildBattleScene({ ...prologue.setting, ...prologue.missions[1].setting });
    await gunnery.ready;
    const drones = gunnery.stations.filter(({ ship }) => ship.name === 'X_WING');
    assert.equal(drones.length, 3);
    drones.forEach(({ ship }) => assert.equal(ship.getObjectByName('ENGINE'), undefined));
    // the exam: the X-wings are a little ahead of the TIEs on the same loop
    const exam = buildBattleScene({ ...prologue.setting, ...prologue.missions[5].setting });
    await exam.ready;
    const [xwings, ties] = exam.patrols;
    assert.ok(xwings.start > ties.start && xwings.start - ties.start < 0.2);
    assert.equal(exam.scene.getObjectByName('RINGS'), undefined);
    const course = buildBattleScene({ ...prologue.setting, ...prologue.missions[0].setting });
    await course.ready;
    assert.ok(course.scene.getObjectByName('RINGS'));
});

test('cadets fire bursts of bolts only at the drones ahead of them, and the bolts end at the drone', () => {
    const scene = new THREE.Scene();
    const gunfire = createGunfire(scene, () => 0);
    const cadet = new THREE.Object3D();                   // nose (-Z) toward the drone
    const ahead = new THREE.Object3D(); ahead.position.set(0, 0, -80);
    const behind = new THREE.Object3D(); behind.position.set(0, 0, 80);
    let shots = 0;
    for (let i = 0; i < 60 * 3; i++) {
        const before = gunfire.bolts.filter(b => b.mesh.visible).length;
        gunfire.update(1 / 60, i / 60, [cadet], [behind]); gunfire.move(1 / 60);
        shots += gunfire.bolts.filter(b => b.mesh.visible).length - before;
    }
    assert.equal(gunfire.bolts.length, 0, 'none at a drone behind');
    const fired = [];
    for (let i = 0; i < 60 * 3; i++) {
        gunfire.update(1 / 60, 10 + i / 60, [cadet], [ahead, behind]); gunfire.move(1 / 60);
        gunfire.bolts.forEach(b => { if (b.mesh.visible && !fired.includes(b)) fired.push(b); });
    }
    assert.ok(gunfire.bolts.length >= 3, 'a burst');
    gunfire.bolts.forEach(b => assert.ok(b.way.z < -0.99, 'toward the drone ahead'));
    // with nothing more to shoot at, every bolt reaches the drone and goes out
    for (let i = 0; i < 60; i++) gunfire.move(1 / 60);
    assert.ok(gunfire.bolts.every(b => !b.mesh.visible));
});

test('a sprint\'s rings sit on its route at the points given, in order along it', () => {
    const patrol = patrolRoute({ route: [[0, 0, 0], [0, 0, -100], [0, 0, -200], [100, 0, -200], [100, 0, 0]] });
    const rings = trainingRings(patrol, { radius: 5, at: [[0, 0, -150], [0, 0, -50]] });
    assert.equal(rings.length, 2);
    assert.ok(rings[0].share < rings[1].share);
    assert.ok(rings[0].ring.position.distanceTo(new THREE.Vector3(0, 0, -50)) < 6);   // (the closed curve bows out a little)
    assert.ok(rings[1].ring.position.distanceTo(new THREE.Vector3(0, 0, -150)) < 6);
});

test('on the bomber range the bombers torpedo the hulk only, and in the exam the cadets fire at the X-wings', async () => {
    const prologue = battles.find(battle => battle.prologue);
    const range = buildBattleScene({ ...prologue.setting, ...prologue.missions[3].setting });
    await range.ready;
    const hulk = range.stations.find(({ ship }) => ship.name === 'FREIGHTER').ship;
    const struck = [];
    for (let i = 0; i < 60 * 60; i++) {
        range.update(1 / 60);
        // (a flash is a step old once its first step is done)
        range.gunfire.flashes.forEach(f => { if (f.sprite.visible && f.age <= 1 / 60 + 1e-9) struck.push(f.sprite.position.clone()); });
    }
    assert.ok(range.gunfire.bolts.length > 0, 'torpedoes launched');
    assert.ok(range.gunfire.bolts.every(b => b.weapon === 'torpedo'), 'no lasers');
    assert.ok(struck.length > 0, 'and struck');
    struck.forEach(at => assert.ok(at.distanceTo(hulk.position) < 30, 'at the hulk, never a drone'));

    const exam = buildBattleScene({ ...prologue.setting, ...prologue.missions[5].setting });
    await exam.ready;
    for (let i = 0; i < 60 * 40; i++) exam.update(1 / 60);
    assert.ok(exam.gunfire.bolts.length > 0 && exam.gunfire.bolts.every(b => b.weapon === 'laser'));
});
