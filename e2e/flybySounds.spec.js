const { test, expect } = require('@playwright/test');

// Rebel fighters and the shuttle are heard as they pass the player, with the
// real FlybySounds module and a stand-in for the audio.
test('rebel fighters and shuttles are heard when they pass close by', async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const FlybySounds = (await import('/js/sceneSubjects/FlybySounds.js')).default;

        // plays out a list of steps { at, z, ...changes to the ship }, counting the sounds so far after each
        function fly(name, steps) {
            const scene = new THREE.Scene();
            const make = shipName => {
                const group = Object.assign(new THREE.Group(), { name: shipName, hull: 100 });
                scene.add(group);
                return group;
            };
            const player = make('TIE_FIGHTER');
            const ship = make(name);
            ship.position.z = -200;
            let sounds = 0, moves = 0;
            const audio = { playFlyby: () => { sounds++; return { isPlaying: true }; }, moveSound: () => { moves++; } };
            const flybys = FlybySounds({ ships: [player, ship], player, audio });
            const counts = steps.map(({ at, z, ...changes }) => {
                Object.assign(ship, changes);
                ship.position.z = z;
                flybys.update(at);
                return sounds;
            });
            return { counts, followed: moves > 0 };
        }

        const pass = [{ at: 0, z: -190 }, { at: 1, z: -50 }, { at: 2, z: -40 }, { at: 7, z: -30 }];
        return {
            yWing: fly('Y_WING', pass),
            xWing: fly('X_WING', pass),
            shuttle: fly('SHUTTLE', pass),
            isd: fly('ISD', pass),
            tie: fly('TIE_FIGHTER', pass),
            parked: fly('SHUTTLE', [{ at: 0, z: -30 }, { at: 10, z: -30 }, { at: 20, z: -30 }]),
            jumping: fly('X_WING', [{ at: 0, z: -50, jumping: true }, { at: 10, z: -40 }]),
            destroyed: fly('X_WING', [{ at: 0, z: -50, hull: 0 }, { at: 10, z: -40 }]),
        };
    });
    // silent far off, heard on coming near, not again at once, then again later
    const passed = { counts: [0, 1, 1, 2], followed: true };
    expect(result.yWing).toEqual(passed);
    expect(result.xWing).toEqual(passed);
    expect(result.shuttle).toEqual(passed);
    expect(result.isd.counts).toEqual([0, 0, 0, 0]);
    expect(result.tie.counts).toEqual([0, 0, 0, 0]);
    expect(result.parked.counts).toEqual([1, 1, 1]);   // heard arriving, then silent
    expect(result.jumping.counts).toEqual([0, 0]);
    expect(result.destroyed.counts).toEqual([0, 0]);
});
