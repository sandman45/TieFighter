import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { dockName } from "../HUD/hud.js";

// When the dock ship itself is destroyed there is nothing left to dock at, and
// no way to end the mission by flying home (see DockingManager, which handles
// every other failure by letting the player return and dock). The player is
// stranded: main.js says so over the view for a few seconds, then shows the
// debrief. Their craft is not destroyed.
let latestRunId = 0;   // EventBus has no unsubscribe: only the latest mission's counts

export default ({ playerMesh, isdDesignation }) => {
    const runId = ++latestRunId;
    let stranded = false;

    EventBus.subscribe(events.MISSION_FAILED, ({ designation }) => {
        if(runId !== latestRunId || stranded || !isdDesignation || designation !== isdDesignation || playerMesh.hull <= 0) return;
        stranded = true;
        EventBus.post(events.PLAYER_STRANDED, { designation: playerMesh.designation, dock: isdDesignation, dockName: dockName() });
    });
};
