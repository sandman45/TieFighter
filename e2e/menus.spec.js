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
    await expect(page.locator('.galaxy-label')).toHaveCount(15);   // (the custom missions' the last)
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

    // once through the academy: Battle 1 open, Battle 2 COMING SOON (devOnly, for now)
    await clickById(page, 'campaignMainMenuBtn');
    await graduate(page);
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('AFTERMATH OF HOTH');
    await expect(page.locator('#galaxyBattleState')).toHaveText('AVAILABLE');
    await clickById(page, 'campaignNextBtn');
    await expect(page.locator('#galaxyBattleState')).toHaveText('COMING SOON');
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
    await expect(page.locator('#briefing-officer-name')).toHaveText('FLIGHT OFFICER');
    await page.locator('.question-btn[data-topic="secondary"]').click();
    await expect(page.locator('#briefingText')).toContainText('special envoy of the Emperor');
    // the Secret Order gives these, and the officer is back for the rest
    await expect(page.locator('#briefing-officer-name')).toHaveText('SECRET ORDER');
    await page.locator('.question-btn[data-topic="situation"]').click();
    await expect(page.locator('#briefing-officer-name')).toHaveText('FLIGHT OFFICER');
    await page.locator('.question-btn[data-topic="secondary"]').click();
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
    await expect(page.locator('#briefing-officer-name')).toHaveText('FLIGHT OFFICER');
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

test('the mission builder: open it from DEVELOPER, add craft, save, and find it under CUSTOM MISSIONS with its AUTO briefing', async ({ page }) => {
    await openMainMenu(page);
    await openDeveloperPanel(page);
    await page.locator('#missionBuilderBtn').click();
    await expect(page.locator('#mission-builder-screen')).toBeVisible();
    await expect(page.locator('#settings-screen')).toBeHidden();
    await expect(page.locator('#mbStatus')).toContainText('READY TO FLY');
    // (WATCH and TEST FLY launch the mission: not here, as e2e covers the menus only)
    await expect(page.locator('#mbWatchBtn')).toBeVisible();
    await expect(page.locator('#mbTestFlyBtn')).toBeVisible();

    // a new mission: its title, two Y-wings and a nav buoy
    await page.locator('[data-action="new"]').click();
    await page.locator('#mbTabBody input[data-path="title"]').fill('Builder Test');
    await page.locator('#mbTabBody input[data-path="title"]').press('Tab');
    await page.locator('[data-tab="CRAFT"]').click();
    await page.locator('#mbAddType').selectOption('Y_WING');
    await page.locator('#mbAddSide').selectOption('REBELLION');
    await page.locator('#mbAddGroup').fill('GOLD');
    await page.locator('#mbAddCount').fill('2');
    await page.locator('[data-action="add-craft"]').click();
    await expect(page.locator('#mbTabBody [data-pick="GOLD_2"]')).toBeVisible();
    await page.locator('[data-action="add-buoy"]').click();
    await expect(page.locator('#mbTabBody [data-pick="NAV_2"]')).toBeVisible();

    // saved in the browser only: this server has no MISSION_FILES
    await page.locator('[data-action="save"]').click();
    await expect(page.locator('#mbStatus')).toContainText('SAVED IN THIS BROWSER ONLY');
    await clickById(page, 'mbBackBtn');
    await expect(page.locator('#mission-builder-screen')).toBeHidden();
    await expect(page.locator('#settings-screen')).toBeVisible();
    await clickById(page, 'settingsBackBtn');

    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#campaignCustomBtn')).toBeVisible();
    await clickById(page, 'campaignCustomBtn');
    await expect(page.locator('#galaxyBattleTitle')).toHaveText('CUSTOM MISSIONS');
    await clickById(page, 'campaignEnterBtn');
    // (among any the repo ships, webGL/missions)
    const row = page.locator('.campaign-mission-row', { hasText: 'Builder Test' });
    await expect(row).toHaveCount(1);
    await row.click();
    await expect(page.locator('#campaignJoinBtn')).toHaveAttribute('name', 'missionCustom_new_mission');
    await clickById(page, 'campaignJoinBtn');
    await expect(page.locator('#mission-briefing')).toBeVisible();
    // the AUTO briefing names what was built
    await expect(page.locator('#mission-briefing')).toContainText('Builder Test');
    await page.locator('#mission-briefing .question-btn[data-topic="threats"]').click();
    await expect(page.locator('#mission-briefing')).toContainText('Y-W GOLD');
});

test('a new pilot\'s first training mission starts with the arrival, once', async ({ page }) => {
    // (a scene of half a second with nothing to draw)
    await page.route('**/js/cutscene/ownScenes.js', route => route.fulfill({ contentType: 'text/javascript', body: `
        const scene = { fps: 10, width: 320, height: 240, images: [], sounds: [], seconds: 0.5, shots: [{ name: 'a', from: 0, seconds: 0.5, cuts: [], text: [], frames: [[]] }] };
        export const OWN = { arrival: scene, graduation: scene }; export const forPilot = scene => scene;` }));
    await openMainMenu(page);
    await page.evaluate(() => { window.shown = 0; new MutationObserver(list => list.forEach(({ addedNodes }) => addedNodes.forEach(({ id }) => { if (id === 'cutscene') window.shown++; }))).observe(document.body, { childList: true }); });
    const scenes = page.locator('.campaign-mission-row.cutscene'), briefing = page.locator('#mission-briefing');
    const watch = page.locator('#campaignWatchBtn'), join = page.locator('#campaignJoinBtn');
    await page.locator('.menu-item[name="campaign"]').click();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('.campaign-mission-row')).toHaveCount(6);
    await expect(scenes).toHaveCount(0);       // none unlocked yet
    await clickById(page, 'campaignJoinBtn');
    await expect(briefing).toBeVisible();
    expect(await page.evaluate(() => window.shown)).toBe(1);
    await page.evaluate(async () => (await import('/js/campaignMenu/CampaignMenu.js')).default.openBattle(0));
    await page.evaluate(() => document.getElementById('campaignJoinBtn').click());
    await expect(briefing).toBeVisible();
    expect(await page.evaluate(() => window.shown)).toBe(1);
    // seen: in the list from now on, above the missions, picked and played like one
    await page.evaluate(async () => (await import('/js/campaignMenu/CampaignMenu.js')).default.openBattle(0));
    await expect(scenes).toHaveCount(1);
    await expect(page.locator('.campaign-mission-row').first()).toContainText('ARRIVAL AT SKYSTRIKE');
    await expect(watch).toBeHidden();
    await page.evaluate(async () => (await import('/js/campaignMenu/CampaignMenu.js')).default.onKeyDown(38));
    await expect(scenes).toHaveClass(/selected/);
    await expect(page.locator('.campaign-mission-row.selected')).toHaveCount(1);
    await expect(join).toBeHidden();
    await clickById(page, 'campaignWatchBtn');
    await expect.poll(() => page.evaluate(() => window.shown)).toBe(2);
    await expect(page.locator('#cutscene')).toHaveCount(0);
    await page.evaluate(async () => (await import('/js/campaignMenu/CampaignMenu.js')).default.onKeyDown(40));
    await expect(join).toBeVisible();
    await expect(watch).toBeHidden();
});

test('cutscenes play again from the campaign: the opening from the galaxy, a finished battle\'s from its missions, and none that isn\'t here', async ({ page }) => {
    const B1 = ['missionOne', 'missionRedAlert', 'missionCounterAttack', 'missionOutpostFallen', 'missionAttackCruiser', 'missionDestroyLulsla'];
    const button = page.locator('#campaignCutsceneBtn'), scenes = page.locator('.campaign-mission-row.cutscene');
    await openMainMenu(page);
    await graduate(page);
    // (game.js says there are no cutscenes)
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(page.locator('#campaign-menu')).toBeVisible();
    await expect(button).toBeHidden();
    await clickById(page, 'campaignMainMenuBtn');

    await page.route('**/cutscenes/*/scene.json', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.locator('.menu-item[name="campaign"]').click();
    await expect(button).toHaveText('WATCH OPENING ►');
    await expect(button).toBeVisible();
    await clickById(page, 'campaignEnterBtn');
    await expect(page.locator('#campaign-menu')).toHaveAttribute('data-mode', 'battle');
    await expect(button).toBeHidden();
    await expect(scenes).toHaveCount(0);      // Battle 1 is still to be finished
    await clickById(page, 'campaignBackBtn');
    await clickById(page, 'campaignMainMenuBtn');
    await page.evaluate(async keys => {
        const store = await import('/js/pilot/PilotStore.js');
        keys.forEach(key => store.default.completeMission(key));
    }, B1);
    await page.evaluate(async () => (await import('/js/campaignMenu/CampaignMenu.js')).default.openBattle(1));
    await expect(page.locator('.campaign-mission-row').last()).toContainText("HARKOV'S OFFER");
    await expect(scenes).toHaveCount(1);
    await scenes.click();
    await expect(page.locator('#campaignWatchBtn')).toBeVisible();
});

test('the concourse: with its room, the main menu\'s items lie over the doors, and work', async ({ page }) => {
    await page.route('**/models/hangars/concourse.glb', route => route.fulfill({ path: 'webGL/models/hangars/concourse.glb', contentType: 'model/gltf-binary' }));
    await openMainMenu(page);
    await expect(page.locator('#menu')).toHaveClass(/doors/);
    const boxes = await page.locator('#menu .menu-item').evaluateAll(items => items.map(item => { const { left, right, top, bottom } = item.getBoundingClientRect(); return { left, right, top, bottom }; }));
    const view = page.viewportSize();
    boxes.forEach((box, i) => {
        expect(box.left >= 0 && box.top >= 0 && box.right <= view.width && box.bottom <= view.height).toBe(true);
        boxes.slice(i + 1).forEach(other => expect(other.left >= box.right || box.left >= other.right).toBe(true));
    });
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#settings-screen')).toBeVisible();
    await clickById(page, 'settingsBackBtn');
    await page.locator('.menu-item[name="models"]').click();
    await expect(page.locator('#model-viewer-screen')).toBeVisible();
});

test('the registry: with its room, the pilot screen lies on the desk, works there, and its door leads to the menu', async ({ page }) => {
    await page.route('**/models/hangars/registry.glb', route => route.fulfill({ path: 'webGL/models/hangars/registry.glb', contentType: 'model/gltf-binary' }));
    await page.goto('/');
    const screen = page.locator('#pilot-screen');
    await expect(screen).toHaveClass(/desk/, { timeout: 10000 });
    await expect(screen).not.toHaveClass(/arriving/);
    await page.locator('#pilotNewBtn').click();
    await page.locator('#pilot-name-input').fill('DESK TEST');
    await expect(page.locator('.pilot-list-item.active')).toHaveText('DESK TEST');
    const inside = await page.evaluate(() => {
        const box = element => document.querySelector(element).getBoundingClientRect(), list = box('.pilot-list-panel'), stats = box('.pilot-stats'), photo = box('#pilotPortraitBox'), name = box('#pilot-name-input'), rank = box('.pilot-stats .stat-row');
        return [name.bottom <= list.bottom, list.right <= stats.left, photo.top >= stats.top, photo.bottom <= rank.top, box('#pilotBackBtn').right <= window.innerWidth];
    });
    expect(inside).toEqual([true, true, true, true, true]);
    await page.locator('#pilotDeleteBtn').click();
    await expect(page.locator('#pilot-delete-confirm')).toBeVisible();
    await page.locator('#pilotDeleteCancelBtn').click();
    await page.locator('#pilot-gate').click({ position: { x: 20, y: 20 } });
    await expect(screen).toBeHidden();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#menu')).not.toHaveClass(/arriving/);
    await page.locator('.menu-item[name="settings"]').click();
    await expect(page.locator('#settings-screen')).toBeVisible();
});
