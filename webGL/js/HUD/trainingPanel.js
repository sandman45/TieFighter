// The HUD's training panel (#training-panel), for TrainingScript: who is
// speaking, the current instruction, its progress (done / of) and its clock.
// update() takes only what changed; null clears a field.

export default (doc = document, instructor = 'INSTRUCTOR') => {
    const $ = id => doc.getElementById(id);
    const panel = $('training-panel');
    if (!panel) return null;
    $('training-instructor').textContent = instructor;
    panel.style.display = '';

    return {
        update({ say, progress, clock } = {}) {
            if (say !== undefined) $('training-say').textContent = say || '';
            if (progress !== undefined) $('training-progress').textContent = progress ? `${progress[0]} / ${progress[1]}` : '';
            if (clock !== undefined) $('training-clock').textContent = clock || '';
        },
        hide() { panel.style.display = 'none'; },
    };
};
