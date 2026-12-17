/**
 * @author James Baicoianu / http://www.baicoianu.com/
 */
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import eventBus from "../eventBus/EventBus.js";
import eventBusEvents from "../eventBus/events.js";
import PowerSystem from "./PowerSystem.js";
import { logMessage, showToast } from "../HUD/hud.js";
import { createWarheadLock } from "../sceneSubjects/weapons/WarheadLock.js";
import { WARHEADS } from "../data/warheadStats.js";
import { handling, stepSeconds } from "../data/handling.js";
import { BASE_ROLL_SPEED } from "../data/shipStats.js";

// shortest gap between two warhead launches (a design choice: the original's
// launcher reload time is not established)
const WARHEAD_RELOAD_MS = 500;

// being knocked aside by a collision, counted in frames like the rest of flight
const KNOCK_FADE = 0.94;
const TUMBLE_FRAMES = 70;
const LEAN_SECONDS = 0.35;     // for the model to lean into a turn, or come level

// the share of the way to go in one step to be nearly (95%) there in `seconds`
const easing = seconds => (seconds > 0 ? 1 - Math.exp(-3 * stepSeconds() / seconds) : 1);

function bind( scope, fn ) {
    return function () {
        fn.apply( scope, arguments );
    };
}

function contextmenu( event ) {
    event.preventDefault();
}

export default class FlyControls {

    constructor(object, camera, domElement, collisionManager, laser, audio, config, ships, hud) {
        this.ships = ships;
        this.hud = hud;
        this.config = config;
        this.object = object;
        this.camera = camera;
        this.laser = laser;
        this.audio = audio;
        this.throttle = 0;   // the speed asked for
        this.speed = 0;      // the speed it is doing, both in units per step
        this.collisionManager = collisionManager;
        this.dockingManager = null;
        // laser and shield power settings (F9 / F10), as in the original
        this.power = PowerSystem({ cannons: 2, hasShields: object.maxShields > 0, name: object.name });
        // ModelLoader leaves shield recharge to the power system for this ship
        object.powerManaged = true;
        this.updateThrottleReadout();
        this._lastEnergyTick = null;
        this._laserSegment = null;
        this._shieldSegment = null;
        this.postLaserEnergy();
        this.updatePowerReadout();
        // warheads: right mouse button, homing once locked (see WarheadLock)
        this.warheadSystem = null;
        this.warheadLock = createWarheadLock();
        this._lockState = 'none';
        this._lastWarheadLaunch = 0;
        this._noWarheadNotice = 0;
        eventBus.subscribe(eventBusEvents.WARHEAD_INCOMING, ({ targetUserId, type } = {}) => {
            if(targetUserId === undefined || targetUserId !== this.object.userId || this.object.hull <= 0) return;
            const label = WARHEADS[type] ? WARHEADS[type].label : 'WARHEAD';
            showToast(`WARNING: INCOMING ${label}`, 3000);
        });
        this.goal = new THREE.Object3D();
        object.add( this.goal );
        this.goal.position.set(0, 5, 20);
        this.setCameraPositionRelativeToMeshAndFollow(this.camera, object);
        this.domElement = (domElement !== undefined) ? domElement : document;
        if (domElement) this.domElement.setAttribute('tabindex', -1);
        // API

        this.rollSpeed = config.rollSpeed;
        this.dragToLook = true;
        this.autoForward = false;

        // disable default target object behavior

        // internals

        this.tmpQuaternion = new THREE.Quaternion();

        this.mouseStatus = 0;

        this.moveState = {
            forward: 0,
            back: 0,
            pitchDown: 0,
            yawLeft: 0,
            rollLeft: 0,
            rollRight: 0
        };
        this.moveVector = new THREE.Vector3(0, 0, 0);
        this.rotationVector = new THREE.Vector3(0, 0, 0);
        this.steering = new THREE.Vector3(0, 0, 0);   // rotationVector, as the ship has answered it so far
        this.leaning = 0;
        this.knockback = new THREE.Vector3(0, 0, 0);
        this.tumble = { frame: TUMBLE_FRAMES, way: 1 };

        // stop the targeting computer from tracking ships after they're destroyed —
        // `this.ships` is a snapshot built once at scene load, so without this it keeps
        // cycling to (and locking onto) meshes that have already been removed from the scene
        // and the same when a ship retreats to hyperspace (SHIP_DEPARTED)
        const dropShip = ({ userId: destroyedUserId, designation: destroyedDesignation }) => {
            const idx = this.ships.findIndex(ship =>
                (destroyedUserId !== undefined && ship.userId === destroyedUserId) ||
                (destroyedDesignation !== undefined && ship.designation === destroyedDesignation)
            );
            if (idx === -1) return;

            const destroyedMesh = this.ships[idx];
            this.ships.splice(idx, 1);

            if (this.hud && this.hud.getCurrentTarget() === destroyedMesh) {
                // only ships on the scope: not ones still waiting to arrive, nor the player
                const targetable = this.ships.filter(ship => ship.arrived !== false && ship !== this.object);
                const nextTarget = targetable[targetable.length - 1] || null;
                if (nextTarget) {
                    this.hud.acquireNewTarget(nextTarget);
                    eventBus.post(eventBusEvents.TARGET_CHANGED, {
                        mesh: nextTarget,
                        shields: nextTarget.shields,
                        maxShields: nextTarget.maxShields,
                        hull: nextTarget.hull,
                        maxHull: nextTarget.maxHull,
                        name: nextTarget.name,
                        designation: nextTarget.designation,
                        userId: nextTarget.userId,
                        speed: nextTarget.speed,
                        identified: nextTarget.identified,
                        faction: nextTarget.faction,
                        cargo: nextTarget.cargo,
                    });
                } else {
                    this.hud.clearTarget();
                    eventBus.post(eventBusEvents.TARGET_CHANGED, { mesh: null });
                }
            }
        };
        eventBus.subscribe(eventBusEvents.SHIP_DESTROYED, dropShip);
        eventBus.subscribe(eventBusEvents.SHIP_DEPARTED, dropShip);

        const _mousemove = bind( this, this.mousemove );
        const _mousedown = bind( this, this.mousedown );
        const _mouseup = bind( this, this.mouseup );
        const _onKeyDown = bind( this, this.onKeyDown );
        const _onKeyUp = bind( this, this.onKeyUp );

        this.domElement.addEventListener( 'contextmenu', contextmenu, false );
        this.domElement.addEventListener( 'mousemove', _mousemove, false );
        this.domElement.addEventListener( 'mousedown', _mousedown, false );
        this.domElement.addEventListener( 'mouseup',   _mouseup, false );

        window.addEventListener( 'onKeyDown', _onKeyDown, false );
        window.addEventListener( 'onKeyUp',   _onKeyUp, false );
    }

    setCameraPositionRelativeToMeshAndFollow = function(camera, mesh) {
        const temp = new THREE.Vector3();
        temp.setFromMatrixPosition(this.goal.matrixWorld);
        camera.position.lerp(temp, .2);
        const up = new THREE.Vector3(0, 1, 0);
        if(handling.viewRolls) up.applyQuaternion(mesh.quaternion).lerp(camera.up, .8).normalize();
        camera.up.copy(up);
        camera.lookAt( mesh.position );
    };

    updateMovementVector = function() {
        const forward = ( this.moveState.forward || ( this.autoForward && ! this.moveState.back ) ) ? 1 : 0;
        this.moveVector.z = ( - forward + this.moveState.back );
    };
    updateRotationVector = function() {
        this.rotationVector.x = - this.moveState.pitchDown;
        this.rotationVector.y = this.moveState.yawLeft;
        this.rotationVector.z = ( - this.moveState.rollRight + this.moveState.rollLeft );
    };

    // top speed after the power settings: moving power into lasers or shields
    // costs speed, taking it away adds speed
    topSpeed = () => this.config.speed * handling.speed * (this.power ? this.power.speedFactor() : 1);

    // thrown off course by a collision (ShipCollisionManager): push is in units
    // per frame and dies away; a tumble is one full roll, so it ends upright
    knock = (push, { tumble = false } = {}) => {
        this.knockback.copy(push);
        if(tumble) this.tumble = { frame: 0, way: Math.random() < 0.5 ? -1 : 1 };
    };

    updateKnock = () => {
        if(this.knockback.lengthSq() > 1e-4) {
            const position = this.object.position.clone().add(this.knockback);
            if(!this.collisionManager.checkCollision({ position, name: 'Player' })) this.object.position.copy(position);
            this.knockback.multiplyScalar(KNOCK_FADE);
        }
        if(this.tumble.frame < TUMBLE_FRAMES) {
            // fast at first, slowing to a stop
            const turned = frame => 1 - (1 - frame / TUMBLE_FRAMES) ** 2;
            const step = turned(this.tumble.frame + 1) - turned(this.tumble.frame);
            this.tumble.frame++;
            this.object.rotateZ(this.tumble.way * step * Math.PI * 2);
        }
    };

    postLaserEnergy = () => {
        eventBus.post(eventBusEvents.WEAPON_ENERGY_CHANGED, {
            energy: this.power.getLaserCharge(),
            maxEnergy: this.power.getMaxLaserCharge(),
        });
    };

    updatePowerReadout = () => {
        const laserEl = document.getElementById('laser-power-readout');
        const shieldEl = document.getElementById('shield-power-readout');
        if(laserEl) laserEl.textContent = this.power.getLaserSetting();
        if(shieldEl) shieldEl.textContent = this.power.hasShields() ? this.power.getShieldSetting() : '--';
    };

    // a setting change keeps the same throttle percentage of the new top speed
    changePower = (cycle, label) => {
        const before = this.topSpeed();
        const fraction = before > 0 ? this.throttle / before : 0;
        const setting = cycle();
        if(setting === null) {
            logMessage('NO SHIELD GENERATOR');
            return;
        }
        this.setThrottle(fraction * this.topSpeed());
        this.updatePowerReadout();
        logMessage(`${label} RECHARGE ${setting} OF 4`);
    };

    updateThrottleReadout = () => {
        const throttleEl = document.getElementById('throttle-readout');
        const speedEl = document.getElementById('speed-readout');
        if(throttleEl) {
            const top = this.topSpeed();
            const pct = top > 0 ? (this.throttle / top) * 100 : 0;
            throttleEl.textContent = `${Math.round(pct)}%`;
        }
        if(speedEl) speedEl.textContent = this.speed.toFixed(1);
    };

    // the ship gathers and loses speed toward the throttle, as in the original:
    // it pulls harder the further the throttle is open
    updateSpeed = () => {
        const top = this.topSpeed(), before = this.speed.toFixed(1);
        if(this.throttle > top) this.setThrottle(top);
        if(this.speed < this.throttle) {
            const pull = handling.accelerate > 0
                ? top * stepSeconds() / handling.accelerate * (0.25 + 0.75 * this.throttle / top) : Infinity;
            this.speed = Math.min(this.throttle, this.speed + pull);
        } else if(this.speed > this.throttle) {
            const slower = handling.brake > 0 ? this.speed * 0.5 ** (stepSeconds() / handling.brake) : 0;
            this.speed = Math.max(this.throttle, slower < top * 0.01 ? 0 : slower);
        }
        if(this.speed.toFixed(1) !== before) this.updateThrottleReadout();
    };

    // the angles to turn through this step, about the ship's own axes
    updateSteering = () => {
        this.steering.lerp(this.rotationVector, easing(handling.ease));
        // the craft's agility, against the TIE/ln's
        const step = THREE.MathUtils.degToRad(stepSeconds() * this.rollSpeed / BASE_ROLL_SPEED);
        const left = this.steering.y * handling.turn * step;
        return {
            pitch: this.steering.x * handling.climb * step,
            yaw: left,
            roll: this.steering.z * handling.roll * step + left * handling.bank,
        };
    };

    // tips the model, not the ship: the way it flies and shoots is unchanged
    updateLean = () => {
        const model = this.object.children.find(child => child !== this.goal && child.name === this.object.name);
        if(!model) return;
        if(!model.userData.level) model.userData.level = model.quaternion.clone();
        this.leaning += (this.steering.y * THREE.MathUtils.degToRad(handling.lean) - this.leaning) * easing(LEAN_SECONDS);
        model.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.leaning).multiply(model.userData.level);
    };

    // never past the craft's top speed, which need not be a round number (see
    // js/data/shipStats.js and the power settings): the limit itself is not
    // rounded, or the readout could say 101%
    setThrottle = (value) => {
        this.throttle = Math.max(0, Math.min(this.topSpeed(), value));
        this.updateThrottleReadout();
    };

    // steps of 0.1, rounded so that repeated steps don't drift
    stepThrottle = (step) => this.setThrottle(Number((this.throttle + step).toFixed(2)));

    throttleDown = () => this.stepThrottle(-0.1);

    throttleUp = () => this.stepThrottle(0.1);

    onKeyDown = function( keyCode ) {
        switch ( keyCode ) {

            case 16: /* shift */ this.movementSpeedMultiplier = .1; break;

            case 87: /*W*/ this.throttleUp(); break;
            case 83: /*S*/ this.throttleDown(); break;

            case 81: /*Q*/ this.moveState.rollLeft = 1; break;
            case 69: /*E*/ this.moveState.rollRight = 1; break;
            case 187: /*+/=*/
                this.throttleUp();
                break;
            case 189: /*-*/
                this.throttleDown();
                break;
            case 84: this.acquireTarget(); break;
            case 71: /*G*/ if(this.dockingManager) this.dockingManager.attemptDock(); break;
            case 120: /*F9*/ this.changePower(this.power.cycleLaser, 'LASER'); break;
            case 121: /*F10*/ this.changePower(this.power.cycleShield, 'SHIELD'); break;

        }

        this.updateMovementVector();
        this.updateRotationVector();

    };
    onKeyUp = function( keyCode ) {
        switch ( keyCode ) {

            case 16: /* shift */ this.movementSpeedMultiplier = 1; break;

            case 87: /*W*/  break;
            case 83: /*S*/  break;

            case 81: /*Q*/ this.moveState.rollLeft = 0; break;
            case 69: /*E*/ this.moveState.rollRight = 0; break;

        }

        this.updateMovementVector();
        this.updateRotationVector();

    };
    mousedown = function( event ) {

        if ( this.domElement !== document ) {

            this.domElement.focus();

        }

        event.preventDefault();
        event.stopPropagation();

        if ( this.dragToLook ) {

            this.mouseStatus ++;

        } else {
            if ( event.button === 0 ) this.moveState.forward = 1;

            this.updateMovementVector();
        }
        // right button launches a warhead; any other button fires the lasers
        if ( event.button === 2 ) {
            this.fireWarhead();
        } else {
            this.fireCannons(this.object);
        }
    };
    mousemove = function( event ) {
        if ( ! this.dragToLook || this.mouseStatus > 0 ) {
            const container = this.getContainerDimensions();

            const halfWidth  = container.size[ 0 ] / 2;
            const halfHeight = container.size[ 1 ] / 2;
            // console.log(`container: halfWidth: ${halfWidth}, halfHeight: ${halfHeight}`);
            this.moveState.yawLeft   = - ( ( event.pageX - container.offset[ 0 ] ) - halfWidth  ) / halfWidth;
            this.moveState.pitchDown =   ( ( event.pageY - container.offset[ 1 ] ) - halfHeight ) / halfHeight;
            // console.log(`yawLeft: ${this.moveState.yawLeft}, pitchDown: ${this.moveState.pitchDown}`);
            this.updateRotationVector();

        }

    };
    mouseup = function( event ) {
        event.preventDefault();
        event.stopPropagation();

        if ( this.dragToLook ) {

            this.mouseStatus --;

            this.moveState.yawLeft = this.moveState.pitchDown = 0;

        } else {

            if ( event.button === 0 ) this.moveState.forward = 0;

            this.updateMovementVector();

        }

        this.updateRotationVector();

    };

    acquireTarget = () => {
        // ships flagged arrived:false (e.g. interceptors waiting to "hyperspace
        // in" — see InterceptorFSM/ModelLoader) aren't on the targeting scope
        // yet. Every existing ship type defaults to arrived:true, so this is a
        // no-op filter for anything that doesn't opt into the flag.
        const targetable = this.ships.filter(ship => ship.arrived !== false);
        if(targetable.length > -1){
            const currentTargetIndex = targetable.indexOf(this.hud.getCurrentTarget());
            let nextTargetIndex = targetable.indexOf(targetable[currentTargetIndex-1]);
            const target = targetable[nextTargetIndex] || targetable[targetable.length - 1];
            console.log(`target - userId: ${target.userId}, hull: ${target.hull}, maxHull: ${target.maxHull}, shields: ${target.shields}, maxShields: ${target.maxShields}`);
            if( nextTargetIndex >= 0 ) {
                this.hud.acquireNewTarget(targetable[nextTargetIndex]);
                console.log(`Acquire Target: ${nextTargetIndex}:  ${targetable[nextTargetIndex].designation}, ${targetable[nextTargetIndex].name}`);
                eventBus.post(eventBusEvents.TARGET_CHANGED, {
                    mesh: targetable[nextTargetIndex],        // <-- ADD THIS
                    shields: targetable[nextTargetIndex].shields,
                    maxShields: targetable[nextTargetIndex].maxShields,
                    hull: targetable[nextTargetIndex].hull,
                    maxHull: targetable[nextTargetIndex].maxHull,
                    name: targetable[nextTargetIndex].name,
                    designation: targetable[nextTargetIndex].designation,
                    userId: targetable[nextTargetIndex].userId,  // add this
                    speed: targetable[nextTargetIndex].speed,
                    identified: targetable[nextTargetIndex].identified,
                    faction: targetable[nextTargetIndex].faction,
                    cargo: targetable[nextTargetIndex].cargo,
                });
            } else {
                nextTargetIndex = targetable.length - 1;
                if(nextTargetIndex > -1){
                    let nextTarget = targetable[nextTargetIndex];
                    console.log(`Acquire Target: ${nextTargetIndex}:  ${nextTarget.designation}, ${nextTarget.name}`);
                    this.hud.acquireNewTarget(nextTarget);
                    eventBus.post(eventBusEvents.TARGET_CHANGED, {
                        mesh: nextTarget,                         // <-- ADD THIS
                        shields: nextTarget.shields,
                        maxShields: nextTarget.maxShields,
                        hull: nextTarget.hull,
                        maxHull: nextTarget.maxHull,
                        name: nextTarget.name,
                        designation: nextTarget.designation,
                        userId: nextTarget.userId,  // add this
                        speed: nextTarget.speed,
                        identified: nextTarget.identified,
                        faction: nextTarget.faction,
                        cargo: nextTarget.cargo,
                    });
                }
            }
        }
    };

    fireCannons = function(mesh) {
        if(mesh.hull <= 0) return;  // add this guard
        if(!this.power.trySpendLaser()) return;  // cannons drained — can't fire
        // move / translate them on the game world
        // console.log(`firing lasers`);
        this.laser.fire(mesh, 2, mesh.faction);
        this.updateServer(mesh,"LASERS");
        this.postLaserEnergy();
        // collision for lazers
    };

    setWarheadSystem = function(warheadSystem) {
        this.warheadSystem = warheadSystem;
        this.postWarheads();
    };

    postWarheads = function() {
        eventBus.post(eventBusEvents.WARHEADS_CHANGED, {
            count: this.object.warheads || 0,
            type: this.object.warheadType || null,
        });
    };

    fireWarhead = function() {
        const mesh = this.object;
        if(mesh.hull <= 0 || !this.warheadSystem) return;
        if(!(mesh.warheads > 0)) {
            // as in the original, a craft without launchers (TIE Fighter,
            // TIE Interceptor) has nothing to fire
            const now = performance.now();
            if(now - this._noWarheadNotice > 2000) {
                this._noWarheadNotice = now;
                showToast(mesh.warheadType ? 'WARHEADS EXPENDED' : 'NO WARHEADS FITTED', 2000);
            }
            return;
        }
        const now = performance.now();
        if(now - this._lastWarheadLaunch < WARHEAD_RELOAD_MS) return;
        this._lastWarheadLaunch = now;

        const target = this.warheadLock.getTarget();
        const quality = this.warheadLock.quality();
        const warhead = this.warheadSystem.launch(mesh, quality > 0 ? target : null, quality);
        if(!warhead) return;
        eventBus.post(eventBusEvents.GAME_STATE, {
            position: mesh.position,
            rotation: mesh.rotation,
            scale: mesh.scale,
            type: "WARHEAD",
            targetId: warhead.target ? warhead.target.userId : undefined,
            quality: warhead.quality,
            warheadType: warhead.type,
        });
        this.postWarheads();
    };

    updateWarheadLock = function(dt) {
        const target = this.hud && this.hud.getCurrentTarget ? this.hud.getCurrentTarget() : null;
        const state = this.warheadLock.update(dt, this.object, target || null);
        if(state !== this._lockState) {
            this._lockState = state;
            eventBus.post(eventBusEvents.WARHEAD_LOCK, { state });
        }
    };

    updateServer = function(mesh, type){
        eventBus.post(eventBusEvents.GAME_STATE, {
            position: mesh.position,
            rotation: mesh.rotation,
            scale: mesh.scale,
            type,
        });
    };

    update = function( elapsedTime ) {
        if(this.object.hull <= 0) return;

        // SceneManager calls update() with total elapsed time, not a per-frame
        // delta, so derive the delta here for the recharge-rate math
        const energyDt = (this._lastEnergyTick === null) ? 0 : Math.max(0, elapsedTime - this._lastEnergyTick);
        this._lastEnergyTick = elapsedTime;
        this.power.update(energyDt, this.object);
        this.updateWarheadLock(energyDt);
        // only push HUD updates when a displayed segment changes
        const laserSegment = Math.ceil(this.power.getLaserCharge() / this.power.getMaxLaserCharge() * 10);
        if(laserSegment !== this._laserSegment) {
            this._laserSegment = laserSegment;
            this.postLaserEnergy();
        }
        if(this.power.hasShields() && this.object.maxShields > 0) {
            const shieldSegment = Math.ceil(this.object.shields / this.object.maxShields * 10);
            if(shieldSegment !== this._shieldSegment) {
                this._shieldSegment = shieldSegment;
                eventBus.post(eventBusEvents.PLAYER_DAMAGED, {
                    shields: this.object.shields,
                    maxShields: this.object.maxShields,
                    hull: this.object.hull,
                    maxHull: this.object.maxHull,
                });
            }
        }

        const matrix = new THREE.Matrix4();
        matrix.extractRotation( this.object.matrix );

        const directionVector = new THREE.Vector3( 0, 0, 1 );
        directionVector.applyMatrix4(matrix);
        this.updateSpeed();
        const direction = this.moveState.back ? 1 : -1;
        const stepVector = directionVector.multiplyScalar( this.speed * direction );
        const tPosition = this.object.position.clone().add(stepVector);
        const collision = this.collisionManager.checkCollision({
            position: tPosition,
            name: 'Player'
        });
        if(!collision){
            this.autoForward = true;
            this.object.translateZ( this.moveVector.z * this.speed );
            if(this.moveState.forward === 1) {
                let flyType = "FLYBY";
                if(this.object.faction === "REBELLION"){
                    flyType = "REBEL_FLYBY";
                }
                this.audio.playSound(flyType, this.object);
            }
            this.updateServer(this.object, "PLAYER");
        } else {
            this.autoForward = false;
        }

        const { pitch, yaw, roll } = this.updateSteering();
        this.tmpQuaternion.set( pitch / 2, yaw / 2, roll / 2, 1 ).normalize();
        this.object.quaternion.multiply( this.tmpQuaternion );
        this.updateKnock();
        this.updateLean();

        // expose the rotation vector for convenience
        this.object.rotation.setFromQuaternion( this.object.quaternion, this.object.rotation.order );
        this.camera.rotation.setFromQuaternion( this.object.quaternion, this.object.rotation.order );

        this.setCameraPositionRelativeToMeshAndFollow(this.camera, this.object);
    };

    getContainerDimensions = function() {
        let containerDimensions = {
            size	: [ window.innerWidth, window.innerHeight ],
            offset	: [ 0, 0 ]
        };

        if ( this.domElement != document ) {
            containerDimensions = {
                size	: [ this.domElement.offsetWidth, this.domElement.offsetHeight ],
                    offset	: [ this.domElement.offsetLeft,  this.domElement.offsetTop ]
            };

        }

        return containerDimensions;
    };
    dispose = function() {

        this.domElement.removeEventListener( 'contextmenu', contextmenu, false );
        this.domElement.removeEventListener( 'mousedown', _mousedown, false );
        this.domElement.removeEventListener( 'mousemove', _mousemove, false );
        this.domElement.removeEventListener( 'mouseup', _mouseup, false );

        window.removeEventListener( 'onKeyDown', _onKeyDown, false );
        window.removeEventListener( 'onKeyUp', _onKeyUp, false );

    };

    resetPosition = function() {
        this.object.position.x = this.config.position.x;
        this.object.position.y = this.config.position.y;
        this.object.position.z = this.config.position.z;
        this.object.scale.x = this.config.scale;
        this.object.scale.z = this.config.scale;
        this.object.scale.y = this.config.scale;

        this.setCameraPositionRelativeToMeshAndFollow(this.camera, this.object);
    }
}





