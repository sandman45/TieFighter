import { battleFinished } from "../campaignMenu/campaignProgress.js";

// The opening, before anything else, and the cutscene that follows each battle, as in the original (its battle
// descriptions say which): battle id → folder of webGL/cutscenes. Those folders
// are made on your own computer from your own copy of the original
// (tools/cutscene-from-original.py) and never committed; without one the game
// goes on as if the battle had no cutscene.
export const OPENING = { key: 'opening', name: 'THE OPENING', when: 'SHOWN THE FIRST TIME THE GAME IS OPENED' };
export const CUTSCENES = {
    B1: { key: 'harkov', name: "HARKOV'S OFFER", when: 'SHOWN AFTER BATTLE 1' },
};

// every cutscene there is, in story order, as the DEVELOPER panel lists them
export const cutsceneList = () => [
    { ...OPENING, label: OPENING.name },
    ...Object.entries(CUTSCENES)
        .map(([id, cutscene]) => ({ ...cutscene, battle: Number(id.slice(1)) }))
        .sort((a, b) => a.battle - b.battle)
        .map(cutscene => ({ ...cutscene, label: `B${cutscene.battle} · ${cutscene.name}` })),
];

// the cutscene a mission just earned: its battle's, the first time every
// mission of the battle is done
export function cutsceneEarned(battle, before = [], after = []) {
    if (!battle || !CUTSCENES[battle.id]) return null;
    return !battleFinished(battle, before) && battleFinished(battle, after) ? CUTSCENES[battle.id].key : null;
}

// the one a finished battle's mission list offers to play again, if it has one
export function battleCutscene(battle, completed = []) {
    return battle && CUTSCENES[battle.id] && battleFinished(battle, completed) ? CUTSCENES[battle.id] : null;
}

// is a cutscene on this computer? (the live site has none)
export async function cutsceneHere(key) {
    const found = await fetch(`./cutscenes/${key}/scene.json`, { method: 'HEAD' }).catch(() => null);
    return !!found && found.ok;
}

const SEEN = 'openingSeen';
// has this browser yet to see the opening, and is it here to be seen?
export async function openingDue() {
    return !localStorage.getItem(SEEN) && cutsceneHere(OPENING.key);
}
export const openingSeen = () => localStorage.setItem(SEEN, '1');
