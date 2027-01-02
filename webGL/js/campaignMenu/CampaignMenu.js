import battles, { BATTLE_COUNT, CUSTOM_SYSTEM } from "./battles.js";
import { STATE, battleState, missionState, currentBattleIndex } from "./campaignProgress.js";
import PilotStore from "../pilot/PilotStore.js";
import GalaxyMap from "./galaxyMap.js";
import { customScene } from "./customScene.js";
import customMissions from "../missionBuilder/customMissions.js";
import { CRAFT_NAMES } from "../missionBriefing/craftRoster.js";
import { OPENING, CUTSCENES, INTROS, battleCutscene, battleIntro, cutsceneHere } from "../cutscene/cutscenes.js";
import { playCutscene } from "../cutscene/CutscenePlayer.js";

// The campaign screen (#campaign-menu), in three modes over the galaxy map:
//   galaxy: pick a battle (its system on the map, ◄ ► or the arrow keys)
//   battle: the battle's missions, in order; BRIEFING ► opens the one picked. The
//           cutscenes this pilot has unlocked are in the list too, the intro before
//           the missions and the battle's own after them: WATCH ► plays the one picked
//   custom: the missions made in the mission builder (customMissions.js), the
//           same way: their own stop on the map after the last battle (battleIndex
//           battles.length), ENTER, then the list, each with a scene of its own
//           (customScene.js). Always open, apart from the campaign and the record
// BRIEFING ► is #campaignJoinBtn, a .sub-menu-item named after the mission's
// campaign.js key: main.js's onSubMenuItemClick takes it to the briefing.

const STATE_TEXT = {
    [STATE.COMPLETED]: 'COMPLETED',
    [STATE.AVAILABLE]: 'AVAILABLE',
    [STATE.LOCKED]: 'LOCKED',
    [STATE.COMING_SOON]: 'COMING SOON',
};
const OPEN = [STATE.AVAILABLE, STATE.COMPLETED];

let map = null;
let wired = false;
let mode = 'galaxy';
let battleIndex = 0;
let missionIndex = 0;
let pickedCutscene = null;         // the cutscene picked in a battle's list, else the mission is
const cutscenesHere = new Set();   // the cutscenes this computer has

const $ = id => document.getElementById(id);
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const completed = () => PilotStore.getCompletedMissions();
const battleStates = () => battles.map((battle, index) => battleState(battles, index, completed()));
const missionStates = index => battles[index].missions.map((mission, i) => missionState(battles, index, i, completed()));

function ensureMap() {
    if (map) return;
    try {
        map = GalaxyMap($('galaxyCanvas'), $('galaxy-labels'), {
            battles, states: battleStates(), outposts: [CUSTOM_SYSTEM],
            onPick: index => {
                if (mode !== 'galaxy') return;
                selectBattle(index);
            },
        });
    } catch (error) {
        // no WebGL: the lists still work without the map
        console.warn('galaxy map unavailable', error);
        map = null;
    }
}

// the stops on the map: the battles, then the custom missions if there are any
const CUSTOM = battles.length;
const lastStop = () => customMissions.list().length ? CUSTOM : CUSTOM - 1;

function selectBattle(index) {
    battleIndex = Math.max(0, Math.min(lastStop(), index));
    if (map) map.select(battleIndex);
    render();
}

function selectMission(index) {
    const count = battles[battleIndex].missions.length;
    pickedCutscene = null;
    missionIndex = Math.max(0, Math.min(count - 1, index));
    // the scene behind the list shows the picked mission's ships
    if (map && mode === 'battle') map.showBattle(battleIndex, missionIndex);
    render();
}

function enterBattle(index = battleIndex) {
    if (index === CUSTOM) return enterCustom();
    if (!OPEN.includes(battleStates()[index])) return;
    battleIndex = index;
    mode = 'battle';
    pickedCutscene = null;
    // start on the first mission still to fly, else the first
    const states = missionStates(battleIndex);
    const next = states.indexOf(STATE.AVAILABLE);
    missionIndex = next >= 0 ? next : 0;
    if (map) {
        map.select(battleIndex, { close: true });
        map.showBattle(battleIndex, missionIndex);
    }
    render();
}

function backToGalaxy() {
    mode = 'galaxy';
    if (map) map.showBattle(-1);
    selectBattle(battleIndex);
}

// the mission builder's missions, any of them open
function enterCustom(index = 0) {
    mode = 'custom';
    battleIndex = CUSTOM;
    if (map) map.select(CUSTOM, { close: true });
    selectCustom(index);
}

function selectCustom(index) {
    const missions = customMissions.list();
    missionIndex = Math.max(0, Math.min(missions.length - 1, index));
    if (map) {
        if (missions.length) map.showSetting(customScene(missions[missionIndex].mission));
        else map.showBattle(-1);
    }
    render();
}

// A battle's list in story order: its intro, the missions (their indexes) and its own
// cutscene. None that isn't unlocked, or isn't on this computer
function battleRows() {
    const battle = battles[battleIndex], here = cutscene => (cutscene && cutscenesHere.has(cutscene.key) ? [cutscene] : []);
    return [...here(battleIntro(battle, PilotStore.getActivePilot())), ...battle.missions.keys(), ...here(battleCutscene(battle, completed()))];
}

const pickRow = row => (typeof row === 'number' ? selectMission(row) : selectCutscene(row));

function selectCutscene(cutscene) {
    pickedCutscene = cutscene;          // (the scene behind stays the last mission's)
    render();
}

// up or down the list
function stepRow(by) {
    const rows = battleRows(), at = rows.indexOf(pickedCutscene || missionIndex);
    pickRow(rows[Math.max(0, Math.min(rows.length - 1, at + by))]);
}

// the opening's button, on the galaxy map
function renderOpening() {
    $('campaignCutsceneBtn').style.display = mode === 'galaxy' && cutscenesHere.has(OPENING.key) ? '' : 'none';
}

async function findCutscenes() {
    await Promise.all([OPENING, ...Object.values(CUTSCENES), ...Object.values(INTROS)].map(async ({ key }) => {
        if (!cutscenesHere.has(key) && await cutsceneHere(key)) cutscenesHere.add(key);
    }));
    if (isOpen()) render();
}

async function watchCutscene(event, cutscene) {
    if (!cutscene) return;
    event.currentTarget.blur();          // or Enter would play it again afterwards
    if (map) map.stop();                 // nothing of it shows meanwhile
    try {
        await playCutscene(cutscene.key);
    } finally {
        if (map && isOpen()) map.start();
    }
}

function renderCustom() {
    const missions = customMissions.list();
    $('campaign-menu').dataset.mode = mode;
    $('campaignBattleLabel').textContent = 'CUSTOM MISSIONS';
    $('galaxyPanel').style.display = 'none';
    $('battlePanel').style.display = '';
    ['campaignMainMenuBtn', 'campaignBrowseRow', 'campaignEnterBtn', 'campaignCustomBtn'].forEach(id => { $(id).style.display = 'none'; });
    $('campaignBackBtn').style.display = '';
    $('campaignJoinBtn').style.display = '';
    $('battlePanelTitle').textContent = 'CUSTOM MISSIONS';
    $('battlePanelSummary').textContent = 'Made in the mission builder (Settings · Developer). They don\'t count toward the campaign or your service record.';
    const list = $('campaignMissionList');
    list.innerHTML = '';
    missions.forEach(({ title, mission, repo }, index) => {
        const row = document.createElement('div');
        const flown = (mission.player && mission.player.name) || '';
        row.className = `campaign-mission-row state-available${index === missionIndex ? ' selected' : ''}`;
        row.innerHTML = `
            <span class="campaign-mission-number">${index + 1}</span>
            <span class="campaign-mission-name">${escapeHtml(title)}</span>
            <span class="campaign-mission-craft">${escapeHtml(CRAFT_NAMES[flown] || flown)}</span>
            <span class="campaign-state state-available">${repo ? 'SHIPPED' : 'THIS BROWSER'}</span>`;
        row.addEventListener('click', () => selectCustom(index));
        row.addEventListener('dblclick', () => $('campaignJoinBtn').click());
        list.appendChild(row);
    });
    const join = $('campaignJoinBtn');
    join.disabled = !missions.length;
    join.setAttribute('name', missions.length ? missions[missionIndex].key : 'none');
}

// the custom missions picked on the map, not yet entered
function renderCustomStop() {
    const count = customMissions.list().length;
    showGalaxyPanel();
    $('galaxyBattleNumber').textContent = 'MISSION BUILDER';
    $('galaxyBattleTitle').textContent = CUSTOM_SYSTEM.title;
    $('galaxyBattlePlace').textContent = CUSTOM_SYSTEM.place;
    $('galaxyBattleSummary').textContent = CUSTOM_SYSTEM.summary;
    $('galaxyBattleMissions').textContent = `${count} MISSION${count === 1 ? '' : 'S'}`;
    $('galaxyBattleState').textContent = STATE_TEXT[STATE.AVAILABLE];
    $('galaxyBattleState').className = `campaign-state state-${STATE.AVAILABLE}`;
    $('campaignEnterBtn').textContent = 'ENTER ►';
    $('campaignEnterBtn').disabled = false;
}

// what the galaxy shows whichever stop is picked
function showGalaxyPanel() {
    $('campaign-menu').dataset.mode = mode;
    $('campaignBattleLabel').textContent = 'GALAXY MAP';
    $('galaxyPanel').style.display = '';
    $('battlePanel').style.display = 'none';
    ['campaignBackBtn', 'campaignJoinBtn'].forEach(id => { $(id).style.display = 'none'; });
    ['campaignMainMenuBtn', 'campaignBrowseRow', 'campaignEnterBtn'].forEach(id => { $(id).style.display = ''; });
    $('campaignCustomBtn').style.display = lastStop() === CUSTOM ? '' : 'none';
    $('campaignCustomBtn').disabled = battleIndex === CUSTOM;
    $('campaignPageIndicator').textContent = `${battleIndex + 1} / ${lastStop() + 1}`;
    $('campaignPrevBtn').disabled = battleIndex === 0;
    $('campaignNextBtn').disabled = battleIndex === lastStop();
}

function render() {
    renderOpening();
    $('campaignWatchBtn').style.display = 'none';
    if (mode === 'custom') return renderCustom();
    if (battleIndex === CUSTOM) return renderCustomStop();
    const battle = battles[battleIndex];
    const state = battleStates()[battleIndex];
    const galaxy = mode === 'galaxy';

    if (galaxy) {
        showGalaxyPanel();
        $('galaxyBattleNumber').textContent = battle.prologue ? 'PROLOGUE · FLIGHT TRAINING' : `BATTLE ${battle.number} OF ${BATTLE_COUNT}`;
        $('galaxyBattleTitle').textContent = battle.title;
        $('galaxyBattlePlace').textContent = battle.place || '';
        $('galaxyBattleSummary').textContent = battle.summary;
        $('galaxyBattleMissions').textContent = `${battle.missions.length} MISSIONS`;
        const status = $('galaxyBattleState');
        status.textContent = STATE_TEXT[state];
        status.className = `campaign-state state-${state}`;
        $('campaignEnterBtn').textContent = 'ENTER BATTLE ►';
        $('campaignEnterBtn').disabled = !OPEN.includes(state);
        return;
    }

    $('campaign-menu').dataset.mode = mode;
    $('campaignBattleLabel').textContent = battle.name;
    $('galaxyPanel').style.display = 'none';
    $('battlePanel').style.display = '';
    ['campaignMainMenuBtn', 'campaignBrowseRow', 'campaignEnterBtn', 'campaignCustomBtn'].forEach(id => { $(id).style.display = 'none'; });
    $('campaignBackBtn').style.display = '';
    $('campaignJoinBtn').style.display = pickedCutscene ? 'none' : '';
    $('campaignWatchBtn').style.display = pickedCutscene ? '' : 'none';

    $('battlePanelTitle').textContent = battle.title;
    $('battlePanelSummary').textContent = [battle.place, battle.summary].filter(Boolean).join(' · ');
    const states = missionStates(battleIndex);
    const list = $('campaignMissionList');
    list.innerHTML = '';
    battleRows().forEach(index => {
        const row = document.createElement('div');
        list.appendChild(row);
        row.addEventListener('click', () => pickRow(index));
        if (typeof index !== 'number') {
            row.className = `campaign-mission-row cutscene${index === pickedCutscene ? ' selected' : ''}`;
            row.innerHTML = `
            <span class="campaign-mission-number">►</span>
            <span class="campaign-mission-name">${escapeHtml(index.name)}</span>
            <span class="campaign-mission-craft"></span>
            <span class="campaign-state state-cutscene">CUTSCENE</span>`;
            row.addEventListener('dblclick', () => $('campaignWatchBtn').click());
            return;
        }
        const mission = battle.missions[index];
        row.className = `campaign-mission-row state-${states[index]}${!pickedCutscene && index === missionIndex ? ' selected' : ''}`;
        row.dataset.index = index;
        row.innerHTML = `
            <span class="campaign-mission-number">${index + 1}</span>
            <span class="campaign-mission-name">${escapeHtml(mission.title)}</span>
            <span class="campaign-mission-craft">${mission.craft}</span>
            <span class="campaign-state state-${states[index]}">${STATE_TEXT[states[index]]}</span>`;
        row.addEventListener('dblclick', () => { if (OPEN.includes(states[index])) $('campaignJoinBtn').click(); });
    });
    const mission = battle.missions[missionIndex];
    const join = $('campaignJoinBtn');
    join.disabled = !OPEN.includes(states[missionIndex]);
    join.setAttribute('name', (join.disabled ? null : mission.key) || 'none');
}

function wire() {
    if (wired) return;
    wired = true;
    $('campaignPrevBtn').addEventListener('click', () => selectBattle(battleIndex - 1));
    $('campaignNextBtn').addEventListener('click', () => selectBattle(battleIndex + 1));
    $('campaignEnterBtn').addEventListener('click', () => enterBattle());
    $('campaignBackBtn').addEventListener('click', backToGalaxy);
    $('campaignCustomBtn').addEventListener('click', () => selectBattle(CUSTOM));
    $('campaignCutsceneBtn').addEventListener('click', event => watchCutscene(event, OPENING));
    $('campaignWatchBtn').addEventListener('click', event => watchCutscene(event, pickedCutscene));
}

function show() {
    wire();
    ensureMap();
    if (map) {
        map.setStates(battleStates());
        map.showOutposts(customMissions.list().length > 0);
        map.start();
    }
    $('campaign-menu').style.visibility = 'visible';
    findCutscenes();
}

// from the main menu: the galaxy, on the furthest battle the pilot can fly
function open() {
    mode = 'galaxy';
    if (map) map.showBattle(-1);
    battleIndex = currentBattleIndex(battles, completed());
    show();
    selectBattle(battleIndex);
}

// straight to the custom missions (back from one's briefing or debrief)
function openCustom(key) {
    show();
    const index = customMissions.list().findIndex(entry => entry.key === key);
    enterCustom(index);
}

// straight to a battle's missions (back from a briefing or a debrief)
function openBattle(index) {
    show();
    battleIndex = index;
    if (OPEN.includes(battleStates()[index])) enterBattle(index);
    else selectBattle(index);
}

function close() {
    if (map) map.stop();
    $('campaign-menu').style.visibility = 'hidden';
}

const isOpen = () => $('campaign-menu').style.visibility === 'visible';

const KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACKSPACE: 8 };

function onKeyDown(keyCode) {
    if (!isOpen()) return;
    if (mode === 'galaxy') {
        if (keyCode === KEY.LEFT) selectBattle(battleIndex - 1);
        if (keyCode === KEY.RIGHT) selectBattle(battleIndex + 1);
        if (keyCode === KEY.ENTER) enterBattle();
    } else if (mode === 'custom') {
        if (keyCode === KEY.UP) selectCustom(missionIndex - 1);
        if (keyCode === KEY.DOWN) selectCustom(missionIndex + 1);
        if (keyCode === KEY.BACKSPACE) backToGalaxy();
        if (keyCode === KEY.ENTER && !$('campaignJoinBtn').disabled) $('campaignJoinBtn').click();
    } else {
        if (keyCode === KEY.UP) stepRow(-1);
        if (keyCode === KEY.DOWN) stepRow(1);
        if (keyCode === KEY.BACKSPACE) backToGalaxy();
        if (keyCode === KEY.ENTER && pickedCutscene) $('campaignWatchBtn').click();
        else if (keyCode === KEY.ENTER && !$('campaignJoinBtn').disabled) $('campaignJoinBtn').click();
    }
}

export default {
    open,
    openBattle,
    openCustom,
    close,
    isOpen,
    onKeyDown,
    getBattleIndex: () => battleIndex,
};
