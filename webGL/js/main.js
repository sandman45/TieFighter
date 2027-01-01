import { pauseObjectivesHtml } from "./HUD/pauseObjectives.js";
import SceneManager from './SceneManager.js';
import { startMenuMusic } from './scenes/menu/MainMenu.js';
import initSocketIO from './SocketIO.js';
import handler from './menuHandler.js';
import CampaignMenu from "./campaignMenu/CampaignMenu.js";
import EventBus from "./eventBus/EventBus.js";
import events from "./eventBus/events.js";
import LocalStorage from "./localStorage/localStorage.js";
import { initBriefing } from './missionBriefing/missionBriefing.js';
import { initDebrief } from './missionBriefing/missionDebrief.js';
import { showToast, logMessage, returnOrder } from './HUD/hud.js';
import campaign from "./campaignMenu/campaign.js";
import battles, { battleOfMission } from "./campaignMenu/battles.js";
import PilotStore from "./pilot/PilotStore.js";
import PilotScreen from "./pilot/PilotScreen.js";
import SettingsScreen from "./settings/SettingsScreen.js";
import ModelViewerScreen from "./modelViewer/ModelViewerScreen.js";
import initFlightTuner from "./HUD/flightTuner.js";
import { getMissionScore, objectiveStatus } from "./scenes/campaign/MissionObjectives.js";
import { missionGoalResults, goalStatus } from "./scenes/campaign/MissionGoals.js";
import { missionStats } from "./scenes/campaign/MissionStats.js";
import { lossText, STRANDED_TEXT } from "./scenes/campaign/playerLoss.js";
import { newAwards } from "./pilot/awards.js";
import SettingsStore from "./settings/SettingsStore.js";
import { setAllMissionsOpen } from "./campaignMenu/campaignProgress.js";
import MissionBuilderScreen from "./missionBuilder/MissionBuilderScreen.js";
import customMissions from "./missionBuilder/customMissions.js";
import { isCustomKey } from "./missionBuilder/missionDraft.js";
import { cutsceneEarned, honoursEarned, introDue, OPENING, openingDue, openingSeen } from "./cutscene/cutscenes.js";
import { playCutscene } from "./cutscene/CutscenePlayer.js";
import { loadOriginalSounds } from "./utils/originalSounds.js";
import initMenuSounds from "./utils/menuSounds.js";
import { setExitHandler as setWatchExit, closeWatch } from "./watch/WatchView.js";

initSocketIO(onKeyUp, onKeyDown);
// initial state is menu
const views = [];
function View(canvas) {
	return {
		canvas
	}
}
const canvas = document.getElementById('canvas');
const canvas2 = document.getElementById('targetComputer');

views.push(new View(canvas));
views.push(new View(canvas2));

let activeCampaignConfig = null;
let activeMissionKey = null;   // campaign.js key of the mission being briefed or flown
let inMission = false;
let paused = false;
// a mission flown from the mission builder's TEST FLY goes back there after
let returnToBuilder = false;
// a mission run with nobody flying, watched from above (the builder's WATCH)
let watching = false;
// tracks whether the settings screen was opened from the pause menu, so its
// back button returns there instead of running the normal main-menu "back" flow
let settingsOpenedFromPause = false;
// read by the render loop, so declared before its first call below
let lastFrameTime = null;
let destroyedSequence = null; // { elapsed, cause } while the player's ship breaks up, or
                              // { elapsed, stranded, dockName } once there is no ship to go home to

let sceneManager = SceneManager(views, "menu");
// the mission builder's missions: this browser's and the repo's (webGL/missions)
customMissions.loadRepo();
MissionBuilderScreen.setHandlers({
	canOpen: () => !inMission,
	testFly: key => {
		returnToBuilder = true;
		document.getElementById('settings-screen').style.visibility = 'hidden';
		document.getElementById('menu').style.visibility = 'hidden';
		showMissionBriefing(key);
	},
	watch: key => startWatch(key),
});
setWatchExit(() => stopWatch());
bindEventListeners();
loadOriginalSounds();
initMenuSounds();
startRenderLoop();
initFlightTuner();

// require pilot selection before reaching the main menu, matching the
// original game's flow. SceneManager's menu-scene load is async and makes
// #menu visible on its own once it finishes — race against that by forcing
// it back to hidden for as long as the pilot gate hasn't been dismissed yet.
let pilotGateActive = true;
const menuEl = document.getElementById("menu");
const pilotGateMenuObserver = new MutationObserver(() => {
	if (pilotGateActive && menuEl.style.visibility === 'visible') {
		menuEl.style.visibility = 'hidden';
	}
});
pilotGateMenuObserver.observe(menuEl, { attributes: true, attributeFilter: ['style'] });

document.getElementById("pilot-screen").style.visibility = "visible";
PilotScreen.buildScreen();
PilotScreen.renderActivePilot();
bindEventListeners(); // re-run so the freshly-injected pilot-screen buttons get wired

// the opening, over the pilot screen, the first time only (Settings plays it again)
openingDue().then(async due => {
	if (due && await playCutscene(OPENING.key)) openingSeen();
});

// pause menu buttons are static markup, wired once — deliberately not using the
// .menu-item class (which the generic onMenuItemClick dispatch would misroute)
document.getElementById('pauseResumeBtn').addEventListener('click', resumeFromPause);
document.getElementById('pauseSettingsBtn').addEventListener('click', openSettingsFromPause);
document.getElementById('pauseQuitBtn').addEventListener('click', showAbortMissionConfirm);
document.getElementById('abortMissionCancelBtn').addEventListener('click', hideAbortMissionConfirm);
document.getElementById('abortMissionConfirmBtn').addEventListener('click', abortMissionFromPause);

EventBus.subscribe(events.MISSION_COMPLETE, () => {
	if (watching) return;
	// the record before this mission counts, to tell what it earned (awards.js)
	const recordBefore = PilotStore.getServiceRecord();
	const goals = missionGoalResults();
	// a custom mission (the mission builder's) is apart from the campaign and the record
	if (isCustomKey(activeMissionKey)) return showDebrief('success', null, getMissionScore(), { recordBefore, goals });
	const doneBefore = [...(PilotStore.getActivePilot().completedMissions || [])];
	PilotStore.completeMission(activeMissionKey);   // opens the next mission (campaignProgress)
	PilotStore.recordMissionGoals(activeMissionKey, { secondary: goals.secondary === true, bonus: goals.bonus === true });
	const bonus = PilotStore.awardMissionCompleteBonus();
	// the battle's last mission: its cutscene follows the debrief
	const cutscene = cutsceneEarned(battleOfMission(activeMissionKey), doneBefore, PilotStore.getActivePilot().completedMissions)
		|| honoursEarned(recordBefore, PilotStore.getServiceRecord());
	showDebrief('success', null, getMissionScore() + bonus, { recordBefore, goals, cutscene });
});

// Not a toast: several other events announce themselves at the same moment and
// would replace it. It stays up until the player docks, dies or fails after all.
function showMissionCompleteBanner(visible) {
	document.getElementById('mission-complete-banner').classList.toggle('visible', visible);
}

EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => {
	if (inMission && !destroyedSequence && !watching) showMissionCompleteBanner(true);
});
EventBus.subscribe(events.MISSION_FAILED, () => showMissionCompleteBanner(false));

// most failures (losing the shuttle, the transport, etc.) don't end the
// mission immediately — the player has to fly back and dock at the ISD first
// (see DockingManager), same as a successful run. Only the player's own ship
// being destroyed ends things right away, since there's no ship left to fly
// back with (see SHIP_DESTROYED below); losing the ISD itself is handled by
// MissionFailureManager (PLAYER_STRANDED below), and ends in place too.
let pendingFailureReason = null;

// When the player's ship is destroyed, for whatever reason, the mission keeps
// running long enough to watch it break up, with a message over the view, and
// only then goes to the debrief. Counted in the render loop rather than with a
// timer, so pausing holds it.
const MESSAGE_DELAY = 1;      // seconds after the explosion
const DEBRIEF_DELAY = 6;

EventBus.subscribe(events.SHIP_DESTROYED, (loss = {}) => {
	const player = activeCampaignConfig && activeCampaignConfig.player;
	if (!inMission || watching || !player || loss.designation !== player.designation) return;
	// (shot down while stranded: that is how it ended)
	if (destroyedSequence && !destroyedSequence.stranded) return;
	endDestroyedSequence();
	destroyedSequence = { elapsed: 0, cause: lossText(loss) };
	// no ship left to aim: take away the crosshair and target brackets
	document.getElementById('reticle-overlay').style.visibility = 'hidden';
	showMissionCompleteBanner(false);
});

// The dock ship is lost: nothing to go home to. The player flies on while the
// message shows, then the debrief; no craft of theirs was lost.
EventBus.subscribe(events.PLAYER_STRANDED, ({ dockName }) => {
	if (!inMission || watching || destroyedSequence) return;
	destroyedSequence = { elapsed: 0, stranded: true, dockName };
	logMessage(`${dockName} DESTROYED — YOU ARE STRANDED`);
	showMissionCompleteBanner(false);
});

// ShipBreakup may have the ship spin out of control first: the sequence is
// timed from the explosion, so hold it back by that long
EventBus.subscribe(events.SHIP_SPINNING, ({ designation, seconds }) => {
	const player = activeCampaignConfig && activeCampaignConfig.player;
	if (!destroyedSequence || !player || designation !== player.designation) return;
	destroyedSequence.elapsed -= seconds;
});

function updateDestroyedSequence(seconds) {
	if (!destroyedSequence) return;
	destroyedSequence.elapsed += seconds;
	const { elapsed, cause, stranded, dockName } = destroyedSequence;
	if (elapsed >= DEBRIEF_DELAY) {
		// a mission that had already failed keeps its first reason, and then
		// what became of the player
		showDebrief('failure', [pendingFailureReason, stranded ? STRANDED_TEXT : cause].filter(Boolean).join(' '), getMissionScore());
	} else if (elapsed >= MESSAGE_DELAY) {
		document.getElementById('destroyed-title').textContent = stranded ? 'YOU ARE STRANDED' : 'YOU WERE DESTROYED';
		document.getElementById('destroyed-reason').textContent = stranded ? `${dockName} destroyed: no ship left to dock with` : cause;
		document.getElementById('destroyed-message').classList.add('visible');
	}
}

function endDestroyedSequence() {
	destroyedSequence = null;
	document.getElementById('destroyed-message').classList.remove('visible');
	document.getElementById('reticle-overlay').style.visibility = '';
}

EventBus.subscribe(events.MISSION_FAILED, ({ reason, designation }) => {
	if (watching) return;   // (the watch view says so)
	const playerDesignation = activeCampaignConfig && activeCampaignConfig.player && activeCampaignConfig.player.designation;
	const isdDesignation = activeCampaignConfig && activeCampaignConfig.objectives && activeCampaignConfig.objectives.dockDesignation;

	// the SHIP_DESTROYED sequence above takes it from here
	if (designation === playerDesignation) return;

	// a mission that had already failed keeps its first reason
	if (!pendingFailureReason) pendingFailureReason = reason;

	// losing the ISD gets the "you are stranded" message instead
	// (PLAYER_STRANDED) — there's nothing left to dock at
	if (designation !== isdDesignation) {
		showToast(`MISSION FAILED — ${reason} ${returnOrder()}.`);
	}
});

EventBus.subscribe(events.MISSION_FAILED_RETURNED, () => {
	if (watching) return;
	showDebrief('failure', pendingFailureReason, getMissionScore());
});

function showDebrief(result, reason, scoreEarned, { recordBefore = null, goals = missionGoalResults(), cutscene = null } = {}) {
	// the career numbers the original kept: shooting, and craft lost
	const before = recordBefore || PilotStore.getServiceRecord();
	const custom = isCustomKey(activeMissionKey);
	if (!custom) PilotStore.recordFlightStats({ ...goals.stats, craftLost: destroyedSequence && !destroyedSequence.stranded ? 1 : 0 });
	endDestroyedSequence();
	showMissionCompleteBanner(false);
	if (!custom) PilotStore.incrementMissionsFlown();
	inMission = false;
	paused = false;
	document.getElementById('heads-up-display').style.visibility = 'hidden';
	// a training mission's panel and ring marker go with the HUD
	['training-panel', 'gate-marker'].forEach(id => { document.getElementById(id).style.display = 'none'; });

	const debriefEl = document.getElementById('mission-debrief');
	debriefEl.style.display    = 'block';
	debriefEl.style.visibility = 'visible';

	const activePilot = PilotStore.getActivePilot();
	const stats = {
		pilotName: activePilot.name,
		scoreEarned,
		totalScore: activePilot.score,
		rank: activePilot.rank,
		missionsFlown: activePilot.missionsFlown,
		goals: goals.goals,
		shooting: goals.stats,
		mission: missionStats(),
		awards: newAwards(before, PilotStore.getServiceRecord()),
	};

	initDebrief(activeCampaignConfig, result, reason, stats, async () => {
		debriefEl.style.display    = 'none';
		debriefEl.style.visibility = 'hidden';
		if (cutscene) await playCutscene(cutscene);

		// back to the battle's missions, the next one open if this one was won;
		// the menu's scene loads behind them for when the player goes back out
		sceneManager = SceneManager(views, "menu", { showMenu: false });
		backFromMission(activeMissionKey);
		bindEventListeners();
	});
}

function isTopBarScreenVisible() {
	// campaign-menu / mission-briefing / mission-debrief all use the
	// .briefing-screen/.top-bar layout, whose content starts close enough to
	// the top that a floating corner badge collides with it (e.g. the
	// briefing's sector label) — these get the pilot name woven into their
	// existing header row instead (see below), not the floating badge.
	const campaignMenu = document.getElementById('campaign-menu');
	const briefing = document.getElementById('mission-briefing');
	const debrief = document.getElementById('mission-debrief');
	return campaignMenu.style.visibility === 'visible'
		|| briefing.style.visibility === 'visible'
		|| debrief.style.visibility === 'visible';
}

function updateActivePilotBadge() {
	const pilotScreenVisible = document.getElementById('pilot-screen').style.visibility === 'visible';
	const pilot = pilotScreenVisible ? null : PilotStore.getActivePilot();
	const pilotLabel = pilot ? (pilot.name || 'UNNAMED') : '';

	document.querySelectorAll('.top-bar .empire-logo').forEach(el => {
		el.innerHTML = pilotLabel
			? `GALACTIC EMPIRE · IMPERIAL NAVY <span class="top-bar-pilot-label">| PILOT: <span class="top-bar-pilot-name">${escapeHtml(pilotLabel)}</span></span>`
			: 'GALACTIC EMPIRE · IMPERIAL NAVY';
	});

	const badge = document.getElementById('active-pilot-badge');
	if (!badge) return;
	// (watching a mission: the watch view's own bar is there)
	if (!pilotLabel || isTopBarScreenVisible() || watching) {
		badge.style.visibility = 'hidden';
		return;
	}
	badge.innerHTML = `PILOT: <span class="active-pilot-badge-name">${escapeHtml(pilotLabel)}</span>`;
	badge.style.visibility = 'visible';
}

function escapeHtml(str) {
	const div = document.createElement('div');
	div.textContent = str;
	return div.innerHTML;
}

function bindEventListeners() {
	updateActivePilotBadge();
	handler.currentSelectionInView();
	window.onresize = resizeCanvas;
	window.onkeydown = onKeyDown;
	window.onkeyup = onKeyUp;

	const menuItems = document.getElementsByClassName("menu-item");
	for(let i=0; i<menuItems.length; i++){
		menuItems[i].onclick = onMenuItemClick;
	}
	const subMenuItems = document.getElementsByClassName("sub-menu-item");
	for(let i=0; i<subMenuItems.length; i++){
		subMenuItems[i].onclick = onSubMenuItemClick;
	}

	// for select ship btn
	const btn2 = document.getElementById("selectBtn");
	btn2.onclick = function(event){
		handler.btnClickFromMenu(event, sceneManager);
	};

	// for info ship btn
	const btn3 = document.getElementById("infoBtn");
	btn3.onclick = function(event){
		handler.btnClickFromMenu(event, sceneManager);
	};

	// ship select arrows
	const arrowLeft  = document.getElementById('arrowLeft');
	const arrowRight = document.getElementById('arrowRight');
	if (arrowLeft)  arrowLeft.onclick  = () => sceneManager.onKeyDown(37, 1000);
	if (arrowRight) arrowRight.onclick = () => sceneManager.onKeyDown(39, 1000);

	resizeCanvas();
}

function resizeCanvas() {
	for(let i = 0; i < views.length; ++i) {
		if(i===0){
			views[i].canvas.style.width = '100%';
			views[i].canvas.style.height= '100%';
		}

		views[i].canvas.width  = views[i].canvas.offsetWidth;
		views[i].canvas.height = views[i].canvas.offsetHeight;

		sceneManager.onWindowResize();
	}

	// sync overlay to exact game canvas pixel size
	const overlay = document.getElementById('reticle-overlay');
	if (overlay) {
		overlay.width  = views[0].canvas.width;
		overlay.height = views[0].canvas.height;
	}
}

function onMenuItemClick(event) {
	// clear canvas
	const canvas = document.getElementById('canvas');
	canvas.innerHTML = "";

	const menuItem = event.currentTarget.getAttribute("name");
	if(menuItem === "shipselect"){
		// hide btn container
		const btnContainer = document.getElementById("btn-container");
		btnContainer.style.visibility = "visible";

		// hide main menu
		const menu = document.getElementById("menu");
		menu.style.visibility = "hidden";

		// clear canvas
		const canvas = document.getElementById('canvas');
		canvas.innerHTML = "";

		// show subMenu
		const subMenu = document.getElementById("sub-menu");
		subMenu.style.visibility = "visible";
		document.getElementById('ship-select-arrows').style.display = 'flex';
	} else if(menuItem === "pilot") {
		// hide main menu, show pilot screen and rebind listeners (so the
		// freshly-injected pilot-screen buttons get wired), but skip the
		// SceneManager call below — "pilot" isn't a valid scene key, and
		// skipping it lets the menu's 3D background keep animating underneath,
		// same trick showMissionBriefing() uses
		document.getElementById("menu").style.visibility = "hidden";
		document.getElementById("pilot-screen").style.visibility = "visible";
		PilotScreen.buildScreen();
		PilotScreen.renderActivePilot();
		bindEventListeners();
		return;
	} else if(menuItem === "settings") {
		// same DOM-overlay trick as "pilot" above — not a valid scene key,
		// skip the SceneManager call so the menu's 3D background keeps animating
		document.getElementById("menu").style.visibility = "hidden";
		document.getElementById("settings-screen").style.visibility = "visible";
		SettingsScreen.buildScreen();
		SettingsScreen.renderSettings();
		bindEventListeners();
		return;
	} else if(menuItem === "models") {
		// every craft on a turntable; a DOM overlay like the settings screen,
		// so the menu's 3D background keeps running behind it
		document.getElementById("menu").style.visibility = "hidden";
		ModelViewerScreen.open();
		bindEventListeners();
		return;
	} else {
		// hide main menu
		const menu = document.getElementById("menu");
		menu.style.visibility = "hidden";

		const hudElem = document.getElementById('heads-up-display');
		hudElem.style.visibility = 'hidden';

		// the galaxy map; the menu's scene stays loaded behind it, paused
		// (Settings' DEVELOPER panel may have opened every mission)
		setAllMissionsOpen(SettingsStore.getSettings().allMissionsOpen);
		CampaignMenu.open();
		bindEventListeners();
		return;
	}
	// load scene
	sceneManager = SceneManager(views, menuItem);
	bindEventListeners();
}

function onSubMenuItemClick(event) {
	const subMenuItem = event.currentTarget.getAttribute("name");
	console.log(`sub menu item: ${subMenuItem}`);
	const mission = subMenuItem.search("mission");
	console.log(`has mission? ${mission}`);
	if(subMenuItem === "shipselect"){
		// clear canvas
		const canvas = document.getElementById('canvas');
		canvas.innerHTML = "";

		// show btn container
		const element = document.getElementById("btn-container");
		element.style.visibility = "visible";

		const loadingElem = document.getElementById('loading');
		loadingElem.style.visibility = 'visible';

		document.getElementById('ship-select-arrows').style.display = 'flex';

		// load scene
		sceneManager = SceneManager(views, subMenuItem);
		bindEventListeners();
	} else if(subMenuItem === "start") {
		// clear canvas
		const canvas = document.getElementById('canvas');
		canvas.innerHTML = "";

		// hide menus //
		const element = document.getElementById("btn-container");
		element.style.visibility = "hidden";

		const element2 = document.getElementById("menu");
		element2.style.visibility = "hidden";

		const element3 = document.getElementById("sub-menu");
		element3.style.visibility = "hidden";

		const element4 = document.getElementById("shipInfo");
		element4.style.visibility = "hidden";

		const element5 = document.getElementById("shipInfoLeft");
		element5.style.visibility = "hidden";

		document.getElementById('ship-select-arrows').style.display = 'none';

        document.getElementById("start").disabled = true;

		// load scene
		sceneManager = SceneManager(views, "multiplayer");
		bindEventListeners();
        handler.startGame();
        inMission = true;
        // clear any stale campaign config from a previous mission so an in-mission
        // pause/abort here correctly takes the multiplayer path, not the debrief one
        activeCampaignConfig = null;
	} else if(subMenuItem === "connect") {
		// const element3 = document.getElementById("start");
		// element3.style.disabled = false;
        document.getElementById("leaveServer").disabled = false;
        document.getElementById("connect").disabled = true;
        document.getElementById("selectBtn").disabled = false;
		handler.connectToServer();
	} else if(subMenuItem === "pilotnew") {
		PilotScreen.createNewPilot();
	} else if(subMenuItem === "leaveserver") {
		// clear canvas
		const canvas = document.getElementById('canvas');
		canvas.innerHTML = "";

		inMission = false;
		paused = false;
		document.getElementById('pause-menu').style.visibility = 'hidden';

		const element2 = document.getElementById("menu");
		element2.style.visibility = "hidden";

		const hudElem = document.getElementById('heads-up-display');
		hudElem.style.visibility = 'hidden';

		const room = LocalStorage.getItem("SOCKET_ROOM");
		EventBus.post(events.LEAVE_ROOM, room);

		// show btn container
		const element = document.getElementById("btn-container");
		element.style.visibility = "visible";

        document.getElementById("connect").disabled = false;
        document.getElementById("selectBtn").disabled = true;
        document.getElementById("leaveServer").disabled = true;

		const loadingElem = document.getElementById('loading');
		loadingElem.style.visibility = 'visible';

		document.getElementById('ship-select-arrows').style.display = 'flex';

		// load scene
		sceneManager = SceneManager(views, "shipselect");
		bindEventListeners();
	} else if(subMenuItem === "back") {
		// settings opened from the in-mission pause menu should return there,
		// not run the main-menu "back" flow below (which would drop the mission)
		if (settingsOpenedFromPause) {
			settingsOpenedFromPause = false;
			document.getElementById("settings-screen").style.visibility = "hidden";
			document.getElementById("pause-menu").style.visibility = "visible";
			return;
		}

		const canvas = document.getElementById('canvas');
		canvas.innerHTML = "";

		// once the player has dismissed the pilot gate (via any "back" button,
		// including the pilot screen's own CONTINUE), stop forcing #menu hidden
		pilotGateActive = false;
		pilotGateMenuObserver.disconnect();

		// hide all except menu
		const element = document.getElementById("btn-container");
		element.style.visibility = "hidden";

		const element2 = document.getElementById("menu");
		element2.style.visibility = "visible";

		const element3 = document.getElementById("sub-menu");
		element3.style.visibility = "hidden";

		const element4 = document.getElementById("shipInfo");
		element4.style.visibility = "hidden";

		const element5 = document.getElementById("shipInfoLeft");
		element5.style.visibility = "hidden";

		CampaignMenu.close();

		document.getElementById("pilot-screen").style.visibility = "hidden";
		document.getElementById("settings-screen").style.visibility = "hidden";
		ModelViewerScreen.close();
		MissionBuilderScreen.close({ toSettings: false });

		const loadingElem = document.getElementById('loading');
		loadingElem.style.visibility = 'visible';

		const hudElem = document.getElementById('heads-up-display');
		hudElem.style.visibility = 'hidden';

		document.getElementById('ship-select-arrows').style.display = 'none';

		// coming from the pilot, settings or campaign screen, it is still running
		if (sceneManager.screen !== "menu") sceneManager = SceneManager(views, "menu");
		startMenuMusic();
		bindEventListeners();
	} else if (mission > -1) {
		// hide all except menu
		const element  = document.getElementById("btn-container");
		const element2 = document.getElementById("menu");
		const element3 = document.getElementById("sub-menu");
		const element4 = document.getElementById("shipInfo");
		const element5 = document.getElementById("shipInfoLeft");
		const element6 = document.getElementById("campaign-menu");
		const loadingElem = document.getElementById('loading');

		element.style.visibility  = "hidden";
		element2.style.visibility = "hidden";
		element3.style.visibility = "hidden";
		element4.style.visibility = "hidden";
		element5.style.visibility = "hidden";
		element6.style.visibility = "hidden";
		CampaignMenu.close();
		loadingElem.style.visibility = "hidden";

		briefAfterIntro(subMenuItem);
	}
}

// a battle's intro, if it has one and this pilot is new to it, then the briefing
async function briefAfterIntro(missionKey) {
	const intro = introDue(battleOfMission(missionKey), PilotStore.getActivePilot());
	if (intro) {
		PilotStore.sawCutscene(intro);
		await playCutscene(intro);
	}
	showMissionBriefing(missionKey);
}

function showMissionBriefing(missionKey) {
	const briefingEl = document.getElementById('mission-briefing');
	briefingEl.style.display    = 'block';
	briefingEl.style.visibility = 'visible';
	briefingEl.style.zIndex     = '2000';

	// pass campaign config for this mission to initBriefing
	const campaignConfig = campaign[missionKey];
	activeCampaignConfig = campaignConfig;
	activeMissionKey = missionKey;

	initBriefing(campaignConfig, () => {
		briefingEl.style.display    = 'none';
		briefingEl.style.visibility = 'hidden';
		briefingEl.style.zIndex     = '-1';

		document.getElementById('heads-up-display').style.visibility = 'visible';
		pendingFailureReason = null;
		endDestroyedSequence();
		showMissionCompleteBanner(false);
		inMission = true;

		sceneManager = SceneManager(views, missionKey);
		bindEventListeners();
	}, () => backFromMission(missionKey));   // BACK: the battle's missions
}

// the mission builder's WATCH: the mission at once, no briefing, nobody flying,
// the battle from above (watch/WatchView.js); back to the builder from there
function startWatch(missionKey) {
	returnToBuilder = true;
	watching = true;
	document.getElementById('settings-screen').style.visibility = 'hidden';
	document.getElementById('menu').style.visibility = 'hidden';
	activeCampaignConfig = campaign[missionKey];
	activeMissionKey = missionKey;
	pendingFailureReason = null;
	endDestroyedSequence();
	showMissionCompleteBanner(false);
	document.getElementById('heads-up-display').style.visibility = 'hidden';
	document.getElementById('reticle-overlay').style.visibility = 'hidden';
	inMission = true;
	paused = false;
	sceneManager = SceneManager(views, missionKey, { watch: true });
	bindEventListeners();
}

function stopWatch() {
	if (!watching) return;
	closeWatch();
	watching = false;
	inMission = false;
	paused = false;
	document.getElementById('reticle-overlay').style.visibility = '';
	document.getElementById('mission-toast').classList.remove('visible');
	sceneManager = SceneManager(views, "menu", { showMenu: false });
	bindEventListeners();
	backFromMission(activeMissionKey);
}

// after a mission's briefing or debrief: the battle's missions, the custom
// missions, or the mission builder it was flown from
function backFromMission(missionKey) {
	if (returnToBuilder) {
		returnToBuilder = false;
		document.getElementById('menu').style.visibility = 'hidden';
		MissionBuilderScreen.setHandlers({ back: () => {
			document.getElementById('settings-screen').style.visibility = 'visible';
			SettingsScreen.renderSettings();
		} });
		MissionBuilderScreen.open();
		return;
	}
	if (isCustomKey(missionKey)) {
		CampaignMenu.openCustom(missionKey);
		updateActivePilotBadge();
		return;
	}
	openBattleOf(missionKey);
}

// the campaign screen on the battle a mission belongs to
function openBattleOf(missionKey) {
	const battle = battleOfMission(missionKey);
	CampaignMenu.openBattle(battle ? battles.indexOf(battle) : 0);
	updateActivePilotBadge();
}

function togglePauseMenu() {
	paused = !paused;
	if (paused) showPauseObjectives();
	document.getElementById('pause-menu').style.visibility = paused ? 'visible' : 'hidden';
}

// the campaign mission's objectives beside the pause menu (none in multiplayer)
function showPauseObjectives() {
	const panel = document.getElementById('pause-objectives');
	if (!panel) return;
	const say = document.getElementById('training-say');
	const html = activeMissionKey ? pauseObjectivesHtml({
		status: objectiveStatus(),
		goals: goalStatus(),
		ending: returnOrder(),
		training: say ? say.textContent : '',
	}) : '';
	panel.innerHTML = html;
	panel.style.display = html ? '' : 'none';
}

function resumeFromPause() {
	paused = false;
	document.getElementById('pause-menu').style.visibility = 'hidden';
}

function openSettingsFromPause() {
	// leave inMission/paused untouched — the game stays frozen behind the
	// settings screen, same as it was behind the pause menu
	settingsOpenedFromPause = true;
	document.getElementById('pause-menu').style.visibility = 'hidden';
	document.getElementById('settings-screen').style.visibility = 'visible';
	SettingsScreen.buildScreen();
	SettingsScreen.renderSettings();
	bindEventListeners();
}

function showAbortMissionConfirm() {
	document.getElementById('abort-mission-confirm').style.display = 'flex';
}

function hideAbortMissionConfirm() {
	document.getElementById('abort-mission-confirm').style.display = 'none';
}

function abortMissionFromPause() {
	hideAbortMissionConfirm();
	document.getElementById('pause-menu').style.visibility = 'hidden';

	// the debrief screen is campaign-only (it reads activeCampaignConfig directly) —
	// a multiplayer match has no campaign config, so it still drops straight to the
	// main menu instead
	if (activeCampaignConfig) {
		showDebrief('failure', 'Mission aborted by pilot.', getMissionScore());
		return;
	}

	inMission = false;
	paused = false;
	document.getElementById('heads-up-display').style.visibility = 'hidden';

	const canvas = document.getElementById('canvas');
	canvas.innerHTML = "";

	sceneManager = SceneManager(views, "menu");
	bindEventListeners();
}

function onKeyDown(event, duration) {
	if(event.keyCode === 27){
		// Esc only does something during actual gameplay (campaign mission or
		// multiplayer match), opening a dedicated pause menu. On the ship-select or
		// campaign-select screens it used to hide the whole panel, revealing a stale
		// scene behind it with no way back, so it's a no-op there now.
		if(watching){
			stopWatch();
		} else if(inMission){
			togglePauseMenu();
		}
	} else {
		// F9 / F10 set laser / shield power in flight; keep the browser from
		// acting on them (F10 focuses the menu in some browsers)
		if(inMission && (event.keyCode === 120 || event.keyCode === 121) && event.preventDefault) {
			event.preventDefault();
		}
		if (!inMission && CampaignMenu.isOpen()) CampaignMenu.onKeyDown(event.keyCode);
		sceneManager.onKeyDown(event.keyCode, duration);
	}
}

function onKeyUp(event) {
	sceneManager.onKeyUp(event.keyCode);
}

function startRenderLoop(time) {
    requestAnimationFrame(startRenderLoop);
	const seconds = time && lastFrameTime ? Math.min(0.1, (time - lastFrameTime) / 1000) : 0;
	lastFrameTime = time;
	// the campaign screen covers the menu's scene: no need to draw it
	if(!paused && !CampaignMenu.isOpen()) {
		sceneManager.update();
		updateDestroyedSequence(seconds);
	}
	TWEEN.update(time);
}
