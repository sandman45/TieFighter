import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { boxOf } from "../utils/shipBox.js";

// Fighters going home to their mothership, as the original's TIEs do (they
// have no hyperdrive: the go-home order flies them back to the ship they
// launched from). A withdrawing fighter (MissionWithdrawals) with `dockHome`,
// or with no hyperdrive, flies to the hangar under its carrier: the ship a
// config's `dockAt` names, else the one it launched from (MissionArrivals'
// launchedFrom), else the nearest mothership of its side. If that one is
// destroyed it makes for another; with none left, it withdraws as before.
// Docked, it leaves the battle: SHIP_DEPARTED with `docked`.

export const MOTHERSHIPS = ['ISD', 'VSD', 'FRIGATE', 'ESCORT_CARRIER'];
export const LAUNCH_DROP = 18;   // the hangar: this far below the hull's box
const DOCKED_RANGE = 12;          // this near the hangar point: aboard

const inBattle = ship => !!ship && ship.hull > 0 && ship.arrived !== false && !ship.jumping && ship.visible !== false;

// the carrier it goes home to, or null
export function carrierFor(scene, ship, config = {}) {
    const ours = other => other !== ship && other.faction === ship.faction && inBattle(other);
    for (const designation of [config.dockAt, ship.launchedFrom]) {
        const named = designation && scene.children.find(other => other.designation === designation);
        if (named && ours(named)) return named;
    }
    let nearest = null;
    scene.children.filter(other => ours(other) && MOTHERSHIPS.includes(other.name)).forEach(other => {
        if (!nearest || other.position.distanceTo(ship.position) < nearest.position.distanceTo(ship.position)) nearest = other;
    });
    return nearest;
}

// where a craft goes aboard: under the middle of its hull
export function hangarOf(carrier) {
    const box = boxOf(carrier);
    return box.getCenter(new THREE.Vector3()).setY(box.min.y - LAUNCH_DROP);
}

// fly(point, throttle): the pilot's own step of flight. update() flies one
// step home and says whether it has a carrier to go to (false: there is none,
// withdraw as before); once aboard, `docked` is set and it does nothing more.
export function createDockHome({ scene, ship, config = {}, fly }) {
    let carrier = null;
    const home = {
        docked: false,
        carrier: () => carrier,
        update() {
            if (home.docked) return true;
            if (!inBattle(carrier) || carrier.faction !== ship.faction) carrier = carrierFor(scene, ship, config);
            if (!carrier) return false;
            const hangar = hangarOf(carrier);
            const range = ship.position.distanceTo(hangar);
            // slowing as it comes in, as the shuttle does on its approach
            fly(hangar, range < 60 ? 0.3 : range < 200 ? 0.6 : 1);
            if (range < DOCKED_RANGE) {
                home.docked = true;
                ship.dockedWith = carrier.designation;
                ship.visible = false;
                ship.arrived = false;
                EventBus.post(events.SHIP_DEPARTED, {
                    designation: ship.designation, name: ship.name, faction: ship.faction, docked: carrier.designation,
                });
            }
            return true;
        },
    };
    return home;
}
