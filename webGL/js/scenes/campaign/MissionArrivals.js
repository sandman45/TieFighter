import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../../eventBus/EventBus.js";
import events from "../../eventBus/events.js";
import { perSecond } from "../../data/handling.js";
import { faceToward } from "../../sceneSubjects/Hyperspace.js";
import { boxOf } from "../../utils/shipBox.js";

// Ships that join a mission part way through, as the original's flight groups
// do: a ship config's `arrival` is a trigger (missionTriggers.js), and the
// ship waits out of the battle (hidden, arrived false) until it is met, then
// comes out of hyperspace at its position, flying toward `arrival.toward`
// (a designation or an [x, y, z] point; the middle of the map if left out).
// Ships the same trigger brings in come a moment apart.
const STAGGER = 0.35;   // seconds between the ships of one trigger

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

    function pointOf(toward, ship) {
        if (Array.isArray(toward)) return new THREE.Vector3(...toward);
        if (typeof toward === 'string') {
            const other = scene && scene.children.find(child => child.designation === toward);
            if (other) return boxOf(other).getCenter(new THREE.Vector3());
        }
        return new THREE.Vector3(0, ship.position.y, 0);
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
        faceToward(ship, pointOf(config.arrival.toward, ship));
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

    return { update, waiting: () => waiting.map(({ ship }) => ship.designation) };
};
