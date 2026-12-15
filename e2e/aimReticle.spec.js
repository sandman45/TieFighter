const { test, expect } = require('@playwright/test');

// Runs the real AimReticle module in the browser against small hand-built
// scenes: a shooter at the origin facing -Z (the bolts' direction) and 4x4x4
// box "ships" placed around it.
test('aim reticle predicts hits, misses, friendlies and leads moving targets', async ({ page }) => {
    await page.goto('/');

    const result = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const { AimReticle } = await import('/js/HUD/aimReticle.js');

        const BOLT_SPEED = 2.2;
        const canvas = document.createElement('canvas');
        const camera = new THREE.PerspectiveCamera(60, 1, 1, 3000);

        function makeScene(ships) {
            const scene = new THREE.Scene();
            const shooter = new THREE.Group();
            Object.assign(shooter, { userId: 'PLAYER', hull: 100, faction: 'IMPERIAL' });
            scene.add(shooter);
            ships.forEach(({ x, z, faction }, i) => {
                const ship = new THREE.Group();
                ship.add(new THREE.Mesh(new THREE.BoxBufferGeometry(4, 4, 4), new THREE.MeshBasicMaterial()));
                Object.assign(ship, { userId: `SHIP${i}`, hull: 100, faction });
                ship.position.set(x, 0, z);
                scene.add(ship);
            });
            scene.updateMatrixWorld(true);
            return { scene, shooter, ships: scene.children.slice(1) };
        }

        function predict({ scene, shooter }) {
            const reticle = new AimReticle(canvas, camera);
            const hit = reticle.predictHit(scene, shooter, BOLT_SPEED);
            return hit ? { userId: hit.ship.userId, hostile: AimReticle.isHostile(shooter, hit.ship) } : null;
        }

        const ahead = predict(makeScene([{ x: 0, z: -100, faction: 'REBELLION' }]));
        const aside = predict(makeScene([{ x: 30, z: -100, faction: 'REBELLION' }]));
        const friendly = predict(makeScene([{ x: 0, z: -100, faction: 'NEUTRAL' }]));
        const nearest = predict(makeScene([
            { x: 0, z: -200, faction: 'REBELLION' },
            { x: 0, z: -80, faction: 'REBELLION' },
        ]));

        // a ship crossing left to right at 0.4 units/frame, 18 units left of
        // the line: a bolt takes ~45 frames to get there, so it should hit
        // only when the reticle leads the target by its motion
        function crossing() {
            const setup = makeScene([{ x: -18.6, z: -100, faction: 'REBELLION' }]);
            const reticle = new AimReticle(canvas, camera);
            const firstLook = reticle.predictHit(setup.scene, setup.shooter, BOLT_SPEED);
            reticle.rememberPositions(setup.scene);
            setup.ships[0].position.x += 0.4;          // one frame of motion
            setup.scene.updateMatrixWorld(true);
            const withLead = reticle.predictHit(setup.scene, setup.shooter, BOLT_SPEED);
            return { firstLook: !!firstLook, withLead: !!withLead };
        }

        return { ahead, aside, friendly, nearest, crossing: crossing() };
    });

    expect(result.ahead).toEqual({ userId: 'SHIP0', hostile: true });
    expect(result.aside).toBeNull();
    expect(result.friendly).toEqual({ userId: 'SHIP0', hostile: false });
    expect(result.nearest).toEqual({ userId: 'SHIP1', hostile: true });
    // no motion seen yet: the ship is off the line, so no hit
    expect(result.crossing.firstLook).toBe(false);
    // once its motion is known, the lead puts it on the line
    expect(result.crossing.withLead).toBe(true);
});
