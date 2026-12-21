import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { boxOf } from "../utils/shipBox.js";

const DOCK_RANGE = 150;
export const DOCK_THROTTLE_THRESHOLD = 0.15;   // the ship's speed, which may lag behind its throttle

function getBoxCenter(mesh) {
    const box = boxOf(mesh);
    const center = new THREE.Vector3();
    box.getCenter(center);
    return center;
}

// reach: when given, how near the dock ship's hull (its box) the player must
// be, rather than DOCK_RANGE from its centre: for a station wider than that
// fallback: { mesh, designation, onSwitch } a second dock ship for when the
// first is lost (Counter-Attack: the frigate Fogger, then the ISD Hammer that
// comes to recover the TIEs): the player docks there once it has arrived
export default ({ playerMesh, targetMesh, flyControls, isdDesignation, reach = null, fallback = null }) => {
    if(fallback && fallback.mesh) {
        EventBus.subscribe(events.SHIP_ARRIVED, ({ designation } = {}) => {
            if(designation !== fallback.designation || (targetMesh && targetMesh.hull > 0)) return;
            targetMesh = fallback.mesh;
            if(fallback.onSwitch) fallback.onSwitch();
        });
    }
    const promptElement = document.getElementById('dock-prompt');
    let objectivesMet = false;
    // a failure that leaves the ISD itself intact (e.g. losing the shuttle or
    // the transport) still lets the player fly home and dock — that return
    // trip is what actually ends the mission, rather than cutting straight
    // to the debrief screen. Losing the ISD is handled separately (see
    // MissionFailureManager) since there's nothing left to dock at.
    let failed = false;
    let docked = false;

    EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => {
        objectivesMet = true;
    });

    EventBus.subscribe(events.MISSION_FAILED, ({ designation }) => {
        if(designation === isdDesignation) return;
        failed = true;
    });

    function isEligible() {
        // (nor at a ship that has yet to arrive: Red Alert's Hammer)
        if((!objectivesMet && !failed) || docked || !targetMesh || playerMesh.hull <= 0 || targetMesh.hull <= 0
            || targetMesh.arrived === false) return false;
        const near = reach !== null
            ? boxOf(targetMesh).distanceToPoint(playerMesh.position) < reach
            : playerMesh.position.distanceTo(getBoxCenter(targetMesh)) < DOCK_RANGE;
        return near && flyControls.speed <= DOCK_THROTTLE_THRESHOLD;
    }

    function update() {
        if(promptElement) {
            promptElement.style.visibility = isEligible() ? 'visible' : 'hidden';
        }
    }

    function attemptDock() {
        if(!isEligible()) return;
        docked = true;
        if(promptElement) promptElement.style.visibility = 'hidden';
        EventBus.post(failed ? events.MISSION_FAILED_RETURNED : events.MISSION_COMPLETE);
    }

    return { update, attemptDock };
};
