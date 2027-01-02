import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { STEP, walk, unwalk, wayThrough, goneBy, blinkAt } from '../webGL/js/cutscene/peopleMoves.js';

const NAMES = ['pelvis', 'spine_01', 'spine_02', ...['l', 'r'].flatMap(side => ['upperarm', 'lowerarm', 'thigh', 'calf', 'foot', 'ball'].map(name => `${name}_${side}`))];

// A skeleton with a person's measures (the game's bones point down their own lengths)
function someone() {
    const one = new THREE.Group(), bones = {};
    const add = (name, parent, x, y, z) => {
        const bone = bones[name] = new THREE.Bone();
        bone.position.set(x, y, z);
        (parent ? bones[parent] : one).add(bone);
    };
    add('pelvis', null, 0, 0.97, 0);
    add('spine_01', 'pelvis', 0, 0.1, 0);
    add('spine_02', 'spine_01', 0, 0.1, 0);
    for (const [side, s] of [['l', 1], ['r', -1]]) {
        add(`upperarm_${side}`, 'spine_02', s * 0.2, 0.25, 0);
        add(`lowerarm_${side}`, `upperarm_${side}`, 0, -0.26, 0);
        add(`thigh_${side}`, 'pelvis', s * 0.1, 0, 0);
        add(`calf_${side}`, `thigh_${side}`, 0, -0.44, 0.01);
        add(`foot_${side}`, `calf_${side}`, 0, -0.44, -0.01);
        add(`ball_${side}`, `foot_${side}`, 0, -0.07, 0.13);
    }
    return Object.assign(one, { bone: name => bones[name], at: name => {
        one.updateMatrixWorld(true);
        return new THREE.Vector3().setFromMatrixPosition(bones[name].matrixWorld);
    } });
}

test('a planted foot stays where it is, on the flat and down a slope, and the legs reach it', () => {
    for (const how of [{}, { ground: (x, z) => 2 - 0.5 * z, slope: true, step: 0.5 }]) {
        const one = someone(), way = wayThrough([[0, 0], [0, 6]]);
        let planted = 0;
        for (let gone = 1; gone < 4.5; gone += 0.02) {
            walk(one, way, gone, how);
            const before = { l: one.at('ball_l'), r: one.at('ball_r') };
            walk(one, way, gone + 0.02, how);
            const moved = ['l', 'r'].map(side => one.at(`ball_${side}`).distanceTo(before[side]));
            assert.ok(Math.min(...moved) < 0.012, `a foot is down at ${gone.toFixed(2)}: ${moved}`);
            if (Math.min(...moved) < 0.001) planted++;
            const ground = how.ground ? how.ground(0, one.position.z) : 0;
            assert.ok(Math.abs(one.position.y - ground) < 0.25, 'the body goes with the ground');
        }
        assert.ok(planted > 90, `held quite still most of the way: ${planted}`);
    }
});

// (at 0.7 m/s down, and the hips dropping 7 cm in a jolt, they looked to be stomping)
test('a foot is let down softly, and the hips rise and fall gently', () => {
    const one = someone(), way = wayThrough([[0, 0], [0, 8]]), PACE = 1.15, dt = 1 / 240, high = [];
    let fastest = 0, was = null;
    for (let gone = STEP * 4; gone < STEP * 8; gone += PACE * dt) {
        walk(one, way, gone);
        const stride = gone / (STEP * 2), foot = one.at('foot_l').y;
        high.push(one.at('pelvis').y);
        if (was !== null && stride % 1 > 0.95) fastest = Math.max(fastest, (was - foot) / dt);
        was = foot;
    }
    const jolt = Math.max(...high.slice(2).map((y, i) => Math.abs(y - 2 * high[i + 1] + high[i]) / dt / dt));
    assert.ok(fastest < 0.25, `a foot lands at ${fastest.toFixed(2)} m/s`);
    assert.ok(Math.max(...high) - Math.min(...high) < 0.045, 'the hips stay within a few centimetres');
    assert.ok(jolt < 25, `the hips are jolted at ${jolt.toFixed(0)} m/s2`);
});

test('a walk is the same whichever moment was drawn before it, and is undone', () => {
    const way = wayThrough([[0, 0], [0.3, 2], [1.6, 4]]), one = someone(), other = someone();
    const turns = who => ['thigh_l', 'calf_r', 'spine_01', 'upperarm_l'].map(name => who.bone(name).quaternion.toArray().map(n => +n.toFixed(6)));
    const still = turns(one);
    [0.4, 3, 1.1, 2].forEach(gone => walk(one, way, gone));
    walk(other, way, 2);
    assert.deepEqual(turns(one), turns(other));
    unwalk(one);
    assert.deepEqual(turns(one), still);
});

test('they set off and end standing still, where and as they were told', () => {
    const way = wayThrough([[0, 0], [0.3, 2], [1.6, 4]]), one = someone();
    walk(one, way, way.length, { turned: 0 });
    assert.ok(one.position.distanceTo(new THREE.Vector3(1.6, 0, 4)) < 0.01);
    assert.ok(Math.abs(one.rotation.y) < 1e-6);
    assert.ok(Math.abs(one.at('foot_l').z - one.at('foot_r').z) < 0.01, 'feet together');
    assert.equal(goneBy(-1, 5), 0);
    assert.equal(goneBy(60, 5), 5);
    let last = 0;
    for (let t = 0; t < 6; t += 0.05) {
        const gone = goneBy(t, 5);
        assert.ok(gone >= last && gone - last < 0.08);
        last = gone;
    }
});

test('eyes are open nearly all the time, shut now and then, each in their own time', () => {
    const shut = seed => Array.from({ length: 3000 }, (_, i) => blinkAt(i / 50, seed));
    [1, 2, 5].forEach(seed => {
        const all = shut(seed), blinks = all.filter((s, i) => s > 0.5 && !(all[i - 1] > 0.5)).length;
        assert.ok(blinks >= 10 && blinks <= 40, `${blinks} blinks a minute`);
        assert.ok(all.filter(s => s > 0).length < 400 && Math.max(...all) > 0.9);
    });
    assert.notDeepEqual(shut(1), shut(2));
});

// (they once glided: the salute, set after the walk in the same frame, put their limbs back)
test('the cadets really walk down the ramp: legs and arms swing, until they stand in line', async () => {
    const { setModelLoader } = await import('../webGL/js/campaignMenu/backdropModels.js');
    const { WELCOME_SHOTS } = await import('../webGL/js/cutscene/welcomeShots.js');
    setModelLoader(async url => {
        if (!url.includes('people/')) return { animations: [], scene: new THREE.Group().add(new THREE.Mesh(new THREE.BoxBufferGeometry(1, 0.3, 1), new THREE.MeshBasicMaterial())) };
        const one = someone(), scene = new THREE.Group();
        [...one.children].forEach(part => scene.add(part));
        scene.traverse(part => { part.name = NAMES.find(name => one.bone(name) === part) || part.name; });
        return { scene, animations: [new THREE.AnimationClip('salute', 1, [])] };
    });
    const { scene, draw } = await WELCOME_SHOTS.welcome(), cadets = scene.children.filter(({ name }) => name.startsWith('PERSON_cadet'));
    assert.equal(cadets.length, 5);
    const swing = (from, to) => cadets.map(one => ['thigh_l', 'thigh_r', 'upperarm_l', 'upperarm_r'].map(name => {
        const first = new THREE.Quaternion();
        let most = 0;
        for (let t = from; t < to; t += 0.1) {
            draw(t);
            if (t === from) first.copy(one.bone(name).quaternion);
            most = Math.max(most, first.angleTo(one.bone(name).quaternion) * 180 / Math.PI);
        }
        return most;
    })).flat();
    assert.ok(Math.min(...swing(5, 7)) > 12, 'every leg and arm moves');
    assert.ok(Math.max(...swing(11, 14)) < 0.5, 'and is still in the line');
});
