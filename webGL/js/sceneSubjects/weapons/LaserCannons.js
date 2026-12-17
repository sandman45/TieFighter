import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { boltStrike, CANNON_OFFSET } from './boltHit.js';

// Laser bolts in flight, for every ship in the scene. A bolt that misses flies
// on to the edge of the map, so a dogfight has dozens in the air at once: keep
// the work done per bolt small, and do per-ship work once, not once per bolt.

const LASER_TYPES = {
    IMPERIAL: "green",
    REBELLION: "red"
};
const BOLT_DRAWN_RADIUS = 0.2;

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
    const geometry = new THREE.SphereBufferGeometry(BOLT_DRAWN_RADIUS, 14, 10);
    const materials = {};

    function materialFor(laserType) {
        if(!materials[laserType]) {
            materials[laserType] = new THREE.MeshPhongMaterial({ color: LASER_TYPES[laserType] });
        }
        return materials[laserType];
    }

    function fire(sourceShipMesh, numberOfLasers, laserType) {
        // built from .rotation, NOT .matrix — .matrix is only refreshed by the
        // render pass, so it lags one tick behind .rotation
        const rotation = new THREE.Matrix4().makeRotationFromEuler(sourceShipMesh.rotation);
        // cannons sit either side of the nose, whatever way the ship faces
        const right = new THREE.Vector3(1, 0, 0).applyMatrix4(rotation).normalize();
        const direction = new THREE.Vector3(0, 0, -1).applyMatrix4(rotation).normalize();

        const fired = [];
        for(let l=0; l<numberOfLasers; l++) {
            const mesh = new THREE.Mesh(geometry, materialFor(laserType));
            mesh.position.copy(sourceShipMesh.position)
                .addScaledVector(right, l === 0 ? -CANNON_OFFSET : CANNON_OFFSET);
            scene.add(mesh);
            fired.push({
                mesh,
                direction,
                shooterId: sourceShipMesh.userId,
                shooterName: sourceShipMesh.name,   // craft type, sets the damage
            });
        }
        bolts.push(...fired);
        audio.playSound(laserType === "REBELLION" ? "REBEL_BLAST" : "BLAST", fired[0].mesh);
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

            if(!box) {
                const padding = PADDING[ship.name] !== undefined ? PADDING[ship.name] : DEFAULT_PADDING;
                box = new THREE.Box3().setFromObject(ship).expandByScalar(padding);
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
            };
        }
        return { collision: false };
    }

    return {
        fire,
        checkCollision,
        update,
        // distance a bolt travels per frame (the aim reticle leads targets with it)
        boltSpeed: config.speed,
    }
}
