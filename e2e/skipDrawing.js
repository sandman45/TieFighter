// Software rendering manages only a few frames per second, and game time
// advances at most 0.1 s per frame, so a test that never looks at the 3D picture skips draw
// calls (pass skipDrawing to page.addInitScript) except while taking a picture.
function skipDrawing() {
    [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(context => {
        ['drawElements', 'drawArrays'].forEach(name => {
            const draw = context.prototype[name];
            context.prototype[name] = function (...args) { if (window.__draw) draw.apply(this, args); };
        });
    });
}

// As above, and every texture becomes a single pixel. Unpacking the models'
// textures (79 MB for the Star Destroyer alone) is half of a mission's loading
// time, enough for CI's slow machines to time out. Pictures need them, so only
// CI, which takes none, goes without.
function skipDrawingAndTextures() {
    [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(context => {
        ['drawElements', 'drawArrays'].forEach(name => { context.prototype[name] = () => {}; });
    });
    const create = window.createImageBitmap.bind(window);
    window.createImageBitmap = () => create(new ImageData(1, 1));
}

// Pictures are for a person to look at, so CI goes without: drawing there is
// slow enough to hold up the mission and time the test out.
async function takePicture(page, path, settleMs) {
    if (process.env.CI) return;
    await page.evaluate(() => { window.__draw = true; });
    await page.waitForTimeout(settleMs);
    await page.screenshot({ path });
    await page.evaluate(() => { window.__draw = false; });
}

module.exports = { skipDrawing: process.env.CI ? skipDrawingAndTextures : skipDrawing, takePicture };
