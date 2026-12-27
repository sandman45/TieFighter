import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { standing } from "../data/sides.js";

const SEGMENT_COUNT = 10;
// a fall smaller than this is power draining away, not a hit (the weakest hit,
// a TIE's bolt on the ISD, takes 1.25)
const HIT_DROP = 0.5;
const lastValues = {};   // what each bar showed last, by id

export function updateBar(barId, current, max, flash = true) {
    const bar = document.getElementById(barId);
    if (!bar) return;

    const segments = bar.querySelectorAll('.segment');
    const activePct = max > 0 ? current / max : 0;
    const activeCount = Math.ceil(activePct * SEGMENT_COUNT);

    // Flash only for a hit. Shields recharge every frame, and restarting the
    // animation makes the browser lay out the whole page (offsetWidth), which
    // is far too slow to do per frame.
    const dropped = lastValues[barId] - current;
    lastValues[barId] = current;
    if (flash && dropped >= HIT_DROP) {
        bar.classList.remove('hit');
        void bar.offsetWidth;
        bar.classList.add('hit');
    }

    segments.forEach((seg, i) => {
        const isActive = i < activeCount;
        seg.classList.toggle('active', isActive);

        if (barId === 'hull-bar' && isActive) {
            seg.classList.toggle('critical', activePct <= 0.25);
            seg.classList.toggle('warning', activePct > 0.25 && activePct <= 0.5);
        }
    });
}

// The power settings (F9 / F10, controls/PowerSystem.js) on the ship status:
// each bar's label gets its rate (▲▲ recharging hard at 4, ▲ at 3, ■ holding
// at 2, ▼ draining at 1, ▼▼ at 0) and the panel's data-laser / data-shield
// make the bar glow and pulse as it charges, dim and flicker as it drains
// (hud.css); ENG is the top speed the settings give, the original's
// 1 + (6 - lasers - shields - beam) / 8.
const RATES = ['▼▼', '▼', '■', '▲', '▲▲'];
export function powerRate(setting) {
    return setting === null || setting === undefined ? '' : RATES[Math.max(0, Math.min(4, setting))];
}
export function showPowerRates({ laser, shield, engine } = {}) {
    const panel = document.getElementById('ship-status');
    if(panel && panel.dataset) {
        panel.dataset.laser = laser;
        panel.dataset.shield = shield === null || shield === undefined ? 'none' : shield;
    }
    const set = (id, text) => { const el = document.getElementById(id); if(el) el.textContent = text; };
    set('laser-rate', powerRate(laser));
    set('shield-rate', powerRate(shield));
    if(engine !== undefined) set('engine-power-readout', `${Math.round(engine * 100)}%`);
}

let toastTimeout = null;

// what the pilot docks at to end the mission (a mission's objectives.dockName)
let dockShip = 'ISD VICTORIOUS';
export function setDockName(name) { dockShip = name || 'ISD VICTORIOUS'; }
export const dockName = () => dockShip;
// a mission that ends with a jump home rather than docking (objectives.hyperspaceHome)
let homeByHyperspace = false;
export function setHyperspaceHome(on) { homeByHyperspace = !!on; }
// what the pilot is told to do to end the mission
export const returnOrder = () => (homeByHyperspace ? 'HYPERSPACE HOME' : `RETURN TO ${dockShip} AND DOCK`);
const MAX_LOG_ENTRIES = 20;

// others that keep the comms log too (the watch view's)
const logListeners = [];
export function onLogMessage(listener) { logListeners.push(listener); }

export function logMessage(message) {
    logListeners.forEach(listener => listener(message));
    const entriesEl = document.getElementById('message-log-entries');
    if(!entriesEl) return;

    const entry = document.createElement('div');
    entry.className = 'message-log-entry';
    const timestamp = new Date().toLocaleTimeString([], { hour12: false });
    entry.innerHTML = `<span class="log-timestamp">${timestamp}</span>${message}`;
    entriesEl.appendChild(entry);

    while(entriesEl.children.length > MAX_LOG_ENTRIES) {
        entriesEl.removeChild(entriesEl.firstChild);
    }
    entriesEl.scrollTop = entriesEl.scrollHeight;
}

export function showToast(message, durationMs = 8000) {
    const toast = document.getElementById('mission-toast');
    if(toast) {
        toast.textContent = message;
        toast.classList.add('visible');

        if(toastTimeout) clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            toast.classList.remove('visible');
        }, durationMs);
    }

    logMessage(message);
}

let subscribed = false;
// the player's craft, so a kill of theirs reads BY YOU (none while watching:
// the player is then an observer)
let playerDesignation = null;

// who destroyed a craft, for the log: " BY RED 2", " BY YOU", or a collision
export function killerText({ killer, crashed, collidedWith } = {}, you = playerDesignation) {
    if(killer) return ` BY ${killer === you ? 'YOU' : String(killer).replace(/_/g, ' ')}`;
    if(!crashed) return '';
    return ` IN A COLLISION${collidedWith ? ` WITH ${String(collidedWith).replace(/_/g, ' ')}` : ''}`;
}

export function initHUD(playerConfig) {
    playerDesignation = playerConfig.observer ? null : playerConfig.designation;
    const entriesEl = document.getElementById('message-log-entries');
    if(entriesEl) entriesEl.innerHTML = '';

    updateBar('shield-bar', playerConfig.shields, playerConfig.shields, false);
    updateBar('hull-bar', playerConfig.hull, playerConfig.hull, false);
    updateBar('laser-bar', 1, 1, false);
    // (no threats until a mission's threat warning shows them: HUD/threatWarning.js)
    const threats = document.getElementById('threat-panel');
    if(threats) threats.style.display = 'none';
    const markers = document.getElementById('threat-markers');
    if(markers) markers.innerHTML = '';

    // this runs for every mission, and EventBus has no unsubscribe: listening
    // again would do all of the below once more per mission played
    if(subscribed) return;
    subscribed = true;

    // (main.js also shows this over the view, until the player docks)
    EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => {
        logMessage(`OBJECTIVES COMPLETE — ${returnOrder()}`);
    });

    EventBus.subscribe(events.PLAYER_DAMAGED, ({ shields, maxShields, hull, maxHull }) => {
        updateBar('shield-bar', shields, maxShields);
        updateBar('hull-bar', hull, maxHull);
    });

    EventBus.subscribe(events.WEAPON_ENERGY_CHANGED, ({ energy, maxEnergy }) => {
        updateBar('laser-bar', energy, maxEnergy, false);
    });

    // warheads left, e.g. "MSL 6" or "TORP 4"; "NONE" for craft without launchers
    EventBus.subscribe(events.WARHEADS_CHANGED, ({ count, type } = {}) => {
        const el = document.getElementById('warhead-readout');
        if(!el) return;
        const short = { MISSILE: 'MSL', TORPEDO: 'TORP', ADV_MISSILE: 'ADV MSL', ADV_TORPEDO: 'ADV TORP', HEAVY_ROCKET: 'ROCKET' };
        el.textContent = type ? `${short[type] || type} ${count}` : 'NONE';
    });

    // a supply craft rearmed someone (Counter-Attack's Thor); CraftFSM posts
    // WARHEADS_CHANGED as well when it is the player
    EventBus.subscribe(events.WARHEADS_RELOADED, ({ designation, by, count } = {}) => {
        const text = `${String(designation).replace(/_/g, ' ')} REARMED BY ${String(by).replace(/_/g, ' ')} — ${count} WARHEADS`;
        logMessage(text);
        showToast(text);
    });

    // the player flies for the Empire: whoever is at war with it is the enemy
    // (sides.js), anyone else neutral
    EventBus.subscribe(events.SHIP_DESTROYED, ({ userId, designation, name, faction, killer, crashed, collidedWith } = {}) => {
        const label = String(designation || name || userId || 'UNKNOWN CONTACT').replace(/_/g, ' ');
        const side = { friendly: 'FRIENDLY', hostile: 'ENEMY', neutral: 'NEUTRAL' }[standing(faction)];
        logMessage(`${side} SHIP DESTROYED — ${label}${killerText({ killer, crashed, collidedWith })}`);
    });

    // a fighter of ours home aboard its carrier (ai/dockHome.js; an enemy's
    // is MissionObjectives' ENEMY RETREATED)
    EventBus.subscribe(events.SHIP_DEPARTED, ({ designation, faction, docked } = {}) => {
        if(!docked || standing(faction) === 'hostile') return;
        logMessage(`${String(designation).replace(/_/g, ' ')} DOCKED WITH ${String(docked).replace(/_/g, ' ')}`);
    });

    // applies the identified look (cargo readout + hostile/neutral/friendly name
    // color) — shared by TARGET_CHANGED (re-locking an already-identified ship)
    // and TARGET_IDENTIFIED (the moment a ship first gets identified)
    function applyIdentification(nameEl, faction, cargo) {
        const cargoEl = document.getElementById('target-cargo-readout');
        if(cargoEl) cargoEl.textContent = (cargo || 'None').toUpperCase();

        sideClass(nameEl, faction);
    }

    // hostile / friendly / neutral, and a battle's own sides in their CMD colour
    function sideClass(nameEl, faction) {
        nameEl.classList.remove('hostile', 'friendly', 'neutral', 'side-dimok', 'side-ripoblus', 'side-refugees');
        nameEl.classList.add(standing(faction));
        if(['DIMOK', 'RIPOBLUS', 'REFUGEES'].includes(faction)) nameEl.classList.add(`side-${faction.toLowerCase()}`);
    }

    // userId is now destructured from the event payload
    EventBus.subscribe(events.TARGET_CHANGED, ({ mesh, shields, maxShields, hull, maxHull, name, designation, userId, speed, identified, faction, cargo } = {}) => {
        const label = designation || name || userId;
        const nameEl = document.getElementById('target-name');
        if(nameEl) {
            nameEl.textContent = label || 'NO TARGET';
            nameEl.dataset.targetUserId = label ? (userId || designation || '') : '';

            if(label && identified) {
                applyIdentification(nameEl, faction, cargo);
            } else {
                nameEl.classList.remove('hostile', 'friendly', 'neutral', 'side-dimok', 'side-ripoblus', 'side-refugees');
                const cargoEl = document.getElementById('target-cargo-readout');
                if(cargoEl) cargoEl.textContent = label ? 'UNKNOWN' : '--';
            }
        }
        updateBar('target-shield-bar', shields || 0, maxShields || 1, false);
        updateBar('target-hull-bar', hull || 0, maxHull || 1, false);

        const speedEl = document.getElementById('target-speed-readout');
        if(speedEl) speedEl.textContent = mesh && mesh.disabled ? 'DISABLED'
            : (label && speed !== undefined) ? speed.toFixed(1) : '--';
    });

    const isCurrentTarget = (userId, designation) => {
        const nameEl = document.getElementById('target-name');
        const current = nameEl && nameEl.dataset.targetUserId;
        return !!current && (current === userId || current === designation);
    };

    // ion cannons have left a ship dead in space
    EventBus.subscribe(events.SHIP_DISABLED, ({ userId, designation } = {}) => {
        logMessage(`${designation || 'CONTACT'} DISABLED`);
        if(!isCurrentTarget(userId, designation)) return;
        const speedEl = document.getElementById('target-speed-readout');
        if(speedEl) speedEl.textContent = 'DISABLED';
    });

    // boarded and taken: it is on the boarders' side now
    EventBus.subscribe(events.SHIP_CAPTURED, ({ designation, faction } = {}) => {
        logMessage(`${designation || 'CONTACT'} CAPTURED`);
        const nameEl = document.getElementById('target-name');
        if(nameEl && isCurrentTarget(designation, designation)) {
            sideClass(nameEl, faction);
        }
    });

    // fires once a targeted ship is flown close enough to identify — see InspectionManager
    EventBus.subscribe(events.TARGET_IDENTIFIED, ({ userId, designation, faction, cargo }) => {
        const nameEl = document.getElementById('target-name');
        const currentTargetId = nameEl && nameEl.dataset.targetUserId;
        if(!currentTargetId || (currentTargetId !== userId && currentTargetId !== designation)) return;

        applyIdentification(nameEl, faction, cargo);

        // recorded in the comms log, but not popped as a toast — with several
        // ships already in range at mission start, cycling targets would
        // otherwise fire a toast per ship
        logMessage(`COMMAND: Contact identified — ${nameEl.textContent} confirmed ${faction || 'UNKNOWN'}.`);
    });

    // userId and designation both destructured, currentTargetId read from the element
    EventBus.subscribe(events.TARGET_DAMAGED, ({ shields, maxShields, hull, maxHull, userId, designation }) => {
        const nameEl = document.getElementById('target-name');
        const currentTargetId = nameEl && nameEl.dataset.targetUserId;
        if(currentTargetId && (currentTargetId === userId || currentTargetId === designation)) {
            updateBar('target-shield-bar', shields, maxShields);
            updateBar('target-hull-bar', hull, maxHull);
        }
    });
}

// The target computer's view. Its camera sits behind and a little above the
// target, in the target's own frame, far enough off for the whole ship to
// fit the view. It is placed once per drawn frame, after SceneManager has
// smoothed the ships between steps, so it is where the ship is drawn: placed
// per step it was a step out every other frame, and the target shook. It
// follows the ship's movement exactly and its turns with a lag, so a turn
// shows (TURN_FOLLOW: share of the lag made up per second, as a rate).
const VIEW_FROM = new THREE.Vector3(0, 0.2, 1).normalize();
const FIT = 0.85;          // its bounding sphere a little over the view: the ship itself fills it
const TURN_FOLLOW = 20;

// the target's bounds in its own space: unlike a world box, they don't
// change as it turns
function localBounds(target) {
    target.updateMatrixWorld(true);
    const toLocal = new THREE.Matrix4().getInverse(target.matrixWorld);
    const box = new THREE.Box3(), part = new THREE.Box3(), matrix = new THREE.Matrix4();
    target.traverse(child => {
        if (!child.isMesh || !child.geometry) return;
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        matrix.multiplyMatrices(toLocal, child.matrixWorld);
        box.union(part.copy(child.geometry.boundingBox).applyMatrix4(matrix));
    });
    return box;
}

export default class HUD {
    constructor(target, camera){
        this.camera = camera;
        this.target = null;
        if(target) this.acquireNewTarget(target);
    }

    acquireNewTarget = (target) => {
        this.target = target;
        const box = localBounds(target);
        if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
        this.center = box.getCenter(new THREE.Vector3());
        const radius = box.getSize(new THREE.Vector3()).length() / 2;
        const halfView = THREE.MathUtils.degToRad((this.camera && this.camera.fov || 60) / 2);
        // in the target's own units, which its scale turns into the world's
        const distance = FIT * radius / Math.sin(halfView);
        this.goal = this.center.clone().addScaledVector(VIEW_FROM, distance);
        this.snap = true;   // a new target: straight to it
    };

    getCurrentTarget = () => {
        return this.target;
    }

    clearTarget = () => {
        this.target = null;
    }

    // the view for this frame (SceneManager calls it after smoothing, before drawing)
    beforeDraw = (seconds = 0) => {
        const { camera, target } = this;
        if(!camera || !target || !this.goal) return;
        target.updateMatrixWorld(true);
        const centre = target.localToWorld(this.center.clone());
        const wanted = target.localToWorld(this.goal.clone()).sub(centre);
        // the camera's offset from the ship is kept from frame to frame and
        // turned toward where it should be: the ship's turns lag, its
        // movement doesn't, and the distance never changes
        if(this.snap || !this.offset) this.offset = wanted.clone();
        else this.offset.lerp(wanted, 1 - Math.exp(-TURN_FOLLOW * seconds)).setLength(wanted.length());
        this.snap = false;
        camera.position.copy(centre).add(this.offset);
        camera.lookAt(centre);
    };

    // the view is placed per drawn frame (beforeDraw), not per step
    update = () => {};
}
