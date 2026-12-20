// The campaign: its battles, what a pilot may fly, the galaxy map and the campaign screen.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { element } from './support/page.mjs';
import { THREE } from './support/world.mjs';
import battles, { battleOfMission, BATTLE_COUNT } from '../webGL/js/campaignMenu/battles.js';
import campaign from '../webGL/js/campaignMenu/campaign.js';
import { STATE, battleState, missionState, currentBattleIndex } from '../webGL/js/campaignMenu/campaignProgress.js';
import { buildGalaxy, markerLook, viewOf, systemPosition } from '../webGL/js/campaignMenu/galaxyMap.js';
import GalaxyFleet, { fleetSlots, sail, settle, stationOf, SHIP_LENGTH } from '../webGL/js/campaignMenu/galaxyFleet.js';
import { URLS, craft, fitModel, setModelLoader, addEngines, flickerEngines } from '../webGL/js/campaignMenu/backdropModels.js';
import { buildBattleScene, patrolRoute, patrolPoint, poseOnPatrol, poseFormation, wingSlot, LENGTHS } from '../webGL/js/campaignMenu/battleScene.js';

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
    const keys = battles.flatMap(battle => battle.missions.filter(mission => mission.key).map(mission => mission.key));
    assert.deepEqual(keys, [...ACADEMY, 'missionOne', 'missionRedAlert']);
    keys.forEach(key => assert.equal(campaign[key] && campaign[key].active, true, key));
    keys.forEach(key => assert.ok(key.search('mission') >= 0, key));
    assert.equal(battleOfMission('missionOne'), battles[1]);
    assert.equal(battleOfMission('missionAcademyExam'), battles[0]);
    assert.equal(battleOfMission('nothing'), null);
    // the systems are spread out on the map, not on top of each other
    const positions = battles.map(systemPosition);
    positions.forEach((a, i) => positions.slice(i + 1).forEach(b => assert.ok(a.distanceTo(b) > 8)));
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
    battles.slice(2).forEach((battle, i) => assert.equal(battleState(battles, i + 2, []), STATE.COMING_SOON));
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
    assert.equal(battleState(battles, 1, ['missionOne', 'missionRedAlert']), STATE.COMPLETED);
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

    // the next battle isn't made yet
    CampaignMenu.onKeyDown(39);
    assert.equal(element('galaxyBattleTitle').textContent, 'THE SEPAN CIVIL WAR');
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
    assert.ok(rows[2].className.includes('state-comingSoon'));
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

test('each battle has a setting made of craft the game has, which builds with every ship in it', async () => {
    for (const battle of battles) {
        const { setting } = battle;
        assert.ok(setting && setting.sky && setting.ships.length >= 2, battle.id);
        setting.ships.forEach(ship => {
            assert.ok(URLS[ship.model] && LENGTHS[ship.model], `${battle.id} ${ship.model}`);
            assert.ok(['station', 'patrol', undefined].includes(ship.behaviour));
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
