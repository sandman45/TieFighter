import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// How the people of backdropModels.js#person walk and blink. Both are worked out from
// where they have got to (or the time) alone, never from the last frame.
//
// A walk is not a clip: every foot is planted somewhere along the way and stays there
// until it is lifted to the next place, the legs bent to reach, so that feet do not
// slide, and go up and down steps.

export const STEP = 0.62;              // metres, one foot's place to the other's
const DOWN = 0.6;               // the share of its time a foot is on the ground
const LIFT = 0.045;             // how high it is carried (and twice that over steps)
const AHEAD = 0.07;             // the body is this share of a step nearer the foot that lands than the one that leaves
const ease = (a, b, t) => THREE.MathUtils.smoothstep(t, a, b), mix = (a, b, k) => a + (b - a) * k;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

// a way through [x, z] points, its corners rounded: at(metres) is [x, z, which way]; `length`
export function wayThrough(points) {
    const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
        : new THREE.LineCurve3(...points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    curve.arcLengthDivisions = 300;
    const length = curve.getLength(), place = s => curve.getPointAt(Math.min(1, Math.max(0, s / length)));
    return { length, at: s => {
        const here = place(s), back = place(Math.max(0, s - 0.3)), on = place(Math.min(length, s + 0.3));
        return [here.x, here.z, Math.atan2(on.x - back.x, on.z - back.z)];
    } };
}

// how far someone walking at `pace` metres a second has gone `t` seconds after setting
// off, getting up to speed and coming to rest at the end of `length`
export function goneBy(t, length, pace = 1.35) {
    const UP = 0.5, whole = length / pace + UP;
    if (t <= 0) return 0;
    if (t >= whole) return length;
    const rise = s => pace * s * s / (2 * UP);
    return t < UP ? rise(t) : t > whole - UP ? length - rise(whole - t) : pace * (t - UP / 2);
}

// Puts `one` `gone` metres along `way`, in mid stride. ground(x, z) is how high the floor is
// there; `turned`: which way they face once there (they turn in the last steps);
// `faced`: which way they did before they set off;
// `step`: shorter on stairs; `slope`: the ground slopes (feet lie along it), it has no steps. Before this,
// their pose is attention's (act('salute', 0)); look, speak and blink come after.
export function walk(one, way, gone, { ground = () => 0, turned = null, swing = 0.3, step = STEP, slope = false, faced = null } = {}) {
    unwalk(one);
    if (!one.bone('thigh_l')) {       // (the tests' stand-ins have no bones)
        const [x, z, heading] = way.at(gone);
        one.position.set(x, ground(x, z), z);
        one.rotation.set(0, turned !== null && gone >= way.length ? turned : heading, 0);
        return;
    }
    const { bone } = one, rest = one.userData.stride || (one.userData.stride = measure(one));
    one.userData.walked = MOVED.map(name => bone(name)).filter(Boolean).map(part => [part, part.quaternion.clone()]);
    const { length } = way, [x, z, heading] = way.at(gone);
    let facing = heading;
    const toward = way => Math.atan2(Math.sin(way - heading), Math.cos(way - heading));
    if (turned !== null) facing += toward(turned) * ease(length - 0.75, length, gone);
    if (faced !== null) facing += toward(faced) * (1 - ease(0, 0.9, gone));
    // standing still at either end, full strides between
    const going = ease(0, step * 1.1, gone) * (1 - ease(length - step * 1.1, length, gone));
    one.rotation.set(0, facing, 0);
    one.updateMatrixWorld(true);        // (a bone's world turn doesn't bring its parents up to date)
    const body = Q().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing), right = new THREE.Vector3(1, 0, 0).applyQuaternion(body);
    const feet = ['l', 'r'].map((side, i) => {
        const { ankle, toe } = rest[side], stride = (gone - i * step) / (step * 2), turn = Math.floor(stride), share = stride - turn;
        const planted = n => {
            const [px, pz, way0] = way.at(Math.min(length, Math.max(0, (n + DOWN / 2) * step * 2 + (i - AHEAD) * step)));
            const across = new THREE.Vector3(ankle.x * 0.8, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), way0);
            return new THREE.Vector3(px + across.x, 0, pz + across.z);
        };
        const at = planted(turn), swinging = share > DOWN ? (share - DOWN) / (1 - DOWN) : 0;
        let high = ground(at.x, at.z);
        if (swinging) {
            const next = planted(turn + 1), on = ease(0, 1, swinging), up = ground(next.x, next.z);
            at.lerp(next, on);
            high = mix(high, up, ease(0.1, 0.9, swinging)) 
                // (up at once, then let down: it has stopped falling when it lands, or they stomp)
                + LIFT * (slope || Math.abs(up - high) < 0.02 ? 1 : 2) * 6.75 * swinging * (1 - swinging) ** 2 * going;
        }
        // where that foot is when they only stand
        const still = ankle.clone().setY(0).applyQuaternion(body).add(new THREE.Vector3(x, 0, z));
        high = mix(ground(still.x, still.z), high, going);
        at.lerp(still, 1 - going);
        // heel first, flat, then off the toes
        const off = slope ? 0.3 : 0.62, heel = slope ? -0.12 : -0.24;       // (less of both down a ramp)
        const pitch = going * (share < DOWN ? mix(heel, 0, ease(0, 0.15, share)) + off * ease(0.38, DOWN, share) : mix(off, heel, ease(0, 0.75, swinging)));
        // (it turns about its toes as the heel comes up, about its heel as it lands)
        const reach = Math.hypot(toe.y, toe.z), about = Math.atan2(toe.y, toe.z);
        const lifted = pitch > 0 ? toe.y - reach * Math.sin(about - pitch) : 0.075 * Math.sin(-pitch), on = pitch > 0 ? toe.z - reach * Math.cos(about - pitch) : 0;
        at.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(body), on);
        at.y = high + ankle.y + lifted;
        let lie = 0;
        if (slope) {
            const ahead = new THREE.Vector3(0, 0, 0.1).applyQuaternion(body);
            lie = Math.atan2(ground(at.x - ahead.x, at.z - ahead.z) - ground(at.x + ahead.x, at.z + ahead.z), 0.2);
            at.addScaledVector(ahead, 10 * ankle.y * Math.sin(lie));
            at.y -= ankle.y * (1 - Math.cos(lie));
            lie *= 1 - 0.7 * Math.sin(Math.PI * swinging);
        }
        return { side, at, pitch: pitch + lie, bend: pitch };
    });
    // the hips turn with the leg that reaches, dip on the side that has no foot down and
    // go over to the one that has; the back undoes the turn and the dip
    const phase = gone / step * Math.PI, beat = Math.cos(phase) * going, over = Math.sin(phase - 0.3) * going;
    const up = new THREE.Vector3(0, 1, 0), front = new THREE.Vector3(0, 0, 1).applyQuaternion(body);
    turnBy(bone('pelvis'), up, -0.1 * beat);
    turnBy(bone('pelvis'), front, 0.045 * over);
    turnBy(bone('spine_01'), front, -0.045 * over);
    turnBy(bone('spine_01'), up, 0.12 * beat);
    turnBy(bone('spine_02'), up, 0.05 * beat);
    turnBy(bone('spine_02'), right, 0.03 * going);
    const aside = right.clone().multiplyScalar(0.018 * over);
    one.position.set(x + aside.x, 0, z + aside.z);
    one.updateMatrixWorld(true);
    // as high as both legs let them be, never quite straight
    const most = rest.leg - 0.004 * going, hips = feet.map(({ side, at }) => {
        const hip = V().setFromMatrixPosition(bone(`thigh_${side}`).matrixWorld), flat = Math.hypot(at.x - hip.x, at.z - hip.z);
        return at.y + Math.sqrt(Math.max(0.1, most * most - flat * flat)) - hip.y;
    });
    const level = mix(ground(x, z), (ground(...way.at(gone - 0.3).slice(0, 2)) + ground(...way.at(gone + 0.3).slice(0, 2))) / 2, going);
    const soft = (a, b) => { const k = 0.001 + 0.03 * going, h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k / 4; };
    // (a smooth rise and fall, lowest just after a foot lands, its knee giving)
    one.position.y = soft(level - (0.036 + 0.017 * Math.cos(2 * phase - 0.75)) * going, soft(...hips));
    one.updateMatrixWorld(true);

    // arms against the legs
    const late = Math.cos(phase - 0.45) * going;        // (the forearm follows)
    ['l', 'r'].forEach((side, i) => {
        const fore = (i ? -1 : 1) * beat, after = (i ? -1 : 1) * late;
        turnBy(bone(`upperarm_${side}`), right, fore * swing - 0.03 * going);
        turnBy(bone(`lowerarm_${side}`), right, -(0.2 - 0.13 * after) * going);
    });
    feet.forEach(({ side, at, pitch, bend }) => {
        const [thigh, calf, foot, ball] = ['thigh', 'calf', 'foot', 'ball'].map(name => bone(`${name}_${side}`));
        const hip = V().setFromMatrixPosition(thigh.matrixWorld), to = at.clone().sub(hip);
        const { upper, lower } = rest[side], far = Math.min(to.length(), upper + lower - 0.001);
        to.normalize();
        const along = (upper * upper - lower * lower + far * far) / (2 * far), out = Math.sqrt(Math.max(0, upper * upper - along * along));
        const ahead = new THREE.Vector3(side === 'l' ? 0.1 : -0.1, 0, 1).applyQuaternion(body);
        ahead.addScaledVector(to, -ahead.dot(to)).normalize();
        const knee = hip.clone().addScaledVector(to, along).addScaledVector(ahead, out);
        aimBone(thigh, calf, knee);
        aimBone(calf, foot, at);
        setWorld(foot, Q().setFromAxisAngle(right, pitch).multiply(body).multiply(rest[side].foot));
        if (ball && bend > 0) turnBy(ball, right, -bend * 0.9);
    });
}

// the bones a walk turns are put back before they are turned again, or posed: a clip's
// mixer only writes what has changed since it last did (person's act calls this)
const MOVED = ['pelvis', 'spine_01', 'spine_02', ...['l', 'r'].flatMap(side => ['upperarm', 'lowerarm', 'thigh', 'calf', 'foot', 'ball'].map(name => `${name}_${side}`))];
export function unwalk(one) {
    (one.userData.walked || []).forEach(([part, was]) => part.quaternion.copy(was));
    one.userData.walked = null;
}

// what walking needs of someone standing at attention: their legs' lengths and where they are, from their origin
function measure(one) {
    const { bone } = one, at = one.position.clone(), turn = one.quaternion.clone();
    one.position.set(0, 0, 0);
    one.quaternion.identity();
    one.updateMatrixWorld(true);
    const place = name => V().setFromMatrixPosition(bone(name).matrixWorld), rest = {};
    ['l', 'r'].forEach(side => {
        const [hip, knee, ankle, toe] = ['thigh', 'calf', 'foot', 'ball'].map(name => place(`${name}_${side}`));
        rest[side] = { hip, ankle, toe: toe.clone().sub(ankle), upper: hip.distanceTo(knee), lower: knee.distanceTo(ankle), foot: bone(`foot_${side}`).getWorldQuaternion(Q()) };
    });
    rest.leg = rest.l.upper + rest.l.lower;
    one.position.copy(at);
    one.quaternion.copy(turn);
    one.updateMatrixWorld(true);
    return rest;
}
function setWorld(bone, to) {
    bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).inverse().multiply(to));
    bone.updateMatrixWorld(true);
}
const turnBy = (bone, axis, angle) => setWorld(bone, Q().setFromAxisAngle(axis, angle).multiply(bone.getWorldQuaternion(Q())));
function aimBone(bone, end, at) {
    const from = V().setFromMatrixPosition(bone.matrixWorld), now = V().setFromMatrixPosition(end.matrixWorld).sub(from).normalize();
    setWorld(bone, Q().setFromUnitVectors(now, at.clone().sub(from).normalize()).multiply(bone.getWorldQuaternion(Q())));
}

// how far shut someone's eyes are at a time: a blink every two to five seconds, now
// and then two, each person's (`seed`) at their own
const EVERY = 3.4, LASTS = 0.19;
const chance = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export function blinkAt(t, seed = 0) {
    const own = t + seed * 1.37, round = Math.floor(own / EVERY), since = own - round * EVERY - chance(round + seed * 17) * (EVERY - 1);
    const shut = late => { const k = (since - late) / LASTS; return k <= 0 || k >= 1 ? 0 : k < 0.35 ? ease(0, 0.35, k) : 1 - ease(0.45, 1, k); };
    return Math.max(shut(0), chance(round * 3 + seed) > 0.8 ? shut(0.3) : 0);
}
