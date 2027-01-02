import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';

// What a film camera does to a picture, for the cutscenes shot `wide` (ownScenes.js):
// focus, a glow round lamps, haze with distance, and a grade (cool shadows, soft
// highlights, darker corners). A shot says how in the `lens` it gives back, which its
// draw may change: { focus: metres, open: how little is sharp (0: all of it), haze, glow }.
// The picture is drawn bigger than it is shown, which smooths its edges.

export const PLAIN = { focus: 10, open: 0, haze: 0, glow: 0.1 };
const SCALES = [2, 1.4, 1];         // of the picture's size; down one when a computer can't keep up
const SLOW = 1 / 27, WATCHED = 24;   // seconds a frame, over so many of them

const VERTEX = 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// (a stray point can come out of a shader as no number at all, and a blur would spread it)
const SANE = 'vec3 sane(vec3 c) { return c.r + c.g + c.b < 1000.0 ? clamp(c, 0.0, 4.0) : vec3(0.3); }';
// half the size, its brightest specks held down so that they don't sparkle once blurred
const HALF = `${SANE} uniform sampler2D picture; uniform vec2 dot; varying vec2 at;
    void main() {
        vec3 sum = vec3(0.0); float all = 0.0;
        for (int i = 0; i < 4; i++) {
            vec3 c = sane(texture2D(picture, at + dot * (vec2(mod(float(i), 2.0), floor(float(i) / 2.0)) * 2.0 - 1.0)).rgb);
            float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 2.0);
            sum += c * w; all += w;
        }
        gl_FragColor = vec4(sum / all, 1.0);
    }`;
const BRIGHT = `uniform sampler2D picture; varying vec2 at;
    void main() {
        vec3 c = min(texture2D(picture, at).rgb, vec3(3.0));
        gl_FragColor = vec4(c * smoothstep(0.55, 1.05, max(c.r, max(c.g, c.b))), 1.0);
    }`;
const BLUR = `uniform sampler2D picture; uniform vec2 along; varying vec2 at;
    void main() {
        vec3 sum = vec3(0.0); float all = 0.0;
        for (int i = -10; i <= 10; i++) { float w = exp(-float(i * i) / 36.0); sum += texture2D(picture, at + along * float(i)).rgb * w; all += w; }
        gl_FragColor = vec4(sum / all, 1.0);
    }`;
const FILM = `${SANE} uniform sampler2D picture, soft, lamps, depths; uniform float near, far, focus, open, haze, glow, shape; varying vec2 at;
    const float WIDEST = 0.0055;
    float away(vec2 p) { float d = texture2D(depths, p).x; return near * far / (far - d * (far - near)); }
    float blurred(float d) { return clamp(open * abs(d - focus) / d, 0.0, 1.0); }
    void main() {
        float here = away(at);
        vec3 c = sane(texture2D(picture, at).rgb);
        if (open > 0.0) {
            // round each point, wider and wider: what is out of focus spreads, but what is
            // behind doesn't spread over what is sharp in front of it
            float mine = blurred(here), all = 1.0, spread = 0.0;
            vec3 sum = c;
            for (int i = 1; i < 80; i++) {
                float r = sqrt(float(i) / 80.0), a = float(i) * 2.39996;
                vec2 p = at + vec2(cos(a), sin(a) * shape) * r * WIDEST;
                float d = away(p), b = blurred(d);
                float w = smoothstep(r - 0.12, r + 0.06, d < here ? b : min(b, mine));
                sum += texture2DLodEXT(soft, p, 1.3 * b).rgb * w;     all += w; spread += w;     // (from a smaller copy, or the points show as a grid)
            }
            c = mix(c, sum / all, smoothstep(0.5, 5.0, spread));
        }
        vec3 lamp = texture2D(lamps, at).rgb;
        float deep = (1.0 - exp(-max(here - 4.0, 0.0) * haze)) * step(here, 60.0);
        c = mix(min(c, vec3(1.0)), vec3(0.045, 0.065, 0.098) + lamp * 0.35, deep) + lamp * glow;
        // the grade (what is too bright to show goes white here as it does without the lens: a planet keeps its colour)
        float light = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(vec3(light), c, 0.94);
        c *= mix(vec3(0.90, 0.98, 1.10), vec3(1.03, 1.0, 0.965), smoothstep(0.02, 0.45, light));
        c = c * 1.12 * (1.0 + c * 0.14) / (1.0 + c * 0.32);
        vec2 off = at - 0.5;
        c *= 1.0 - dot(off, off) * 0.8;
        c = mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(mix(c, c * c * (3.0 - 2.0 * c), 0.22), 1.0);
    }`;

// draws a shot through the lens, or null where a browser can't
// `finest`: which of SCALES it starts at
export function lensFor(renderer, width, height, finest = 0) {
    if (!renderer.capabilities.isWebGL2 || !renderer.extensions.get('EXT_color_buffer_float')) return null;
    // (the film puts the gamma back itself. With the renderer set to as well, a mirror in the scene and
    // the picture want different shaders of every material, and three.js makes them anew every frame)
    renderer.outputEncoding = THREE.LinearEncoding;
    const target = (w, h, depth) => {
        const made = new THREE.WebGLRenderTarget(Math.round(w), Math.round(h), { type: THREE.HalfFloatType, depthBuffer: !!depth });
        if (depth) made.depthTexture = new THREE.DepthTexture(made.width, made.height, THREE.UnsignedIntType);
        return made;
    };
    const pass = (fragmentShader, names) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false,
        uniforms: Object.fromEntries(names.map(name => [name, { value: null }])) });
    const half = pass(HALF, ['picture', 'dot']), bright = pass(BRIGHT, ['picture']), blur = pass(BLUR, ['picture', 'along']);
    const film = pass(FILM, ['picture', 'soft', 'lamps', 'depths', 'near', 'far', 'focus', 'open', 'haze', 'glow', 'shape']);
    const sheet = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), half), flat = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    sheet.frustumCulled = false;
    flat.add(sheet);
    const soft = target(width / 2, height / 2);
    soft.texture.generateMipmaps = true;
    soft.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const lamps = [target(width / 4, height / 4), target(width / 4, height / 4)];
    let scale = finest, full = target(width * SCALES[scale], height * SCALES[scale], true);
    const through = (material, to, values) => {
        Object.entries(values).forEach(([name, value]) => { material.uniforms[name].value = value; });
        sheet.material = material;
        renderer.setRenderTarget(to);
        renderer.render(flat, eye);
    };
    // (only how finely it is drawn depends on the computer, never what is in the picture)
    let last = null, frames = 0, spent = 0;
    const watch = () => {
        const now = performance.now(), took = last === null ? 0 : (now - last) / 1000;
        last = now;
        if (took <= 0 || took > 0.25) return;           // (a tab away, a cut)
        frames++;
        spent += took;
        if (frames < WATCHED) return;
        if (spent / frames > SLOW && scale < SCALES.length - 1) {
            scale++;
            full.depthTexture.dispose();
            full.dispose();
            full = target(width * SCALES[scale], height * SCALES[scale], true);
        }
        frames = spent = 0;
    };
    return {
        render(scene, camera, lens = PLAIN, playing = true) {
            if (playing) watch();
            const { focus, open, haze, glow } = { ...PLAIN, ...lens };
            renderer.setRenderTarget(full);
            renderer.clear();
            renderer.render(scene, camera);
            through(half, soft, { picture: full.texture, dot: new THREE.Vector2(0.5 / width, 0.5 / height) });
            through(bright, lamps[0], { picture: soft.texture });
            [1, 3].forEach(step => {
                through(blur, lamps[1], { picture: lamps[0].texture, along: new THREE.Vector2(step * 4 / width, 0) });
                through(blur, lamps[0], { picture: lamps[1].texture, along: new THREE.Vector2(0, step * 4 / height) });
            });
            through(film, null, { picture: full.texture, soft: soft.texture, lamps: lamps[0].texture, depths: full.depthTexture, near: camera.near, far: camera.far, focus, open, haze, glow, shape: width / height });
        },
        dispose() {
            full.depthTexture.dispose();
            [full, soft, ...lamps, half, bright, blur, film, sheet.geometry].forEach(thing => thing.dispose());
        },
    };
}
