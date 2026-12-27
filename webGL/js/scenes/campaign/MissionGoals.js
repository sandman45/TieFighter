// A mission's secondary and bonus goals, and the player's shooting for the
// service record. As in the original, they don't decide the mission: they
// earn its pins (a silver star for every secondary goal, a gold one for every
// bonus goal) and bonus goals lead to the Secret Order (pilot/awards.js).
//
// objectives.secondary / objectives.bonus are lists of goals; a goal is met
// when everything it names holds:
//   destroy: [designations]         all destroyed (by anyone)
//   inspect: [designations]         all identified
//   captured: [designations]        all boarded and taken (SHIP_CAPTURED)
//   aboard: [designations]          all safely away: docked with their
//                                   mothership, or gone by hyperspace
//   disable: [designations]         all disabled (SHIP_DISABLED; a craft
//                                   captured since counts)
//   survive: [designations]         none destroyed
//   killedByPlayer: [designations]  all destroyed by the player's own fire
//   within: seconds                 the primary objectives met within this time
//   accuracy: percent               laser hits of shots fired
//   warheadAccuracy: percent        warhead hits of warheads fired
//   noDamage: true                  the player's hull never hit
// They are judged when the mission ends (missionGoalResults); goals that can't
// be undone any more are reported on the HUD log as soon as they are met.

import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { logMessage } from "../../HUD/hud.js";

// EventBus has no unsubscribe: only the latest run's subscriptions act
let latestRunId = 0;
let latest = null;
let latestStatus = null;

// the latest mission's secondary and bonus goals as they stand, for the
// pause menu: [{ kind, text, state: met | holding | failed | open, note }]
export function goalStatus() {
    return latestStatus ? latestStatus() : [];
}

const all = (list, set) => (list || []).every(name => set.has(name));
const SETTLED = ['destroy', 'inspect', 'killedByPlayer', 'captured', 'aboard', 'disable'];   // can't come undone once met

export default ({ config = {}, playerUserId }) => {
    const runId = ++latestRunId;
    const goals = [
        ...(config.secondary || []).map(goal => ({ ...goal, kind: 'secondary' })),
        ...(config.bonus || []).map(goal => ({ ...goal, kind: 'bonus' })),
    ];
    const destroyed = new Set();
    const identified = new Set();
    const captured = new Set();
    const disabled = new Set();
    const away = new Set();
    const playerKills = new Set();
    const stats = { laserShots: 0, laserHits: 0, warheadsFired: 0, warheadsHit: 0 };
    let damaged = false;
    let startedAt = null;
    let now = 0;
    let metAfter = null;          // seconds from the start to the primary objectives
    const reported = new Set();

    const mine = () => runId === latestRunId;

    function isMet(goal) {
        if (!all(goal.destroy, destroyed)) return false;
        if (!all(goal.inspect, identified)) return false;
        if (!all(goal.captured, captured)) return false;
        if (!all(goal.aboard, away)) return false;
        if (!(goal.disable || []).every(name => disabled.has(name) || captured.has(name))) return false;
        if (!all(goal.killedByPlayer, playerKills)) return false;
        if ((goal.survive || []).some(name => destroyed.has(name))) return false;
        if (goal.within !== undefined && !(metAfter !== null && metAfter <= goal.within)) return false;
        if (goal.accuracy !== undefined && !(stats.laserShots > 0 && 100 * stats.laserHits / stats.laserShots >= goal.accuracy)) return false;
        if (goal.warheadAccuracy !== undefined && !(stats.warheadsFired > 0 && 100 * stats.warheadsHit / stats.warheadsFired >= goal.warheadAccuracy)) return false;
        if (goal.noDamage && damaged) return false;
        return true;
    }

    // a goal met for good: say so now (the rest wait for the objectives)
    function report(onlySettled) {
        goals.forEach((goal, i) => {
            if (reported.has(i)) return;
            if (onlySettled && Object.keys(goal).some(k => !SETTLED.includes(k) && !['text', 'kind'].includes(k))) return;
            if (!isMet(goal)) return;
            reported.add(i);
            logMessage(`${goal.kind === 'bonus' ? 'BONUS' : 'SECONDARY'} GOAL COMPLETE — ${String(goal.text || '').toUpperCase()}`);
        });
    }

    EventBus.subscribe(events.PLAYER_FIRED, ({ weapon, shots = 1 } = {}) => {
        if (!mine()) return;
        if (weapon === 'warhead') stats.warheadsFired += shots;
        else stats.laserShots += shots;
    });
    EventBus.subscribe(events.SHOT_HIT, ({ shooterId, warhead } = {}) => {
        if (!mine() || shooterId !== playerUserId) return;
        if (warhead) stats.warheadsHit++;
        else stats.laserHits++;
    });
    EventBus.subscribe(events.PLAYER_DAMAGED, ({ hull, maxHull } = {}) => {
        if (mine() && hull < maxHull) damaged = true;
    });
    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation, killedBy } = {}) => {
        if (!mine() || !designation) return;
        destroyed.add(designation);
        if (killedBy && killedBy === playerUserId) playerKills.add(designation);
        report(true);
    });
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation } = {}) => {
        if (!mine() || !designation) return;
        away.add(designation);
        report(true);
    });
    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ designation } = {}) => {
        if (!mine() || !designation) return;
        identified.add(designation);
        report(true);
    });
    EventBus.subscribe(events.SHIP_CAPTURED, ({ designation } = {}) => {
        if (!mine() || !designation) return;
        captured.add(designation);
        report(true);
    });
    EventBus.subscribe(events.SHIP_DISABLED, ({ designation } = {}) => {
        if (!mine() || !designation) return;
        disabled.add(designation);
        report(true);
    });
    EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => {
        if (!mine() || metAfter !== null) return;
        metAfter = startedAt === null ? 0 : now - startedAt;
        report(false);
    });

    // a goal as it stands now, for the pause menu: met (for good), holding
    // (met so far, can still be lost), failed (can't be met any more) or open
    function stateOf(goal) {
        const gone = name => destroyed.has(name);
        const elapsed = startedAt === null ? 0 : now - startedAt;
        if((goal.survive || []).some(gone)) return 'failed';
        if(goal.noDamage && damaged) return 'failed';
        if((goal.killedByPlayer || []).some(name => gone(name) && !playerKills.has(name))) return 'failed';
        if((goal.inspect || []).some(name => gone(name) && !identified.has(name))) return 'failed';
        if((goal.captured || []).some(name => gone(name) && !captured.has(name))) return 'failed';
        if((goal.aboard || []).some(name => gone(name) && !away.has(name))) return 'failed';
        if((goal.disable || []).some(name => gone(name) && !disabled.has(name) && !captured.has(name))) return 'failed';
        if(goal.within !== undefined && (metAfter === null ? elapsed > goal.within : metAfter > goal.within)) return 'failed';
        if(!isMet(goal)) return 'open';
        return Object.keys(goal).every(k => SETTLED.includes(k) || ['text', 'kind', 'within'].includes(k)) ? 'met' : 'holding';
    }

    function status() {
        const percent = (hits, shots) => (shots ? `${Math.round(100 * hits / shots)}%` : '--');
        return goals.map(goal => ({
            kind: goal.kind,
            text: goal.text,
            state: stateOf(goal),
            note: goal.accuracy !== undefined ? `NOW ${percent(stats.laserHits, stats.laserShots)}`
                : goal.warheadAccuracy !== undefined ? `NOW ${percent(stats.warheadsHit, stats.warheadsFired)}` : '',
        }));
    }

    function judge() {
        const of = kind => {
            const list = goals.filter(goal => goal.kind === kind);
            return list.length ? list.every(isMet) : null;
        };
        return {
            secondary: of('secondary'),
            bonus: of('bonus'),
            goals: goals.map(goal => ({ kind: goal.kind, text: goal.text, met: isMet(goal) })),
            stats: { ...stats },
        };
    }

    latest = judge;
    latestStatus = status;

    return {
        name: 'MISSION_GOALS',
        update(time) {
            now = time;
            if (startedAt === null) startedAt = time;
        },
        judge,
    };
};

// the latest mission's goals and shooting, judged now
export function missionGoalResults() {
    return latest ? latest() : { secondary: null, bonus: null, goals: [], stats: {} };
}

// the briefing's SECONDARY OBJECTIVES page, from the same lists, after the
// briefing's own words on them if it has any (intro, HTML: Red Alert's envoy)
export function goalsBriefing({ secondary = [], bonus = [] } = {}, intro = '') {
    const item = (marker, color, text) =>
        `<div class="objective-item"><span class="obj-marker" style="color:${color}">${marker}</span><span>${text}</span></div>`;
    let html = intro;
    if (secondary.length) {
        html += secondary.map(goal => item('◆', '#9fe0a0', goal.text)).join('');
    }
    if (bonus.length) {
        html += '<p style="margin-top:10px;">BONUS GOALS:</p>';
        html += bonus.map(goal => item('★', '#f0c040', goal.text)).join('');
    }
    html += '<p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Secondary and bonus goals are optional. Meet them all for a mission pin in your service record; the Emperor takes note of pilots who meet bonus goals.</p>';
    return html;
}
