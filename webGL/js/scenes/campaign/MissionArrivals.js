import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { perSecond } from "../../data/handling.js";
import { faceToward } from "../../sceneSubjects/Hyperspace.js";
import { boxOf } from "../../utils/shipBox.js";
import { hasHyperdrive } from "../../data/shipStats.js";
import { MOTHERSHIPS, LAUNCH_DROP } from "../../ai/dockHome.js";

// Ships that join a mission part way through, as the original's flight groups
// do: a ship config's `arrival` is a trigger (missionTriggers.js), and the
// ship waits out of the battle (hidden, arrived false) until it is met, then
// comes out of hyperspace at its position, flying toward `arrival.toward`
// (a designation or an [x, y, z] point; the middle of the map if left out).
// Ships the same trigger brings in come a moment apart. With `appear: true`
// it is simply there, no jump (mines a transport has laid).
const STAGGER = 0.35;   // seconds between the ships of one trigger
// A craft with no hyperdrive (the TIEs) can't jump in: it launches from a
// mothership of its side instead, out from under the hull (the hangar), already
// headed for `toward`. The mothership is the player's dock ship if that is its
// side (dockRank), else the nearest Star Destroyer (ISD or VSD), frigate or
// escort carrier of its side; with
// none there it jumps in after all.
// (the hangar, LAUNCH_DROP below the hull's box, is where they dock again: ai/dockHome.js)
const LAUNCH_GAP = 14;   // between craft launched together
// No craft comes out on top of another: one whose place is taken (by a craft
// in the battle, or one still coming out of hyperspace there) moves along,
// one side then the other, to the first free one
const CLEAR = 4;          // between the hulls
const PLACES = 24;        // tried before giving up and coming out as it was

export default ({ ships, configs, triggers, hyperspace, scene }) => {
    const waiting = [];
    configs.forEach(config => {
        if (!config.arrival) return;
        const ship = ships.find(mesh => mesh.designation === config.designation);
        if (!ship) return;
        ship.visible = false;
        ship.arrived = false;
        waiting.push({ ship, config });
    });

    // places promised to ships still in hyperspace: { ship, point, reach }
    let coming = [];
    const inTheBattle = ship => ship.designation && ship.hull > 0 && ship.arrived !== false && !ship.jumping && !ship.observer;
    const reachOf = ship => boxOf(ship).getSize(new THREE.Vector3()).length() / 2;

    function clearPlace(ship, point, sideways, mother) {
        const reach = reachOf(ship);
        coming = coming.filter(entry => entry.ship.jumping);
        const others = scene ? scene.children.filter(other => other !== ship && other !== mother && inTheBattle(other)) : [];
        const boxes = others.map(other => boxOf(other).expandByScalar(CLEAR + reach));
        const taken = at => boxes.some(box => box.containsPoint(at))
            || coming.some(entry => entry.ship !== ship && entry.point.distanceTo(at) < entry.reach + reach + CLEAR);
        const step = Math.max(LAUNCH_GAP, 2 * reach + CLEAR);
        for (let i = 0; i <= PLACES; i++) {
            const at = point.clone().addScaledVector(sideways, (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step);
            if (!taken(at)) return at;
        }
        return point;
    }

    function pointOf(toward, ship) {
        if (Array.isArray(toward)) return new THREE.Vector3(...toward);
        if (typeof toward === 'string') {
            const other = scene && scene.children.find(child => child.designation === toward);
            if (other) return boxOf(other).getCenter(new THREE.Vector3());
        }
        return new THREE.Vector3(0, ship.position.y, 0);
    }

    function mothershipFor(ship) {
        if (!scene) return null;
        const ours = scene.children.filter(other => other !== ship && other.faction === ship.faction
            && other.hull > 0 && other.arrived !== false && !other.jumping);
        const docks = ours.filter(other => other.dockRank !== undefined).sort((a, b) => a.dockRank - b.dockRank);
        if (docks.length) return docks[0];
        let nearest = null;
        ours.filter(other => MOTHERSHIPS.includes(other.name)).forEach(other => {
            if (!nearest || other.position.distanceTo(ship.position) < nearest.position.distanceTo(ship.position)) nearest = other;
        });
        return nearest;
    }

    function bringIn({ ship, config }, index) {
        if (!(ship.hull > 0)) return;
        // near: { target, distance } comes out that far from a craft that
        // moves about (Counter-Attack's Thor, to the bomber it rearms), on
        // the side of its own position
        const near = config.arrival.near;
        const other = near && scene && scene.children.find(child => child.designation === near.target);
        if (other) {
            const centre = boxOf(other).getCenter(new THREE.Vector3());
            const away = ship.position.clone().sub(centre).setLength(near.distance || 400);
            ship.position.copy(centre).add(away);
        }
        // (arrival.from: launched from that carrier, while it is in the battle)
        const named = config.arrival.from && scene && scene.children.find(other => other.designation === config.arrival.from
            && other.faction === ship.faction && other.hull > 0 && other.arrived !== false && !other.jumping);
        const mother = named || (!config.arrival.near && !hasHyperdrive(ship.name) && mothershipFor(ship));
        if (mother) {
            const box = boxOf(mother);
            const centre = box.getCenter(new THREE.Vector3());
            const side = index % 2 ? -1 : 1;
            const sideways = new THREE.Vector3(1, 0, 0).applyQuaternion(mother.quaternion).setY(0).normalize();
            ship.position.copy(centre).setY(box.min.y - LAUNCH_DROP)
                .addScaledVector(sideways, side * Math.ceil(index / 2) * LAUNCH_GAP);
            ship.position.copy(clearPlace(ship, ship.position, sideways, mother));
            // (level: up or down only once out from under the hull)
            faceToward(ship, pointOf(config.arrival.toward, ship).setY(ship.position.y));
            ship.visible = true;
            ship.arrived = true;
            ship.launchedFrom = mother.designation;
            EventBus.post(events.SHIP_ARRIVED, { designation: ship.designation, name: ship.name, faction: ship.faction, launchedFrom: mother.designation });
            return;
        }
        if (config.arrival.appear) {
            ship.visible = true;
            ship.arrived = true;
            EventBus.post(events.SHIP_ARRIVED, { designation: ship.designation, name: ship.name, faction: ship.faction });
            return;
        }
        faceToward(ship, pointOf(config.arrival.toward, ship));
        ship.position.copy(clearPlace(ship, ship.position, new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quaternion)));
        coming.push({ ship, point: ship.position.clone(), reach: reachOf(ship) });
        // fighters keep flying when they come out; big ships brake to their cruise
        const speed = perSecond((config.speed || 0) * (config.arrival.throttle === undefined ? 1 : config.arrival.throttle));
        hyperspace.arrive(ship, { speed, delay: index * STAGGER }, () => {
            EventBus.post(events.SHIP_ARRIVED, { designation: ship.designation, name: ship.name, faction: ship.faction });
        });
    }

    function update() {
        const due = waiting.filter(entry => triggers.met(entry.config.arrival.when));
        due.forEach((entry, index) => {
            waiting.splice(waiting.indexOf(entry), 1);
            bringIn(entry, index);
        });
    }

    // called off before it came (MissionWithdrawals): true if it was waiting
    function cancel(designation) {
        const index = waiting.findIndex(({ ship }) => ship.designation === designation);
        if (index < 0) return false;
        waiting.splice(index, 1);
        return true;
    }

    return { update, cancel, waiting: () => waiting.map(({ ship }) => ship.designation) };
};
