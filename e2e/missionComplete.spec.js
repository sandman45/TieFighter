const { test, expect } = require('@playwright/test');
const skipDrawing = require('./skipDrawing');

// native DOM click: the pulsing .nav-btn buttons defeat coordinate clicks (see pauseMenu.spec.js)
function clickById(page, id) {
    return page.evaluate((elId) => document.getElementById(elId).click(), id);
}

test('completing the objectives shows a return-and-dock banner until the player docks', async ({ page }, testInfo) => {
    test.setTimeout(60000);
    await page.addInitScript(skipDrawing);
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await page.evaluate(async () => {
        window.__bus = (await import('/js/eventBus/EventBus.js')).default;
        window.__bus.subscribe('GAME_STATE', ({ type }) => { if (type === 'PLAYER') window.__flying = true; });
    });
    await clickById(page, 'pilotBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await clickById(page, 'launchBtn');
    await page.waitForFunction(() => window.__flying, null, { timeout: 10000 });

    const banner = page.locator('#mission-complete-banner');
    await expect(banner).not.toHaveClass(/visible/);

    // everything MissionOne asks for; the shuttle docking comes last, and also
    // announces itself, which must not replace the banner
    await page.evaluate(() => {
        ['GOLD_LEADER', 'GOLD_TWO', 'GOLD_THREE'].forEach(designation =>
            window.__bus.post('SHIP_DEPARTED', { designation }));
        window.__bus.post('TARGET_IDENTIFIED', { designation: 'TRANSPORT_A' });
        window.__bus.post('SHUTTLE_DOCKED', { designation: 'TYDERIAN' });
    });
    await expect(banner).toHaveClass(/visible/);
    await expect(banner).toContainText('RETURN TO ISD VICTORIOUS AND DOCK');
    await expect(page.locator('#mission-toast')).toContainText('RETURNED WITH THE PRISONERS');
    await page.evaluate(() => { window.__draw = true; });
    await page.waitForTimeout(600);   // fade in
    await page.screenshot({ path: testInfo.outputPath('banner.png') });
    await page.evaluate(() => { window.__draw = false; });

    await page.evaluate(() => window.__bus.post('MISSION_COMPLETE'));
    await expect(page.locator('#mission-debrief')).toBeVisible();
    await expect(page.locator('#debrief-result-header')).toHaveText('MISSION SUCCESSFUL');
    await expect(banner).not.toHaveClass(/visible/);
});
