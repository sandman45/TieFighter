const { test, expect } = require('./game');

// The fast ray test behind the aim crosshair and laser hits must agree with
// three.js's own raycaster, on the real ship models.
test('fast ray tests agree with the three.js raycaster', { tag: '@graphics' }, async ({ page }) => {
    await page.goto('/');
    const results = await page.evaluate(async () => {
        const base = 'https://threejsfundamentals.org/threejs/resources/threejs/r119/';
        const THREE = await import(base + 'build/three.module.js');
        const { GLTFLoader } = await import(base + 'examples/jsm/loaders/GLTFLoader.js');
        const { Model } = await import('/js/utils/ModelLoader.js');
        const { firstHit, prepareForRays } = await import('/js/utils/meshRaycast.js');

        let seed = 7;   // the same rays every run
        const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

        const results = [];
        for (const name of ['Y_WING', 'X_WING', 'TIE_FIGHTER', 'TRANSPORT', 'ISD']) {
            const gltf = await new Promise((resolve, reject) => new GLTFLoader().load('/' + Model[name], resolve, undefined, reject));
            const ship = new THREE.Group();
            gltf.scene.rotation.y = 3.15;
            gltf.scene.scale.setScalar(0.3);
            ship.add(gltf.scene);
            ship.position.set(50, 20, -80);
            ship.rotation.set(0.4, 1.1, -0.3);
            ship.updateMatrixWorld(true);
            const buildStart = performance.now();
            prepareForRays(ship);
            const buildMs = performance.now() - buildStart;

            const box = new THREE.Box3().setFromObject(ship);
            const size = box.getSize(new THREE.Vector3());
            const inBox = () => new THREE.Vector3(random(), random(), random()).multiply(size).add(box.min);
            let hits = 0, differ = 0, slowMs = 0, fastMs = 0, worst = 0;
            for (let i = 0; i < 150; i++) {
                const origin = inBox().addScaledVector(
                    new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), size.length() * 2 * random());
                const direction = inBox().sub(origin).normalize();
                const raycaster = new THREE.Raycaster(origin, direction, 0, i % 3 ? Infinity : size.length());
                let t = performance.now();
                const expected = raycaster.intersectObject(ship, true)[0];
                slowMs += performance.now() - t;
                t = performance.now();
                const actual = firstHit(ship, raycaster);
                fastMs += performance.now() - t;
                if (expected) hits++;
                if (!!expected !== !!actual) differ++;
                else if (expected) worst = Math.max(worst, Math.abs(expected.distance - actual.distance), expected.point.distanceTo(actual.point));
            }
            results.push({ name, hits, differ, worst, size: size.length(), slowMs, fastMs, buildMs });
        }
        return results;
    });

    for (const { name, hits, differ, worst, size, slowMs, fastMs, buildMs } of results) {
        console.log(`${name}: ${hits}/150 hit, ${differ} differ, off by at most ${worst.toExponential(1)}, ${slowMs.toFixed(0)} ms -> ${fastMs.toFixed(0)} ms, prepared in ${buildMs.toFixed(0)} ms`);
        expect(hits).toBeGreaterThan(10);
        expect(differ).toBe(0);
        expect(worst).toBeLessThan(size * 1e-4);
    }
});
