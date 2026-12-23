import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import PilotStore from "../../pilot/PilotStore.js";
import { showToast, logMessage } from "../../HUD/hud.js";

function toDisplayName(designation) {
    return designation
        .toLowerCase()
        .split('_')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

// EventBus has no unsubscribe, and this factory re-subscribes on every mission
// (re)play — without a run guard, replaying a mission in the same session would
// stack duplicate closures and double-count kill score / duplicate MISSION_FAILED
// or MISSION_OBJECTIVES_MET posts.
let latestRunId = 0;
let missionScore = 0;

export function getMissionScore() {
    return missionScore;
}

export const OWN_SIDE_MESSAGE = 'YOU HAVE DESTROYED A CRAFT ON YOUR OWN SIDE';

// scoreless: a custom mission's (the mission builder's) kills count for the
// debrief's score, not the pilot's
export default ({ config, playerDesignation, playerUserId = playerDesignation, playerFaction = 'IMPERIAL', scoreless = false }) => {
    const runId = ++latestRunId;
    missionScore = 0;
    const remainingEnemies = new Set(config.destroyDesignations);
    const protectedDesignations = new Set(config.protectDesignations);
    const remainingInspections = new Set(config.inspectDesignations);
    // ships (e.g. TYDERIAN) whose scripted docking run must actually finish —
    // identifying the transport only clears them to launch, it doesn't mean
    // they've made it back to dock at the ISD yet
    const remainingEscorts = new Set(config.escortDesignations);
    // ships that must have arrived (Red Alert: hold out until the ISD Hammer
    // comes; MissionArrivals posts SHIP_ARRIVED)
    const remainingArrivals = new Set(config.arriveDesignations);
    // ships that fail the mission by getting away (SHIP_DEPARTED)
    const noEscape = new Set(config.noEscape);
    // ships that must be captured (Outpost D-34 Has Fallen: the outpost, taken
    // back by Sigma's troopers; SHIP_CAPTURED)
    const remainingCaptures = new Set(config.captureDesignations);
    // the original's "all but n" amount (Battle 2's Dimok: drive them off,
    // all but one destroyed or fled): destroyDesignations is met with this
    // many of them left
    const allBut = config.destroyAllBut || 0;
    // groups of which at least so many must come through (keep: [{
    // designations, atLeast = 1, name }]: "at least one Asbo survives")
    const keep = (config.keep || []).map(group => ({ atLeast: 1, ...group, alive: new Set(group.designations) }));
    // a time to hold out for, in seconds of the mission clock (the mission
    // builder's survive objective; update() runs the clock)
    const surviveSeconds = config.surviveSeconds || 0;
    let survived = !surviveSeconds;
    let startedAt = null;
    let missionEnded = false;
    let objectivesMet = false;   // (posted once: "all but n" goes on counting after)
    // what failed the mission, if anything did: the player still has to fly
    // home and dock, and the ship they dock at can still be lost meanwhile
    let failedBy = null;

    function checkComplete() {
        // a training mission's script says when it is done (TrainingScript)
        if(config.scripted) return;
        if(remainingEnemies.size <= allBut && remainingInspections.size === 0 && remainingEscorts.size === 0
            && remainingArrivals.size === 0 && remainingCaptures.size === 0 && survived && !objectivesMet) {
            objectivesMet = true;
            EventBus.post(events.MISSION_OBJECTIVES_MET);
        }
    }

    EventBus.subscribe(events.SHIP_CAPTURED, ({ designation, faction } = {}) => {
        if(runId !== latestRunId || missionEnded || !remainingCaptures.has(designation)) return;
        // (taken by our side, not back by theirs)
        if(faction && faction !== playerFaction) return;
        remainingCaptures.delete(designation);
        showToast(`${toDisplayName(designation).toUpperCase()} HAS BEEN CAPTURED`);
        checkComplete();
    });

    EventBus.subscribe(events.MISSION_COMPLETE, () => {
        if(runId !== latestRunId) return;
        missionEnded = true;
    });

    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ designation }) => {
        if(runId !== latestRunId || missionEnded || !designation) return;
        if(remainingInspections.has(designation)) {
            remainingInspections.delete(designation);
            checkComplete();
        }
    });

    EventBus.subscribe(events.SHIP_ARRIVED, ({ designation } = {}) => {
        if(runId !== latestRunId || missionEnded || !remainingArrivals.has(designation)) return;
        remainingArrivals.delete(designation);
        checkComplete();
    });

    EventBus.subscribe(events.SHUTTLE_DOCKED, ({ designation }) => {
        if(runId !== latestRunId || missionEnded || !designation) return;
        if(remainingEscorts.has(designation)) {
            remainingEscorts.delete(designation);
            showToast(`${toDisplayName(designation)} HAS RETURNED WITH THE PRISONERS — OBJECTIVE COMPLETE`);
            checkComplete();
        }
    });

    // an enemy that retreats (jumps to hyperspace) is out of the fight: it no
    // longer has to be destroyed, but it earns no kill score either
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation }) => {
        if(runId !== latestRunId || missionEnded || !designation) return;
        // unless the mission is to stop it (Counter-Attack's cargo ferries,
        // which "must not escape with their contraband")
        if(noEscape.has(designation)) {
            missionEnded = true;
            failedBy = designation;
            EventBus.post(events.MISSION_FAILED, { reason: `${toDisplayName(designation)} escaped.`, designation });
            return;
        }
        if(remainingEnemies.has(designation)) {
            remainingEnemies.delete(designation);
            logMessage(`ENEMY RETREATED — ${toDisplayName(designation).toUpperCase()} JUMPED TO HYPERSPACE`);
            checkComplete();
        }
    });

    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation, faction, killedBy }) => {
        if(runId !== latestRunId || !designation) return;

        // as the original tells the player (STRINGS.DAT 478)
        if(killedBy === playerUserId && faction === playerFaction && designation !== playerDesignation) {
            logMessage(OWN_SIDE_MESSAGE);
            showToast(OWN_SIDE_MESSAGE);
        }

        // losing the dock ship after another failure still has to end the
        // mission (MissionFailureManager): there is nothing left to dock at
        if(missionEnded) {
            // (not while another ship is coming to take the TIEs off: fallbackDock)
            if(designation === config.dockDesignation && !config.fallbackDock
                && failedBy && failedBy !== playerDesignation && failedBy !== designation) {
                failedBy = designation;
                EventBus.post(events.MISSION_FAILED, { reason: `${toDisplayName(designation)} was destroyed.`, designation });
            }
            return;
        }

        if(designation === playerDesignation || protectedDesignations.has(designation)) {
            missionEnded = true;
            failedBy = designation;
            const reason = designation === playerDesignation
                ? "Your TIE Fighter was destroyed."
                : `${toDisplayName(designation)} was destroyed.`;
            EventBus.post(events.MISSION_FAILED, { reason, designation });
            return;
        }

        const lost = keep.find(group => group.alive.delete(designation) && group.alive.size < group.atLeast);
        if(lost) {
            missionEnded = true;
            failedBy = designation;
            EventBus.post(events.MISSION_FAILED, { reason: `${lost.name || toDisplayName(designation)} ${lost.atLeast > 1 ? 'were' : 'was'} destroyed.`, designation });
            return;
        }

        if(remainingEnemies.has(designation)) {
            remainingEnemies.delete(designation);
            // a wingman's kill is its own: it still counts for the objective
            if(!killedBy || killedBy === playerUserId) {
                missionScore += PilotStore.SCORE_VALUES.KILL;
                if(!scoreless) PilotStore.awardKillScore();
            }
            checkComplete();
        }
    });

    // a scene subject, for the clock
    return {
        name: 'MISSION_OBJECTIVES',
        update(time) {
            if(runId !== latestRunId || missionEnded || survived) return;
            if(startedAt === null) startedAt = time;
            if(time - startedAt >= surviveSeconds) {
                survived = true;
                showToast('YOU HAVE HELD OUT: OBJECTIVE COMPLETE');
                checkComplete();
            }
        },
    };
};
