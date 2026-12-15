const { test, expect } = require('@playwright/test');
const { skipDrawing } = require('./skipDrawing');

test.beforeEach(({ page }) => page.addInitScript(skipDrawing));

// see pauseMenu.spec.js: a native DOM click avoids the pulsing launch buttons
function clickById(page, id) {
    return page.evaluate((elId) => document.getElementById(elId).click(), id);
}

async function launchMissionOne(page) {
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await clickById(page, 'pilotBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#campaign-menu')).toBeVisible();
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await clickById(page, 'launchBtn');
    await expect(page.locator('#heads-up-display')).toBeVisible({ timeout: 10000 });
}

test.describe('Power settings', () => {
    test('F9 steps laser power 2 -> 3 -> 4 -> 0 and F10 reports no shields on a TIE Fighter', async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', err => pageErrors.push(err.message));

        await launchMissionOne(page);

        const laser = page.locator('#laser-power-readout');
        const shield = page.locator('#shield-power-readout');
        // the HUD shows before the ships finish loading; the flight controls
        // fill these in once they exist. The TIE/ln has no shield generator.
        await expect(shield).toHaveText('--', { timeout: 20000 });
        await expect(laser).toHaveText('2');

        await page.keyboard.press('F9');
        await expect(laser).toHaveText('3');
        await page.keyboard.press('F9');
        await expect(laser).toHaveText('4');
        await page.keyboard.press('F9');
        await expect(laser).toHaveText('0');
        await expect(page.locator('#message-log-entries')).toContainText('LASER RECHARGE 0 OF 4');

        await page.keyboard.press('F10');
        await expect(shield).toHaveText('--');
        await expect(page.locator('#message-log-entries')).toContainText('NO SHIELD GENERATOR');

        expect(pageErrors).toEqual([]);
    });
});
