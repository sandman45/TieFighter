import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import FiniteStateMachine from "./FiniteStateMachine.js";
import { flyToward, flightOf } from "../controls/pilot.js";

// A remote target drone for the academy's gunnery and warhead training
// (modelConfiguration.drone): it never fires. With no `route` it holds its
// station; with one (a list of points, [x, y, z]) it flies round them in a
// loop on the same flight model as every other computer pilot, at `throttle`
// (a share of its top speed, default a half).

export const ARRIVE = 25;   // this near a point of the route, it goes on to the next

export default ({ modelGroup, modelConfiguration, collisionManager }) => {
    const route = (modelConfiguration.route || []).map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const top = modelConfiguration.speed;
    const throttle = modelConfiguration.throttle === undefined ? 0.5 : modelConfiguration.throttle;
    let next = 0;

    // not flying while hidden (brought in later), jumping, or destroyed
    const idle = () => modelGroup.arrived === false || modelGroup.jumping || modelGroup.hull <= 0;

    return new FiniteStateMachine({
        hold: {
            enter: () => { flightOf(modelGroup, top).speed = 0; },
            update: () => {},
        },
        loop: {
            update: () => {
                if (idle()) return;
                if (modelGroup.position.distanceTo(route[next]) < ARRIVE) next = (next + 1) % route.length;
                flyToward(modelGroup, route[next], { top, agility: modelConfiguration.rollSpeed || 0.009, throttle, collisionManager });
            },
        },
    }, route.length > 1 ? 'loop' : 'hold');
};
