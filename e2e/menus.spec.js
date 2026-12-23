const { test, expect } = require('./game');

// .nav-btn.launch buttons have a pulsing animation that makes Playwright's
// coordinate clicks miss now and then; a native DOM click doesn't care
const clickById = (page, id) => page.evaluate(elId => document.getElementById(elId).click(), id);

// the active pilot has flown the academy (the prologue), as if in the game
const ACADEMY = ['missionAcademyCourse', 'missionAcademyGunnery', 'missionAcademyPower',
    'missionAcademyWarheads', 'missionAcademyInspection', 'missionAcademyExam'];
const graduate = page => page.evaluate(async keys => {
    const store = await import('/js/pilot/PilotStore.js');
    keys.forEach(key => store.default.completeMission(key));
}, ACADEMY);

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

test('the campaign: the galaxy map, a battle\'s missions, the briefing, and back', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.locator('.menu-item[name="campaign"]').click();

    // the galaxy: the academy and every battle named on the map; a new pilot
    // starts at the academy, and Battle 1 waits for it
    await expect(page.locator('#campaign-menu')).toHaveAttribute('data-mode', 'galaxy');
    await expect(page.locator('.galaxy-label')).toHaveCount(14);
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('SKYSTRIKE ACADEMY');
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row')).toHaveCount(6);
    await expect(page.locator('.campaign-mission-row').first()).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(1)).toHaveClass(/state-locked/);
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('SKYSTRIKE ACADEMY');
    await expect(page.locator('#craftTitle')).toHaveText('TIE/LN FIGHTER');
    await clickById(page, 'briefingBackBtn');
    await clickById(page, 'campaignBackBtn');
    await clickById(page, 'campaignNextBtn');
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('AFTERMATH OF HOTH');
    await expect(page.locator('#galaxyBattleState')).toHaveText('LOCKED');
    await expect(page.locator('#campaignEnterBtn')).toBeDisabled();

    // once through the academy: Battle 1 open, Battle 2 waiting for it
    await clickById(page, 'campaignMainMenuBtn');
    await graduate(page);
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('AFTERMATH OF HOTH');
    await expect(page.locator('#galaxyBattleState')).toHaveText('AVAILABLE');
    await clickById(page, 'campaignNextBtn');
    await expect(page.locator('#galaxyBattleState')).toHaveText('LOCKED');
    await expect(page.locator('#campaignEnterBtn')).toBeDisabled();
    await clickById(page, 'campaignPrevBtn');
    await clickById(page, 'campaignEnterBtn');

    // Battle 1's missions: the first open, Red Alert and Counter-Attack after it in turn, the rest to come
    await expect(page.locator('#campaign-menu')).toHaveAttribute('data-mode', 'battle');
    await expect(page.locator('.campaign-mission-row')).toHaveCount(6);
    await expect(page.locator('.campaign-mission-row').first()).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(1)).toHaveClass(/state-locked/);
    await expect(page.locator('.campaign-mission-row').nth(2)).toHaveClass(/state-locked/);
    await expect(page.locator('.campaign-mission-row').nth(3)).toHaveClass(/state-locked/);
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingHeader')).toHaveText('SITUATION REPORT');
    // the craft: the pilot's own first, then the rest in turn
    await expect(page.locator('#craftTitle')).toHaveText('TIE/LN FIGHTER');
    await expect(page.locator('#craftIndex')).toHaveText('1 / 6');
    await clickById(page, 'craftNextBtn');
    await expect(page.locator('#craftTitle')).toHaveText('BTL Y-WING');
    await expect(page.locator('#craftSide')).toHaveText('HOSTILE · CONFIRMED');
    await clickById(page, 'craftPrevBtn');
    await clickById(page, 'craftPrevBtn');
    await expect(page.locator('#craftTitle')).toHaveText('GR-75 TRANSPORT');
    await page.locator('.question-btn[data-topic="threats"]').click();
    await expect(page.locator('#briefingHeader')).toHaveText('THREAT ASSESSMENT');
    await expect(page.locator('#briefingText')).toContainText('GOLD SQUADRON');
    await clickById(page, 'briefingBackBtn');
    await expect(page.locator('#mission-briefing')).toBeHidden();
    // back to the battle's missions, then out to the galaxy
    await expect(page.locator('#campaign-menu')).toHaveAttribute('data-mode', 'battle');
    await clickById(page, 'campaignBackBtn');
    await expect(page.locator('#campaign-menu')).toHaveAttribute('data-mode', 'galaxy');
    expect(errors).toEqual([]);
});

test('the scene behind the menus keeps running from one menu screen to the next', async ({ page }) => {
    const models = [];
    page.on('request', request => { if (request.url().endsWith('.glb')) models.push(request.url()); });
    await openMainMenu(page);
    await page.locator('.menu-item[name="settings"]').click();
    await clickById(page, 'settingsBackBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignMainMenuBtn');
    await page.locator('.menu-item[name="pilot"]').click();
    await clickById(page, 'pilotBackBtn');
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#loading')).toBeHidden();
    expect(models).toHaveLength(new Set(models).size);   // nothing loaded again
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

// the DEVELOPER panel: hidden until the SETTINGS title is clicked five times
async function openDeveloperPanel(page) {
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#developerSettingsPanel')).toBeHidden();
    await page.locator('#settingsTitle').click({ clickCount: 5 });
    await expect(page.locator('#developerSettingsPanel')).toBeVisible();
}

test('the hidden DEVELOPER panel opens every mission, in any order, until switched off', async ({ page }) => {
    await openMainMenu(page);
    await openDeveloperPanel(page);
    await expect(page.locator('#allMissionsOpenToggleBtn')).toHaveText('OFF');
    await page.locator('#allMissionsOpenToggleBtn').click();
    await expect(page.locator('#allMissionsOpenToggleBtn')).toHaveText('ON');
    await clickById(page, 'settingsBackBtn');
    // a new pilot: Battle 1's Outpost D-34, after three others, open all the same
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignNextBtn');
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('AFTERMATH OF HOTH');
    await expect(page.locator('#galaxyBattleState')).toHaveText('AVAILABLE');
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(3)).toHaveClass(/state-available/);
    await clickById(page, 'campaignMainMenuBtn');
    // it stays shown, and stays on, after a reload
    await openMainMenu(page);
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#developerSettingsPanel')).toBeVisible();
    await expect(page.locator('#allMissionsOpenToggleBtn')).toHaveText('ON');
});

test('flight tuning is off until switched on in Settings, and F8 opens its sliders only then', async ({ page }) => {
    await openMainMenu(page);
    await page.keyboard.press('F8');
    await expect(page.locator('#flight-tuner')).toBeHidden();
    await openDeveloperPanel(page);
    await expect(page.locator('#flightTuningToggleBtn')).toHaveText('OFF');
    await page.locator('#flightTuningToggleBtn').click();
    await expect(page.locator('#flightTuningToggleBtn')).toHaveText('ON');
    await page.keyboard.press('F8');
    await expect(page.locator('#flight-tuner')).toBeVisible();
    await page.locator('#flightTuningToggleBtn').click();
    await expect(page.locator('#flight-tuner')).toBeHidden();
});

test('the briefing is WIDE until Settings switches it to CLASSIC', async ({ page }) => {
    const openBriefing = async () => {
        await page.locator('.menu-item[name="campaign"]').click();
        await clickById(page, 'campaignEnterBtn');
        await clickById(page, 'campaignJoinBtn');
        await expect(page.locator('#mission-briefing')).toBeVisible();
    };
    await openMainMenu(page);
    await openBriefing();
    await expect(page.locator('#mission-briefing .briefing-screen')).toHaveClass(/layout-wide/);

    await page.goto('/');
    await clickById(page, 'pilotBackBtn');
    await openDeveloperPanel(page);
    await expect(page.locator('#briefingLayoutBtn')).toHaveText('WIDE');
    await page.locator('#briefingLayoutBtn').click();
    await expect(page.locator('#briefingLayoutBtn')).toHaveText('CLASSIC');
    await clickById(page, 'settingsBackBtn');
    await openBriefing();
    await expect(page.locator('#mission-briefing .briefing-screen')).not.toHaveClass(/layout-wide/);
});

test('the service record: a cadet\'s empty case, then wings and certifications after the academy', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/');
    await expect(page.locator('#pilot-screen')).toBeVisible();
    await expect(page.locator('#pilot-stat-rank')).toHaveText('FLT. CADET');
    await clickById(page, 'pilotRecordBtn');
    await expect(page.locator('#service-record')).toBeVisible();
    await expect(page.locator('.sr-rank')).toContainText('FLT. CADET');
    await expect(page.locator('.sr-medal')).toHaveCount(13);
    await expect(page.locator('.sr-medal.earned')).toHaveCount(0);
    await expect(page.locator('.sr-cert.certified')).toHaveCount(0);
    await clickById(page, 'serviceRecordCloseBtn');
    await expect(page.locator('#service-record')).toBeHidden();

    await graduate(page);
    await page.goto('/');
    await expect(page.locator('#pilot-stat-rank')).toHaveText('FLT. OFFICER');
    await clickById(page, 'pilotRecordBtn');
    await expect(page.locator('.sr-wings')).toContainText('SKYSTRIKE ACADEMY WINGS');
    await expect(page.locator('.sr-cert.certified')).toHaveCount(2);   // the TIE/ln and the bomber
    await expect(page.locator('.sr-cert.certified').first()).toContainText('BRONZE COMBAT MEDALLION');
    expect(errors).toEqual([]);
});

test('a briefing lists the mission\'s secondary and bonus goals', async ({ page }) => {
    await openMainMenu(page);
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('Finish the course with 30 seconds to spare');
    await expect(page.locator('#briefingText')).toContainText('BONUS GOALS');
});

test('Red Alert opens once Mission One is flown: the outpost to hold, and the stolen shuttle to find', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, [...ACADEMY, 'missionOne']);
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('AFTERMATH OF HOTH');
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(1)).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(1)).toContainText('Red Alert');
    // (the battle opens on the next mission to fly)
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionRedAlert');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('OUTPOST D-34');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('special envoy of the Emperor');
    await expect(page.locator('#briefingText')).toContainText('SCUTZ');
    await expect(page.locator('#briefingText')).toContainText('UBOTE');
    expect(errors).toEqual([]);
});

test('Counter-Attack opens once Red Alert is flown: the cargo craft to destroy, and only bonus goals', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, [...ACADEMY, 'missionOne', 'missionRedAlert']);
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(2)).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(2)).toContainText('Counter-Attack');
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionCounterAttack');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('TUNGRA SECTOR');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('BONUS GOALS');
    await expect(page.locator('#briefingText')).toContainText('DAWN');
    expect(errors).toEqual([]);
});

test('Outpost D-34 Has Fallen opens once Counter-Attack is flown: retake the outpost, inspect the container transport', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, [...ACADEMY, 'missionOne', 'missionRedAlert', 'missionCounterAttack']);
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(3)).toContainText('Outpost D-34 Has Fallen');
    await expect(page.locator('.campaign-mission-row').nth(3)).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(4)).toHaveClass(/state-locked/);
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionOutpostFallen');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('OUTPOST D-34');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('GOPHER');
    await expect(page.locator('#briefingText')).toContainText('BONUS GOALS');
    expect(errors).toEqual([]);
});

test('Attack Rebel Lt. Cruiser opens once Outpost D-34 Has Fallen is flown: the fighter screen, the containers to inspect', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, [...ACADEMY, 'missionOne', 'missionRedAlert', 'missionCounterAttack', 'missionOutpostFallen']);
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(4)).toHaveClass(/state-available/);
    await expect(page.locator('.campaign-mission-row').nth(5)).toHaveClass(/state-locked/);
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionAttackCruiser');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('BRUANII SECTOR');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('C440');
    await expect(page.locator('#briefingText')).toContainText('BLUE');
    expect(errors).toEqual([]);
});

test('Destroy the Lulsla opens once the cruiser\'s screen is down: the minefield, and the commander to disable', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await openMainMenu(page);
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, [...ACADEMY, 'missionOne', 'missionRedAlert', 'missionCounterAttack', 'missionOutpostFallen', 'missionAttackCruiser']);
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row').nth(5)).toHaveClass(/state-available/);
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionDestroyLulsla');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    await expect(page.locator('#briefingText')).toContainText('LULSLA');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('DERRIS');
    await expect(page.locator('#briefingText')).toContainText('mine');
    expect(errors).toEqual([]);
});

test('the model viewer: every craft by kind, the arrows and the list pick one, and back to the menu', async ({ page }) => {
    await openMainMenu(page);
    await page.locator('.menu-item[name="models"]').click();
    await expect(page.locator('#model-viewer-screen')).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#modelViewerName')).toHaveText('TIE/LN FIGHTER');
    await expect(page.locator('#modelViewerList .model-viewer-item.active')).toHaveText('TIE/LN FIGHTER');
    await expect(page.locator('#modelViewerStats')).toContainText('100 MGLT');

    await page.locator('#modelViewerNextBtn').click();
    await expect(page.locator('#modelViewerName')).toHaveText('TIE INTERCEPTOR');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#modelViewerName')).toHaveText('TIE/LN FIGHTER');
    await page.locator('#modelViewerList .model-viewer-item[data-model="VSD"]').click();
    await expect(page.locator('#modelViewerName')).toHaveText('VICTORY STAR DESTROYER');
    await expect(page.locator('#modelViewerGroup')).toHaveText('CAPITAL SHIPS');

    await clickById(page, 'modelViewerBackBtn');
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#model-viewer-screen')).toBeHidden();
});
