import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";

// Flight groups that break off and leave, as the original's withdraw orders
// (Battle 2's Dimok and Ripoblus, driven off rather than destroyed): a ship
// config's `withdraw` is a trigger (missionTriggers.js), and once it is met
// the ship is set `withdraw` (a fighter's pilot breaks off and jumps out:
// ModelLoader) and `goHome` (a CraftFSM craft jumps out). One still waiting
// to arrive calls its attack off: it never comes, and counts as gone
// (SHIP_DEPARTED), as a craft that fled. A scene subject, after MissionArrivals.
export default ({ ships, configs, triggers, arrivals }) => {
    const pending = configs.filter(config => config.withdraw)
        .map(config => ({ config, ship: ships.find(mesh => mesh.designation === config.designation) }))
        .filter(entry => entry.ship);

    function update() {
        for (let i = 0; i < pending.length; i++) {
            const { config, ship } = pending[i];
            if (!triggers.met(config.withdraw)) continue;
            pending.splice(i--, 1);
            if (!(ship.hull > 0)) continue;
            if (arrivals && arrivals.cancel(ship.designation)) {
                EventBus.post(events.SHIP_DEPARTED, { designation: ship.designation, name: ship.name, faction: ship.faction });
                continue;
            }
            ship.withdraw = true;
            ship.goHome = true;
        }
    }

    return { update };
};
