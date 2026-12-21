import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { stepSeconds, perSecond } from "../data/handling.js";
import { noseOf } from "../controls/flight.js";
import { sizeClass } from "../data/shipStats.js";
import { isEnemy, fighterInFight } from "./shipContact.js";
import { boxOf } from "../utils/shipBox.js";

// Craft that fly a plan rather than fight: the original's orders for
// shuttles, transports and capital ships (fly to waypoints, wait, board,
// go home by hyperspace). A ship config gives, in the order they are flown:
//
//   waitFirst: seconds to sit where it arrived before setting off (the
//           original's wait orders 19/20 given first: Counter-Attack's cargo
//           craft loading before they leave)
//   rearm:  { target, seconds = 10 }
//           come alongside `target` and, once it has held still beside it for
//           `seconds`, refill its warheads (WARHEADS_RELOADED). Counter-
//           Attack's Thor, which the original sends when Alpha has spent its
//           torpedoes (its boarding order 12: dock with the craft)
//   board:  { target, seconds = 12, capture = true }
//           fly alongside `target` (once it is disabled: dead in space), hold
//           there for `seconds`, and take it: it changes to this craft's side
//           (SHIP_CAPTURED). The original's "board to capture" (0x3B350,
//           order 31): the captured craft gets its systems back and goes
//           home, so it is no longer disabled and is set `goHome`; a
//           captured craft flying this FSM jumps out GO_HOME_DELAY later.
//   route:  [[x, y, z], ...] waypoints, flown at `throttle` (default 1) of
//           top speed, turning at `turnRate` radians a step
//   wait:   seconds to sit at the last waypoint
//   then:   'depart' (hyperspace out), 'loop' (fly the route again) or
//           'hold' (stay put; the default)
//   turrets: a battery or a list of them, each
//           { range = 700, interval = 0.5, spread = 0.005, targets = 'fighters', heavy = false }:
//           fire at the nearest enemy in range, `targets` 'fighters' (point
//           defence), 'capital' (ships of size class 1 and up) or a list of
//           designations (only those ships, a battery's primary target); `heavy`
//           guns are turbolasers (the original's double-strength starship
//           lasers: shipStats' turbolaserDamage). A craft with turrets and no
//           route holds where it is and fires.
//
// It waits while the ship is out of the battle (arrived false), and does
// nothing once it is disabled (ModelLoader stops calling it).

const ARRIVE_RANGE = 25;          // this close to a waypoint counts as there
const BOARD_GAP = 6;              // between the two hulls when alongside
const BERTH_RANGE = 6;            // this close to its berth counts as alongside
const DEFAULT_TURN = 0.01;        // radians a step
// a captured craft waits this long, while its boarders back off, before it
// goes home (the original sends it at once)
const GO_HOME_DELAY = 3;
// a craft being rearmed counts as holding still below this speed a step (the
// player's docking speed is DockingManager's 0.15)
const REARM_STILL = 0.15;

const centreOf = mesh => boxOf(mesh).getCenter(new THREE.Vector3());
const radiusOf = mesh => boxOf(mesh).getBoundingSphere(new THREE.Sphere()).radius;


export default ({ scene, modelGroup, modelConfiguration: config, laser, hyperspace }) => {
    const route = (config.route || []).map(point => new THREE.Vector3(...point));
    const throttle = config.throttle === undefined ? 1 : config.throttle;
    const turnRate = config.turnRate || DEFAULT_TURN;
    // its gun batteries, each with its own targets and timer
    const turrets = [].concat(config.turrets || [])
        .map(battery => ({ range: 700, interval: 0.5, spread: 0.005, targets: 'fighters', heavy: false, ...battery, ready: 0 }));
    const board = config.board ? { seconds: 12, capture: true, ...config.board } : null;
    const rearm = config.rearm ? { seconds: 10, ...config.rearm } : null;
    // which side it comes alongside: board.side (-1 the target's left, 1 its
    // right), else odd-numbered craft of a flight left and even ones right
    const flightNumber = Number(((modelGroup.designation || '').match(/_(\d+)$/) || [])[1]) || 1;
    const boardSide = board && board.side ? Math.sign(board.side) : (flightNumber % 2 ? -1 : 1);
    const sideways = new THREE.Vector3();
    let leg = 0;
    let waited = 0;
    let boarded = 0;
    let rearmed = 0;
    const rearmLast = new THREE.Vector3();
    let rearmSeen = false;
    // where each target was a step ago (or when last seen, and the step), to
    // lead it by its motion per step
    const lastSeen = new Map();
    let stepCount = 0;

    const afterStart = () => (rearm ? 'rearm' : board ? 'board' : (route.length ? 'route' : 'hold'));
    const machine = { state: config.waitFirst ? 'waitFirst' : afterStart(), update };

    const shipNamed = designation => scene.children.find(child => child.designation === designation);
    // Ion damage through the shields knocks out systems, as in the original:
    // the engines lose power with it (down to a fifth, then dead at the
    // threshold: disabled), and the hyperdrive is gone (systemsHit, below)
    const systemsHit = () => modelGroup.ionDamage > 0;
    const engines = () => systemsHit() && modelGroup.systemThreshold
        ? Math.max(0.2, 1 - modelGroup.ionDamage / modelGroup.systemThreshold) : 1;
    const speed = (share = throttle) => (config.speed || 0) * share * engines();

    // turn toward a point by no more than the turn rate, and fly on along the nose
    const look = new THREE.Matrix4();
    const wanted = new THREE.Quaternion();
    function flyToward(point, share) {
        look.lookAt(modelGroup.position, point, modelGroup.up);
        wanted.setFromRotationMatrix(look);
        modelGroup.quaternion.rotateTowards(wanted, turnRate);
        modelGroup.position.addScaledVector(noseOf(modelGroup), speed(share));
    }

    function next(state) {
        machine.state = state;
        waited = 0;
    }

    function afterRoute() {
        if(config.wait && waited < config.wait) {
            waited += stepSeconds();
            return;
        }
        if(config.then === 'loop' && route.length) { leg = 0; next('route'); return; }
        // (no hyperdrive once ion fire has got through: it waits, dead slow)
        if(config.then === 'depart' && !systemsHit()) { depart(); return; }
        next('hold');
    }

    function depart() {
        next('jumping');
        hyperspace.depart(modelGroup, { speed: perSecond(speed()) }, () => {
            next('departed');
            EventBus.post(events.SHIP_DEPARTED, {
                designation: modelGroup.designation, name: modelGroup.name, faction: modelGroup.faction,
            });
        });
    }

    function boarding() {
        const target = shipNamed(board.target);
        if(!target || !(target.hull > 0) || target.captured) { next(route.length ? 'route' : 'afterRoute'); return; }
        if(!target.disabled) {
            // not yet dead in space: keep station a way off
            return;
        }
        // a berth on its own side of the target, so two boarding the same
        // craft (Epsilon's transports) don't end up in each other
        const reach = radiusOf(target) * 0.6 + radiusOf(modelGroup) * 0.6 + BOARD_GAP;
        const berth = centreOf(target).addScaledVector(sideways.set(1, 0, 0).applyQuaternion(target.quaternion), boardSide * reach);
        const range = modelGroup.position.distanceTo(berth);
        if(range > BERTH_RANGE) {
            // slows as it comes alongside, as the shuttles do at a dock
            flyToward(berth, range < reach * 3 ? throttle * 0.25 : throttle);
            boarded = 0;
            return;
        }
        boarded += stepSeconds();
        if(boarded < board.seconds) return;
        if(board.capture) {
            target.faction = modelGroup.faction;
            target.captured = true;
            // its systems restored, and home it goes
            target.disabled = false;
            target.ionDamage = 0;
            target.goHome = true;
            EventBus.post(events.SHIP_CAPTURED, {
                designation: target.designation, name: target.name, faction: target.faction, by: modelGroup.designation,
            });
        }
        next(route.length ? 'route' : 'afterRoute');
    }

    // alongside a craft, as boarding does, and wait for it to hold still there
    function rearming() {
        const target = shipNamed(rearm.target);
        if(!target || !(target.hull > 0) || target.arrived === false) { next(route.length ? 'route' : 'afterRoute'); return; }
        const reach = radiusOf(target) * 0.6 + radiusOf(modelGroup) * 0.6 + BOARD_GAP;
        const berth = centreOf(target).addScaledVector(sideways.set(1, 0, 0).applyQuaternion(target.quaternion), boardSide * reach);
        const range = modelGroup.position.distanceTo(berth);
        const moved = rearmSeen ? target.position.distanceTo(rearmLast) : Infinity;
        rearmLast.copy(target.position);
        rearmSeen = true;
        if(range > BERTH_RANGE * 2) {
            flyToward(berth, range < reach * 3 ? throttle * 0.25 : throttle);
            rearmed = 0;
            return;
        }
        // (the craft being rearmed has to stop for it, as for docking)
        if(moved > REARM_STILL) { rearmed = 0; return; }
        rearmed += stepSeconds();
        if(rearmed < rearm.seconds) return;
        target.warheads = target.maxWarheads || target.warheads;
        EventBus.post(events.WARHEADS_RELOADED, { designation: target.designation, by: modelGroup.designation, count: target.warheads });
        if(target.playerName) EventBus.post(events.WARHEADS_CHANGED, { count: target.warheads, type: target.warheadType || null });
        next(route.length ? 'route' : 'afterRoute');
    }

    function flyRoute() {
        const point = route[leg];
        if(!point) { next('afterRoute'); return; }
        flyToward(point);
        if(modelGroup.position.distanceTo(point) < ARRIVE_RANGE + speed()) {
            leg++;
            if(leg >= route.length) next('afterRoute');
        }
    }

    // what a battery shoots at: enemy fighters (point defence), or enemy
    // ships of size class 1 and up (a starship's turbolasers on big ships)
    const TARGETS = {
        fighters: ship => fighterInFight(ship) && sizeClass(ship.name) === 0,
        capital: ship => sizeClass(ship.name) >= 1 && ship.hull > 0 && ship.arrived !== false && !ship.jumping,
    };

    function fireTurrets() {
        stepCount++;
        const from = centreOf(modelGroup);
        const watched = new Set();
        turrets.forEach(battery => {
            battery.ready -= stepSeconds();
            const wanted = Array.isArray(battery.targets)
                ? ship => battery.targets.includes(ship.designation) && TARGETS.capital(ship)
                : TARGETS[battery.targets] || TARGETS.fighters;
            let best = null, bestRange = battery.range;
            scene.children.forEach(ship => {
                if(!ship.designation || !isEnemy(modelGroup.faction, ship) || !wanted(ship)) return;
                // (a big ship by the middle of its hull, a fighter by where it is)
                const range = from.distanceTo(battery.targets === 'fighters' ? ship.position : centreOf(ship));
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
            // spread; at the middle of its hull (a model's origin need not be there)
            const steps = bestRange / (laser.boltSpeed || 2);
            const aim = centreOf(best).addScaledVector(motion, steps)
                .add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(bestRange * battery.spread));
            laser.fireFrom(modelGroup, from, aim.sub(from), config.laserType || modelGroup.faction, { heavy: battery.heavy });
        });
    }

    function update() {
        if(modelGroup.arrived === false || modelGroup.jumping || !(modelGroup.hull > 0)) return;
        if(turrets.length && laser.fireFrom) fireTurrets();
        if(modelGroup.goHome && !['jumping', 'departed', 'goingHome'].includes(machine.state)) next('goingHome');
        switch(machine.state) {
            case 'goingHome':
                waited += stepSeconds();
                if(waited >= GO_HOME_DELAY) depart();
                break;
            case 'waitFirst':
                waited += stepSeconds();
                if(waited >= config.waitFirst) next(afterStart());
                break;
            case 'rearm': rearming(); break;
            case 'board': boarding(); break;
            case 'route': flyRoute(); break;
            case 'afterRoute': afterRoute(); break;
            default: break;   // hold, jumping, departed
        }
    }

    return machine;
};
