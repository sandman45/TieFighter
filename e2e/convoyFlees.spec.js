const { test, expect } = require('@playwright/test');
const { skipDrawing } = require('./skipDrawing');

const clickById = (page, id) => page.evaluate(elId => document.getElementById(elId).click(), id);

// In the real mission: when the transport being boarded is destroyed, the rest
// of the convoy jumps away. Losing another one first does not scare them off.
test('the convoy flees when the transport being boarded is destroyed', async ({ page }) => {
    test.setTimeout(60000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(skipDrawing);
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await page.evaluate(async () => {
        const bus = (await import('/js/eventBus/EventBus.js')).default;
        const events = (await import('/js/eventBus/events.js')).default;
        window.__departed = [];
        window.__lose = designation => bus.post(events.SHIP_DESTROYED, { designation, name: 'TRANSPORT' });
        bus.subscribe(events.GAME_STATE, ({ type }) => { if (type === 'PLAYER') window.__flying = true; });
        bus.subscribe(events.SHIP_DEPARTED, ({ designation }) => window.__departed.push(designation));
    });
    await clickById(page, 'pilotBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await clickById(page, 'launchBtn');
    await page.waitForFunction(() => window.__flying, null, { timeout: 10000 });

    // the convoy arrives a minute into the mission: skip ahead
    const toast = page.locator('#mission-toast');
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 61000; });
    await expect(toast).toContainText('CONVOY DETECTED', { timeout: 10000 });
    await page.waitForTimeout(3000);   // out of hyperspace

    await page.evaluate(() => window.__lose('TRANSPORT_B'));
    await page.waitForTimeout(4000);
    expect(await page.evaluate(() => window.__departed)).toEqual([]);

    await page.evaluate(() => window.__lose('TRANSPORT_A'));
    await expect(toast).toContainText('CONVOY FLEEING', { timeout: 10000 });
    await page.waitForFunction(() => ['TRANSPORT_C', 'TRANSPORT_D', 'TRANSPORT_E'].every(t => window.__departed.includes(t)), null, { timeout: 10000 });
    expect(errors).toEqual([]);
});
