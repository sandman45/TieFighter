import battles, { BATTLE_COUNT } from "./battles.js";
import { STATE, battleState, missionState, currentBattleIndex } from "./campaignProgress.js";
import PilotStore from "../pilot/PilotStore.js";
import GalaxyMap from "./galaxyMap.js";
import customMissions from "../missionBuilder/customMissions.js";
import { CRAFT_NAMES } from "../missionBriefing/craftRoster.js";

// The campaign screen (#campaign-menu), in three modes over the galaxy map:
//   galaxy: pick a battle (its system on the map, ◄ ► or the arrow keys)
//   battle: the battle's missions, in order; BRIEFING ► opens the one picked
//   custom: the missions made in the mission builder (customMissions.js),
//           always open, apart from the campaign and the service record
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

const $ = id => document.getElementById(id);
const escapeHtml = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const completed = () => PilotStore.getCompletedMissions();
const battleStates = () => battles.map((battle, index) => battleState(battles, index, completed()));
const missionStates = index => battles[index].missions.map((mission, i) => missionState(battles, index, i, completed()));

function ensureMap() {
    if (map) return;
    try {
        map = GalaxyMap($('galaxyCanvas'), $('galaxy-labels'), {
            battles, states: battleStates(), onPick: index => mode === 'galaxy' ? selectBattle(index) : null,
        });
    } catch (error) {
        // no WebGL: the lists still work without the map
        console.warn('galaxy map unavailable', error);
        map = null;
    }
}

function selectBattle(index) {
    battleIndex = Math.max(0, Math.min(battles.length - 1, index));
    if (map) map.select(battleIndex);
    render();
}

function selectMission(index) {
    const count = battles[battleIndex].missions.length;
    missionIndex = Math.max(0, Math.min(count - 1, index));
    // the scene behind the list shows the picked mission's ships
    if (map && mode === 'battle') map.showBattle(battleIndex, missionIndex);
    render();
}

function enterBattle(index = battleIndex) {
    if (!OPEN.includes(battleStates()[index])) return;
    battleIndex = index;
    mode = 'battle';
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
    if (map) {
        map.select(battleIndex);
        map.showBattle(-1);
    }
    render();
}

// the mission builder's missions, any of them open
function enterCustom() {
    mode = 'custom';
    missionIndex = 0;
    if (map) map.showBattle(-1);
    render();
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
    missionIndex = Math.max(0, Math.min(missions.length - 1, missionIndex));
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
        row.addEventListener('click', () => { missionIndex = index; render(); });
        row.addEventListener('dblclick', () => $('campaignJoinBtn').click());
        list.appendChild(row);
    });
    const join = $('campaignJoinBtn');
    join.disabled = !missions.length;
    join.setAttribute('name', missions.length ? missions[missionIndex].key : 'none');
}

function render() {
    if (mode === 'custom') return renderCustom();
    const battle = battles[battleIndex];
    const state = battleStates()[battleIndex];
    const galaxy = mode === 'galaxy';

    $('campaign-menu').dataset.mode = mode;
    $('campaignBattleLabel').textContent = galaxy ? 'GALAXY MAP' : battle.name;
    $('galaxyPanel').style.display = galaxy ? '' : 'none';
    $('battlePanel').style.display = galaxy ? 'none' : '';
    $('campaignBackBtn').style.display = galaxy ? 'none' : '';
    $('campaignMainMenuBtn').style.display = galaxy ? '' : 'none';
    $('campaignBrowseRow').style.display = galaxy ? '' : 'none';
    $('campaignEnterBtn').style.display = galaxy ? '' : 'none';
    $('campaignJoinBtn').style.display = galaxy ? 'none' : '';
    $('campaignCustomBtn').style.display = galaxy && customMissions.list().length ? '' : 'none';

    if (galaxy) {
        $('galaxyBattleNumber').textContent = battle.prologue ? 'PROLOGUE · FLIGHT TRAINING' : `BATTLE ${battle.number} OF ${BATTLE_COUNT}`;
        $('galaxyBattleTitle').textContent = battle.title;
        $('galaxyBattlePlace').textContent = battle.place || '';
        $('galaxyBattleSummary').textContent = battle.summary;
        $('galaxyBattleMissions').textContent = `${battle.missions.length} MISSIONS`;
        const status = $('galaxyBattleState');
        status.textContent = STATE_TEXT[state];
        status.className = `campaign-state state-${state}`;
        $('campaignPageIndicator').textContent = `${battleIndex + 1} / ${battles.length}`;
        $('campaignPrevBtn').disabled = battleIndex === 0;
        $('campaignNextBtn').disabled = battleIndex === battles.length - 1;
        $('campaignEnterBtn').disabled = !OPEN.includes(state);
        return;
    }

    $('battlePanelTitle').textContent = battle.title;
    $('battlePanelSummary').textContent = [battle.place, battle.summary].filter(Boolean).join(' · ');
    const states = missionStates(battleIndex);
    const list = $('campaignMissionList');
    list.innerHTML = '';
    battle.missions.forEach((mission, index) => {
        const row = document.createElement('div');
        row.className = `campaign-mission-row state-${states[index]}${index === missionIndex ? ' selected' : ''}`;
        row.dataset.index = index;
        row.innerHTML = `
            <span class="campaign-mission-number">${index + 1}</span>
            <span class="campaign-mission-name">${escapeHtml(mission.title)}</span>
            <span class="campaign-mission-craft">${mission.craft}</span>
            <span class="campaign-state state-${states[index]}">${STATE_TEXT[states[index]]}</span>`;
        row.addEventListener('click', () => selectMission(index));
        row.addEventListener('dblclick', () => { if (OPEN.includes(states[index])) $('campaignJoinBtn').click(); });
        list.appendChild(row);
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
    $('campaignCustomBtn').addEventListener('click', enterCustom);
}

function show() {
    wire();
    ensureMap();
    if (map) {
        map.setStates(battleStates());
        map.start();
    }
    $('campaign-menu').style.visibility = 'visible';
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
    enterCustom();
    if (index >= 0) { missionIndex = index; render(); }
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
        if (keyCode === KEY.UP) { missionIndex = Math.max(0, missionIndex - 1); render(); }
        if (keyCode === KEY.DOWN) { missionIndex += 1; render(); }
        if (keyCode === KEY.BACKSPACE) backToGalaxy();
        if (keyCode === KEY.ENTER && !$('campaignJoinBtn').disabled) $('campaignJoinBtn').click();
    } else {
        if (keyCode === KEY.UP) selectMission(missionIndex - 1);
        if (keyCode === KEY.DOWN) selectMission(missionIndex + 1);
        if (keyCode === KEY.BACKSPACE) backToGalaxy();
        if (keyCode === KEY.ENTER && !$('campaignJoinBtn').disabled) $('campaignJoinBtn').click();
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
