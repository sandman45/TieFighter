import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { showToast } from "../HUD/hud.js";

// The freighter convoy doesn't sit in the system for the whole mission — it
// hyperspaces in ARRIVE_DELAY seconds into the mission (on the mission clock,
// so pausing holds it; each posts SHIP_ARRIVED, for the radio's triggers), and jumps back out
// DEPART_DELAY seconds after TYDERIAN finishes boarding and sets off for home
// (SHUTTLE_LEFT_TRANSPORT, see ShuttleFSM). If the transport being boarded is
// destroyed, the rest run for it. Losing any other transport doesn't scare them
// off: the one to board would leave too, and the mission could not be finished.
// Transports have no FSM of their own (ModelLoader explicitly skips creating
// one for the TRANSPORT model), so this is what actually drives their
// arrival/departure rather than any per-ship logic.
const ARRIVE_DELAY = 60;    // seconds; counted frame by frame, so pausing holds it
const DEPART_DELAY = 15;   // seconds; counted frame by frame, so pausing holds it
const FLEE_DELAY = 3;      // seconds from the boarded transport's loss to the first jump
const STAGGER = 0.4;       // seconds between one transport's jump and the next

export default ({ transports, escortTrigger, boardedTransport, hyperspace }) => {
    let waited = 0;
    let arrived = false;
    let departed = false;
    let departIn = null;   // seconds left once the shuttle is away or the convoy is fleeing
    let fleeing = false;
    let lastTime = null;

    transports.forEach(mesh => {
        mesh.visible = false;
        mesh.arrived = false;
    });

    EventBus.subscribe(events.SHUTTLE_LEFT_TRANSPORT, ({ designation }) => {
        if(departIn !== null || designation !== escortTrigger) return;
        departIn = DEPART_DELAY;
    });

    EventBus.subscribe(events.SHIP_DESTROYED, ({ designation }) => {
        if(departed || !designation || designation !== boardedTransport) return;
        fleeing = true;
        departIn = departIn === null ? FLEE_DELAY : Math.min(departIn, FLEE_DELAY);
    });

    function depart() {
        departed = true;
        showToast(fleeing
            ? 'TRANSPORT LOST — FREIGHTER CONVOY FLEEING TO HYPERSPACE'
            : 'FREIGHTER CONVOY DEPARTING — TRANSFER COMPLETE');
        transports.filter(mesh => mesh.hull > 0).forEach((mesh, i) => {
            hyperspace.depart(mesh, { delay: i * STAGGER }, () => {
                EventBus.post(events.SHIP_DEPARTED, {
                    designation: mesh.designation,
                    name: mesh.name,
                    faction: mesh.faction,
                });
            });
        });
    }

    function update(elapsedTime) {
        const dt = lastTime === null ? 0 : Math.min(0.1, Math.max(0, elapsedTime - lastTime));
        lastTime = elapsedTime;

        if(departIn !== null && !departed) {
            departIn -= dt;
            if(departIn <= 0) depart();
        }

        if(arrived || departed) return;
        waited += dt;
        if(waited < ARRIVE_DELAY) return;
        arrived = true;
        showToast('FREIGHTER CONVOY DETECTED — MULTIPLE CONTACTS INBOUND');
        // no speed given: they brake to a stop
        transports.forEach((mesh, i) => hyperspace.arrive(mesh, { delay: i * STAGGER }, () => {
            EventBus.post(events.SHIP_ARRIVED, { designation: mesh.designation, name: mesh.name, faction: mesh.faction });
        }));
    }

    return { update };
};
