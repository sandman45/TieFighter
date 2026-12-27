// Lasers, warheads, hits and the aim crosshair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, controlClock, makeShip, open, record, silentAudio } from './support/world.mjs';
import { newElement } from './support/page.mjs';
import { firstHit, prepareForRays } from '../webGL/js/utils/meshRaycast.js';
import { boltStrike } from '../webGL/js/sceneSubjects/weapons/boltHit.js';
import LaserCannons from '../webGL/js/sceneSubjects/weapons/LaserCannons.js';
import { BOLT_COLOURS } from '../webGL/js/utils/laserBolt.js';
import Warheads from '../webGL/js/sceneSubjects/weapons/Warheads.js';
import { createWarheadLock, tooCloseToLaunch, inSights } from '../webGL/js/sceneSubjects/weapons/WarheadLock.js';
import { FX_LAYER } from '../webGL/js/utils/glow.js';
import createWarheadAttack from '../webGL/js/ai/warheadAttack.js';
import WeaponsCollisionManager from '../webGL/js/controls/WeaponsCollisionManager.js';
import HitEffects from '../webGL/js/sceneSubjects/HitEffects.js';
import { AimReticle } from '../webGL/js/HUD/aimReticle.js';

const AHEAD = new THREE.Vector3(0, 0, -1);

test('fast ray tests agree with the three.js raycaster', () => {
    let seed = 7;   // the same rays every run
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const shapes = [
        [new THREE.TorusKnotBufferGeometry(10, 3, 200, 16), THREE.FrontSide],
        [new THREE.TorusKnotBufferGeometry(10, 3, 200, 16).toNonIndexed(), THREE.DoubleSide],
        [new THREE.SphereBufferGeometry(12, 40, 30), THREE.BackSide],
    ];
    const ship = new THREE.Group(), inner = new THREE.Group();
    inner.rotation.y = 3.15;
    inner.scale.setScalar(0.3);
    shapes.forEach(([geometry, side], i) => {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side }));
        mesh.position.x = i * 25;
        inner.add(mesh);
    });
    ship.add(inner);
    ship.position.set(50, 20, -80);
    ship.rotation.set(0.4, 1.1, -0.3);
    ship.updateMatrixWorld(true);
    prepareForRays(ship);
    const box = new THREE.Box3().setFromObject(ship), size = box.getSize(new THREE.Vector3());
    const inBox = () => new THREE.Vector3(random(), random(), random()).multiply(size).add(box.min);
    let hits = 0, misses = 0;
    for (let i = 0; i < 600; i++) {
        const origin = inBox().addScaledVector(
            new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), size.length() * 2 * random());
        const raycaster = new THREE.Raycaster(origin, inBox().sub(origin).normalize(), 0, i % 3 ? Infinity : size.length());
        const expected = raycaster.intersectObject(ship, true)[0], actual = firstHit(ship, raycaster);
        assert.equal(!!actual, !!expected, `ray ${i}`);
        if (!expected) { misses++; continue; }
        hits++;
        assert.ok(Math.abs(expected.distance - actual.distance) < size.length() * 1e-4, `ray ${i}`);
        assert.equal(actual.object, expected.object);
    }
    assert.ok(hits > 100 && misses > 50, `${hits} hits, ${misses} misses`);
});

test('a bolt has thickness against small craft, but not against capital ships', () => {
    const scene = new THREE.Scene();
    const strike = (name, x) => boltStrike(new THREE.Vector3(x, 0, 0), AHEAD, makeShip(scene, { name, z: -20 }), 100);
    assert.ok(strike('X_WING', 0));
    assert.ok(strike('X_WING', 1.3));
    assert.equal(strike('X_WING', 1.5), null);
    assert.equal(strike('ISD', 1.3), null);
});

test('laser bolts fly along the nose and strike the ship ahead, not the one that fired', () => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'P', faction: 'IMPERIAL' });
    const target = makeShip(scene, { designation: 'T', z: -30 });
    const lasers = LaserCannons(scene, { speed: 2.2 }, open, silentAudio);
    lasers.fire(shooter, 2, 'IMPERIAL');
    assert.equal(scene.children.length, 4);
    const hits = [];
    for (let frame = 0; frame < 40; frame++) {
        lasers.update();
        scene.updateMatrixWorld(true);
        assert.equal(lasers.checkCollision(shooter).collision, false);
        for (let hit; (hit = lasers.checkCollision(target)).collision;) hits.push(hit);
    }
    assert.equal(hits.length, 2);   // one from each cannon, each spent on its hit
    assert.equal(hits[0].shooterName, 'TIE_FIGHTER');
    assert.equal(scene.children.length, 2);
});

test('bolts are streaks along their path: green for the Empire, red for the rest, blue for ion', () => {
    const scene = new THREE.Scene();
    const lasers = LaserCannons(scene, { speed: 2.2 }, open, silentAudio);
    const shooter = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'P', faction: 'IMPERIAL' });
    shooter.rotation.set(0.4, 1.1, 0);
    const colours = ['IMPERIAL', 'REBELLION', 'DIMOK'].map(side => {
        lasers.fire(shooter, 2, side);
        return lasers.liveBolts().slice(-1)[0].mesh.material.color.getHex();
    });
    shooter.ionCannons = true;
    lasers.fire(shooter, 2, 'IMPERIAL');
    colours.push(lasers.liveBolts().slice(-1)[0].mesh.material.color.getHex());
    const { IMPERIAL, REBELLION, ION } = BOLT_COLOURS;
    assert.deepEqual(colours, [IMPERIAL, REBELLION, REBELLION, ION].map(hex => new THREE.Color(hex).convertSRGBToLinear().getHex()));
    lasers.fireFrom(shooter, new THREE.Vector3(), new THREE.Vector3(0, 3, -4), 'REBELLION', { heavy: true });
    lasers.fireFrom(shooter, new THREE.Vector3(), new THREE.Vector3(0, 0, -1), 'REBELLION');   // straight back along its own z
    lasers.liveBolts().forEach(({ mesh, direction }) => {
        const size = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).getSize(new THREE.Vector3());
        assert.ok(size.z > size.x * 5, 'long and thin');
        assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion).dot(direction) > 0.999, 'along its path');
    });
});

test('both cannons\' bolts landing in the same step flash on the near side of the ship', () => {
    // wherever the hull falls in a bolt's step (3 units a step here)
    for (const z of [-30, -29.5, -29, -28.5, -28, -27.5]) {
        const scene = new THREE.Scene();
        const shooter = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'P', faction: 'IMPERIAL', playerName: 'PLAYER1' });
        const target = makeShip(scene, { designation: 'T', z, size: 6, hull: 1000, maxHull: 1000, shields: 0 });
        const lasers = LaserCannons(scene, { speed: 3 }, open, silentAudio);
        const flashes = [];
        const effects = { name: 'EXPLOSION', trigger: position => flashes.push(position.clone()) };
        const manager = WeaponsCollisionManager([lasers], 'P', scene, { multiPlayer: { active: false } });
        lasers.fire(shooter, 2, 'IMPERIAL');
        const nearSide = new THREE.Box3().setFromObject(target).max.z;
        for (let step = 0; step < 20; step++) {
            scene.updateMatrixWorld(true);
            manager.checkCollision([effects, { mesh: target }]);
            lasers.update();
        }
        assert.equal(flashes.length, 2, `hull at z ${z}`);   // the pair arrives together: both count
        flashes.forEach(point => assert.ok(Math.abs(point.z - nearSide) < 0.01, `hull at z ${z}: flash at z ${point.z}, near side ${nearSide}`));
    }
});

test('the AI\'s bolts pass through its own side; the player\'s hit anyone', () => {
    const scene = new THREE.Scene();
    const lead = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'BETA_2', faction: 'IMPERIAL', z: -30 });
    const strikes = shooter => {
        const lasers = LaserCannons(scene, { speed: 2.2 }, open, silentAudio);
        lasers.fire(shooter, 2, 'IMPERIAL');
        let hits = 0;
        for (let frame = 0; frame < 40; frame++) {
            lasers.update();
            scene.updateMatrixWorld(true);
            if (lasers.checkCollision(lead).collision) hits++;
        }
        return hits;
    };
    assert.equal(strikes(makeShip(scene, { name: 'TIE_FIGHTER', designation: 'BETA_1', faction: 'IMPERIAL' })), 0);
    assert.equal(strikes(makeShip(scene, { name: 'TIE_FIGHTER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1', x: 0.01 })), 2);
});

test('laser bolts end at the edge of the map', () => {
    const scene = new THREE.Scene();
    const lasers = LaserCannons(scene, { speed: 2 }, { checkCollision: ({ position }) => position.z < -10 }, silentAudio);
    lasers.fire(makeShip(scene), 2, 'REBELLION');
    for (let frame = 0; frame < 10; frame++) lasers.update();
    assert.equal(scene.children.length, 1);
});

const armed = { name: 'TIE_ADVANCED', designation: 'P', faction: 'IMPERIAL', warheads: 8, warheadType: 'MISSILE' };

test('a warhead lock builds on a target in the sights, drains off it and restarts on a new one', () => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, armed), target = makeShip(scene, { designation: 'T', z: -100 });
    const lock = createWarheadLock();
    const hold = (seconds, at = target) => { for (let t = 0; t < seconds - 1e-9; t += 0.1) lock.update(0.1, shooter, at); return lock.getState(); };
    assert.equal(hold(1), 'locking');
    assert.equal(hold(4), 'locked');
    assert.equal(lock.quality(), 5);
    target.position.x = 60;
    assert.equal(hold(1), 'locking');
    assert.equal(hold(10), 'none');
    target.position.x = 0;
    hold(5);
    assert.equal(hold(0.1, makeShip(scene, { designation: 'U', z: -100 })), 'locking');
    hold(5);
    shooter.warheads = 0;
    assert.equal(hold(0.1), 'none');
});

function flight(quality) {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, armed), target = makeShip(scene, { designation: 'T', x: 40, z: -120 });
    const system = Warheads(scene, null);
    const incoming = record('WARHEAD_INCOMING');
    system.launch(shooter, target, quality);
    for (let frame = 0; frame < 600; frame++) {
        system.update(frame / 60);
        scene.updateMatrixWorld(true);
        const hit = system.checkCollision(target);
        if (hit.collision) return { damage: hit.damage, left: shooter.warheads, flying: system.active.length, warned: incoming.length };
    }
    return { damage: 0, left: shooter.warheads, warned: incoming.length };
}

test('a locked missile turns to catch its target; one fired without a lock flies past', () => {
    assert.deepEqual(flight(5), { damage: 300, left: 7, flying: 0, warned: 1 });
    assert.deepEqual(flight(0), { damage: 0, left: 7, warned: 0 });
});

test('a torpedo homes on a capital ship\'s hull, not on the model\'s origin', () => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, { ...armed, name: 'Y_WING', warheadType: 'TORPEDO' });
    const isd = makeShip(scene, { name: 'ISD', designation: 'ISD', y: -40, z: -200, size: 60 });
    isd.children[0].position.y = 40;
    scene.updateMatrixWorld(true);
    const system = Warheads(scene, null);
    system.launch(shooter, isd, 5);
    let hit = { collision: false };
    for (let frame = 0; frame < 3000 && !hit.collision; frame++) {
        system.update(frame / 60);
        hit = system.checkCollision(isd);
    }
    assert.equal(hit.damage, 62.5);
});

test('a warhead hits a ship in its way only on its hull, not in the empty corners of its box', () => {
    // flies at a target 120 ahead past a bystander made of two parts, one each
    // side of its path; or with one part in the path
    function past(parts) {
        const scene = new THREE.Scene();
        const shooter = makeShip(scene, armed), target = makeShip(scene, { designation: 'T', z: -120 });
        const bystander = makeShip(scene, { name: 'TRANSPORT', designation: 'B', z: -60, size: 1 });
        bystander.remove(bystander.children[0]);
        parts.forEach(x => {
            const part = new THREE.Mesh(new THREE.BoxBufferGeometry(4, 4, 4), new THREE.MeshPhongMaterial());
            part.position.x = x;
            bystander.add(part);
        });
        scene.updateMatrixWorld(true);
        const system = Warheads(scene, null);
        system.launch(shooter, target, 5);
        for (let frame = 0; frame < 600; frame++) {
            system.update(frame / 60);
            scene.updateMatrixWorld(true);
            if (system.checkCollision(bystander).collision) return 'bystander';
            if (system.checkCollision(target).collision) return 'target';
        }
        return 'nothing';
    }
    assert.equal(past([-30, 30]), 'target');
    assert.equal(past([0]), 'bystander');
});

test('warheads burn out, and cannot be launched by a wreck or without ammunition', () => {
    const scene = new THREE.Scene();
    const system = Warheads(scene, null);
    assert.equal(system.launch(makeShip(scene, { ...armed, warheads: 0 }), null, 0), null);
    assert.equal(system.launch(makeShip(scene, { ...armed, hull: 0 }), null, 0), null);
    const remote = makeShip(scene, { ...armed, warheads: 0 });
    assert.ok(system.launch(remote, null, 0, { remote: true, type: 'TORPEDO' }));   // replayed from another player
    system.update(0);
    system.update(1000);
    assert.equal(system.active.length, 0);
});

test('AI ships launch once locked, then pause before the next', t => {
    const clock = controlClock(t);
    const scene = new THREE.Scene();
    const ship = makeShip(scene, armed), target = makeShip(scene, { name: 'CORVETTE', designation: 'T', z: -200 });
    const times = [];
    const attack = createWarheadAttack({ modelGroup: ship, warheads: { launch: (from, at, quality) => ({ quality }) } });
    for (let s = 0; s < 12; s += 0.1) {
        const warhead = attack.update(target);
        if (warhead) { times.push(s); assert.equal(warhead.quality >= 5, true); }
        clock.advance(0.1);
    }
    assert.equal(times.length, 2);
    assert.ok(times[0] >= 4.7 && times[0] < 5, `first at ${times[0]}`);
    assert.ok(times[1] - times[0] >= 4 - 1e-6);
});

test('a fighter on a run at a big ship launches a pair, then waits for its next pass', t => {
    const clock = controlClock(t);
    const scene = new THREE.Scene();
    const ship = makeShip(scene, armed), target = makeShip(scene, { name: 'CORVETTE', designation: 'T', z: -200 });
    const times = [];
    const attack = createWarheadAttack({ modelGroup: ship, warheads: { launch: () => true }, perPass: 2, gapMs: 1000 });
    const fly = seconds => { for (let s = 0; s < seconds; s += 0.1) { if (attack.update(target)) times.push(performance.now()); clock.advance(0.1); } };
    fly(12);
    assert.equal(times.length, 2, 'two this pass, however long it stays locked');
    assert.ok(times[1] - times[0] >= 1000 - 1e-6 && times[1] - times[0] < 1200);
    // the next pass locks on afresh, then two more
    attack.newPass();
    const passStart = performance.now();
    fly(7);
    assert.equal(times.length, 4, 'and two more on the next');
    assert.ok(times[2] - passStart >= 4700, `next pass launched ${times[2] - passStart} ms in`);
});

test('nobody launches a warhead at a target too close: 50 from a fighter, 150 from a transport or capital ship', t => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, armed);
    const at = (z, fields = {}) => tooCloseToLaunch(shooter, makeShip(scene, { designation: 'T' + z, z, ...fields }));
    assert.deepEqual([at(-40), at(-60)], [true, false]);   // measured to the near side of a 2-unit ship
    assert.deepEqual([at(-140, { name: 'TRANSPORT' }), at(-160, { name: 'TRANSPORT' })], [true, false]);
    assert.deepEqual([at(-140, { name: 'ISD' }), at(-160, { name: 'ISD' })], [true, false]);
    assert.equal(tooCloseToLaunch(shooter, null), false);

    // the AI keeps its lock while too close and launches once it is far enough out
    const clock = controlClock(t);
    const ship = makeShip(scene, armed), target = makeShip(scene, { name: 'CORVETTE', designation: 'NEAR', z: -30 });
    let launched = 0;
    const attack = createWarheadAttack({ modelGroup: ship, warheads: { launch: () => ++launched } });
    for (let s = 0; s < 8; s += 0.1) { attack.update(target); clock.advance(0.1); }
    assert.deepEqual([launched, attack.getState()], [0, 'locked']);
    target.position.z = -200;
    scene.updateMatrixWorld(true);
    attack.update(target);
    assert.equal(launched, 1);
});

test('warheads glow in their colour and leave a trail that fades out after them', () => {
    const scene = new THREE.Scene();
    const shooter = makeShip(scene, { ...armed, warheads: 8 }), target = makeShip(scene, { designation: 'T', z: -300 });
    const system = Warheads(scene, null);
    const missile = system.launch(shooter, target, 5);
    const torpedo = system.launch(shooter, null, 0, { type: 'TORPEDO' });
    const halo = warhead => warhead.mesh.children.find(child => child.isSprite);
    assert.equal(halo(missile).material.color.getHex(), 0xffaa33);
    assert.equal(halo(torpedo).material.color.getHex(), 0x66aaff);
    assert.ok(halo(torpedo).scale.x > halo(missile).scale.x);
    assert.equal(halo(missile).material.blending, THREE.AdditiveBlending);
    const effects = new THREE.Layers();
    effects.set(FX_LAYER);
    assert.ok(halo(missile).layers.test(effects) && !halo(missile).layers.test(new THREE.Layers()));   // main view only

    const trails = () => scene.children.filter(child => child.name === 'WARHEAD_TRAIL');
    assert.equal(trails().length, 2);
    for (let step = 0; step < 10; step++) system.update(step / 60);
    const points = missile.trail.geometry.attributes.position;
    const newest = new THREE.Vector3().fromBufferAttribute(points, 0);
    const older = new THREE.Vector3().fromBufferAttribute(points, 5);
    assert.ok(newest.distanceTo(missile.mesh.position) < 1e-6);
    assert.ok(older.z > newest.z + 5, 'the trail lies behind the missile');

    let step = 10;
    while (system.active.includes(missile) && step < 2000) {
        system.update(step++ / 60);
        scene.updateMatrixWorld(true);
        system.checkCollision(target);
    }
    assert.equal(system.active.includes(missile), false);
    assert.equal(scene.children.includes(missile.mesh), false);
    assert.equal(trails().includes(missile.trail), true);   // still burning out
    for (let i = 0; i < 40; i++) system.update(step++ / 60);
    assert.equal(trails().includes(missile.trail), false);
});

// one hit through the code that scores them
function hitOnce({ warhead, player, shooterId, multiplayer = false, effects = { name: 'EXPLOSION', trigger() {} }, scene = new THREE.Scene(), ...fields }) {
    const ship = makeShip(scene, { designation: 'T', hull: 1000, maxHull: 1000, ...fields });
    let pending = true;
    const weapon = { checkCollision: () => {
        if (!pending) return { collision: false };
        pending = false;
        const hitPoint = new THREE.Vector3(0, 0, 1);
        return warhead ? { collision: true, name: 'Warhead-hit', hitPoint, damage: 300, shooterId }
            : { collision: true, name: 'Laser-hit', hitPoint, shooterName: 'TIE_FIGHTER', shooterId };
    } };
    WeaponsCollisionManager([weapon], player ? 'T' : 'P', scene, { multiPlayer: { active: multiplayer } })
        .checkCollision([effects, { mesh: ship }]);
    return { ship, scene };
}

test('hits take shields first, then hull, and tell the HUD whose they were', () => {
    const targetHit = record('TARGET_DAMAGED'), playerHit = record('PLAYER_DAMAGED');
    const after = fields => { const { ship } = hitOnce(fields); return [ship.shields, ship.hull]; };
    assert.deepEqual(after({ shields: 0 }), [0, 980]);
    assert.deepEqual(after({ shields: 100 }), [80, 1000]);
    assert.deepEqual(after({ shields: 5 }), [0, 985]);
    assert.deepEqual(after({ shields: 100, warhead: true }), [0, 800]);
    assert.deepEqual([targetHit.length, playerHit.length], [4, 0]);
    hitOnce({ player: true });
    assert.deepEqual([targetHit.length, playerHit.length], [4, 1]);
});

test('ships in hyperspace, wrecks and ships not in the battle cannot be hit', () => {
    assert.equal(hitOnce({ jumping: true }).ship.hull, 1000);
    assert.equal(hitOnce({ arrived: false }).ship.hull, 1000);   // waiting to arrive, jumped out, or put away
    assert.ok(hitOnce({ arrived: true }).ship.hull < 1000);
    assert.equal(hitOnce({ hull: 0, shields: 50 }).ship.shields, 50);
});

test('a ship at the end of its hull is destroyed and taken out of the scene', t => {
    t.mock.method(console, 'log', () => {});
    const destroyed = record('SHIP_DESTROYED'), shared = record('GAME_STATE');
    const { ship, scene } = hitOnce({ hull: 10 });
    assert.equal(ship.hull, 0);
    assert.deepEqual(destroyed, [{ userId: 'T', designation: 'T', name: 'X_WING', faction: 'REBELLION', weapon: 'LASER' }]);
    assert.equal(scene.children.includes(ship), false);
    assert.equal(shared.length, 0);
    hitOnce({ hull: 10, shooterId: 'ALPHA_ONE' });
    hitOnce({ hull: 10, warhead: true, shooterId: 'GOLD_TWO' });
    assert.deepEqual(destroyed.slice(1).map(post => post.killedBy), ['ALPHA_ONE', 'GOLD_TWO']);   // who did it
    hitOnce({ hull: 10, multiplayer: true });
    assert.deepEqual([shared[0].type, shared[0].userIdDestroyed], ['DESTROYED', 'T']);   // the other players hear of it
});

test('hits flash and throw sparks: lasers small, warheads big, shields their own colour', () => {
    function flash(fields) {
        const scene = new THREE.Scene();
        let sounds = 0;
        const effects = HitEffects(scene, { playSound: () => { sounds++; } }, new THREE.PerspectiveCamera());
        const { ship } = hitOnce({ scene, effects, ...fields });
        effects.update(0);
        effects.update(0.05);
        const group = scene.children[1], flare = group.children[1];
        const size = flare.scale.x, color = flare.material.color.getHex();
        ship.position.x += 5;   // the flash rides along with the ship
        effects.update(0.1);
        assert.ok(Math.abs(group.position.x - 5) < 0.01);
        for (let time = 0.2; time < 2; time += 0.1) effects.update(time);
        assert.equal(scene.children.length, 1);   // burnt out: only the ship remains
        assert.equal(sounds, 1);
        return { size, color };
    }
    const hull = flash({ shields: 0 }), shield = flash({ shields: 100 }), warhead = flash({ shields: 0, warhead: true });
    assert.ok(warhead.size > hull.size * 2);
    assert.notEqual(shield.color, hull.color);
});

test('the aim crosshair predicts hits, misses and friendlies, and leads moving targets', () => {
    const BOLT_SPEED = 2.2;
    const setup = ships => {
        const scene = new THREE.Scene();
        const shooter = makeShip(scene, { designation: 'PLAYER', faction: 'IMPERIAL' });
        const others = ships.map((ship, i) => makeShip(scene, { designation: `SHIP${i}`, size: 4, ...ship }));
        const reticle = new AimReticle(newElement(), new THREE.PerspectiveCamera(60, 1, 1, 3000));
        const predict = () => {
            scene.updateMatrixWorld(true);
            const hit = reticle.predictHit(scene, shooter, BOLT_SPEED);
            return hit && [hit.ship.userId, AimReticle.isHostile(shooter, hit.ship)];
        };
        return { scene, others, reticle, predict };
    };
    assert.deepEqual(setup([{ z: -100 }]).predict(), ['SHIP0', true]);
    assert.equal(setup([{ x: 30, z: -100 }]).predict(), null);
    assert.deepEqual(setup([{ z: -100, faction: 'NEUTRAL' }]).predict(), ['SHIP0', false]);
    assert.deepEqual(setup([{ z: -200 }, { z: -80 }]).predict(), ['SHIP1', true]);
    // crossing at 0.4 a frame, 18 left of the line: a bolt takes about 45 frames to
    // get there, so it hits only once the ship's motion is known
    const { scene, others, reticle, predict } = setup([{ x: -18.6, z: -100 }]);
    assert.equal(predict(), null);
    reticle.rememberPositions(scene);
    others[0].position.x += 0.4;
    assert.deepEqual(predict(), ['SHIP0', true]);
});

test('the player\'s torpedoes lock on any craft from 855 within 6 degrees, missiles on fighters from 500; computer pilots keep the original\'s lock', () => {
    const scene = new THREE.Scene();
    const xwing = makeShip(scene, { name: 'X_WING', designation: 'RED_1', z: -800, x: 50 });   // 3.6 degrees off the nose
    const player = makeShip(scene, { name: 'TIE_BOMBER', designation: 'ALPHA_1', faction: 'IMPERIAL', playerName: 'PLAYER1', warheadType: 'TORPEDO' });
    assert.equal(inSights(player, xwing), true);
    xwing.position.z = -900;
    scene.updateMatrixWorld(true);
    assert.equal(inSights(player, xwing), false, 'beyond 855');
    xwing.position.z = -800;
    scene.updateMatrixWorld(true);
    player.warheadType = 'MISSILE';
    assert.equal(inSights(player, xwing), false, 'a missile: 500 for a fighter');
    xwing.position.set(10, 0, -480);   // inside the 2-degree cone
    scene.updateMatrixWorld(true);
    assert.equal(inSights(player, xwing), true, 'the player\'s missile: from 500');
    const gunboat = makeShip(scene, { name: 'ASSAULT_GUNBOAT', designation: 'GAMMA_2', faction: 'IMPERIAL', warheadType: 'MISSILE' });
    assert.equal(inSights(gunboat, xwing), false, 'a computer pilot\'s missile: the original\'s 356');
    xwing.position.set(50, 0, -800);
    scene.updateMatrixWorld(true);
    const bomber = makeShip(scene, { name: 'TIE_BOMBER', designation: 'GAMMA_1', faction: 'IMPERIAL', warheadType: 'TORPEDO' });
    assert.equal(inSights(bomber, xwing), false, 'a computer pilot: the original\'s');
});

test('as the original\'s AI, a computer pilot launches warheads only at the big ships (size class 3 and up), unless told it may', t => {
    const clock = controlClock(t);
    const scene = new THREE.Scene();
    const ship = makeShip(scene, armed);
    const fly = (target, options = {}) => {
        let launched = 0;
        const attack = createWarheadAttack({ modelGroup: ship, warheads: { launch: () => ++launched }, ...options });
        for (let s = 0; s < 6; s += 0.1) { attack.update(target); clock.advance(0.1); }
        return launched;
    };
    const at = name => makeShip(scene, { name, designation: name, z: -300 });
    assert.deepEqual(['X_WING', 'TRANSPORT', 'CARGO_FERRY', 'CORVETTE', 'FRIGATE'].map(name => fly(at(name)) > 0), [false, false, false, true, true]);
    // (our wingmen's torpedo runs on the cargo they are ordered to strike)
    assert.ok(fly(at('CARGO_FERRY'), { alsoAt: target => target.name === 'CARGO_FERRY' }) > 0);
});
