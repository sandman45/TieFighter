const base = require('@playwright/test');

// What every spec uses in place of '@playwright/test'.
//
// The tests come in two sizes:
//   npm run test:e2e       the rules of the game, and what CI runs. Nothing is
//                          drawn, every ship is a plain box, and sounds and images
//                          are tiny stand-ins, so it needs no graphics card.
//   npm run test:e2e:full  everything, on demand: the real models, drawn on this
//                          machine's graphics card, with pictures to look at in
//                          test-results/. Also runs the tests tagged @graphics.
const FULL = !!process.env.E2E_FULL;

// a 2x2x2 box as a .glb file
function boxModel() {
    const positions = [], normals = [], indices = [];
    for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
        const first = positions.length / 3;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const corner = [0, 0, 0], normal = [0, 0, 0];
            corner[axis] = normal[axis] = side;
            corner[(axis + 1) % 3] = u;
            corner[(axis + 2) % 3] = v;
            positions.push(...corner);
            normals.push(...normal);
        }
        const face = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
        indices.push(...face.map(i => first + i));
    }
    const parts = [new Float32Array(positions), new Float32Array(normals), new Uint16Array(indices)]
        .map(array => Buffer.from(array.buffer));
    let offset = 0;
    const bufferViews = parts.map(({ length }) => {
        const view = { buffer: 0, byteOffset: offset, byteLength: length };
        offset += length;
        return view;
    });
    const json = Buffer.from(JSON.stringify({
        asset: { version: '2.0' },
        scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
        materials: [{ name: 'box' }],
        accessors: [
            { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] },
            { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
            { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' },
        ],
        bufferViews, buffers: [{ byteLength: offset }],
    }));
    const chunk = (type, data, padding) => {
        const padded = Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4, padding)]);
        const header = Buffer.alloc(8);
        header.writeUInt32LE(padded.length, 0);
        header.write(type, 4, 'latin1');
        return Buffer.concat([header, padded]);
    };
    const body = Buffer.concat([chunk('JSON', json, ' '), chunk('BIN\0', Buffer.concat(parts), 0)]);
    const header = Buffer.alloc(12);
    header.write('glTF', 0, 'latin1');
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + body.length, 8);
    return Buffer.concat([header, body]);
}

// CI's machines have few cores and no graphics card, and the game runs in real
// time, so anything that isn't a rule of the game is cut: pictures and sounds
// are replaced with tiny ones, and the canvases are never put on screen.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

// a hundredth of a second of silence as a .wav file
function silence() {
    const samples = 80, wav = Buffer.alloc(44 + samples, 128);
    wav.write('RIFF', 0, 'latin1'); wav.writeUInt32LE(36 + samples, 4); wav.write('WAVEfmt ', 8, 'latin1');
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
    wav.write('data', 36, 'latin1'); wav.writeUInt32LE(samples, 40);
    return wav;
}

function drawNothing() {
    [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(context => {
        ['drawElements', 'drawArrays', 'clear'].forEach(name => { context.prototype[name] = () => {}; });
    });
    document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = 'canvas { opacity: 0 !important; }';
        document.head.appendChild(style);
    });
}

const test = base.test.extend({
    page: async ({ page }, use) => {
        if (!FULL) {
            const box = boxModel(), sound = silence();
            await page.route('**/*.glb', route => route.fulfill({ contentType: 'model/gltf-binary', body: box }));
            await page.route('**/*.mp3', route => route.fulfill({ contentType: 'audio/wav', body: sound }));
            await page.route('**/images/**', route => route.fulfill({ contentType: 'image/png', body: PIXEL }));
            await page.addInitScript(drawNothing);
        }
        await use(page);
    },
});

// a picture for a person to look at; the fast tests have nothing to show
async function takePicture(page, path, settleMs) {
    if (!FULL) return;
    await page.waitForTimeout(settleMs);
    await page.screenshot({ path });
}

module.exports = { test, expect: base.expect, takePicture };
