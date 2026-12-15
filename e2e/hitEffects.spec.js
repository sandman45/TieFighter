const { test, expect } = require('@playwright/test');

// Real hits through WeaponsCollisionManager: the damage, and the flash shown.
test('hits flash and throw sparks: lasers small, warheads big, shields their own colour', async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const HitEffects = (await import('/js/sceneSubjects/HitEffects.js')).default;
        const WeaponsCollisionManager = (await import('/js/controls/WeaponsCollisionManager.js')).default;

        function hitOnce({ shields, warhead }) {
            const scene = new THREE.Scene();
            const ship = new THREE.Group();
            ship.add(new THREE.Mesh(new THREE.BoxBufferGeometry(2, 2, 2), new THREE.MeshBasicMaterial()));
            Object.assign(ship, { userId: 'T', name: 'X_WING', hull: 1000, shields });
            scene.add(ship);
            let sounds = 0;
            const effects = HitEffects(scene, { playSound: () => { sounds++; } }, new THREE.PerspectiveCamera());
            let pending = true;
            const weapon = { checkCollision: () => {
                if (!pending) return { collision: false };
                pending = false;
                return warhead
                    ? { collision: true, name: 'Warhead-hit', hitPoint: new THREE.Vector3(0, 0, 1), damage: 300 }
                    : { collision: true, name: 'Laser-hit', hitPoint: new THREE.Vector3(0, 0, 1), shooterName: 'TIE_FIGHTER' };
            } };
            WeaponsCollisionManager([weapon], 'P', scene, { multiPlayer: { active: false } })
                .checkCollision([effects, { mesh: ship }]);

            effects.update(0);
            effects.update(0.05);
            const group = scene.children[1];
            const flare = group.children[1];
            const size = flare.scale.x;
            const color = flare.material.color.getHex();
            // the flash rides along with the ship
            ship.position.x += 5;
            effects.update(0.1);
            const followed = group.position.x;
            for (let t = 0.2; t < 2; t += 0.1) effects.update(t);
            return { size, color, followed, sounds, damage: 1000 + shields - ship.hull - ship.shields, left: scene.children.length };
        }

        return {
            hull: hitOnce({ shields: 0 }),
            shield: hitOnce({ shields: 100 }),
            warhead: hitOnce({ shields: 0, warhead: true }),
        };
    });

    expect(result.hull.damage).toBe(20);
    expect(result.shield.damage).toBe(20);
    expect(result.warhead.damage).toBe(300);
    expect(result.warhead.size).toBeGreaterThan(result.hull.size * 2);
    expect(result.shield.color).not.toBe(result.hull.color);
    for (const hit of Object.values(result)) {
        expect(hit.sounds).toBe(1);
        expect(hit.followed).toBeCloseTo(5);
        expect(hit.left).toBe(1);   // only the ship remains once it burns out
    }
});
