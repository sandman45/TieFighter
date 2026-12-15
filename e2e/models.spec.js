const { test, expect, takePicture } = require('./game');
const fs = require('fs');
const path = require('path');

// The fast tests put a box in place of every ship, so check here that the real
// files are where the game looks for them. (Reads only the start of each.)
test('every ship model the game names is there', () => {
    const webGL = path.join(__dirname, '..', 'webGL');
    const named = ['js/utils/Manager.js', 'js/utils/ModelLoader.js']
        .flatMap(file => fs.readFileSync(path.join(webGL, file), 'utf8').match(/models\/[^"']+\.glb/g));
    expect(named.length).toBeGreaterThan(20);
    for (const model of new Set(named)) {
        const start = Buffer.alloc(4);
        const file = fs.openSync(path.join(webGL, model), 'r');
        fs.readSync(file, start, 0, 4, 0);
        fs.closeSync(file);
        expect(start.toString('latin1'), model).toBe('glTF');
    }
});

test('every sound the game names is there', () => {
    const utils = path.join(__dirname, '..', 'webGL', 'js', 'utils', 'Audio.js');
    const named = fs.readFileSync(utils, 'utf8').match(/assets\/audio\/[^"']+\.mp3/g);
    expect(named.length).toBeGreaterThan(10);
    for (const sound of new Set(named)) {
        expect(fs.statSync(path.join(__dirname, '..', 'webGL', sound)).size, sound).toBeGreaterThan(1000);
    }
});

test('Mission One draws with the real models', { tag: '@graphics' }, async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    const click = id => page.evaluate(elId => document.getElementById(elId).click(), id);
    await click('pilotBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await click('campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    // the largest number of triangles drawn in one go: the ships' meshes are in the thousands
    await page.evaluate(() => {
        window.__most = 0;
        [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(({ prototype }) => {
            const draw = prototype.drawElements;
            prototype.drawElements = function (mode, count, ...rest) {
                if (mode === this.TRIANGLES) window.__most = Math.max(window.__most, count / 3);
                return draw.call(this, mode, count, ...rest);
            };
        });
    });
    await click('launchBtn');
    await page.waitForFunction(() => window.__most > 2000, null, { timeout: 10000 });
    await expect(page.locator('#loading')).toBeHidden({ timeout: 10000 });
    await takePicture(page, testInfo.outputPath('mission.png'), 1500);
    expect(errors).toEqual([]);
});
