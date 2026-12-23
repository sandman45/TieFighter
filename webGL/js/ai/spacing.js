import { sizeClass } from "../data/shipStats.js";
import { noseOf } from "../controls/flight.js";
import { jinked } from "./evasion.js";

// Keeping fighters of one side apart. Without it two after the same enemy (or
// making the same run on a capital ship) fly the same course into each other
// and stay merged. Every computer pilot's fly() goes through `spaced`, and the
// dogfighters share their enemies out with `chase` and `takenByOther`.

export const SEPARATION = 20;   // a fighter of its own side this near: turn away from it
const BREAK_AWAY = 80;          // ahead and to the side, this far, while too near
// an enemy a fighter of its own side is already after counts as this much
// further off, so they split up when there are enemies enough
export const TAKEN = 250;

// and where they will be this many steps on, at their speeds: two closing
// head-on cross the gap faster than they can turn, so they turn on that
const LOOK_AHEAD = 20;

const flying = ship => ship.hull > 0 && ship.visible !== false && ship.arrived !== false && !ship.jumping;
const ahead = ship => ship.position.clone()
    .addScaledVector(noseOf(ship), ((ship.userData.flight && ship.userData.flight.speed) || 0) * LOOK_AHEAD);

// the way away from the nearest fighter of its own side within `range` (now,
// or as they are going), or null
export function crowding(scene, ship, range = SEPARATION) {
    const mine = ahead(ship);
    let nearest = null, closest = range, away = null;
    scene.children.forEach(other => {
        if(other === ship || !other.faction || other.faction !== ship.faction || !flying(other)) return;
        if(sizeClass(other.name) !== 0) return;   // fighters: the hull of a capital ship is shipContact's
        const now = other.position.distanceTo(ship.position);
        if(now > range + 4 * range) return;       // (too far to meet within the look ahead)
        const theirs = ahead(other);
        const later = theirs.distanceTo(mine);
        const d = Math.min(now, later);
        if(d < closest) {
            nearest = other; closest = d;
            // away from it as it is, or as it will be if that is nearer
            away = now <= later ? ship.position.clone().sub(other.position) : mine.clone().sub(theirs);
        }
    });
    if(!nearest) return null;
    // right on top of each other: the later in the scene goes right, the other left
    if(away.lengthSq() < 1e-6) away.set(scene.children.indexOf(ship) > scene.children.indexOf(nearest) ? 1 : -1, 0, 0);
    return away.normalize();
}

// where to fly instead of `point` (a point, or a ship) while too near one of
// its own: ahead and away from it; otherwise `point` itself
export function spaced(scene, ship, point, range = SEPARATION) {
    if(!ship.faction || sizeClass(ship.name) !== 0) return point;
    const away = crowding(scene, ship, range);
    // (an ace under the guns of one on its tail weaves: ai/evasion.js)
    if(!away) return jinked(scene, ship, point);
    return ship.position.clone().addScaledVector(noseOf(ship), BREAK_AWAY).addScaledVector(away, BREAK_AWAY);
}

// what a fighter is after, for the others of its side to see (null: nothing)
export function chase(ship, target) {
    ship.userData.chasing = target || null;
}

// another fighter of the same side already after `target`
export function takenByOther(scene, ship, target) {
    return scene.children.some(other => other !== ship && other.userData && other.userData.chasing === target
        && other.faction === ship.faction && flying(other));
}
