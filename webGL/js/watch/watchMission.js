// A mission as the mission builder's WATCH runs it: nobody at the controls,
// the battle seen from above (WatchView.js).
//
// The game still wants a player (the HUD, the objectives, docking), so the
// player becomes an OBSERVER: a copy of the player's craft that is never
// there (arrived false, hidden: it can't be hit, targeted or rammed; set by
// MissionOne). The player's own craft stays in the battle, flown by a computer
// pilot, and stands in for the player (`standIn`), so the computer pilots that
// go for "the player" (shipContact.js#findPlayer) go for it, as they would in
// the mission.

import { sizeClass } from '../data/shipStats.js';

export const OBSERVER = 'OBSERVER';

// orders a craft already has, which its pilot follows
const ORDERS = ['route', 'patrol', 'board', 'rearm', 'waitFirst', 'attackTarget', 'disableTarget', 'dogfight', 'wingman', 'drone', 'hunt'];
const hasOrders = config => ORDERS.some(order => config[order] !== undefined);

export function watchConfig(mission) {
    const watched = JSON.parse(JSON.stringify(mission));
    const lists = [watched.imperials || [], watched.rebels || []];
    const all = lists.flat();
    const list = lists.find(ships => ships.some(ship => ship.playerName));
    if (!list) return watched;
    const player = list.find(ship => ship.playerName);
    const observer = { ...JSON.parse(JSON.stringify(player)), designation: OBSERVER, userId: OBSERVER, observer: true };

    // the player's craft, now a computer's, at the mission's targets: attack
    // runs (with its warheads) when any is a big one, else a dogfight that hunts them first
    delete player.playerName;
    player.standIn = true;
    if (!hasOrders(player)) {
        const targets = ((watched.objectives || {}).destroyDesignations || [])
            .filter(designation => all.some(ship => ship.designation === designation));
        // (runs at all of them once any is bigger than a fighter: the shuttles among Counter-Attack's cargo craft too)
        const big = targets.some(designation => sizeClass(all.find(ship => ship.designation === designation).name) > 0);
        if (big) player.attackTarget = targets;
        else {
            player.dogfight = true;
            if (targets.length) player.hunt = targets;
        }
    }

    list.push(observer);
    watched.player = { ...(watched.player || {}), designation: OBSERVER, playerName: observer.playerName };
    watched.watch = true;
    return watched;
}
