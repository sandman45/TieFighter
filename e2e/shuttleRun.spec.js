const { test, expect } = require('@playwright/test');

// Flies the real ShuttleFSM through its boarding run, losing the transport at
// each stage: the shuttle must always get back to dock at the Star Destroyer.
test('the shuttle returns to the Star Destroyer even if its transport is destroyed', async ({ page }) => {
    await page.goto('/');
    const results = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const createShuttleFSM = (await import('/js/ai/ShuttleFSM.js')).default;
        const bus = (await import('/js/eventBus/EventBus.js')).default;
        const events = (await import('/js/eventBus/events.js')).default;
        const { campaign } = await import('/js/campaignMenu/campaign.js').then(m => ({ campaign: m.default || m.campaign }));
        const roster = campaign.missionOne.imperials;
        const realNow = Date.now;
        let left = 0, docked = 0;
        bus.subscribe(events.SHUTTLE_LEFT_TRANSPORT, () => left++);
        bus.subscribe(events.SHUTTLE_DOCKED, () => docked++);

        // loseAt: 'state' or 'state home' (leaving home or heading back there), or null to finish the run
        function run(loseAt) {
            let now = realNow();
            Date.now = () => now;
            left = docked = 0;
            const scene = new THREE.Scene();
            const make = designation => {
                const { name, position } = roster.find(ship => ship.designation === designation);
                const group = Object.assign(new THREE.Group(), { name, designation, userId: designation, hull: 100 });
                group.position.set(position.x, position.y, position.z);
                scene.add(group);
                return group;
            };
            make('VICTORIOUS');
            const transport = make('TRANSPORT_A');
            const shuttle = make('TYDERIAN');
            shuttle.rotation.y = 3.15;
            const fsm = createShuttleFSM({
                scene, modelGroup: shuttle, modelConfiguration: { ...roster.find(s => s.designation === 'TYDERIAN') },
                collisionManager: { checkCollision: () => false }, audio: { playSound() {} }, laser: {},
                wingsUp() {}, wingsDown() {},
            });
            bus.post(events.TARGET_IDENTIFIED, { designation: 'TRANSPORT_A' });

            let lost = false, atTarget = false, frames = 0;
            for (; frames < 60 * 600 && !docked; frames++) {
                now += 1000 / 60;
                fsm.update();
                shuttle.updateMatrixWorld(true);
                if (fsm.state === 'docked') atTarget = true;
                const stage = fsm.state + (atTarget && fsm.state !== 'docked' ? ' after boarding' : '');
                if (!lost && stage === loseAt) {
                    lost = true;
                    // in the order WeaponsCollisionManager does it
                    bus.post(events.SHIP_DESTROYED, { designation: 'TRANSPORT_A', name: 'TRANSPORT' });
                    scene.remove(transport);
                }
            }
            Date.now = realNow;
            return { loseAt, lost, docked, left, seconds: Math.round(frames / 60), state: fsm.state, cargo: shuttle.cargo,
                fromISD: Math.round(shuttle.position.distanceTo(scene.children[0].position)) };
        }

        return [null, 'lower', 'turnToDepart', 'depart', 'return', 'slowDown', 'rise', 'docked',
            'lower after boarding', 'turnToDepart after boarding', 'depart after boarding', 'return after boarding'].map(run);
    });

    results.forEach(result => console.log(JSON.stringify(result)));
    for (const { loseAt, lost, docked, fromISD } of results) {
        expect(lost, `${loseAt}: reached`).toBe(loseAt !== null);
        expect(docked, `${loseAt}: docked at home`).toBe(1);
        expect(fromISD, `${loseAt}: at the ISD`).toBeLessThan(200);
    }
    // only a finished boarding brings prisoners back and sends the convoy on its way
    const prisoners = results.filter(({ cargo }) => cargo === 'Captured Rebels').map(({ loseAt }) => loseAt);
    expect(prisoners).toEqual([null, 'lower after boarding', 'turnToDepart after boarding', 'depart after boarding', 'return after boarding']);
    expect(results.filter(({ left }) => left === 1).map(({ loseAt }) => loseAt)).toEqual(prisoners);
});
