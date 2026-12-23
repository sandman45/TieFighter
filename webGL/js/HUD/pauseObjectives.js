// The pause menu's objectives (Esc in flight): the primary objectives as they
// stand (MissionObjectives#objectiveStatus), how the mission ends, and each
// secondary and bonus goal (MissionGoals#goalStatus), met, failed or still to do.

const esc = text => String(text == null ? '' : text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

const MARK = {
    done: ['✓', 'done'],
    failed: ['✗', 'failed'],
    open: ['○', 'open'],
    met: ['✓', 'done'],
    holding: ['◐', 'holding'],
};

// (html: a goal's text, written as the briefing's, highlights and all)
const row = (state, text, note = '', html = false) => {
    const [mark, cls] = MARK[state] || MARK.open;
    return `<div class="pause-obj ${cls}"><span class="pause-obj-mark">${mark}</span><span>${html ? text : esc(text)}${note ? ` <span class="pause-obj-note">${esc(note)}</span>` : ''}</span></div>`;
};

// status: objectiveStatus(); goals: goalStatus(); ending: what to do once the
// goals are met (hud.js#returnOrder); training: the instructor's current words
export function pauseObjectivesHtml({ status, goals = [], ending = '', training = '' } = {}) {
    if (!status) return '';
    let html = '<div class="panel-title">PRIMARY OBJECTIVES</div>';
    if (status.scripted) {
        html += row('open', 'Follow your instructor\'s orders', '');
        if (training) html += `<div class="pause-obj-say">${esc(training)}</div>`;
    } else if (!status.lines.length) {
        html += row(status.met ? 'done' : 'open', 'No primary objectives');
    }
    status.lines.forEach(line => { html += row(line.failed ? 'failed' : line.done ? 'done' : 'open', line.text); });
    if (ending && !status.scripted) {
        html += `<div class="pause-obj-ending${status.met ? ' now' : ''}">${status.met ? 'OBJECTIVES COMPLETE — ' : 'THEN: '}${esc(ending)}</div>`;
    }
    const of = kind => goals.filter(goal => goal.kind === kind);
    [['secondary', 'SECONDARY OBJECTIVES'], ['bonus', 'BONUS GOALS']].forEach(([kind, title]) => {
        const list = of(kind);
        if (!list.length) return;
        html += `<div class="panel-title pause-obj-title">${title}</div>`;
        list.forEach(goal => { html += row(goal.state, goal.text || '', goal.state === 'holding' ? `SO FAR${goal.note ? ` · ${goal.note}` : ''}` : goal.note, true); });
    });
    return html;
}
