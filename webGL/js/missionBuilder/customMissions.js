// The missions made in the mission builder, wherever they are kept:
//   - this browser (localStorage `customMissions`, key → mission), always;
//   - the repo, `webGL/missions/<key>.json` listed in `missions/index.json`:
//     committed, so they ship with the game. Written only through the local
//     server's /dev/missions routes (server/src/missionFiles.js), which are
//     off unless its .env has MISSION_FILES=1.
// A browser copy wins over the repo's of the same key (it is the newer edit).
// registerAll() puts every one of them into campaign.js's object, so the game
// finds them by key as it finds the hand-made ones.

import campaign from '../campaignMenu/campaign.js';
import { withShipStats, applyShipStats } from '../data/shipStats.js';
import { isCustomKey, clone } from './missionDraft.js';

const STORE = 'customMissions';
const REPO_INDEX = './missions/index.json';
let repo = {};

function browserMissions() {
    try {
        return JSON.parse(localStorage.getItem(STORE)) || {};
    } catch (error) {
        return {};
    }
}
const keep = missions => localStorage.setItem(STORE, JSON.stringify(missions));

// every custom mission: { key, title, mission, browser, repo }
export function list() {
    const browser = browserMissions();
    const keys = [...new Set([...Object.keys(repo), ...Object.keys(browser)])];
    return keys.map(key => {
        const mission = browser[key] || repo[key];
        return { key, title: mission.title || key, mission, browser: !!browser[key], repo: !!repo[key] };
    }).sort((a, b) => a.title.localeCompare(b.title));
}

export const get = key => browserMissions()[key] || repo[key] || null;

export function saveInBrowser(mission) {
    const missions = browserMissions();
    missions[mission.key] = mission;
    keep(missions);
    register(mission);
}

export function removeFromBrowser(key) {
    const missions = browserMissions();
    delete missions[key];
    keep(missions);
    if (repo[key]) register(repo[key]);
    else if (isCustomKey(key)) delete campaign[key];
}

// a copy, filled in from the craft table as campaign.js fills its own (the
// saved mission keeps only what the builder set)
function register(mission) {
    if (!mission || !mission.key) return;
    const playable = clone(mission);
    withShipStats(playable.player);
    applyShipStats(playable.imperials);
    applyShipStats(playable.rebels);
    campaign[mission.key] = playable;
}

export function registerAll() {
    list().forEach(({ mission }) => register(mission));
}

// the repo's missions, from the static files (so the live site has them too)
export async function loadRepo(fetchFile = fetch) {
    try {
        const index = await (await fetchFile(REPO_INDEX)).json();
        const loaded = await Promise.all((index.missions || []).map(async key => {
            const response = await fetchFile(`./missions/${key}.json`);
            return response.ok ? response.json() : null;
        }));
        repo = {};
        loaded.filter(Boolean).forEach(mission => { repo[mission.key] = mission; });
    } catch (error) {
        console.warn('repo missions unavailable', error);
    }
    registerAll();
    return list();
}

// write it into the repo through the local server: true if it was, false if
// the server doesn't allow it (the live site, or MISSION_FILES unset)
export async function saveInRepo(mission, fetchFile = fetch) {
    try {
        const response = await fetchFile(`/dev/missions/${encodeURIComponent(mission.key)}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(mission, null, 2),
        });
        if (!response.ok) return false;
        repo[mission.key] = mission;
        return true;
    } catch (error) {
        return false;
    }
}

export async function removeFromRepo(key, fetchFile = fetch) {
    try {
        const response = await fetchFile(`/dev/missions/${encodeURIComponent(key)}`, { method: 'DELETE' });
        if (!response.ok) return false;
        delete repo[key];
        if (!browserMissions()[key]) delete campaign[key];
        return true;
    } catch (error) {
        return false;
    }
}

// (tests: start again with no repo missions)
export function resetRepo() {
    repo = {};
}

export default { list, get, saveInBrowser, removeFromBrowser, registerAll, loadRepo, saveInRepo, removeFromRepo };
