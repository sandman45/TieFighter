import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { showToast } from "../../HUD/hud.js";
import { faceToward } from "../../sceneSubjects/Hyperspace.js";
import { perSecond } from "../../data/handling.js";

// The academy instructor's lesson, a step at a time (a training mission's
// `training`): each step says what to do and waits until it is done.
//
// step: { say, until, within?, reveal?, failReason? }
//   until, one of:
//     { gates: name }             every ring of that course (TrainingGates), in order
//     { destroyed: [designation] } those craft destroyed
//     { identified: [designation] } those craft inspected
//     { power: { lasers: n } }     the laser power setting at n (F9)
//     { power: { charged: true } } the cannons fully charged
//     { seconds: n }               a pause
//   within:  seconds the step may take; past that the mission fails (failReason)
//   reveal:  craft brought in as the step starts (configured `hidden`); with
//            { jump: true } they come out of hyperspace toward the player
//
// After the last step the objectives are met (MISSION_OBJECTIVES_MET) and the
// pilot docks to finish, as in any mission (DockingManager). The current
// step, its progress and its clock show on the HUD's training panel.

// EventBus has no unsubscribe: only the latest mission's script answers
let latestRunId = 0;

const clock = seconds => {
    const whole = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export default ({ training, scene, player, controls = null, gates = null, hyperspace = null, panel = null, instructor = 'INSTRUCTOR' }) => {
    const runId = ++latestRunId;
    const steps = training.steps || [];
    const destroyed = new Set();
    const identified = new Set();
    let index = -1;
    let startedAt = null;   // game time the step began (set on its first update)
    let over = false;
    let now = 0;

    const ship = designation => scene.children.find(child => child.designation === designation) || null;
    const step = () => steps[index];

    function reveal(spec) {
        if (!spec) return;
        const { designations = [], jump = false } = Array.isArray(spec) ? { designations: spec } : spec;
        designations.forEach(designation => {
            const craft = ship(designation);
            if (!craft || craft.arrived !== false) return;
            if (jump && hyperspace) {
                if (player) faceToward(craft, player.position);
                hyperspace.arrive(craft, { speed: perSecond(craft.speed || 0), delay: Math.random() * 0.6 });
            } else {
                craft.visible = true;
                craft.arrived = true;
            }
        });
    }

    function begin(next) {
        index = next;
        startedAt = null;
        if (index >= steps.length) {
            over = true;
            if (panel) panel.update({ say: training.complete || 'EXERCISE COMPLETE. RETURN AND DOCK.' });
            showToast(`${instructor}: ${training.complete || 'Exercise complete. Return and dock.'}`);
            EventBus.post(events.MISSION_OBJECTIVES_MET);
            return;
        }
        const current = step();
        if (current.until.gates && gates) gates.start(current.until.gates);
        reveal(current.reveal);
        showToast(`${instructor}: ${current.say}`);
        if (panel) panel.update({ say: current.say });
    }

    // how far along the step is: [done, of], or null
    function progress(until) {
        if (until.gates && gates) return [gates.passed(until.gates), gates.count(until.gates)];
        if (until.destroyed) return [until.destroyed.filter(d => destroyed.has(d)).length, until.destroyed.length];
        if (until.identified) return [until.identified.filter(d => identified.has(d)).length, until.identified.length];
        return null;
    }

    function isDone(until) {
        if (until.gates) return !!gates && gates.done(until.gates);
        if (until.destroyed) return until.destroyed.every(d => destroyed.has(d));
        if (until.identified) return until.identified.every(d => identified.has(d));
        if (until.seconds !== undefined) return startedAt !== null && now - startedAt >= until.seconds;
        if (until.power) {
            const power = controls && controls.power;
            if (!power) return true;
            if (until.power.lasers !== undefined && power.getLaserSetting() !== until.power.lasers) return false;
            if (until.power.charged && power.getLaserCharge() < power.getMaxLaserCharge()) return false;
            return true;
        }
        return true;
    }

    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation }) => {
        if (runId === latestRunId && designation) destroyed.add(designation);
    });
    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ designation }) => {
        if (runId === latestRunId && designation) identified.add(designation);
    });
    EventBus.subscribe(events.MISSION_FAILED, () => {
        if (runId === latestRunId) over = true;
    });

    // once a step of the game (time: game seconds)
    function update(time) {
        now = time;
        if (over) return;
        if (index < 0) begin(0);
        if (over) return;
        if (startedAt === null) startedAt = time;
        const current = step();
        const elapsed = time - startedAt;
        const left = current.within !== undefined ? current.within - elapsed : null;

        if (isDone(current.until)) { begin(index + 1); return; }
        if (left !== null && left <= 0) {
            over = true;
            EventBus.post(events.MISSION_FAILED, {
                reason: current.failReason || 'You ran out of time.',
                designation: 'TRAINING',
            });
            if (panel) panel.update({ say: 'EXERCISE FAILED. RETURN AND DOCK.', progress: null, clock: null });
            return;
        }
        if (panel) panel.update({ progress: progress(current.until), clock: left !== null ? clock(left) : null });
    }

    return {
        update,
        // (for tests and the HUD)
        get step() { return index; },
        get finished() { return over; },
    };
};
