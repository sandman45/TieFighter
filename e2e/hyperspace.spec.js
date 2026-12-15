const { test, expect } = require('@playwright/test');

// The real AI and convoy code, in small hand-built scenes: ships streak in from
// far off, end at their place in the mission, and streak away when they leave.
test('ships streak in from hyperspace and away again', async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(async () => {
        const THREE = await import('https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js');
        const load = async path => (await import(path)).default;
        const Hyperspace = await load('/js/sceneSubjects/Hyperspace.js');
        const FighterFSM = await load('/js/ai/FighterFSM.js');
        const InterceptorFSM = await load('/js/ai/InterceptorFSM.js');
        const TransportArrivalManager = await load('/js/controls/TransportArrivalManager.js');
        const CollisionManager = await load('/js/controls/CollisionManager.js');
        const bus = await load('/js/eventBus/EventBus.js');
        const events = await load('/js/eventBus/events.js');
        const departed = [];
        bus.subscribe(events.SHIP_DEPARTED, ({ designation }) => departed.push(designation));

        function setup() {
            const scene = new THREE.Scene();
            const hyperspace = Hyperspace(scene, null);
            let time = 0;
            const ship = (name, designation, x, y, z, size = 2) => {
                const group = new THREE.Group();
                group.add(new THREE.Mesh(new THREE.BoxBufferGeometry(size, size, size), new THREE.MeshBasicMaterial()));
                Object.assign(group, { name, designation, userId: designation, hull: 100, arrived: true });
                group.position.set(x, y, z);
                scene.add(group);
                return group;
            };
            const home = new THREE.Vector3();
            // run for some seconds, recording how far the mesh is from a point
            const run = (seconds, update, mesh, from) => {
                const track = [];
                for (const end = time + seconds; time < end; time += 1 / 60) {
                    update(time);
                    hyperspace.update(time);
                    scene.updateMatrixWorld(true);
                    if (mesh) track.push({ distance: mesh.position.distanceTo(from), visible: mesh.visible, jumping: !!mesh.jumping, arrived: mesh.arrived });
                }
                return track;
            };
            return { scene, hyperspace, ship, run, home };
        }

        // where a ship first showed, where it came out, and how it left
        const summary = track => {
            const shown = track.filter(t => t.visible);
            const out = track.find(t => t.visible && !t.jumping);
            return {
                hiddenFirst: !track[0].visible,
                firstSeen: shown.length ? shown[0].distance : null,
                cameOutAt: out ? out.distance : null,
                targetable: !!out && out.arrived,
                furthest: Math.max(...track.map(t => t.distance)),
                endsVisible: track[track.length - 1].visible,
            };
        };

        const weapons = { firing: false };
        const audio = { playSound: () => {} };

        function fighter(Fsm, name, designation, config, trigger) {
            const { scene, hyperspace, ship, run } = setup();
            ship('ISD', 'VICTORIOUS', 0, 0, 0, 60);
            ship('TRANSPORT', 'TRANSPORT_A', 900, 0, 0, 20);
            const start = new THREE.Vector3(-800, 0, -850);
            const mesh = ship(name, designation, start.x, start.y, start.z);
            if (config.spawnTrigger) { mesh.visible = false; mesh.arrived = false; }
            const fsm = Fsm({
                scene, modelGroup: mesh, audio, hyperspace, warheads: null,
                modelConfiguration: { position: start.clone(), speed: 0.25, rollSpeed: 0.009, weapons, ...config },
                collisionManager: CollisionManager([]), laser: { fire: () => {} },
                wingsUp: () => {}, wingsDown: () => {},
            });
            if (trigger) trigger.arrive();
            const arrival = summary(run(5, () => fsm.update(), mesh, start));
            trigger.leave();
            const departure = summary(run(4, () => fsm.update(), mesh, start));
            return { arrival, departure, state: fsm.state, leftovers: scene.children.length };
        }

        const yWing = fighter(FighterFSM, 'Y_WING', 'GOLD_TWO',
            { retreatIfLeaderLost: { leader: 'GOLD_LEADER', wingmen: ['GOLD_TWO'] } },
            { arrive: () => {}, leave: () => bus.post(events.SHIP_DESTROYED, { designation: 'GOLD_LEADER' }) });
        const xWing = fighter(InterceptorFSM, 'X_WING', 'RED_TWO',
            { spawnTrigger: 'TRANSPORT_A', escortTarget: 'TYDERIAN' },
            {
                arrive: () => bus.post(events.TARGET_IDENTIFIED, { designation: 'TRANSPORT_A' }),
                leave: () => bus.post(events.SHUTTLE_DOCKED, { designation: 'TYDERIAN' }),
            });

        // the convoy arrives a minute into the mission
        const { scene, hyperspace, ship, run } = setup();
        const place = new THREE.Vector3(1000, 50, 10);
        const transport = ship('TRANSPORT', 'TRANSPORT_A', place.x, place.y, place.z, 20);
        const manager = TransportArrivalManager({ transports: [transport], escortTrigger: 'TYDERIAN', hyperspace });
        const realNow = Date.now;
        Date.now = () => realNow() + 61000;
        const inbound = summary(run(4, manager.update, transport, place));
        const stoppedAt = transport.position.distanceTo(place);
        Date.now = realNow;
        bus.post(events.SHUTTLE_LEFT_TRANSPORT, { designation: 'TYDERIAN' });
        const waiting = summary(run(14.5, manager.update, transport, place));   // holds for 15 seconds
        const outbound = summary(run(4, manager.update, transport, place));

        return { yWing, xWing, inbound, stoppedAt, waiting, outbound, left: scene.children.length, departed };
    });

    for (const arrival of [result.yWing.arrival, result.xWing.arrival, result.inbound]) {
        expect(arrival.hiddenFirst || arrival.firstSeen > 2000).toBe(true);
        expect(arrival.firstSeen).toBeGreaterThan(2000);
        expect(arrival.cameOutAt).toBeLessThan(5);
        expect(arrival.targetable).toBe(true);
        expect(arrival.endsVisible).toBe(true);
    }
    expect(result.stoppedAt).toBeLessThan(0.001);   // transports brake to a stop
    expect(result.waiting.furthest).toBeLessThan(0.001);
    for (const departure of [result.yWing.departure, result.xWing.departure, result.outbound]) {
        expect(departure.furthest).toBeGreaterThan(2500);
        expect(departure.endsVisible).toBe(false);
    }
    expect(result.yWing.state).toBe('departed');
    expect(result.xWing.state).toBe('departed');
    expect(result.departed.sort()).toEqual(['GOLD_TWO', 'RED_TWO', 'TRANSPORT_A']);
    // streaks and flashes are cleaned up: only the ships remain
    expect(result.yWing.leftovers).toBe(3);
    expect(result.xWing.leftovers).toBe(3);
    expect(result.left).toBe(1);
});
