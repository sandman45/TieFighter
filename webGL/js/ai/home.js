// Where a craft of the player's side goes once it has nothing left to attack:
// to the ship the player docks at (MissionOne marks it `dockRank` 0, and a
// fallback dock 1: Counter-Attack's Fogger, then the Hammer), or, with none of
// those about, to the nearest Star Destroyer of its side; it holds station
// beside it, off its hull. Null when there is nowhere to go (then the craft
// keeps to its own station, as before).
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { findPlayer } from './shipContact.js';
import { boxOf } from '../utils/shipBox.js';
import { sizeClass, isStarDestroyer } from '../data/shipStats.js';

const STATION_GAP = 60;   // this far out from the hull's box
const STATION_RISE = 25;  // every other one this far above, the rest below

const present = ship => !!ship && ship.hull > 0 && ship.arrived !== false && !ship.jumping;

export function homeShip(scene, ship) {
    const player = findPlayer(scene);
    if(!player || !ship.faction || ship.faction !== player.faction) return null;
    const ours = scene.children.filter(other => other !== ship && present(other) && other.faction === ship.faction);
    const docks = ours.filter(other => other.dockRank !== undefined).sort((a, b) => a.dockRank - b.dockRank);
    if(docks.length) return docks[0];
    let nearest = null;
    ours.filter(other => isStarDestroyer(other.name)).forEach(isd => {
        if(!nearest || isd.position.distanceTo(ship.position) < nearest.position.distanceTo(ship.position)) nearest = isd;
    });
    return nearest;
}

// the craft of its side that may hold station (fighters, not the player),
// in a fixed order, so each keeps its own place
function holders(scene, ship) {
    return scene.children
        .filter(other => present(other) && other.faction === ship.faction && !other.playerName
            && other.designation && sizeClass(other.name) === 0)
        .sort((a, b) => (a.designation < b.designation ? -1 : a.designation > b.designation ? 1 : 0));
}

// its own place beside the home ship, off the hull: the holders spread evenly
// in a ring about it, alternately a little above and below, so two or more
// holding station there don't pile up in one spot
export function stationBy(home, ship, scene = null) {
    const box = boxOf(home);
    const centre = box.getCenter(new THREE.Vector3());
    const reach = box.getSize(new THREE.Vector3()).length() / 2 + STATION_GAP;
    const list = scene ? holders(scene, ship) : [];
    const slot = list.indexOf(ship);
    if(slot < 0) {
        // on its own side of it
        const out = ship.position.clone().sub(centre);
        if(out.lengthSq() < 1e-6) out.set(1, 0, 0);
        return centre.addScaledVector(out.normalize(), reach);
    }
    const angle = (slot / list.length) * Math.PI * 2;
    const rise = (slot % 2 ? -1 : 1) * STATION_RISE;
    return centre.add(new THREE.Vector3(Math.cos(angle) * reach, rise, Math.sin(angle) * reach));
}
