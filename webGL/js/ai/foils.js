import { isEnemy } from "./shipContact.js";

// An X-wing's S-foils and a B-wing's wings, as their pilots use them: folded
// in hyperspace and until their first attack run, then open for as long as there
// is an enemy in the battle, and folded again to retreat, before the jump out. ModelLoader gives a pilot its craft's ({ open, fold, folded });
// a craft whose wings don't move has these.
export const NO_FOILS = { open() {}, fold() {}, folded: () => true };

export const FOILS_RANGE = 750;   // from the target: an attack run begins (InterceptorFSM's WARHEAD_RUN_RANGE)
export const FOLD_AFTER = 4;      // seconds with no enemy left in the battle before they are folded again

// is there any enemy left here: a ship of any size, whoever is after it
export const enemiesAbout = (scene, ship) => scene.children.some(other => other !== ship && other.hull > 0
    && other.arrived !== false && !other.jumping && isEnemy(ship.faction, other));
