import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";

// A warhead fired back at whoever hits it: the original's Mine Type C, "one
// warhead launched when attacked" (STRINGS.DAT 316). A ship config's
// `retaliate: true`, with warheads fitted (`warhead`, `launchers`): each hit
// by a craft within RANGE launches one at it, REST steps apart, until the
// warheads are gone.

const RANGE = 600;     // ours: about a missile's lock on a transport
const QUALITY = 5;     // a full lock, as the original's AI fires with
const REST = 60;       // steps between two launches

// (EventBus has no unsubscribe: an earlier mission's mines still hear hits,
// but nothing updates them any more)
export function createRetaliation({ scene, modelGroup, warheads }) {
    let rest = 0;
    let attacker = null;

    EventBus.subscribe(events.SHOT_HIT, ({ shooterId, designation } = {}) => {
        if(designation !== modelGroup.designation || !shooterId) return;
        attacker = scene.children.find(child => child.userId === shooterId) || attacker;
    });

    function update() {
        if(rest > 0) { rest--; return; }
        if(!attacker || !warheads || !(modelGroup.warheads > 0) || !(modelGroup.hull > 0)
            || modelGroup.arrived === false) return;
        const target = attacker;
        attacker = null;
        if(!(target.hull > 0) || target.arrived === false || target.jumping) return;
        if(target.position.distanceTo(modelGroup.position) > RANGE) return;
        if(warheads.launch(modelGroup, target, QUALITY)) rest = REST;
    }

    return { update };
}
