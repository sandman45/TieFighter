import { battleFinished } from "../campaignMenu/campaignProgress.js";
import { OWN } from "./ownScenes.js";

// The opening, before anything else, and the cutscene that follows each battle, as in the original (its battle
// descriptions say which): battle id → folder of webGL/cutscenes. Those folders
// are made on your own computer from your own copy of the original
// (tools/cutscene-from-original.py) and never committed; without one the game
// goes on as if the battle had no cutscene. The prologue's two are our own
// (ownScenes.js), and always here.
export const OPENING = { key: 'opening', name: 'THE OPENING', when: 'SHOWN THE FIRST TIME THE GAME IS OPENED' };
export const CUTSCENES = {
    P: { key: 'graduation', name: 'GRADUATION', when: 'SHOWN AFTER THE PROLOGUE' },
    B1: { key: 'harkov', name: "HARKOV'S OFFER", when: 'SHOWN AFTER BATTLE 1' },
};

// and the one that comes before a battle's first mission, each pilot's first time
export const INTROS = {
    P: { key: 'arrival', name: 'ARRIVAL AT SKYSTRIKE', when: "SHOWN BEFORE A PILOT'S FIRST TRAINING MISSION" },
};

// one as only some pilots see it, for the DEVELOPER panel to play for any
const VERSIONS = {
    P: { key: 'distinguished', name: 'GRADUATION WITH DISTINCTION', when: 'SHOWN TO A DISTINGUISHED GRADUATE' },
};

// hangars made for scenes, not yet in one
const SETS = [
    { key: 'landing-bay', name: 'LANDING BAY', when: "A SET FOR CUTSCENES: A STAR DESTROYER'S MAIN HANGAR" },
    { key: 'tie-bay', name: 'TIE BAY', when: 'A SET FOR CUTSCENES: WHERE TIES HANG' },
];

// every cutscene there is, in story order, then the sets, as the DEVELOPER panel lists them
export const cutsceneList = () => [
    { ...OPENING, label: OPENING.name },
    ...[...Object.entries(INTROS), ...Object.entries(CUTSCENES), ...Object.entries(VERSIONS)]
        .map(([id, cutscene]) => ({ ...cutscene, battle: Number(id.slice(1)) }))      // (the prologue is 0)
        .sort((a, b) => a.battle - b.battle)
        .map(cutscene => ({ ...cutscene, label: `${cutscene.battle ? `B${cutscene.battle}` : 'PROLOGUE'} · ${cutscene.name}` })),
    ...SETS.map(set => ({ ...set, label: `SET · ${set.name}` })),
];

// the cutscene a mission just earned: its battle's, the first time every
// mission of the battle is done
export function cutsceneEarned(battle, before = [], after = []) {
    if (!battle || !CUTSCENES[battle.id]) return null;
    return !battleFinished(battle, before) && battleFinished(battle, after) ? CUTSCENES[battle.id].key : null;
}

// a graduate who has now met the last of the academy's bonus goals as well (two
// service records, before the mission and after): the graduation again, with honours
export const honoursEarned = (before, after) => (before.wings && !before.distinguished && after.distinguished ? CUTSCENES.P.key : null);

// the one to show before a mission of this battle: its intro, to a pilot who
// has neither seen it nor flown any of the battle
export function introDue(battle, { completedMissions = [], cutscenesSeen = [] } = {}) {
    const intro = battle && INTROS[battle.id];
    if (!intro || cutscenesSeen.includes(intro.key)) return null;
    return battle.missions.some(({ key }) => completedMissions.includes(key)) ? null : intro.key;
}

// the intro a battle's mission list offers to play again: once this pilot has
// seen it, or flown any of the battle
export function battleIntro(battle, pilot) {
    return battle && INTROS[battle.id] && !introDue(battle, pilot) ? INTROS[battle.id] : null;
}

// and the one a finished battle's offers, if it has one
export function battleCutscene(battle, completed = []) {
    return battle && CUTSCENES[battle.id] && battleFinished(battle, completed) ? CUTSCENES[battle.id] : null;
}

// is a cutscene on this computer? (the live site has only our own)
export async function cutsceneHere(key) {
    if (OWN[key]) return true;
    const found = await fetch(`./cutscenes/${key}/scene.json`, { method: 'HEAD' }).catch(() => null);
    return !!found && found.ok;
}

const SEEN = 'openingSeen';
// has this browser yet to see the opening, and is it here to be seen?
export async function openingDue() {
    return !localStorage.getItem(SEEN) && cutsceneHere(OPENING.key);
}
export const openingSeen = () => localStorage.setItem(SEEN, '1');
