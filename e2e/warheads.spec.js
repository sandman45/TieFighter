const { test, expect } = require('@playwright/test');

// Runs the real warhead modules in the browser against small hand-built
// scenes: box "ships" with the fields the game gives every craft.
test('warhead loadouts, lock-on, homing and damage follow the original', async ({ page }) => {
    await page.goto('/');

    const result = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const stats = await import('/js/data/warheadStats.js');
        const { createWarheadLock } = await import('/js/sceneSubjects/weapons/WarheadLock.js');
        const Warheads = (await import('/js/sceneSubjects/weapons/Warheads.js')).default;

        const loadouts = {
            xwingMissiles: stats.warheadLoadout('X_WING', 'MISSILE'),
            xwingDefault: stats.warheadLoadout('X_WING'),
            ywingTorpedoes: stats.warheadLoadout('Y_WING', 'TORPEDO'),
            awingDefault: stats.warheadLoadout('A_WING'),
            tieFighter: stats.warheadLoadout('TIE_FIGHTER', 'MISSILE'),
        };

        function ship(scene, userId, name, x, z, extra = {}) {
            const group = new THREE.Group();
            group.add(new THREE.Mesh(new THREE.BoxBufferGeometry(2, 2, 2), new THREE.MeshBasicMaterial()));
            Object.assign(group, { userId, name, hull: 100, faction: 'REBELLION' }, extra);
            group.position.set(x, 0, z);
            scene.add(group);
            return group;
        }

        // lock: a target dead ahead locks after the full lock time, at quality 5
        function lockTest(targetX) {
            const scene = new THREE.Scene();
            const shooter = ship(scene, 'P', 'TIE_ADVANCED', 0, 0, { warheads: 8, warheadType: 'MISSILE', faction: 'IMPERIAL' });
            const target = ship(scene, 'T', 'X_WING', targetX, -100);
            scene.updateMatrixWorld(true);
            const lock = createWarheadLock();
            const states = [];
            for (let t = 0; t < 5; t += 0.1) states.push(lock.update(0.1, shooter, target));
            return { first: states[1], final: states[states.length - 1], quality: lock.quality() };
        }

        // homing: a locked missile launched straight ahead catches a target
        // 40 units off to the side; an unlocked one flies past it
        function flight(quality) {
            const scene = new THREE.Scene();
            const shooter = ship(scene, 'P', 'TIE_ADVANCED', 0, 0, { warheads: 8, warheadType: 'MISSILE', faction: 'IMPERIAL' });
            const target = ship(scene, 'T', 'X_WING', 40, -120);
            scene.updateMatrixWorld(true);
            const system = Warheads(scene, null);
            system.launch(shooter, target, quality);
            let hit = null;
            for (let frame = 0; frame < 600 && !hit; frame++) {
                system.update(frame / 60);
                scene.updateMatrixWorld(true);
                const check = system.checkCollision(target);
                if (check.collision) hit = { frame, damage: check.damage };
            }
            return { hit, ammoLeft: shooter.warheads, inFlight: system.active.length };
        }

        // a capital-ship-like target whose model sits well above its origin
        // (as the ISD's does): the torpedo must home on the hull, not the origin
        function offsetModel() {
            const scene = new THREE.Scene();
            const shooter = ship(scene, 'P', 'Y_WING', 0, 0, { warheads: 6, warheadType: 'TORPEDO' });
            const isd = new THREE.Group();
            const hull = new THREE.Mesh(new THREE.BoxBufferGeometry(60, 20, 120), new THREE.MeshBasicMaterial());
            hull.position.set(0, 40, 0);
            isd.add(hull);
            Object.assign(isd, { userId: 'ISD1', name: 'ISD', hull: 1500, faction: 'IMPERIAL' });
            isd.position.set(0, -40, -200);
            scene.add(isd);
            scene.updateMatrixWorld(true);
            const system = Warheads(scene, null);
            system.launch(shooter, isd, 5);
            for (let frame = 0; frame < 3000; frame++) {
                system.update(frame / 60);
                scene.updateMatrixWorld(true);
                const check = system.checkCollision(isd);
                if (check.collision) return { frame, damage: check.damage };
            }
            return null;
        }

        return {
            offsetModel: offsetModel(),
            loadouts,
            lockAhead: lockTest(0),
            lockOffAxis: lockTest(60),
            lockTime: stats.LOCK_SECONDS,
            homing: flight(5),
            straight: flight(0),
            torpedoOnISD: stats.warheadDamage('TORPEDO', 'ISD'),
            missileOnFighter: stats.warheadDamage('MISSILE', 'X_WING'),
        };
    });

    expect(result.loadouts.xwingMissiles).toEqual({ type: 'MISSILE', count: 6 });
    expect(result.loadouts.xwingDefault).toEqual({ type: 'TORPEDO', count: 4 });
    expect(result.loadouts.ywingTorpedoes).toEqual({ type: 'TORPEDO', count: 6 });
    expect(result.loadouts.awingDefault).toEqual({ type: 'MISSILE', count: 12 });
    expect(result.loadouts.tieFighter).toEqual({ type: null, count: 0 });

    expect(result.lockTime).toBeCloseTo(4.72, 2);
    expect(result.lockAhead.first).toBe('locking');
    expect(result.lockAhead.final).toBe('locked');
    expect(result.lockAhead.quality).toBe(5);
    expect(result.lockOffAxis.final).toBe('none');

    expect(result.homing.hit).not.toBeNull();
    expect(result.homing.hit.damage).toBe(300);
    expect(result.homing.ammoLeft).toBe(7);
    expect(result.homing.inFlight).toBe(0);
    expect(result.straight.hit).toBeNull();

    expect(result.offsetModel).not.toBeNull();
    expect(result.offsetModel.damage).toBeCloseTo(62.5, 5);
    expect(result.torpedoOnISD).toBeCloseTo(62.5, 5);
    expect(result.missileOnFighter).toBe(300);
});
