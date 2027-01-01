import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { boltStrike, CANNON_OFFSET } from './boltHit.js';
import { boxOf } from "../../utils/shipBox.js";
import { boltEffect } from "../../utils/originalSounds.js";
import { BOLT_COLOURS, boltGeometry, boltMaterial } from "../../utils/laserBolt.js";

// Laser bolts in flight, for every ship in the scene. A bolt that misses flies
// on to the edge of the map, so a dogfight has dozens in the air at once: keep
// the work done per bolt small, and do per-ship work once, not once per bolt.

// the Rebels' sound for anyone but the Empire, an ion cannon or a neutral
const rebelBuilt = type => !['IMPERIAL', 'ION', 'NEUTRAL'].includes(type);
// Drawn as a streak along its path, only for the look: what it strikes is
// worked out from its middle (boltHit.js), over this same length
const BOLT_LENGTH = 4;
const BOLT_DRAWN_RADIUS = 0.12;
const LENGTHWISE = new THREE.Vector3(0, 0, 1);
const TURBOLASER_SCALE = 4;   // a starship's turbolaser bolt, drawn this much bigger

// How far outside a ship's bounding box a bolt is still given the precise test:
// enough not to miss fast-moving bolts
const PADDING = {
    ISD:             15,  // large ship — wider pre-check zone
    SHUTTLE:         5,
    Y_WING:          5,
    X_WING:          5,
    A_WING:          4,
    B_WING:          5,
    TIE_FIGHTER:     3,
    TIE_INTERCEPTOR: 3,
    TIE_ADVANCED:    3,
    TIE_DEFENDER:    3,
    TIE_BOMBER:      3,
};
const DEFAULT_PADDING = 4;

export default (scene, config, collisionManager, audio) => {

    let bolts = [];
    // every bolt shares one shape, and one material per color
    const geometry = boltGeometry(BOLT_LENGTH, BOLT_DRAWN_RADIUS);
    const materials = {};

    function materialFor(laserType) {
        if(!materials[laserType]) {
            // a battle's own sides (the Dimok, the Ripoblus) fly Rebel-built craft
            materials[laserType] = boltMaterial(BOLT_COLOURS[laserType] || BOLT_COLOURS.REBELLION);
            // the missions' renderer brightens what it draws (gammaOutput), the
            // menus' doesn't: without this the colours wash out to pastels
            materials[laserType].color.convertSRGBToLinear();
        }
        return materials[laserType];
    }

    // A ship whose ionCannons flag is set (an Assault Gunboat out to disable
    // its target) fires ion bolts instead of lasers.
    // spread: degrees, a cone the volley is thrown off its nose by, at random
    // (a computer pilot's accuracy by its skill, pilotSkill.js#combatFor)
    function fire(sourceShipMesh, numberOfLasers, laserType, { spread = 0 } = {}) {
        // a computer pilot's volley costs its cannons' charge (ai/aiPower.js);
        // drained, nothing fires
        if(sourceShipMesh.aiPower && !sourceShipMesh.powerManaged && !sourceShipMesh.aiPower.trySpend()) return;
        if(sourceShipMesh.ionCannons) laserType = 'ION';
        // built from .rotation, NOT .matrix — .matrix is only refreshed by the
        // render pass, so it lags one tick behind .rotation
        const rotation = new THREE.Matrix4().makeRotationFromEuler(sourceShipMesh.rotation);
        // cannons sit either side of the nose, whatever way the ship faces
        const right = new THREE.Vector3(1, 0, 0).applyMatrix4(rotation).normalize();
        const direction = new THREE.Vector3(0, 0, -1).applyMatrix4(rotation).normalize();
        if(spread > 0) {
            // anywhere in the cone, evenly over its disc
            const off = Math.tan(spread * Math.PI / 180) * Math.sqrt(Math.random()), turn = Math.random() * Math.PI * 2;
            const up = new THREE.Vector3(0, 1, 0).applyMatrix4(rotation).normalize();
            direction.addScaledVector(right, off * Math.cos(turn)).addScaledVector(up, off * Math.sin(turn)).normalize();
        }

        const fired = [];
        for(let l=0; l<numberOfLasers; l++) {
            const mesh = new THREE.Mesh(geometry, materialFor(laserType));
            mesh.position.copy(sourceShipMesh.position)
                .addScaledVector(right, l === 0 ? -CANNON_OFFSET : CANNON_OFFSET);
            scene.add(mesh);
            fired.push(bolt(mesh, direction, sourceShipMesh, laserType));
        }
        bolts.push(...fired);
        audio.playSound(rebelBuilt(laserType) ? "REBEL_BLAST" : "BLAST", fired[0].mesh,
            boltEffect(rebelBuilt(laserType), { ion: laserType === 'ION' }));
    }

    function bolt(mesh, direction, sourceShipMesh, laserType, heavy = false) {
        mesh.quaternion.setFromUnitVectors(LENGTHWISE, direction);   // along its path
        return {
            mesh,
            direction,
            shooterId: sourceShipMesh.userId,
            shooterName: sourceShipMesh.name,   // craft type, sets the damage
            // the AI's bolts pass through its own side: a flight chasing one
            // target would otherwise fly into its leader's bolts. The
            // player's hit anyone.
            shooterFaction: sourceShipMesh.playerName ? null : sourceShipMesh.faction,
            // (the side it was fired for, the player's too: nobody shoots down
            // their own side's warheads)
            side: sourceShipMesh.faction,
            ion: laserType === 'ION',
            ...(heavy ? { weapon: 'TURBOLASER' } : {}),
        };
    }

    // one bolt from a point in any direction: a capital ship's turret
    // ({ heavy }: a turbolaser, drawn bigger and doing the original's double damage)
    function fireFrom(sourceShipMesh, origin, direction, laserType, { heavy = false } = {}) {
        const mesh = new THREE.Mesh(geometry, materialFor(laserType));
        mesh.position.copy(origin);
        if(heavy) mesh.scale.setScalar(TURBOLASER_SCALE);
        scene.add(mesh);
        bolts.push(bolt(mesh, direction.clone().normalize(), sourceShipMesh, laserType, heavy));
        audio.playSound(rebelBuilt(laserType) ? "REBEL_BLAST" : "BLAST", mesh,
            boltEffect(rebelBuilt(laserType), { ion: laserType === 'ION', heavy }));
    }

    function update() {
        bolts = bolts.filter(bolt => {
            if(collisionManager.checkCollision({ position: bolt.mesh.position, name: 'LASER' })) {
                scene.remove(bolt.mesh);
                return false;
            }
            bolt.mesh.position.addScaledVector(bolt.direction, config.speed);
            return true;
        });
    }

    // the first bolt found striking this ship, which is then spent
    function checkCollision(ship) {
        if(ship.name === 'EXPLOSION' || !ship.parent) return { collision: false };

        let box = null;   // the ship's bounds, worked out once for all the bolts
        for(let i=0; i<bolts.length; i++) {
            const bolt = bolts[i];
            if(bolt.shooterId === ship.userId) continue;
            if(bolt.shooterFaction && bolt.shooterFaction === ship.faction) continue;

            if(!box) {
                const padding = PADDING[ship.name] !== undefined ? PADDING[ship.name] : DEFAULT_PADDING;
                box = boxOf(ship).expandByScalar(padding);
            }
            if(!box.containsPoint(bolt.mesh.position)) continue;

            // cast from a small distance behind the bolt, along its path: the
            // same test the aim reticle uses, so green means a hit
            const origin = bolt.mesh.position.clone().addScaledVector(bolt.direction, -2);
            const strike = boltStrike(origin, bolt.direction, ship, 4);
            if(!strike) continue;

            scene.remove(bolt.mesh);
            bolts.splice(i, 1);
            return {
                collision: true,
                name: 'Laser-hit',
                hitPoint: strike.point.clone(),
                shooterName: bolt.shooterName,
                shooterId: bolt.shooterId,
                ...(bolt.ion ? { ion: true } : {}),
                ...(bolt.weapon ? { weapon: bolt.weapon } : {}),
            };
        }
        return { collision: false };
    }

    // the bolts in flight (WeaponsCollisionManager tests them against warheads)
    const liveBolts = () => bolts;
    // a bolt that has struck something other than a ship: gone
    function spend(spent) {
        const index = bolts.indexOf(spent);
        if(index === -1) return;
        scene.remove(spent.mesh);
        bolts.splice(index, 1);
    }

    return {
        fire,
        fireFrom,
        checkCollision,
        update,
        liveBolts,
        spend,
        // distance a bolt travels per frame (the aim reticle leads targets with it)
        boltSpeed: config.speed,
    }
}
