const { test, expect } = require('./game');

// .nav-btn.launch buttons have a pulsing animation that makes Playwright's
// coordinate clicks miss now and then; a native DOM click doesn't care
const clickById = (page, id) => page.evaluate(elId => document.getElementById(elId).click(), id);

async function openMainMenu(page) {
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await clickById(page, 'pilotBackBtn');
    await expect(page.locator('#menu')).toBeVisible();
}

test('Esc does nothing on the ship-select and campaign screens', async ({ page }) => {
    await openMainMenu(page);
    await page.locator('.menu-item[name="shipselect"]').click();
    await expect(page.locator('#sub-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#sub-menu')).toBeVisible();
    await expect(page.locator('#pause-menu')).toBeHidden();

    await clickById(page, 'back');
    await expect(page.locator('#menu')).toBeVisible();
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#campaign-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#campaign-menu')).toBeVisible();
    await expect(page.locator('#pause-menu')).toBeHidden();
});

test('the campaign leads to the mission briefing, its topics, and back', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#campaignMissionTitle')).toHaveText(/Skirmish at Outpost D-34/i);
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingHeader')).toHaveText('SITUATION REPORT');
    await page.locator('.question-btn[data-topic="threats"]').click();
    await expect(page.locator('#briefingHeader')).toHaveText('THREAT ASSESSMENT');
    await expect(page.locator('#briefingText')).toContainText('GOLD SQUADRON');
    await clickById(page, 'briefingBackBtn');
    await expect(page.locator('#mission-briefing')).toBeHidden();
    expect(errors).toEqual([]);
});

test('sound settings are still there after a reload', async ({ page }) => {
    await openMainMenu(page);
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#settings-screen')).toBeVisible();
    const before = await page.locator('#musicToggleBtn').textContent();
    await page.locator('#musicToggleBtn').click();
    const after = await page.locator('#musicToggleBtn').textContent();
    expect(after).not.toBe(before);
    await clickById(page, 'settingsBackBtn');
    await expect(page.locator('#menu')).toBeVisible();

    await openMainMenu(page);
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#musicToggleBtn')).toHaveText(after);
});
