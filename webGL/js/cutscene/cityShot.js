import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { modelOf } from '../campaignMenu/backdropModels.js';
import { aim, flyPath, seeded, NOISE } from './spaceKit.js';
import { space, quick, COLD } from './shotKit.js';

// Coruscant by night: the Emperor's palace above the city, TIEs and a shuttle
// going in to it. models/palace is two meshes made in Blender: STONE, whose
// colours are the night's light on it, worked out there, and LIGHTS, its
// windows and lamps (only what this shot's camera can see of either). So nothing here lights them: these shaders only colour
// the stone, and lay the city's haze over both.

const HAZE = `
    uniform vec3 eye; varying vec3 vAt;
    // the colour of the air along a line of sight: violet over the horizon, teal to the left, dark above
    vec3 airColour(vec3 way) {
        float side = smoothstep(-0.55, 0.4, way.x);
        return mix(vec3(0.035, 0.085, 0.13), vec3(0.235, 0.20, 0.40), side);
    }
    vec3 hazed(vec3 colour, float light) {
        vec3 sight = vAt - eye; float far = length(sight);
        float thick = (1.0 - exp(-far * 0.00068)) * exp(-max(vAt.y, 0.0) * 0.0022);
        colour = mix(colour, airColour(sight / far), clamp(thick, 0.0, 1.0) * light);
        // the glow that lies in the streets
        float low = exp(-max(vAt.y + 26.0, 0.0) * 0.045) * smoothstep(120.0, 420.0, far) * (1.0 - smoothstep(900.0, 2600.0, far));
        return colour + vec3(0.02, 0.20, 0.34) * low * light;
    }`;

const STONE_VERTEX = `
    attribute vec3 color; varying vec3 vLight, vAt;
    void main() {
        vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz;
        vLight = color * color * 4.0;
        gl_Position = projectionMatrix * viewMatrix * at;
    }`;
const STONE_FRAGMENT = `
    varying vec3 vLight;
    ${NOISE} ${HAZE}
    void main() {
        // laid out on whichever way the wall faces
        vec3 faces = abs(cross(dFdx(vAt), dFdy(vAt)));
        vec2 vUv = (faces.y > faces.x && faces.y > faces.z ? vAt.xz : faces.x > faces.z ? vAt.zy : vAt.xy) / 48.0;
        // plates of two sizes, hardly told apart, their joints, and a little weather
        vec3 stone = vec3(0.60, 0.66, 0.84) * (0.66 + 0.68 * clouds(vec3(vUv * 2.6, 1.0)));
        for (int i = 0; i < 2; i++) {
            vec2 grid = vUv * (i == 0 ? vec2(5.0, 3.0) : vec2(17.0, 23.0)) + 0.5;
            vec2 cell = floor(grid), part = fract(grid), wide = fwidth(grid);
            float near = 1.0 - smoothstep(0.2, 0.7, max(wide.x, wide.y)), kind = hash(vec3(cell, 3.0 + float(i)));
            float joint = smoothstep(0.0, 0.03 + wide.x, min(part.x, 1.0 - part.x)) * smoothstep(0.0, 0.03 + wide.y, min(part.y, 1.0 - part.y));
            stone *= mix(1.0, (0.88 + 0.24 * kind) * mix(i == 0 ? 0.80 : 0.86, 1.0, joint), near);
        }
        vec3 lit = vLight * vLight * stone * 1.5 + vLight * stone * 0.62 + vec3(0.004, 0.008, 0.024);
        gl_FragColor = vec4(hazed(pow(lit / (lit * 0.45 + 1.0), vec3(1.0 / 1.9)), 1.0), 1.0);
    }`;
const LIGHT_VERTEX = `
    attribute vec3 color; varying vec3 vLight, vAt; uniform float time;
    void main() {
        vec4 at = modelMatrix * vec4(position, 1.0); vAt = at.xyz;
        // the red beacons come and go
        float beacon = step(0.9, color.r) * step(color.g, 0.2);
        vLight = color * mix(1.0, 0.25 + 0.75 * smoothstep(-0.2, 0.6, sin(time * 3.2 + at.x * 0.37 + at.z * 0.11)), beacon);
        gl_Position = projectionMatrix * viewMatrix * at;
    }`;
const LIGHT_FRAGMENT = `
    varying vec3 vLight;
    ${HAZE}
    void main() { gl_FragColor = vec4(hazed(vLight * 1.05, 0.72), 1.0); }`;

// the sky: dark above, violet clouds lit from under, a few stars between them
const SKY_FRAGMENT = `
    uniform float time; varying vec3 vWay;
    ${NOISE}
    void main() {
        vec3 way = normalize(vWay); float up = max(way.y, 0.0), side = smoothstep(-0.55, 0.35, way.x);
        vec3 low = mix(vec3(0.045, 0.12, 0.13), vec3(0.30, 0.26, 0.46), side), high = vec3(0.028, 0.022, 0.088);
        vec3 colour = mix(low, high, smoothstep(0.0, 0.46, up));
        vec2 flat_ = vec2(way.x, way.y * 1.7) / max(-way.z, 0.15);
        vec3 p = vec3(flat_ * 2.1 + vec2(time * 0.004, 0.0), 4.0 + time * 0.006);
        float stir = clouds(p * 1.4 + 7.0), bank = clouds(p * 1.15 + stir * 0.9), above = clouds(p * 1.15 + stir * 0.9 + vec3(0.05, 0.10, 0.0));
        float where = smoothstep(-0.16, 0.20, way.x + 0.02) * (1.0 - smoothstep(0.50, 0.72, up)) + 0.22;
        float cover = smoothstep(0.47, 0.66, bank + where * 0.10 - 0.06) * clamp(where, 0.0, 1.0);
        float lit = clamp((bank - above) * 5.5 + 0.42, 0.0, 1.0) * mix(1.0, 0.5, smoothstep(0.05, 0.5, up));
        colour = mix(colour, mix(vec3(0.060, 0.055, 0.165), vec3(0.42, 0.37, 0.66), lit), cover * 0.9);
        colour += vec3(0.30, 0.25, 0.30) * exp(-pow((way.y - 0.10) * 15.0, 2.0)) * smoothstep(0.0, 0.3, way.x) * smoothstep(0.40, 0.70, clouds(p * vec3(0.8, 3.0, 1.0)));
        vec3 grain = way * 210.0; vec3 cell = floor(grain); float star = hash(cell);
        float dot_ = 1.0 - smoothstep(0.05, 0.34, length(fract(grain) - 0.5));
        colour += vec3(0.7, 0.8, 1.0) * dot_ * step(0.991, star) * (0.35 + 0.65 * hash(cell + 3.0)) * (1.0 - cover) * smoothstep(0.16, 0.34, up);
        gl_FragColor = vec4(colour, 1.0);
    }`;

export async function city() {
    const set = space({ sun: [0.7, 0.75, 0.55], tint: COLD, light: 1.5, shade: 0x3a68c8, shadeLight: 0.55, near: 1 });
    const { scene, camera, ship, done } = set;
    const uniforms = { eye: { value: new THREE.Vector3() }, time: { value: 0 } };
    const stone = new THREE.ShaderMaterial({ uniforms, vertexShader: STONE_VERTEX, fragmentShader: STONE_FRAGMENT, side: THREE.DoubleSide, extensions: { derivatives: true } });
    const lights = new THREE.ShaderMaterial({ uniforms, vertexShader: LIGHT_VERTEX, fragmentShader: LIGHT_FRAGMENT, side: THREE.DoubleSide });
    const palace = (await modelOf('PALACE')).clone();
    palace.traverse(part => { if (part.isMesh) part.material = /LIGHTS/.test(part.name) ? lights : stone; });
    palace.name = 'CITY';
    scene.add(palace);
    const sky = new THREE.Mesh(new THREE.SphereBufferGeometry(9500, 48, 32), new THREE.ShaderMaterial({
        uniforms, side: THREE.BackSide, depthWrite: false, fragmentShader: SKY_FRAGMENT,
        vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    }));
    sky.renderOrder = -20;
    scene.add(sky);

    // air traffic: points of light along their lanes, [from, to, how many, seconds to go its length, colour]
    const random = seeded(6);
    const lanes = [[[-40, 66, -260], [620, 84, -900], 26, 40, 0xffd890], [[640, 72, -860], [-20, 56, -250], 26, 46, 0xff6048],
        [[420, 30, 40], [-330, 24, -60], 20, 34, 0xa8dcff], [[-420, 92, -700], [700, 112, -1500], 30, 60, 0xffd890], [[150, 20, 330], [420, 48, -900], 18, 36, 0xff6048]];
    const traffic = lanes.map(([from, to, count, seconds, colour]) => {
        const lane = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3)),
            new THREE.PointsMaterial({ color: colour, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
        lane.frustumCulled = false;
        scene.add(lane);
        const cars = Array.from({ length: count }, (_, i) => [(i + random() * 0.7) / count, (random() - 0.5) * 5, (random() - 0.5) * 3]);
        return t => {
            const place = lane.geometry.attributes.position;
            cars.forEach(([start, side, up], i) => {
                const share = (start + t / seconds) % 1;
                place.setXYZ(i, from[0] + (to[0] - from[0]) * share + side, from[1] + (to[1] - from[1]) * share + up, from[2] + (to[2] - from[2]) * share);
            });
            place.needsUpdate = true;
        };
    });

    const first = await ship('TIE_FIGHTER', 9), shuttle = await ship('SHUTTLE', 20, { engines: true, color: 0x60c8ff });
    const second = await ship('TIE_FIGHTER', 9);
    const lamp = new THREE.PointLight(0x40b0ff, 1.2, 900);          // the city's own light, from below
    lamp.position.set(-60, -40, 120);
    scene.add(lamp);
    return { scene, camera, draw(t) {
        aim(camera, [[0, [-3, 30, 600]], [10.1, [5, 32.5, 590]]], [[0, [-3, 196, 0]], [10.1, [3, 200, 0]]], t);
        uniforms.eye.value.copy(camera.position);
        uniforms.time.value = t;
        sky.position.copy(camera.position);
        traffic.forEach(move => move(t));
        // over the camera and in to the palace, the shuttle after it, and the last from the left
        flyPath(first, quick([[1, [9, 50, 606]], [1.6, [10, 50.5, 570]], [2.6, [10, 68, 470]], [3.8, [30, 110, 270]], [5.4, [126, 146, -20]], [7.6, [300, 150, -420]]]), t, { roll: [[1, 0.1], [2.4, 0.25], [4, -0.4], [6, -0.5]] });
        flyPath(shuttle, [[2.3, [9, 14, 606]], [3, [7.5, 21, 560]], [4.2, [3, 44, 440]], [6, [-4, 68, 330]], [8, [-9, 84, 255]], [10.4, [-13, 94, 200]]], t, { roll: 0 });
        flyPath(second, quick([[4.7, [-62, 62, 606]], [5.4, [-42, 66, 540]], [6.6, [-6, 84, 400]], [8.2, [58, 112, 170]], [10.4, [170, 144, -160]]]), t, { roll: [[4.7, -0.5], [6.4, -0.3], [8.4, -0.45]] });
        done(t);
    } };
}
