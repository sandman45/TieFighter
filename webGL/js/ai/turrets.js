import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { stepSeconds } from "../data/handling.js";
import { noseOf } from "../controls/flight.js";
import { sizeClass } from "../data/shipStats.js";
import { isEnemy, fighterInFight } from "./shipContact.js";
import { boxOf } from "../utils/shipBox.js";

// A craft's gun batteries (a ship config's `turrets`: one or a list), each
//   { range = 700, interval = 0.5, spread = 0.005, targets = 'fighters',
//     heavy = false, ion = false, arc = 'all' }
// firing at the nearest enemy in range:
//   targets  'fighters' (point defence), 'capital' (ships of size class 1 and
//            up), 'any' (both: a mine's gun) or a list of designations (only
//            those ships, the battery's primary target: Mission 6's assault
//            transports, sent against the mines)
//   heavy    turbolasers (the original's double-strength starship lasers:
//            shipStats' turbolaserDamage)
//   ion      ion cannons (Outpost D-34 Has Fallen's Omega transports, which
//            disable the container transport before boarding it); a disabled
//            craft is left alone
//   arc      'rear': only what is behind the craft (the Escort Shuttle's
//            rear-mounted flexible laser turret)
// Used by CraftFSM's craft and by fighters that carry a turret.

const centreOf = mesh => boxOf(mesh).getCenter(new THREE.Vector3());

// how far a gun fires: the original's AI fire control (ai_states c05) fires
// within a range by difficulty, 24,576 / 32,768 / 40,960 of its units (table
// 0xC58A8); the middle one, through the TIE's length as the lock ranges are
// (1.98 / 566). Turbolasers on capital ships keep their own, longer range
export const GUN_RANGE = Math.round(32768 * 1.98 / 566);

// what a battery shoots at: enemy fighters (point defence), or enemy ships of
// size class 1 and up (a starship's turbolasers on big ships)
const inBattle = ship => ship.hull > 0 && ship.arrived !== false && !ship.jumping && ship.visible !== false;
const TARGETS = {
    fighters: ship => fighterInFight(ship) && sizeClass(ship.name) === 0,
    capital: ship => sizeClass(ship.name) >= 1 && inBattle(ship),
    any: ship => (fighterInFight(ship) && sizeClass(ship.name) === 0) || (sizeClass(ship.name) >= 1 && inBattle(ship)),
};

export function createTurrets({ scene, modelGroup, config, laser }) {
    const batteries = [].concat(config.turrets || [])
        .map(battery => ({ range: GUN_RANGE, interval: 0.5, spread: 0.005, targets: 'fighters', heavy: false, ion: false, arc: 'all', ...battery, ready: 0 }));
    // where each target was a step ago (or when last seen, and the step), to
    // lead it by its motion per step
    const lastSeen = new Map();
    let stepCount = 0;

    function fire() {
        if(!batteries.length || !laser || !laser.fireFrom) return;
        stepCount++;
        const from = centreOf(modelGroup);
        const nose = noseOf(modelGroup);
        // (the range is from the hull: a Star Destroyer's guns line its sides)
        const hull = boxOf(modelGroup);
        const watched = new Set();
        batteries.forEach(battery => {
            battery.ready -= stepSeconds();
            const kind = Array.isArray(battery.targets)
                ? ship => battery.targets.includes(ship.designation) && inBattle(ship)
                : TARGETS[battery.targets] || TARGETS.fighters;
            const wanted = ship => kind(ship) && !(battery.ion && (ship.disabled || ship.captured));
            let best = null, bestRange = battery.range;
            scene.children.forEach(ship => {
                // (a battery ordered at named craft fires on them even while
                // their side is at peace with ours: Epsilon's ion guns on the
                // Ripoblus freighter Asbo, Battle 2 Mission 1; never its own side)
                const ordered = Array.isArray(battery.targets) && ship.faction !== modelGroup.faction;
                if(!ship.designation || ship === modelGroup || !(ordered || isEnemy(modelGroup.faction, ship)) || !wanted(ship)) return;
                // (a big ship by the middle of its hull, a fighter by where it is)
                const at = battery.targets === 'fighters' ? ship.position : centreOf(ship);
                if(battery.arc === 'rear' && at.clone().sub(from).dot(nose) > 0) return;
                const range = hull.distanceToPoint(at);
                if(range < bestRange) { best = ship; bestRange = range; }
            });
            if(!best) return;
            // the gunner watches it every step, for its latest motion
            const seen = lastSeen.get(best);
            const motion = seen ? best.position.clone().sub(seen.position).divideScalar(Math.max(1, stepCount - seen.step)) : new THREE.Vector3();
            if(!watched.has(best)) { lastSeen.set(best, { position: best.position.clone(), step: stepCount }); watched.add(best); }
            if(battery.ready > 0) return;
            battery.ready = battery.interval;
            // lead it by its motion over the bolt's flight, with a gunner's
            // spread (minSpread: at least that many units, else a craft close on
            // a gunner's tail is never missed); at the middle of its hull (a model's origin need not be there)
            const steps = bestRange / (laser.boltSpeed || 2);
            const aim = centreOf(best).addScaledVector(motion, steps)
                .add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(Math.max(bestRange * battery.spread, battery.minSpread || 0)));
            const type = battery.ion ? 'ION' : (config.laserType || modelGroup.faction);
            laser.fireFrom(modelGroup, from, aim.sub(from), type, { heavy: battery.heavy });
        });
    }

    return { fire, batteries };
}
