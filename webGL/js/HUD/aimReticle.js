import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { boltStrike, CANNON_OFFSET, BOLT_RADIUS } from '../sceneSubjects/weapons/boltHit.js';
import { boxOf } from "../utils/shipBox.js";
import { hostile } from "../data/sides.js";

// Laser aim point: a crosshair on the line the player's bolts actually fly
// (straight off the nose, see LaserCannons.js), which turns neon green when a
// bolt fired now would hit an enemy, amber when a friendly or neutral ship is
// in the line of fire, and stays dim otherwise.
//
// Targets move while a bolt is in flight, so each ship is tested where it
// will be when the bolt reaches it: its per-frame velocity (bolts also move a
// fixed distance per frame) times the bolt's travel time.

const AIM_RANGE      = 600;   // world units; beyond this the lead estimate is unreliable
const IDLE_DISTANCE  = 200;   // crosshair range when no ship is anywhere near the line of fire
const RANGING_CONE   = 0.35;  // rad (20 deg): a ship this close to the line of fire sets the range
const MIN_DISTANCE   = 10;
const RANGE_SMOOTHING = 0.25; // share of the remaining range change applied per frame
const COLOR_IDLE     = '#1f9f4a';
const COLOR_HIT      = '#39ff14';
const COLOR_FRIENDLY = '#ffb000';
const RADIUS         = 11;    // px, crosshair ring
const TICK           = 7;     // px, length of each tick outside the ring

export class AimReticle {
    constructor(overlayCanvas, camera) {
        this.canvas = overlayCanvas;
        this.ctx = overlayCanvas.getContext('2d');
        this.camera = camera;
        this.lastPositions = new Map();  // ship uuid -> position last frame
        this.state = 'idle';             // 'idle' | 'hit' | 'friendly'
        this.range = IDLE_DISTANCE;      // distance along the bolt path the crosshair is drawn at
    }

    // forward direction of the bolts, built exactly as LaserCannons does
    static boltDirection(shooter) {
        const matrix = new THREE.Matrix4().makeRotationFromEuler(shooter.rotation);
        return new THREE.Vector3(0, 0, 1).applyMatrix4(matrix).normalize().negate();
    }

    // ships a bolt could hit: scene children that are live, visible craft
    static candidates(scene, shooter) {
        return scene.children.filter(child =>
            child !== shooter
            && child.userId
            && child.userId !== shooter.userId
            && child.hull > 0
            && child.visible !== false
            && child.arrived !== false);
    }

    static isHostile(shooter, ship) {
        return hostile(shooter.faction, ship.faction);
    }

    // where a ship will be when a bolt fired now reaches it
    lead(origin, ship, boltSpeed) {
        const last = this.lastPositions.get(ship.uuid);
        const velocity = last ? ship.position.clone().sub(last) : new THREE.Vector3();

        // bolt travel time to the ship (frames), refined once for the lead
        let travel = origin.distanceTo(ship.position) / boltSpeed;
        const ahead = ship.position.clone().addScaledVector(velocity, travel);
        travel = origin.distanceTo(ahead) / boltSpeed;
        return { velocity, ahead, travel };
    }

    // How far along the bolt path to draw the crosshair. The chase camera sits
    // above the ship, so the path's place on screen depends on the distance:
    // drawn at a fixed range, the crosshair is too high for a nearer ship and
    // drops when the hit is detected. So range it on the ship being aimed at
    // before it is hit: the selected target if it is near the line of fire,
    // otherwise whichever ship is nearest to that line.
    aimDistance(scene, shooter, boltSpeed, hit, selected) {
        if (hit) return hit.distance;

        const origin = shooter.position;
        const dir = AimReticle.boltDirection(shooter);
        let best = null;
        AimReticle.candidates(scene, shooter).forEach(ship => {
            const toShip = this.lead(origin, ship, boltSpeed).ahead.sub(origin);
            const distance = toShip.dot(dir);
            if (distance <= 0 || distance > AIM_RANGE) return;
            const angle = toShip.angleTo(dir);
            if (angle > RANGING_CONE) return;
            const rank = ship === selected ? -1 : angle;
            if (!best || rank < best.rank) best = { rank, distance };
        });
        return best ? Math.max(MIN_DISTANCE, best.distance) : IDLE_DISTANCE;
    }

    // nearest predicted hit along the bolt path: { distance, ship } or null
    predictHit(scene, shooter, boltSpeed) {
        const origin = shooter.position;
        const dir = AimReticle.boltDirection(shooter);
        const box = new THREE.Box3();
        // bolts leave from a cannon on either side, not from the ship's centre
        const right = new THREE.Vector3(1, 0, 0)
            .applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(shooter.rotation)).normalize();
        let best = null;

        AimReticle.candidates(scene, shooter).forEach(ship => {
            const { velocity, ahead, travel } = this.lead(origin, ship, boltSpeed);
            if (origin.distanceTo(ahead) > AIM_RANGE * 1.5) return;

            // moving the ray back by the ship's motion is the same as moving
            // the ship forward to where it will be
            const shiftedOrigin = origin.clone().addScaledVector(velocity, -travel);

            boxOf(ship, box).expandByScalar(BOLT_RADIUS);
            for (const side of [-CANNON_OFFSET, CANNON_OFFSET]) {
                const cannon = shiftedOrigin.clone().addScaledVector(right, side);
                if (!new THREE.Ray(cannon, dir).intersectsBox(box)) continue;

                // the same test that scores the bolts in flight
                const strike = boltStrike(cannon, dir, ship, AIM_RANGE);
                if (!strike) continue;
                if (!best || strike.distance < best.distance) {
                    best = { distance: strike.distance, ship };
                }
                break;   // one bolt landing is a hit
            }
        });

        return best;
    }

    rememberPositions(scene) {
        scene.children.forEach(child => {
            if (child.userId) this.lastPositions.set(child.uuid, child.position.clone());
        });
    }

    update(scene, shooter, boltSpeed, selected = null) {
        this.aim(scene, shooter, boltSpeed, selected);
        this.show(shooter);
    }

    // works out what a bolt fired now would hit; once per step of the game,
    // which is what ships' and bolts' speeds are counted in
    aim(scene, shooter, boltSpeed, selected = null) {
        if (!scene || !shooter || !boltSpeed || shooter.hull <= 0) {
            if (scene) this.rememberPositions(scene);
            this.state = 'idle';
            return;
        }

        const hit = this.predictHit(scene, shooter, boltSpeed);
        const distance = this.aimDistance(scene, shooter, boltSpeed, hit, selected);
        this.rememberPositions(scene);

        if (!hit) this.state = 'idle';
        else this.state = AimReticle.isHostile(shooter, hit.ship) ? 'hit' : 'friendly';

        // ease between ranges; screen position follows 1 / distance, so ease that
        this.range = 1 / THREE.MathUtils.lerp(1 / this.range, 1 / Math.max(1, distance), RANGE_SMOOTHING);
    }

    // draws on the shared overlay; call after TargetingReticle.update (which
    // clears the canvas each frame)
    show(shooter) {
        if (!shooter || shooter.hull <= 0) return;
        const aimPoint = shooter.position.clone()
            .addScaledVector(AimReticle.boltDirection(shooter), this.range);

        this.camera.updateMatrixWorld();
        const ndc = aimPoint.project(this.camera);
        if (ndc.z > 1) return;  // behind the camera
        const x = (ndc.x * 0.5 + 0.5) * this.canvas.width;
        const y = (-ndc.y * 0.5 + 0.5) * this.canvas.height;
        this.draw(x, y);
    }

    draw(x, y) {
        const ctx = this.ctx;
        const color = this.state === 'hit' ? COLOR_HIT
            : this.state === 'friendly' ? COLOR_FRIENDLY : COLOR_IDLE;
        const lit = this.state !== 'idle';

        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.globalAlpha = lit ? 1 : 0.75;
        ctx.lineWidth = lit ? 2.5 : 1.5;
        if (lit) {
            ctx.shadowColor = color;
            ctx.shadowBlur = 12;
        }

        ctx.beginPath();
        ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
        ctx.moveTo(x - RADIUS - TICK, y); ctx.lineTo(x - RADIUS, y);
        ctx.moveTo(x + RADIUS, y);        ctx.lineTo(x + RADIUS + TICK, y);
        ctx.moveTo(x, y - RADIUS - TICK); ctx.lineTo(x, y - RADIUS);
        ctx.moveTo(x, y + RADIUS);        ctx.lineTo(x, y + RADIUS + TICK);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(x, y, lit ? 2.5 : 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}
