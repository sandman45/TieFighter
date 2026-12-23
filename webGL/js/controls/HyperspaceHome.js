import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { perSecond } from "../data/handling.js";

// Ending a mission by jumping home, as the original's missions without a
// mothership end (Battle 1's gunboat missions: "You may remain and help with
// the second wave or hyperspace home"): once the primary goals are met, or
// the mission has failed, G jumps the player out (Hyperspace.depart) and the
// debrief follows. The same interface as DockingManager (update, attemptDock),
// for FlyControls' G key; the prompt is the dock's, with its own words.

export default ({ playerMesh, flyControls, hyperspace }) => {
    const promptElement = document.getElementById('dock-prompt');
    let objectivesMet = false;
    let failed = false;
    let jumped = false;

    EventBus.subscribe(events.MISSION_OBJECTIVES_MET, () => { objectivesMet = true; });
    EventBus.subscribe(events.MISSION_FAILED, () => { failed = true; });

    function isEligible() {
        return (objectivesMet || failed) && !jumped && playerMesh.hull > 0
            && playerMesh.arrived !== false && !playerMesh.jumping;
    }

    function update() {
        if(!promptElement) return;
        const show = isEligible();
        if(show && promptElement.dataset.mode !== 'hyperspace') {
            promptElement.dataset.mode = 'hyperspace';
            promptElement.innerHTML = 'PRESS <span class="key">G</span> TO HYPERSPACE HOME';
        }
        promptElement.style.visibility = show ? 'visible' : 'hidden';
    }

    function attemptDock() {
        if(!isEligible()) return;
        jumped = true;
        if(promptElement) promptElement.style.visibility = 'hidden';
        const result = failed ? events.MISSION_FAILED_RETURNED : events.MISSION_COMPLETE;
        const speed = perSecond(flyControls && flyControls.speed !== undefined ? flyControls.speed : 0);
        if(hyperspace) hyperspace.depart(playerMesh, { speed }, () => EventBus.post(result));
        else EventBus.post(result);
    }

    return { update, attemptDock };
};
