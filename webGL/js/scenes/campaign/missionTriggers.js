import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { boxOf } from "../../utils/shipBox.js";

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
//                                            transport it boards / left it, done;
//                                            boarded too for any craft whose `board`
//                                            order is done (the boarder is named:
//                                            the Glas, her refugees aboard)
//   { outOfWarheads: [designations] }        all of them have launched their
//                                            last warhead (a resupply's cue)
//   { droppedOff: [designations] }           each has dropped what it carries
//                                            (CraftFSM's dropOff: the original's
//                                            condition 19, Mission 5's mines)
//   { shieldsDown: [designations] }          each has had its shields shot away
//                                            (the original's condition 21: Battle 2
//                                            Mission 5's "at zero shield strength")
//   { badlyDamaged: [designations] }         each down to half its hull (ours,
//                                            for the original's condition 22
//                                            on the Lulsla:
//                                            its crew abandon ship)
//   { reached: [designations], nav, range }  each has come within `range`
//                                            (default NAV_RANGE) of the craft
//                                            `nav` (a nav buoy, mostly), or
//                                            flown a route point naming it;
//                                            with no nav, the end of its route
//                                            (ours: the original's buoys only
//                                            marked the map)
//   { objectivesMet: true }                  the primary goals are complete
//                                            (the original's condition 13)
//   with count: n                            at least n of each list, not all
//                                            (the original's trigger amounts:
//                                            "50% destroyed", "any attacked")
//   { any: [triggers] } / { all: [triggers] }
//   { not: trigger }                         that one not met (now)
// each with an optional delay: seconds after it is first met (the original's
// arrival delay).

const KINDS = ['arrived', 'destroyed', 'inspected', 'attacked', 'disabled', 'captured', 'outOfWarheads', 'boarding', 'boarded',
    'droppedOff', 'badlyDamaged', 'shieldsDown', 'reached'];
// how near a craft must come to a nav point to have reached it, from its hull
export const NAV_RANGE = 250;

// EventBus has no unsubscribe: only the latest mission's tracker listens
let latestRunId = 0;

export function conditionMet(trigger, state) {
    if (!trigger) return true;
    if (trigger.at !== undefined && state.time < trigger.at) return false;
    if (trigger.any && !trigger.any.some(sub => isMet(sub, state))) return false;
    if (trigger.all && !trigger.all.every(sub => isMet(sub, state))) return false;
    if (trigger.not && conditionMet(trigger.not, state)) return false;
    if (trigger.objectivesMet && !state.objectivesMet) return false;
    return KINDS.every(kind => {
        const list = trigger[kind];
        if (!list) return true;
        const has = kind === 'reached' ? designation => reached(trigger, designation, state)
            : designation => state[kind].has(designation);
        const met = list.filter(has).length;
        return met >= (trigger.count === undefined ? list.length : Math.min(trigger.count, list.length));
    });
}

// one craft has reached the trigger's nav point (once there, it stays
// reached): flown to it on its route (SHIP_REACHED), or come within the
// trigger's range, kept per range, so a closer one isn't met by a wider
function reached(trigger, designation, state) {
    if (!trigger.nav) return state.reached.has(designation);
    if (state.reached.has(`${designation}@${trigger.nav}`)) return true;
    const range = trigger.range === undefined ? NAV_RANGE : trigger.range;
    const near = `${designation}@${trigger.nav}~${range}`;
    if (state.reached.has(near)) return true;
    if (state.near && state.near(designation, trigger.nav, range)) {
        state.reached.add(near);
        return true;
    }
    return false;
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
        ...(trigger.nav ? [trigger.nav] : []),
        ...(trigger.any || []).flatMap(namedIn),
        ...(trigger.all || []).flatMap(namedIn),
        ...namedIn(trigger.not),
    ];
}

export function emptyState() {
    const state = { time: 0, firstMet: new Map(), objectivesMet: false };
    KINDS.forEach(kind => { state[kind] = new Set(); });
    return state;
}

// follows the mission on the EventBus. present: the designations in the
// battle from the start; scene: to tell when a craft is near a nav point.
// A scene subject: update(time) runs the clock.
export default function MissionTriggers({ present = [], scene = null } = {}) {
    const runId = ++latestRunId;
    const state = emptyState();
    if (scene) {
        const inBattle = designation => scene.children.find(child => child.designation === designation
            && child.arrived !== false && !child.observer && !(child.hull <= 0));
        state.near = (designation, nav, range) => {
            const craft = inBattle(designation), point = inBattle(nav);
            if (!craft || !point) return false;
            const reach = boxOf(point).getBoundingSphere(new THREE.Sphere()).radius;
            return craft.position.distanceTo(point.position) <= range + reach;
        };
    }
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
    EventBus.subscribe(events.SHIP_BOARDED, mark('boarded'));
    EventBus.subscribe(events.WARHEADS_EMPTY, mark('outOfWarheads'));
    EventBus.subscribe(events.SHIP_DROPPED_OFF, mark('droppedOff'));
    EventBus.subscribe(events.SHIP_REACHED, ({ designation, nav } = {}) => {
        if (runId !== latestRunId || !designation) return;
        state.reached.add(nav ? `${designation}@${nav}` : designation);
    });
    EventBus.subscribe(events.TARGET_DAMAGED, (hit = {}) => {
        if (hit.maxHull > 0 && hit.hull <= hit.maxHull / 2) mark('badlyDamaged')(hit);
        if (hit.maxShields > 0 && hit.shields <= 0) mark('shieldsDown')(hit);
    });
    EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => {
        if (runId === latestRunId) state.objectivesMet = true;
    });

    return {
        state,
        met: trigger => isMet(trigger, state),
        update(time) {
            if (startedAt === null) startedAt = time;
            state.time = time - startedAt;
        },
    };
}
