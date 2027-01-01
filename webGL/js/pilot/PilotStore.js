import LocalStorage from "../localStorage/localStorage.js";
import { RANKS as RANK_NAMES, serviceRecord } from "./awards.js";

const PILOTS_KEY = "PILOTS";
const ACTIVE_PILOT_ID_KEY = "ACTIVE_PILOT_ID";

// the original's six ranks; a pilot is promoted for finishing battles, not
// for score (awards.js)
const RANKS = RANK_NAMES;

const SCORE_VALUES = {
    KILL: 100,
    MISSION_COMPLETE_BONUS: 500,
};


function makeId() {
    return `pilot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeDefaultPilot() {
    return {
        id: makeId(),
        name: "ALPHA ONE",
        score: 0,
        missionsFlown: 0,
        portraitId: "tie-pilot-standard",
        createdAt: Date.now(),
    };
}

function readPilots() {
    return LocalStorage.getItem(PILOTS_KEY);
}

function writePilots(pilots) {
    LocalStorage.setItem(PILOTS_KEY, pilots);
}

function getPilots() {
    let pilots = readPilots();
    if (!pilots || pilots.length === 0) {
        const defaultPilot = makeDefaultPilot();
        pilots = [defaultPilot];
        writePilots(pilots);
        LocalStorage.setItem(ACTIVE_PILOT_ID_KEY, defaultPilot.id);
    }
    return pilots;
}

function withRank(pilot) {
    return { ...pilot, rank: serviceRecord(pilot).rankName };
}

function activeRecordOf(pilots) {
    const activeId = LocalStorage.getItem(ACTIVE_PILOT_ID_KEY);
    return pilots.find(p => p.id === activeId) || pilots[0];
}

function getActivePilot() {
    const pilots = getPilots();
    const activeId = LocalStorage.getItem(ACTIVE_PILOT_ID_KEY);
    const found = pilots.find(p => p.id === activeId);
    return withRank(found || pilots[0]);
}

function setActivePilotId(id) {
    LocalStorage.setItem(ACTIVE_PILOT_ID_KEY, id);
}

function createPilot() {
    const pilots = getPilots();
    const pilot = {
        id: makeId(),
        name: "",
        score: 0,
        missionsFlown: 0,
        portraitId: "tie-pilot-standard",
        createdAt: Date.now(),
    };
    pilots.push(pilot);
    writePilots(pilots);
    setActivePilotId(pilot.id);
    return withRank(pilot);
}

function renamePilot(id, name) {
    const pilots = getPilots();
    const pilot = pilots.find(p => p.id === id);
    if (!pilot) return;
    pilot.name = String(name).slice(0, 20);
    writePilots(pilots);
}

function setPilotPortrait(id, portraitId) {
    const pilots = getPilots();
    const pilot = pilots.find(p => p.id === id);
    if (!pilot) return;
    pilot.portraitId = portraitId;
    writePilots(pilots);
}

function awardKillScore() {
    const pilots = getPilots();
    const pilot = activeRecordOf(pilots);
    pilot.score += SCORE_VALUES.KILL;
    pilot.career = { ...(pilot.career || {}) };
    pilot.career.kills = (pilot.career.kills || 0) + 1;
    writePilots(pilots);
    return SCORE_VALUES.KILL;
}

function awardMissionCompleteBonus() {
    const pilots = getPilots();
    const activeId = LocalStorage.getItem(ACTIVE_PILOT_ID_KEY);
    const pilot = pilots.find(p => p.id === activeId) || pilots[0];
    pilot.score += SCORE_VALUES.MISSION_COMPLETE_BONUS;
    writePilots(pilots);
    return SCORE_VALUES.MISSION_COMPLETE_BONUS;
}

function deletePilot(id) {
    const pilots = getPilots().filter(p => p.id !== id);
    writePilots(pilots);

    if (LocalStorage.getItem(ACTIVE_PILOT_ID_KEY) !== id) return;

    if (pilots.length > 0) {
        setActivePilotId(pilots[pilots.length - 1].id);
    } else {
        // leave PILOTS as an empty array — the next getPilots() call
        // auto-reseeds a fresh default pilot and makes it active
        LocalStorage.removeItem(ACTIVE_PILOT_ID_KEY);
    }
}

// the campaign missions this pilot has completed (campaign.js keys, each once);
// pilots saved before this was kept have none
function getCompletedMissions() {
    return [...(getActivePilot().completedMissions || [])];
}

function completeMission(key) {
    if (!key) return;
    const pilots = getPilots();
    const activeId = LocalStorage.getItem(ACTIVE_PILOT_ID_KEY);
    const pilot = pilots.find(p => p.id === activeId) || pilots[0];
    const completed = pilot.completedMissions || [];
    if (completed.includes(key)) return;
    pilot.completedMissions = [...completed, key];
    writePilots(pilots);
}

// the cutscenes shown to this pilot that come only once (cutscenes.js#INTROS)
function sawCutscene(key) {
    const pilots = getPilots();
    const pilot = activeRecordOf(pilots);
    const seen = pilot.cutscenesSeen || [];
    if (seen.includes(key)) return;
    pilot.cutscenesSeen = [...seen, key];
    writePilots(pilots);
}

// a mission's secondary and bonus goals: kept as the best of every flight
function recordMissionGoals(key, { secondary = false, bonus = false } = {}) {
    if (!key) return;
    const pilots = getPilots();
    const pilot = activeRecordOf(pilots);
    const goals = { ...(pilot.missionGoals || {}) };
    const was = goals[key] || {};
    goals[key] = { secondary: !!(was.secondary || secondary), bonus: !!(was.bonus || bonus) };
    pilot.missionGoals = goals;
    writePilots(pilots);
}

// add a flight's numbers to the career totals the original kept (laser
// shots and hits, warheads fired and hit, craft lost)
const CAREER_FIELDS = ['laserShots', 'laserHits', 'warheadsFired', 'warheadsHit', 'craftLost'];
function recordFlightStats(stats = {}) {
    const pilots = getPilots();
    const pilot = activeRecordOf(pilots);
    const career = { ...(pilot.career || {}) };
    CAREER_FIELDS.forEach(field => {
        if (stats[field]) career[field] = (career[field] || 0) + stats[field];
    });
    pilot.career = career;
    writePilots(pilots);
}

// the active pilot's full service record (awards.js)
function getServiceRecord() {
    return serviceRecord(activeRecordOf(getPilots()));
}

function incrementMissionsFlown() {
    const pilots = getPilots();
    const activeId = LocalStorage.getItem(ACTIVE_PILOT_ID_KEY);
    const pilot = pilots.find(p => p.id === activeId) || pilots[0];
    pilot.missionsFlown += 1;
    writePilots(pilots);
}

export default {
    RANKS,
    SCORE_VALUES,
    getPilots,
    getActivePilot,
    setActivePilotId,
    createPilot,
    deletePilot,
    renamePilot,
    setPilotPortrait,
    awardKillScore,
    awardMissionCompleteBonus,
    incrementMissionsFlown,
    getCompletedMissions,
    completeMission,
    sawCutscene,
    recordMissionGoals,
    recordFlightStats,
    getServiceRecord,
};
