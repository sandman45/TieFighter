import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { hasHyperdrive } from "../../data/shipStats.js";
import { perSecond } from "../../data/handling.js";

// Flight groups that break off and leave, as the original's withdraw orders
// (Battle 2's Dimok and Ripoblus, driven off rather than destroyed): a ship
// config's `withdraw` is a trigger (missionTriggers.js), and once it is met
// the ship is set `withdraw` (a fighter's pilot breaks off and jumps out:
// ModelLoader) and `goHome` (a CraftFSM craft jumps out). One still waiting
// to arrive calls its attack off: it never comes, and counts as gone
// (SHIP_DEPARTED), as a craft that fled. A ship with no pilot (a Star
// Destroyer holding station) jumps out itself, by hyperspace.
//
// A carrier (an ISD, say) with `recall` (a trigger) calls home every fighter
// it launched (launchedFrom, or arrival.from naming it) once that is met:
// each is set to withdraw, and a TIE, with no hyperdrive, docks with it
// (ai/dockHome.js); those not yet launched never are. With `jumpWhenAboard`
// it jumps out once they are all aboard, or destroyed.
// A scene subject, after MissionArrivals.
export default ({ ships, configs, triggers, arrivals, hyperspace }) => {
    const shipNamed = designation => ships.find(mesh => mesh.designation === designation);
    const pending = configs.filter(config => config.withdraw)
        .map(config => ({ config, ship: shipNamed(config.designation) }))
        .filter(entry => entry.ship);
    const carriers = configs.filter(config => config.recall)
        .map(config => ({ config, ship: shipNamed(config.designation), called: false, gone: false }))
        .filter(entry => entry.ship);

    // its fighters: launched from it, or to be
    const fightersOf = designation => ships.filter(ship => ship.launchedFrom === designation
        || configs.some(config => config.designation === ship.designation && config.arrival && config.arrival.from === designation));
    const inBattle = ship => ship.hull > 0 && ship.arrived !== false;

    // leave: a ship with a pilot is told to (its pilot jumps or docks), one
    // without jumps itself
    function leave(ship, config) {
        ship.withdraw = true;
        ship.goHome = true;
        if (ship.piloted || !hyperspace || !hasHyperdrive(ship.name) || ship.jumping) return;
        hyperspace.depart(ship, { speed: perSecond(config.speed || 0.3) }, () => {
            EventBus.post(events.SHIP_DEPARTED, { designation: ship.designation, name: ship.name, faction: ship.faction });
        });
    }

    function recall(entry) {
        const { config, ship } = entry;
        if (!entry.called && triggers.met(config.recall)) {
            entry.called = true;
            fightersOf(ship.designation).forEach(fighter => {
                if (arrivals && arrivals.cancel(fighter.designation)) {
                    // never launched: still aboard
                    EventBus.post(events.SHIP_DEPARTED, { designation: fighter.designation, name: fighter.name, faction: fighter.faction, docked: ship.designation });
                    return;
                }
                if (inBattle(fighter)) { fighter.withdraw = true; fighter.goHome = true; }
            });
        }
        if (entry.called && config.jumpWhenAboard && !entry.gone && inBattle(ship) && !ship.jumping
            && !fightersOf(ship.designation).some(inBattle)) {
            entry.gone = true;
            leave(ship, config);
        }
    }

    function update() {
        carriers.forEach(recall);
        for (let i = 0; i < pending.length; i++) {
            const { config, ship } = pending[i];
            if (!triggers.met(config.withdraw)) continue;
            pending.splice(i--, 1);
            if (!(ship.hull > 0)) continue;
            if (arrivals && arrivals.cancel(ship.designation)) {
                EventBus.post(events.SHIP_DEPARTED, { designation: ship.designation, name: ship.name, faction: ship.faction });
                continue;
            }
            leave(ship, config);
        }
    }

    return { update };
};
