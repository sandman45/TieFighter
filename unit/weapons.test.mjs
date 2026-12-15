// Lasers, warheads, hits and the aim crosshair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THREE, controlClock, makeShip, open, record, silentAudio } from './support/world.mjs';
import { newElement } from './support/page.mjs';
import { firstHit, prepareForRays } from '../webGL/js/utils/meshRaycast.js';
import { boltStrike } from '../webGL/js/sceneSubjects/weapons/boltHit.js';
import LaserCannons from '../webGL/js/sceneSubjects/weapons/LaserCannons.js';
import Warheads from '../webGL/js/sceneSubjects/weapons/Warheads.js';
import { createWarheadLock } from '../webGL/js/sceneSubjects/weapons/WarheadLock.js';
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
    const shooter = makeShip(scene, { name: 'TIE_FIGHTER', designation: 'P' });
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
    const ship = makeShip(scene, armed), target = makeShip(scene, { designation: 'T', z: -100 });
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

// one hit through the code that scores them
function hitOnce({ warhead, player, multiplayer = false, effects = { name: 'EXPLOSION', trigger() {} }, scene = new THREE.Scene(), ...fields }) {
    const ship = makeShip(scene, { designation: 'T', hull: 1000, maxHull: 1000, ...fields });
    let pending = true;
    const weapon = { checkCollision: () => {
        if (!pending) return { collision: false };
        pending = false;
        const hitPoint = new THREE.Vector3(0, 0, 1);
        return warhead ? { collision: true, name: 'Warhead-hit', hitPoint, damage: 300 }
            : { collision: true, name: 'Laser-hit', hitPoint, shooterName: 'TIE_FIGHTER' };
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

test('ships in hyperspace, and wrecks, cannot be hit', () => {
    assert.equal(hitOnce({ jumping: true }).ship.hull, 1000);
    assert.equal(hitOnce({ hull: 0, shields: 50 }).ship.shields, 50);
});

test('a ship at the end of its hull is destroyed and taken out of the scene', t => {
    t.mock.method(console, 'log', () => {});
    const destroyed = record('SHIP_DESTROYED'), shared = record('GAME_STATE');
    const { ship, scene } = hitOnce({ hull: 10 });
    assert.equal(ship.hull, 0);
    assert.deepEqual(destroyed, [{ userId: 'T', designation: 'T', name: 'X_WING', faction: 'REBELLION' }]);
    assert.equal(scene.children.includes(ship), false);
    assert.equal(shared.length, 0);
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
