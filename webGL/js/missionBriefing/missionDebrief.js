import { awardArt } from "../pilot/awardArt.js";
import { missionStatsMarkup } from "./missionStatsView.js";

// the mission's secondary and bonus goals, met or not
function goalsMarkup(goals = []) {
    if (!goals.length) return '';
    return '<div class="debrief-section-title">GOALS</div>' + goals.map(goal => `
        <div class="debrief-goal ${goal.met ? 'met' : 'missed'}">
            <span class="debrief-goal-mark">${goal.met ? '✔' : '✖'}</span>
            <span class="debrief-goal-kind">${goal.kind === 'bonus' ? 'BONUS' : 'SECONDARY'}</span>
            <span>${goal.text}</span>
        </div>`).join('');
}

// what this mission earned, each with its picture and the original's line
function awardsMarkup(awards = []) {
    if (!awards.length) return '';
    return '<div class="debrief-section-title">AWARDS</div>' + awards.map(award => `
        <div class="debrief-award debrief-award-${award.kind}">
            <span class="debrief-award-art">${awardArt(award)}</span>
            <span class="debrief-award-text"><span class="debrief-award-line">${award.text}</span><span class="debrief-award-name">${award.name}</span></span>
        </div>`).join('');
}

export function initDebrief(campaignConfig, result, reason, stats, onReturnToMenu) {
    const titleEl  = document.getElementById('debrief-mission-title');
    const headerEl = document.getElementById('debrief-result-header');
    const textEl   = document.getElementById('debrief-text');
    const pilotNameEl     = document.getElementById('debrief-pilot-name');
    const pilotCallsignEl = document.getElementById('debrief-pilot-callsign');
    const scoreEarnedEl   = document.getElementById('debrief-score-earned');
    const totalScoreEl    = document.getElementById('debrief-total-score');
    const rankEl           = document.getElementById('debrief-rank');
    const missionsFlownEl = document.getElementById('debrief-missions-flown');

    if(titleEl) titleEl.textContent = campaignConfig.title;
    if(pilotCallsignEl) pilotCallsignEl.textContent = (campaignConfig.player.designation || '').replace(/_/g, ' ');

    if(stats) {
        if(pilotNameEl)     pilotNameEl.textContent     = stats.pilotName;
        if(scoreEarnedEl)   scoreEarnedEl.textContent   = `+${stats.scoreEarned ?? 0}`;
        if(totalScoreEl)    totalScoreEl.textContent    = stats.totalScore ?? '—';
        if(rankEl)          rankEl.textContent          = stats.rank ?? '—';
        if(missionsFlownEl) missionsFlownEl.textContent = stats.missionsFlown ?? '—';
        const hitsEl = document.getElementById('debrief-laser-hits');
        const shooting = stats.shooting || {};
        if(hitsEl) hitsEl.textContent = shooting.laserShots
            ? `${shooting.laserHits} OF ${shooting.laserShots} (${Math.round(100 * shooting.laserHits / shooting.laserShots)}%)`
            : '—';
    }
    const goalsEl = document.getElementById('debrief-goals');
    if(goalsEl) goalsEl.innerHTML = goalsMarkup(stats && result === 'success' ? stats.goals : []);
    const missionEl = document.getElementById('debrief-mission-stats');
    if(missionEl) missionEl.innerHTML = missionStatsMarkup(stats && stats.mission, stats && stats.shooting);
    const awardsEl = document.getElementById('debrief-awards');
    if(awardsEl) awardsEl.innerHTML = awardsMarkup(stats ? stats.awards : []);

    if(result === 'success') {
        if(headerEl) {
            headerEl.textContent = 'MISSION SUCCESSFUL';
            headerEl.classList.remove('failure');
            headerEl.classList.add('success');
        }
        if(textEl) {
            const paragraphs = (campaignConfig.aftermath || '').split(/\n+/).filter(p => p.trim().length > 0);
            textEl.innerHTML = paragraphs.map(p => `<p>${p}</p>`).join('');
        }
    } else {
        if(headerEl) {
            headerEl.textContent = 'MISSION FAILED';
            headerEl.classList.remove('success');
            headerEl.classList.add('failure');
        }
        if(textEl) {
            textEl.innerHTML = `<p>${reason || 'The mission could not be completed.'}</p>`;
        }
    }

    // remove old listener by replacing the button with a clone (matches missionBriefing.js pattern)
    const returnBtn = document.getElementById('debriefReturnBtn');
    const freshBtn = returnBtn.cloneNode(true);
    returnBtn.replaceWith(freshBtn);
    freshBtn.addEventListener('click', () => {
        if(typeof onReturnToMenu === 'function') onReturnToMenu();
    });
}
