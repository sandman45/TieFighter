// The SERVICE RECORD, opened from the pilot screen: in the spirit of the
// original's medals computer (tie-codemap.md 0x82AD0), the pilot's rank and
// wings, the medal case, craft certifications, the Secret Order, mission pins
// and career numbers, all from PilotStore#getServiceRecord (awards.js).

import PilotStore from "./PilotStore.js";
import { RANKS, MEDALLIONS, PATCH_MISSIONS } from "./awards.js";
import { medalArt, pinArt, patchArt, medallionArt, tattooArt, wingsArt, distinguishedArt, rankArt } from "./awardArt.js";

const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function header(pilot, record) {
    const next = record.nextPromotion;
    const nextText = next
        ? `NEXT PROMOTION: ${RANKS[next.rank]} — ${next.battle === 0 ? 'GRADUATE FROM SKYSTRIKE ACADEMY' : `COMPLETE BATTLE ${next.battle}`}`
        : 'HIGHEST RANK ATTAINED';
    return `
        <div class="sr-header">
            <div class="sr-name">${escape(pilot.name || 'UNNAMED PILOT')}</div>
            <div class="sr-rank">${rankArt(record.rank)} <span>${record.rankName}</span></div>
            <div class="sr-wings">${record.distinguished
                ? `${distinguishedArt()}<span>DISTINGUISHED GRADUATE · SKYSTRIKE ACADEMY</span>`
                : record.wings
                    ? `${wingsArt()}<span>SKYSTRIKE ACADEMY WINGS<br><span class="sr-dim">DISTINGUISHED GRADUATE: MEET EVERY ACADEMY BONUS GOAL</span></span>`
                    : '<span class="sr-dim">WINGS: COMPLETE FLIGHT TRAINING AT SKYSTRIKE ACADEMY</span>'}</div>
            <div class="sr-next">${nextText}</div>
        </div>`;
}

function medalCase(record) {
    return `
        <div class="sr-section-title">MEDAL CASE</div>
        <div class="sr-medals">${record.medals.map(medal => `
            <div class="sr-medal ${medal.earned ? 'earned' : ''}" title="${escape(medal.title)}">
                <span class="${medal.earned ? '' : 'award-locked'}">${medalArt(medal.battle, medal.name)}</span>
                <span class="sr-medal-name">${medal.earned ? medal.name : '?'}</span>
                <span class="sr-medal-battle">BATTLE ${medal.battle} · ${medal.done}/${medal.missions}</span>
            </div>`).join('')}
        </div>`;
}

function certifications(record) {
    const nextStep = cert => {
        if (!cert.patch) return `${PATCH_MISSIONS} MISSION FOR THE PATCH`;
        const next = MEDALLIONS.find(m => m.missions > cert.missions);
        return next ? `${next.missions - cert.missions} MORE FOR ${next.name}` : 'FULLY CERTIFIED';
    };
    return `
        <div class="sr-section-title">CRAFT CERTIFICATION</div>
        <div class="sr-certs">${record.certs.map(cert => `
            <div class="sr-cert ${cert.patch ? 'certified' : ''}">
                <span class="sr-cert-patch ${cert.patch ? '' : 'award-locked'}">${patchArt(cert.art)}</span>
                <span class="sr-cert-coin">${cert.medallion ? medallionArt(cert.art, cert.medallion) : ''}</span>
                <span class="sr-cert-text">
                    <span class="sr-cert-name">${cert.label}</span>
                    <span class="sr-cert-status">${cert.medallion ? `${cert.medallion} COMBAT MEDALLION` : cert.patch ? 'TRAINING PATCH' : 'NOT CERTIFIED'}</span>
                    <span class="sr-dim">${cert.missions} MISSIONS · ${nextStep(cert)}</span>
                </span>
            </div>`).join('')}
        </div>`;
}

function secretOrder(record) {
    const order = record.secretOrder;
    const next = order.next ? `${order.next.bonuses - order.bonuses} MORE BONUS MISSIONS FOR ${order.next.title}` : '';
    return `
        <div class="sr-section-title">SECRET ORDER OF THE EMPEROR</div>
        <div class="sr-order">
            <span class="sr-order-mark">${order.level ? tattooArt(order.level) : ''}</span>
            <span class="sr-order-text">
                <span class="sr-order-title">${order.level ? order.title : 'NOT INDUCTED'}</span>
                <span class="sr-dim">${order.level ? next : 'MEET EVERY BONUS GOAL OF A BATTLE MISSION TO DRAW THE EMPEROR\'S EYE'}</span>
            </span>
        </div>`;
}

function pins(record) {
    if (!record.pins.length) return '';
    return `
        <div class="sr-section-title">MISSION PINS</div>
        <div class="sr-pins">${record.pins.map(pin => `
            <div class="sr-pin">
                <span class="sr-pin-art">${pin.secondary ? pinArt('secondary') : ''}${pin.bonus ? pinArt('bonus') : ''}</span>
                <span>${escape(pin.battle)} · ${escape(pin.title.toUpperCase())}</span>
            </div>`).join('')}
        </div>`;
}

function career(pilot, record) {
    const c = record.career;
    const ratio = (hits = 0, shots = 0) => (shots ? `${hits} OF ${shots} (${Math.round(100 * hits / shots)}%)` : '—');
    const row = (label, value) => `<div class="stat-row"><span class="stat-label">${label}</span><span class="stat-value">${value}</span></div>`;
    return `
        <div class="sr-section-title">CAREER</div>
        <div class="sr-career">
            ${row('SCORE', pilot.score || 0)}
            ${row('MISSIONS FLOWN', pilot.missionsFlown || 0)}
            ${row('KILLS', c.kills || 0)}
            ${row('LASER HITS', ratio(c.laserHits, c.laserShots))}
            ${row('WARHEAD HITS', ratio(c.warheadsHit, c.warheadsFired))}
            ${row('CRAFT LOST', c.craftLost || 0)}
        </div>`;
}

export function renderServiceRecord(container = document.getElementById('service-record-body')) {
    if (!container) return;
    const pilot = PilotStore.getActivePilot();
    const record = PilotStore.getServiceRecord();
    container.innerHTML = header(pilot, record)
        + medalCase(record)
        + certifications(record)
        + secretOrder(record)
        + pins(record)
        + career(pilot, record);
}

export function openServiceRecord() {
    renderServiceRecord();
    document.getElementById('service-record').style.display = 'flex';
}

export function closeServiceRecord() {
    document.getElementById('service-record').style.display = 'none';
}

// the overlay's markup, added to the pilot screen once
export const serviceRecordMarkup = () => `
    <div id="service-record" class="service-record" style="display:none;">
        <div class="service-record-box panel">
            <div class="panel-title">IMPERIAL SERVICE RECORD</div>
            <div class="service-record-body" id="service-record-body"></div>
            <div class="service-record-actions">
                <button id="serviceRecordCloseBtn" class="sub-menu-item" name="servicerecordclose">BACK</button>
            </div>
        </div>
    </div>`;
