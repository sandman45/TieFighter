import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import EventBus from "../eventBus/EventBus.js";
import events from "../eventBus/events.js";
import { stepSeconds, perSecond } from "../data/handling.js";
import { noseOf } from "../controls/flight.js";
import { hasHyperdrive } from "../data/shipStats.js";
import { boxOf } from "../utils/shipBox.js";
import { createTurrets } from "./turrets.js";
import { routePoint, reachOf, isNamed } from "./routePoints.js";
import { createDockHome } from "./dockHome.js";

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
//           capture: false takes what it carries and leaves it dead in space
//           (the original's order 13, board to take cargo: Capture Enemies'
//           Omegas, for the leaders aboard the shuttles). transfer: true
//           goes alongside a craft of its own friends, disabled or not, to
//           hand over what it carries (order 12: the Glas and her refugees).
//           repair: true gives a disabled craft its systems back, and stands
//           by it for the next time. Done, each posts SHIP_BOARDED.
//           oneAtATime: only one of its side goes in; the rest wait at
//           their standoff for their turn (Rescue War Refugees' shuttles)
//   escort: { target, offset: [x, y, z], holdOff: { from, range } }
//           keeps station on `target`, `offset` from it in its own frame
//           (+Z astern), and stops short of the craft `from` by `range`
//           until sent home (the Nazaar shuttles with the Glas)
//   route:  [[x, y, z], ...] waypoints, flown at `throttle` (default 1) of
//           top speed, turning at `turnRate` radians a step. A point may be
//           a craft's designation (a nav buoy): flown to wherever it is, and
//           counted as reached at its hull; one that is gone is skipped.
//           Each named point reached posts SHIP_REACHED { designation, nav },
//           and the route's end SHIP_REACHED { designation } (triggers'
//           `reached`)
//   dropOff: true: drops what it carries at the last waypoint
//           (SHIP_DROPPED_OFF; the original's order 18 and condition 19:
//           Mission 5's transports laying mines by the Lulsla)
//   wait:   seconds to sit at the last waypoint
//   then:   'depart' (hyperspace out), 'dock' (into the hangar of `dockAt`:
//           ai/dockHome.js), 'loop' (fly the route again) or 'hold' (stay
//           put; the default). One with `dockAt` docks there when sent home
//           (withdraw), too, rather than jumping
//   turrets: a battery or a list of them (ai/turrets.js): fire at the
//           nearest enemy in range. A craft with turrets and no route holds
//           where it is and fires.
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
// one launched from a mothership flies straight on this long, out from under
// her hull, before it turns to its orders
const CLEAR_HANGAR = 4;

const centreOf = mesh => boxOf(mesh).getCenter(new THREE.Vector3());
const radiusOf = mesh => boxOf(mesh).getBoundingSphere(new THREE.Sphere()).radius;


export default ({ scene, modelGroup, modelConfiguration: config, laser, hyperspace }) => {
    const route = config.route || [];
    const routeAt = new THREE.Vector3();
    const throttle = config.throttle === undefined ? 1 : config.throttle;
    const turnRate = config.turnRate || DEFAULT_TURN;
    // its gun batteries, each with its own targets and timer
    const turrets = createTurrets({ scene, modelGroup, config, laser });
    const board = config.board ? { seconds: 12, capture: true, ...config.board } : null;
    const rearm = config.rearm ? { seconds: 10, ...config.rearm } : null;
    const escort = config.escort || null;
    const dockHome = config.dockAt ? createDockHome({ scene, ship: modelGroup, config, fly: (point, share) => flyToward(point, throttle * share) }) : null;
    // which side it comes alongside: board.side (-1 the target's left, 1 its
    // right), else odd-numbered craft of a flight left and even ones right
    const flightNumber = Number(((modelGroup.designation || '').match(/_(\d+)$/) || [])[1]) || 1;
    const boardSide = board && board.side ? Math.sign(board.side) : (flightNumber % 2 ? -1 : 1);
    const sideways = new THREE.Vector3();
    // a third or fourth craft of a flight berths further fore or aft, beside
    // the first two (Omega's three transports boarding Gopher)
    const tier = Math.floor((flightNumber - 1) / 2);
    const fore = tier === 0 ? 0 : (tier % 2 ? 1 : -1) * Math.ceil(tier / 2);
    const along = new THREE.Vector3();
    // where it waits for the target to be disabled (board.standoff): each
    // craft of the flight on its own bearing round it, not in a line
    const WAIT_BEARING = [0, 0.7, -0.7, 1.4, -1.4];
    let waitFrom = null;
    function berthBeside(target, reach) {
        const berth = centreOf(target).addScaledVector(sideways.set(1, 0, 0).applyQuaternion(target.quaternion), boardSide * reach);
        if(fore) berth.addScaledVector(along.set(0, 0, 1).applyQuaternion(target.quaternion), fore * radiusOf(modelGroup) * 1.6);
        return berth;
    }
    let leg = 0;
    let launchedFor = 0;
    let waited = 0;
    let boarded = 0;
    let rearmed = 0;
    const rearmLast = new THREE.Vector3();
    let rearmSeen = false;

    const afterStart = () => (rearm ? 'rearm' : board ? 'board' : escort ? 'escort' : (route.length ? 'route' : 'hold'));
    const machine = { state: config.waitFirst ? 'waitFirst' : afterStart(), update };

    const shipNamed = designation => scene.children.find(child => child.designation === designation);
    // Ion damage through the shields knocks out systems, as in the original:
    // the engines lose power with it (down to a fifth, then dead at the
    // threshold: disabled), and the hyperdrive is gone (systemsHit, below)
    const systemsHit = () => modelGroup.ionDamage > 0;
    const engines = () => systemsHit() && modelGroup.systemThreshold
        ? Math.max(0.2, 1 - modelGroup.ionDamage / modelGroup.systemThreshold) : 1;
    // (and recharging shields or lasers costs speed: ai/aiPower.js)
    const power = () => (modelGroup.aiPower ? modelGroup.aiPower.speedFactor() : 1);
    const speed = (share = throttle) => (config.speed || 0) * share * engines() * power();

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
        if(config.then === 'dock' && dockHome) { next('docking'); return; }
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
        // (another of its side already going in: wait, as before it was disabled)
        const taken = board.oneAtATime && scene.children.some(other => other !== modelGroup && other.boardingTarget === board.target
            && other.faction === modelGroup.faction && other.hull > 0 && other.arrived !== false && !other.jumping);
        modelGroup.boardingTarget = target.disabled && !taken ? board.target : null;
        if((!target.disabled && !board.transfer) || taken) {
            // (one that repairs has nothing more to do here once its charge has done its own errand)
            if(board.repair && target.boardingDone) { next(route.length ? 'route' : 'afterRoute'); return; }
            boarded = 0;   // (and if it was repaired meanwhile, the boarding starts again)
            // not yet dead in space: keep station a way off, or (board.standoff)
            // close to that range of it, for its ion batteries to disable it
            // (the original's disable order, 11, before board to capture)
            if(board.standoff) {
                const centre = centreOf(target);
                if(!waitFrom) waitFrom = modelGroup.position.clone().sub(centre).setY(0).normalize();
                const bearing = WAIT_BEARING[(flightNumber - 1) % WAIT_BEARING.length];
                const station = centre.clone().addScaledVector(waitFrom.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), bearing), board.standoff * 0.9);
                const range = station.distanceTo(modelGroup.position);
                if(range > BERTH_RANGE * 2) flyToward(station, range < 60 ? throttle * 0.3 : throttle);
            }
            return;
        }
        // a berth on its own side of the target, so two boarding the same
        // craft (Epsilon's transports) don't end up in each other
        // (clear of it by the boarder's whole length, as it comes up nose first,
        // then turned to lie alongside)
        const reach = radiusOf(target) * 0.6 + radiusOf(modelGroup) + BOARD_GAP;
        const berth = berthBeside(target, reach);
        const range = modelGroup.position.distanceTo(berth);
        if(range > BERTH_RANGE) {
            // slows as it comes alongside, as the shuttles do at a dock
            flyToward(berth, range < reach * 3 ? throttle * 0.25 : throttle);
            boarded = 0;
            return;
        }
        modelGroup.quaternion.rotateTowards(target.quaternion, turnRate);
        boarded += stepSeconds();
        if(boarded < board.seconds) return;
        if(board.repair) {
            target.disabled = false;
            target.ionDamage = 0;
            boarded = 0;
            waitFrom = null;
            EventBus.post(events.SHIP_REPAIRED, { designation: target.designation, by: modelGroup.designation });
            return;   // and stands by it
        }
        modelGroup.boardingDone = true;
        EventBus.post(events.SHIP_BOARDED, { designation: modelGroup.designation, target: target.designation });
        if(board.capture && !board.transfer) {
            target.faction = modelGroup.faction;
            target.captured = true;
            // its systems restored, and home it goes, if it can: a craft
            // without a hyperdrive (a platform) stays where it is (c20)
            target.disabled = false;
            target.ionDamage = 0;
            if(hasHyperdrive(target.name)) target.goHome = true;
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

    // in and under the hull of the ship it goes home to; none left: it jumps, if it can
    function docking() {
        if(dockHome.docked || dockHome.update()) return;
        if(hasHyperdrive(modelGroup.name) && !systemsHit()) depart();
        else next('hold');
    }

    // beside the craft it escorts, slowing as it comes up to its place
    const station = new THREE.Vector3();
    function escorting() {
        const target = shipNamed(escort.target);
        if(!target || !(target.hull > 0) || target.arrived === false) { next(route.length ? 'route' : 'afterRoute'); return; }
        const off = escort.holdOff && shipNamed(escort.holdOff.from);
        station.set(...(escort.offset || [40, 0, 20])).applyQuaternion(target.quaternion).add(target.position);
        if(off && boxOf(off).distanceToPoint(modelGroup.position) < escort.holdOff.range) return;
        const range = modelGroup.position.distanceTo(station);
        if(range > BERTH_RANGE) flyToward(station, throttle * Math.min(1, range / 60));
    }

    function flyRoute() {
        if(leg >= route.length) { next('afterRoute'); return; }
        const point = routePoint(scene, route[leg], routeAt);
        // (a nav point whose craft is gone: on to the next)
        const reach = point ? reachOf(scene, route[leg]) : 0;
        if(point) flyToward(point);
        if(!point || modelGroup.position.distanceTo(point) < ARRIVE_RANGE + reach + speed()) {
            if(point && isNamed(route[leg])) EventBus.post(events.SHIP_REACHED, { designation: modelGroup.designation, nav: route[leg] });
            leg++;
            if(leg >= route.length) {
                EventBus.post(events.SHIP_REACHED, { designation: modelGroup.designation });
                if(config.dropOff && !modelGroup.droppedOff) {
                    modelGroup.droppedOff = true;
                    EventBus.post(events.SHIP_DROPPED_OFF, { designation: modelGroup.designation });
                }
                next('afterRoute');
            }
        }
    }

    function update() {
        if(modelGroup.arrived === false || modelGroup.jumping || !(modelGroup.hull > 0)) return;
        turrets.fire();
        if(modelGroup.goHome && !['jumping', 'departed', 'goingHome', 'docking'].includes(machine.state)) next(dockHome ? 'docking' : 'goingHome');
        if(modelGroup.launchedFrom && launchedFor < CLEAR_HANGAR) {
            launchedFor += stepSeconds();
            modelGroup.position.addScaledVector(noseOf(modelGroup), speed());
            return;
        }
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
            case 'escort': escorting(); break;
            case 'docking': docking(); break;
            case 'route': flyRoute(); break;
            case 'afterRoute': afterRoute(); break;
            default: break;   // hold, jumping, departed
        }
    }

    return machine;
};
