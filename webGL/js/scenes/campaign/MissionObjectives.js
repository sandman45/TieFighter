import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import PilotStore from "../../pilot/PilotStore.js";
import { showToast, logMessage } from "../../HUD/hud.js";

export function toDisplayName(designation) {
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
let latestStatus = null;

// the latest mission's primary objectives as they stand, for the pause menu:
// { lines: [{ text, done, failed }], met, ending, scripted }
export function objectiveStatus() {
    return latestStatus ? latestStatus() : null;
}

// a flight group's name from a designation: RED_2 -> Red
const groupOf = designation => toDisplayName(String(designation).replace(/_\d+$/, ''));

// a list of designations by flight group, with how many of each are dealt
// with: "Red 2/3, Gold 0/2"
function byGroup(list, done) {
    const groups = new Map();
    list.forEach(designation => {
        const name = groupOf(designation);
        const group = groups.get(name) || { all: 0, done: 0 };
        group.all++;
        if (done(designation)) group.done++;
        groups.set(name, group);
    });
    // (one group: its name alone, the count follows)
    if(groups.size === 1) return [...groups.keys()][0];
    return [...groups.entries()].map(([name, { all, done: count }]) => (all > 1 ? `${name} ${count}/${all}` : name + (count ? ' ✓' : ''))).join(', ');
}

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
    // boardings that must be carried through (boarding: [{ by, target }]:
    // Capture Enemies' leaders taken from their shuttles, the Glas's refugees
    // handed over): failed if either is lost, or the target gets away, first
    const boardings = (config.boarding || []).map(pair => ({ ...pair, done: false }));
    // craft that must finish their run, aboard a mothership or away by
    // hyperspace (complete: [{ designations, atLeast = all, name }]: the
    // original's "completed" goals): failed once too few are left to do it
    const completes = (config.complete || []).map(group => ({ atLeast: group.designations.length, ...group, safe: new Set(), lost: new Set() }));
    const completed = group => group.safe.size >= group.atLeast;
    let missionEnded = false;
    let objectivesMet = false;   // (posted once: "all but n" goes on counting after)
    // what failed the mission, if anything did: the player still has to fly
    // home and dock, and the ship they dock at can still be lost meanwhile
    let failedBy = null;
    let clock = 0;
    const lostShips = new Set();   // protected ships destroyed

    // what the pause menu lists
    function status() {
        const o = config;
        const lines = [];
        const destroy = o.destroyDesignations || [];
        if(destroy.length) {
            const gone = destroy.length - remainingEnemies.size;
            const needed = destroy.length - allBut;
            lines.push({ text: `${allBut ? `Drive off: all but ${allBut} of` : 'Destroy'} ${byGroup(destroy, d => !remainingEnemies.has(d))} (${Math.min(gone, needed)} of ${needed})`,
                done: remainingEnemies.size <= allBut });
        }
        const list = (verb, all, remaining) => all && all.length
            && lines.push({ text: `${verb} ${byGroup(all, d => !remaining.has(d))}${all.length > 1 ? ` (${all.length - remaining.size} of ${all.length})` : ''}`, done: remaining.size === 0 });
        list('Inspect', o.inspectDesignations, remainingInspections);
        list('See captured:', o.captureDesignations, remainingCaptures);
        list('Escort home:', o.escortDesignations, remainingEscorts);
        list('Hold until they arrive:', o.arriveDesignations, remainingArrivals);
        boardings.forEach(({ by, target, done }) => lines.push({ text: `${toDisplayName(by)} to board ${toDisplayName(target)}`, done, failed: failedBy === by || failedBy === target }));
        completes.forEach(group => lines.push({ text: `See ${group.designations.length > 1 ? `at least ${group.atLeast} of ` : ''}${group.name || byGroup(group.designations, () => false)} safely away (${group.safe.size} of ${group.atLeast})`,
            done: completed(group), failed: group.designations.length - group.lost.size < group.atLeast }));
        keep.forEach(group => lines.push({ text: `Keep at least ${group.atLeast} of ${group.name || byGroup(group.designations, () => false)} (${group.alive.size} left)`,
            done: false, failed: group.alive.size < group.atLeast }));
        (o.noEscape || []).length && lines.push({ text: `Let none escape: ${byGroup(o.noEscape, () => false)}`, done: false, failed: noEscape.has(failedBy) });
        if(surviveSeconds) {
            const left = Math.max(0, Math.ceil(surviveSeconds - (startedAt === null ? 0 : clock - startedAt)));
            lines.push({ text: survived ? `Hold out for ${Math.round(surviveSeconds)} s` : `Hold out: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} to go`, done: survived });
        }
        (o.protectDesignations || []).forEach(designation => lines.push({ text: `Protect ${toDisplayName(designation)}`, done: false, failed: lostShips.has(designation) }));
        return { lines, met: objectivesMet, scripted: !!o.scripted, failed: !!failedBy };
    }
    latestStatus = () => (runId === latestRunId ? status() : null);

    function checkComplete() {
        // a training mission's script says when it is done (TrainingScript)
        if(config.scripted) return;
        if(remainingEnemies.size <= allBut && remainingInspections.size === 0 && remainingEscorts.size === 0
            && remainingArrivals.size === 0 && remainingCaptures.size === 0 && boardings.every(pair => pair.done) && completes.every(completed) && survived && !objectivesMet) {
            objectivesMet = true;
            EventBus.post(events.MISSION_OBJECTIVES_MET);
        }
    }

    function fail(designation, reason) {
        missionEnded = true;
        failedBy = designation;
        EventBus.post(events.MISSION_FAILED, { reason, designation });
    }

    // the boarding a lost craft was to have taken part in, if it is still to be done
    const boardingOf = designation => boardings.find(pair => !pair.done && (pair.by === designation || pair.target === designation));

    EventBus.subscribe(events.SHIP_BOARDED, ({ designation, target } = {}) => {
        if(runId !== latestRunId || missionEnded) return;
        const pair = boardings.find(entry => !entry.done && entry.by === designation && entry.target === target);
        if(!pair) return;
        pair.done = true;
        showToast(`${toDisplayName(designation).toUpperCase()} HAS BOARDED ${toDisplayName(target).toUpperCase()}`);
        checkComplete();
    });

    EventBus.subscribe(events.SHIP_CAPTURED, ({ designation, faction } = {}) => {
        if(runId === latestRunId && !missionEnded && faction !== playerFaction && boardingOf(designation)) {
            fail(designation, `${toDisplayName(designation)} was captured.`);
            return;
        }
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
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation, docked }) => {
        if(runId !== latestRunId || missionEnded || !designation) return;
        // unless the mission is to stop it (Counter-Attack's cargo ferries,
        // which "must not escape with their contraband")
        if(noEscape.has(designation)) {
            missionEnded = true;
            failedBy = designation;
            EventBus.post(events.MISSION_FAILED, { reason: `${toDisplayName(designation)} escaped.`, designation });
            return;
        }
        const unboarded = boardingOf(designation);
        if(unboarded) {
            fail(designation, `${toDisplayName(designation)} got away before ${unboarded.by === designation ? 'its boarding was done' : 'it could be boarded'}.`);
            return;
        }
        const run = completes.find(group => group.designations.includes(designation));
        if(run && !run.safe.has(designation)) {
            run.safe.add(designation);
            logMessage(`${toDisplayName(designation).toUpperCase()} ${docked ? `IS ABOARD ${toDisplayName(docked).toUpperCase()}` : 'IS SAFELY AWAY'}`);
            checkComplete();
            return;
        }
        if(remainingEnemies.has(designation)) {
            remainingEnemies.delete(designation);
            logMessage(`ENEMY RETREATED — ${toDisplayName(designation).toUpperCase()} ${docked ? `DOCKED WITH ${toDisplayName(docked).toUpperCase()}` : 'JUMPED TO HYPERSPACE'}`);
            checkComplete();
        }
    });

    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation, faction, killedBy, killer }) => {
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

        if(protectedDesignations.has(designation)) lostShips.add(designation);
        if(designation === playerDesignation || protectedDesignations.has(designation)) {
            missionEnded = true;
            failedBy = designation;
            // (and by whom: "...destroyed by Red 2.")
            const by = killer && killer !== designation
                ? ` by ${killer === playerDesignation ? 'you' : toDisplayName(killer)}` : '';
            const reason = designation === playerDesignation
                ? `Your craft was destroyed${by}.`
                : `${toDisplayName(designation)} was destroyed${by}.`;
            EventBus.post(events.MISSION_FAILED, { reason, designation });
            return;
        }

        const by = killer && killer !== designation ? ` by ${killer === playerDesignation ? 'you' : toDisplayName(killer)}` : '';
        if(boardingOf(designation)) {
            fail(designation, `${toDisplayName(designation)} was destroyed${by}.`);
            return;
        }
        const run = completes.find(group => group.designations.includes(designation));
        if(run && !run.safe.has(designation)) {
            run.lost.add(designation);
            if(run.designations.length - run.lost.size < run.atLeast) {
                fail(designation, run.designations.length === 1 ? `${toDisplayName(designation)} was destroyed${by}.` : `Too many of ${run.name || byGroup(run.designations, () => false)} were destroyed.`);
                return;
            }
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
            clock = time;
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
