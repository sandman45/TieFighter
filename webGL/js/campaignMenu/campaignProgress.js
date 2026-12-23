// Which battles and missions a pilot can fly, from the missions they have
// completed (campaign.js keys, PilotStore#getCompletedMissions).
//
// Missions are flown in order: a mission opens once the one before it is
// done. A battle opens once every playable mission of the one before it is
// done (the first is always open), or once the pilot has done any of its own
// missions (a pilot who flew it before the battle ahead of it was added keeps
// it). Missions not made yet (no key) are coming soon, and so is a battle
// with none made. A battle with `open: true` has every mission available
// from the start, the battle itself included. A mission with `comingSoon`
// is built (it has its key) but not checked yet: COMING SOON all the same.
// A battle with `devOnly` is COMING SOON for every pilot, it and its missions,
// whatever they have flown, until the DEVELOPER panel opens everything
// (Battle 2, for now).
//
// Settings' hidden DEVELOPER panel can open everything for testing
// (setAllMissionsOpen, from SettingsStore's allMissionsOpen; main.js sets it
// before the campaign screen opens): every battle, and every built mission,
// the coming-soon ones included, in any order.

let allOpen = false;
export function setAllMissionsOpen(open) { allOpen = !!open; }
export const allMissionsOpen = () => allOpen;
const isOpen = battle => allOpen || !!battle.open;

export const STATE = {
    COMPLETED: 'completed',
    AVAILABLE: 'available',
    LOCKED: 'locked',
    COMING_SOON: 'comingSoon',
};

export const playable = mission => !!mission.key && (!mission.comingSoon || allOpen);
const done = (mission, completed) => playable(mission) && completed.includes(mission.key);

export function battleComplete(battle, completed = []) {
    const made = battle.missions.filter(playable);
    return made.length > 0 && made.every(mission => done(mission, completed));
}

// Every mission of the battle flown, the ones not made yet included: medals
// and promotions wait for the whole battle, as the original's did, while the
// next battle opens on the missions made so far (battleComplete).
export function battleFinished(battle, completed = []) {
    return battle.missions.length > 0 && battle.missions.every(mission => done(mission, completed));
}

export function battleState(battles, index, completed = []) {
    const battle = battles[index];
    if (!battle.missions.some(playable) || (battle.devOnly && !allOpen)) return STATE.COMING_SOON;
    if (isOpen(battle)) return battleComplete(battle, completed) ? STATE.COMPLETED : STATE.AVAILABLE;
    const begun = battle.missions.some(mission => done(mission, completed));
    if (index > 0 && !begun && !battleComplete(battles[index - 1], completed)) return STATE.LOCKED;
    return battleComplete(battle, completed) ? STATE.COMPLETED : STATE.AVAILABLE;
}

export function missionState(battles, battleIndex, missionIndex, completed = []) {
    const battle = battles[battleIndex];
    const mission = battle.missions[missionIndex];
    if (!playable(mission) || (battle.devOnly && !allOpen)) return STATE.COMING_SOON;
    if (done(mission, completed)) return STATE.COMPLETED;
    if (isOpen(battle)) return STATE.AVAILABLE;
    const battleOpen = [STATE.AVAILABLE, STATE.COMPLETED].includes(battleState(battles, battleIndex, completed));
    // (the last one before it that is made: one still COMING SOON holds nothing back)
    const previous = battle.missions.slice(0, missionIndex).filter(playable).pop();
    const previousDone = !previous || done(previous, completed);
    return battleOpen && previousDone ? STATE.AVAILABLE : STATE.LOCKED;
}

// the battle to show first: the furthest one the pilot has reached
export function currentBattleIndex(battles, completed = []) {
    let current = 0;
    battles.forEach((battle, index) => {
        // the latest battle reached: open, or done when nothing past it is open yet
        // (an open battle counts once reached, or once one of its missions is flown)
        const reached = !isOpen(battle) || index === 0 || battleComplete(battles[index - 1], completed)
            || battle.missions.some(mission => done(mission, completed));
        if (reached && [STATE.AVAILABLE, STATE.COMPLETED].includes(battleState(battles, index, completed))) current = index;
    });
    return current;
}
