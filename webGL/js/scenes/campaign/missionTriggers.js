import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";

// What has happened so far in a mission, for the original's arrival and
// message triggers (tie-formats.md, "Triggers"): a ship arrived, was
// destroyed, inspected, attacked, disabled or captured, and the mission clock.
//
// A trigger is one of
//   { at: seconds }                          the mission clock
//   { destroyed: [designations] }            all of them gone (destroyed, or
//                                            left by hyperspace, so a wave that
//                                            flees doesn't hold up the next)
//   { arrived | inspected | attacked | disabled | captured: [designations] }
//                                            all of them
//   { boarding | boarded: [designations] }    a shuttle has docked with the
//                                            transport it boards / left it, done
//   { outOfWarheads: [designations] }        all of them have launched their
//                                            last warhead (a resupply's cue)
//   with count: n                            at least n of each list, not all
//                                            (the original's trigger amounts:
//                                            "50% destroyed", "any attacked")
//   { any: [triggers] } / { all: [triggers] }
//   { not: trigger }                         that one not met (now)
// each with an optional delay: seconds after it is first met (the original's
// arrival delay).

const KINDS = ['arrived', 'destroyed', 'inspected', 'attacked', 'disabled', 'captured', 'outOfWarheads', 'boarding', 'boarded'];

// EventBus has no unsubscribe: only the latest mission's tracker listens
let latestRunId = 0;

export function conditionMet(trigger, state) {
    if (!trigger) return true;
    if (trigger.at !== undefined && state.time < trigger.at) return false;
    if (trigger.any && !trigger.any.some(sub => isMet(sub, state))) return false;
    if (trigger.all && !trigger.all.every(sub => isMet(sub, state))) return false;
    if (trigger.not && conditionMet(trigger.not, state)) return false;
    return KINDS.every(kind => {
        const list = trigger[kind];
        if (!list) return true;
        const met = list.filter(designation => state[kind].has(designation)).length;
        return met >= (trigger.count === undefined ? list.length : Math.min(trigger.count, list.length));
    });
}

// met, counting its delay from the time it was first met (kept on the state)
export function isMet(trigger, state) {
    if (!trigger) return true;
    if (!state.firstMet.has(trigger)) {
        if (!conditionMet(trigger, state)) return false;
        state.firstMet.set(trigger, state.time);
    }
    return state.time >= state.firstMet.get(trigger) + (trigger.delay || 0);
}

// every designation a trigger names, for checking a mission's config
export function namedIn(trigger) {
    if (!trigger) return [];
    return [
        ...KINDS.flatMap(kind => trigger[kind] || []),
        ...(trigger.any || []).flatMap(namedIn),
        ...(trigger.all || []).flatMap(namedIn),
        ...namedIn(trigger.not),
    ];
}

export function emptyState() {
    const state = { time: 0, firstMet: new Map() };
    KINDS.forEach(kind => { state[kind] = new Set(); });
    return state;
}

// follows the mission on the EventBus. present: the designations in the
// battle from the start. A scene subject: update(time) runs the clock.
export default function MissionTriggers({ present = [] } = {}) {
    const runId = ++latestRunId;
    const state = emptyState();
    present.forEach(designation => state.arrived.add(designation));
    let startedAt = null;

    const mark = kind => ({ designation } = {}) => {
        if (runId !== latestRunId || !designation) return;
        state[kind].add(designation);
    };
    EventBus.subscribe(events.SHIP_ARRIVED, mark('arrived'));
    EventBus.subscribe(events.SHIP_DESTROYED, mark('destroyed'));
    EventBus.subscribe(events.SHIP_DEPARTED, mark('destroyed'));
    EventBus.subscribe(events.TARGET_IDENTIFIED, mark('inspected'));
    // (a hit: TARGET_DAMAGED is also posted as shields recharge)
    EventBus.subscribe(events.SHOT_HIT, mark('attacked'));
    EventBus.subscribe(events.SHIP_DISABLED, mark('disabled'));
    EventBus.subscribe(events.SHIP_CAPTURED, mark('captured'));
    EventBus.subscribe(events.SHUTTLE_BOARDING, mark('boarding'));
    EventBus.subscribe(events.SHUTTLE_LEFT_TRANSPORT, mark('boarded'));
    EventBus.subscribe(events.WARHEADS_EMPTY, mark('outOfWarheads'));

    return {
        state,
        met: trigger => isMet(trigger, state),
        update(time) {
            if (startedAt === null) startedAt = time;
            state.time = time - startedAt;
        },
    };
}
