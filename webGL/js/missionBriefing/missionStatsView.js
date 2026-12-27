// The debrief's MISSION STATISTICS (scenes/campaign/MissionStats.js): the
// original's tally (ships destroyed, and by you; ships lost; ships captured),
// then every craft that scored, and, opened, every craft and how its battle ended.

import { weaponLabel } from '../scenes/campaign/playerLoss.js';

const label = designation => String(designation || '').replace(/_/g, ' ');
const esc = text => String(text == null ? '' : text).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// how a craft's battle ended, in words
export function fateText(entry) {
    switch (entry.fate) {
    case 'destroyed': return entry.by === 'COLLISION' ? `DESTROYED IN A COLLISION${entry.collidedWith ? ` WITH ${label(entry.collidedWith)}` : ''}`
        // (the player's says what with, too)
        : entry.by ? `DESTROYED BY ${entry.by === (entry.youAre || '') ? 'YOU' : label(entry.by)}${entry.player && entry.weapon ? ` (${weaponLabel(entry.weapon)})` : ''}` : 'DESTROYED';
    case 'stranded': return `STRANDED: ${label(entry.lostDock)} LOST`;
    case 'fled': return 'JUMPED OUT';
    case 'docked': return `DOCKED WITH ${label(entry.dockedWith)}`;
    case 'captured': return 'CAPTURED';
    case 'disabled': return 'DISABLED';
    case 'absent': return 'NEVER ARRIVED';
    default: return entry.hull === null || entry.hull === undefined ? 'SURVIVED' : `SURVIVED (HULL ${entry.hull}%)`;
    }
}

const row = (name, value, cls = '') => `<div class="stat-row ${cls}"><span class="stat-label">${name}</span><span class="stat-value">${value}</span></div>`;

const SIDES = [['friendly', 'IMPERIAL / FRIENDLY'], ['hostile', 'ENEMY'], ['neutral', 'NEUTRAL']];

function craftRow(entry, you) {
    const victims = entry.kills.length ? `<div class="mstat-victims">${entry.kills.map(label).join(', ')}</div>` : '';
    return `<tr class="mstat-${entry.side}${entry.player ? ' mstat-you' : ''}${entry.fate === 'destroyed' ? ' mstat-lost' : ''}">
        <td>${esc(label(entry.designation))}${entry.player ? ' (YOU)' : ''}${victims}</td>
        <td>${esc(entry.craftName)}</td>
        <td class="mstat-num">${entry.kills.length}</td>
        <td class="mstat-num">${entry.hits}</td>
        <td>${esc(fateText({ ...entry, youAre: you }))}</td>
    </tr>`;
}

const table = (entries, you) => `<table class="mstat-table">
    <thead><tr><th>CRAFT</th><th>TYPE</th><th class="mstat-num">KILLS</th><th class="mstat-num">HITS</th><th>FATE</th></tr></thead>
    <tbody>${entries.map(entry => craftRow(entry, you)).join('')}</tbody></table>`;

// summary: missionStats(); shooting: MissionGoals' stats (the player's shots)
export function missionStatsMarkup(summary, shooting = {}) {
    if (!summary) return '';
    const you = summary.player && summary.player.designation;
    const { enemy, allies, neutral } = summary;
    const percent = (hits, of) => (of ? ` (${Math.round(100 * hits / of)}%)` : '');
    let html = '<div class="debrief-section-title">MISSION STATISTICS</div><div class="mstat-summary">';
    html += row('MISSION TIME', clock(summary.seconds));
    html += row('ENEMY CRAFT DESTROYED (BY YOU)', `${enemy.destroyed} (${enemy.byPlayer}) OF ${enemy.total}`);
    if (enemy.fled) html += row('ENEMY CRAFT ESCAPED', enemy.fled);
    if (enemy.captured) html += row('ENEMY CRAFT CAPTURED', enemy.captured);
    if (enemy.disabled) html += row('ENEMY CRAFT DISABLED', enemy.disabled);
    html += row('FRIENDLY CRAFT LOST', `${allies.lost} OF ${allies.total}${allies.lostNames.length ? ` — ${esc(allies.lostNames.map(label).join(', '))}` : ''}`, allies.lost ? 'mstat-bad' : '');
    if (neutral.total) html += row('NEUTRAL CRAFT DESTROYED', `${neutral.destroyed} OF ${neutral.total}`);
    if (summary.player) {
        html += row('YOUR KILLS', summary.player.kills.length);
        html += row('YOUR LASER HITS', shooting.laserShots ? `${shooting.laserHits} OF ${shooting.laserShots}${percent(shooting.laserHits, shooting.laserShots)}` : '—');
        if (shooting.warheadsFired) html += row('YOUR WARHEAD HITS', `${shooting.warheadsHit} OF ${shooting.warheadsFired}${percent(shooting.warheadsHit, shooting.warheadsFired)}`);
        html += row('YOUR CRAFT', fateText({ ...summary.player, youAre: you }), ['destroyed', 'stranded'].includes(summary.player.fate) ? 'mstat-bad' : '');
    }
    html += '</div>';
    const scorers = summary.craft.filter(entry => entry.kills.length).sort((a, b) => b.kills.length - a.kills.length || b.hits - a.hits);
    if (scorers.length) html += `<div class="debrief-section-title">KILLS</div>${table(scorers, you)}`;
    const present = summary.craft.filter(entry => entry.fate !== 'absent');
    html += `<details class="mstat-all"><summary>EVERY CRAFT (${present.length})</summary>`;
    SIDES.forEach(([side, title]) => {
        const entries = present.filter(entry => entry.side === side);
        if (entries.length) html += `<div class="mstat-side">${title}</div>${table(entries, you)}`;
    });
    html += '</details>';
    return html;
}
