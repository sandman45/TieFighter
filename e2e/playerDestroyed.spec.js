const { test, expect } = require('@playwright/test');

// Software rendering manages only a few frames per second, and game time advances
// at most 0.1 s per frame, so draw calls are skipped except for the screenshot.
function skipDrawing() {
    [window.WebGLRenderingContext, window.WebGL2RenderingContext].forEach(context => {
        ['drawElements', 'drawArrays'].forEach(name => {
            const draw = context.prototype[name];
            context.prototype[name] = function (...args) { if (window.__draw) draw.apply(this, args); };
        });
    });
}

// native DOM click: the pulsing .nav-btn buttons defeat coordinate clicks (see pauseMenu.spec.js)
function clickById(page, id) {
    return page.evaluate((elId) => document.getElementById(elId).click(), id);
}

// Losing the ISD drains the player's hull until their ship is really destroyed
// (MissionFailureManager), so this goes through the same path as in play.
test('the destroyed player ship breaks up on screen before the debrief', async ({ page }, testInfo) => {
    test.setTimeout(60000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.text().includes('ship breakup failed')) errors.push(msg.text()); });

    await page.addInitScript(skipDrawing);
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await page.evaluate(async () => {
        const bus = (await import('/js/eventBus/EventBus.js')).default;
        const events = (await import('/js/eventBus/events.js')).default;
        window.__bus = bus;
        window.__events = events;
        // GAME_STATE "PLAYER" is posted by the flight controls once the mission runs
        bus.subscribe(events.GAME_STATE, ({ type }) => { if (type === 'PLAYER') window.__flying = true; });
        bus.subscribe(events.SHIP_DESTROYED, ({ designation }) => {
            if (designation === 'ALPHA_ONE') window.__destroyed = true;
        });
    });
    await clickById(page, 'pilotBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await clickById(page, 'launchBtn');
    await page.waitForFunction(() => window.__flying, null, { timeout: 10000 });

    await page.evaluate(() => window.__bus.post(window.__events.MISSION_FAILED,
        { designation: 'VICTORIOUS', reason: 'Victorious was destroyed.' }));
    await page.waitForFunction(() => window.__destroyed, null, { timeout: 10000 });

    // the breakup plays first, with the message over it, and no debrief yet
    await expect(page.locator('#destroyed-message')).toHaveClass(/visible/, { timeout: 10000 });
    await expect(page.locator('#destroyed-reason')).toHaveText('Victorious was destroyed.');
    await expect(page.locator('#mission-debrief')).toBeHidden();
    await expect(page.locator('#dock-prompt')).toBeHidden();
    await page.evaluate(() => { window.__draw = true; });
    await page.waitForTimeout(500);
    await page.screenshot({ path: testInfo.outputPath('breakup.png') });
    await page.evaluate(() => { window.__draw = false; });

    await expect(page.locator('#mission-debrief')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#debrief-result-header')).toHaveText('MISSION FAILED');
    await expect(page.locator('#debrief-text')).toContainText('Victorious was destroyed.');
    await expect(page.locator('#destroyed-message')).not.toHaveClass(/visible/);
    expect(errors).toEqual([]);
});
