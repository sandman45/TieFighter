// The campaign: the original game's battles in order, each a run of missions
// (Rea/Sources/tiefighter/tie-missions.md lists them). A mission with a `key`
// is playable: the key names its configuration in campaign.js. The rest are
// shown as coming soon.
//
// place: the battle's location, where the original names one.
// system: where the battle sits on the galaxy map (GalaxyMap.js), and its colour.
// setting: the scene behind its mission list (battleScene.js describes it); a
//   mission may have its own, whose ships stand in for the battle's (missionSetting).
// prologue: comes before Battle 1 and has no battle number (the flight academy).

// the academy's station, in each of the prologue's scenes
const ACADEMY = { model: 'PLATFORM', at: [-30, 0, -60], heading: 20 };
// the combat exam's dogfight: X-wings, and cadets after them on the same loop
const EXAM_LOOP = [
    [10, 42, 70], [60, 36, 15], [98, 40, -65], [80, 52, -125], [30, 58, -115],
    [-5, 52, -40], [-25, 46, 35],
];
// target practice: cadets' passes at the drones, and round over the station
const DRONE_PASSES = [
    [-20, 34, 80], [25, 32, 25], [72, 18, -22], [105, 30, -75], [85, 48, -125],
    [25, 54, -110], [-10, 50, -40], [-45, 42, 40],
];

const battles = [
    {
        // Skystrike Academy (Star Wars Rebels): the Empire's TIE pilot school,
        // a station in the upper atmosphere of Montross. Flight training
        // before the campaign; Battle 1 opens once it is done.
        id: 'P', prologue: true, title: 'SKYSTRIKE ACADEMY', place: 'MONTROSS',
        summary: 'Earn your wings at the Empire\'s flight academy above Montross.',
        system: { color: 0xffc070 },
        setting: {   // the academy station over Montross, cadets on a training circuit, a bomber flight
            sky: { color: 0x0a0604, nebula: [0x8a4a22, 0x4a2a18] },
            sun: { color: 0xfff0d8, direction: [0.8, 0.6, 0.4] },
            planet: { color: 0xc2703a, accent: 0xe8b070, radius: 300, at: [120, -330, -520], atmosphere: 0xffb070 },
            ships: [
                ACADEMY,
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 45, around: [-30, 12, -60], radius: 120 },
                { model: 'TIE_BOMBER', behaviour: 'patrol', count: 2, speed: 33, around: [40, 40, -200], radius: 90 },
            ],
        },
        missions: [
            { title: 'Flight Course', craft: 'TIE FIGHTER', key: 'missionAcademyCourse',
                setting: {   // a cadet flying the ring course round the station
                    ships: [
                        ACADEMY,
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 1, speed: 45, rings: { count: 7, radius: 8 }, route: [
                            [40, 10, 40], [95, 22, -60], [115, 36, -180], [45, 46, -265], [-60, 36, -225],
                            [-130, 22, -130], [-110, 12, 10], [-30, 6, 45],
                        ] },
                    ],
                } },
            { title: 'Target Practice', craft: 'TIE FIGHTER', key: 'missionAcademyGunnery',
                setting: {   // target drones (X-wings), three hanging still and two moving, cadets making passes and firing
                    ships: [
                        ACADEMY,
                        { model: 'X_WING', at: [40, 12, -32], heading: 150, length: 8, engines: false },
                        { model: 'X_WING', at: [82, 32, -50], heading: 200, length: 8, engines: false },
                        { model: 'X_WING', at: [50, 42, -88], heading: 120, length: 8, engines: false },
                        // the moving drones, each slowly round a loop of its own
                        { model: 'X_WING', behaviour: 'patrol', count: 1, speed: 12, length: 8, around: [132, 62, -160], radius: 22 },
                        { model: 'X_WING', behaviour: 'patrol', count: 1, speed: 12, length: 8, start: 0.5, around: [70, 78, -185], radius: 22 },
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 2, speed: 40, length: 6, route: DRONE_PASSES, fires: ['X_WING'] },
                    ],
                } },
            { title: 'Power Management', craft: 'TIE FIGHTER', key: 'missionAcademyPower',
                setting: {   // the sprint: lasers to 0, a cadet racing down a straight line of rings, round wide and again
                    ships: [
                        ACADEMY,
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 1, speed: 85, length: 5,
                            rings: { radius: 7, at: [[19.8, 24.4, 37], [36, 28.4, -18], [52.3, 32.4, -73], [68.5, 36.4, -128]] },
                            route: [
                                [10, 22, 70], [31.5, 27.3, -2.6], [53.5, 32.7, -77.4], [75, 38, -150], [80, 46, -220],
                                [10, 52, -250], [-100, 50, -210], [-155, 40, -90], [-120, 30, 30], [-50, 22, 85],
                            ] },
                    ],
                } },
            { title: 'Warheads', craft: 'TIE BOMBER', key: 'missionAcademyWarheads',
                setting: {   // the bomber range: Y-wing drones and the old hulk, bombers making their run
                    ships: [
                        ACADEMY,
                        { model: 'Y_WING', at: [50, 22, -15], heading: 160, length: 9, engines: false },
                        { model: 'Y_WING', at: [88, 32, -55], heading: 210, length: 9, engines: false },
                        { model: 'Y_WING', at: [52, 44, -92], heading: 120, length: 9, engines: false },
                        { model: 'FREIGHTER', at: [130, 20, -175], heading: -10, length: 45, engines: false },
                        // torpedoes at the hulk only, never the drones
                        { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, speed: 33, length: 6, fires: { at: ['FREIGHTER'], weapon: 'torpedo' }, route: [
                            [-10, 34, 90], [30, 40, 25], [72, 42, -30], [110, 46, -100], [175, 45, -200],
                            [150, 28, -270], [40, 14, -250], [-80, 18, -180], [-130, 24, -60], [-70, 30, 60],
                        ] },
                    ],
                } },
            { title: 'Inspect and Dock', craft: 'TIE FIGHTER', key: 'missionAcademyInspection',
                setting: {   // the impounded craft at odd angles, a cadet flying round them to inspect each
                    ships: [
                        ACADEMY,
                        { model: 'TRANSPORT', at: [50, 18, -15], heading: 140 },
                        { model: 'TRANSPORT', at: [100, 28, -75], heading: 35 },
                        { model: 'LITE_FREIGHTER', at: [48, 44, -105], heading: 210, length: 14 },
                        { model: 'FREIGHTER', at: [150, 62, -230], heading: 155, length: 40 },
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 1, speed: 30, length: 6, route: [
                            [-20, 40, 75], [35, 36, 15], [80, 44, -35], [125, 48, -110], [70, 58, -140],
                            [10, 52, -95], [-60, 46, -5],
                        ] },
                    ],
                } },
            { title: 'Combat Exam', craft: 'TIE FIGHTER', key: 'missionAcademyExam',
                setting: {   // the exam's simulated X-wings, cadets on their tails
                    ships: [
                        ACADEMY,
                        { model: 'X_WING', behaviour: 'patrol', count: 3, speed: 45, length: 6, start: 0.07, route: EXAM_LOOP },
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 45, length: 6, start: 0, route: EXAM_LOOP, fires: ['X_WING'] },
                    ],
                } },
        ],
    },
    {
        id: 'B1', title: 'AFTERMATH OF HOTH', place: 'JAVIN SECTOR',
        summary: 'Pursue Rebels fleeing from Hoth.',
        system: { color: 0x66aaff },
        setting: {   // the Javin sector checkpoint: the Star Destroyer, Rebel transports fleeing Hoth, a TIE patrol
            sky: { color: 0x02050c, nebula: [0x2a4a88, 0x1a2f5a] },
            sun: { color: 0xe8f0ff, direction: [-1, 0.5, 0.6] },
            planet: { color: 0x9fb4c8, accent: 0xe6eef6, radius: 260, at: [-260, -120, -620], atmosphere: 0x88bbff },
            ships: [
                { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                // fleeing Hoth: noses away from the planet, engines toward it
                { model: 'TRANSPORT', at: [120, 30, -260], heading: -110 },
                { model: 'TRANSPORT', at: [150, 18, -300], heading: -110 },
                // out to the transports, round just behind them and back under the
                // Star Destroyer (kept left of the mission list)
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 50, route: [
                    [-20, 14, 70], [40, 22, -30], [90, 46, -190], [125, 52, -285], [130, 28, -350],
                    [95, 0, -320], [55, -22, -170], [10, -40, -45], [-45, -22, 45],
                ] },
            ],
        },
        // each mission's own ships behind the list (the battle's sky and planet
        // stay); Mission One's are the battle's. The Star Destroyer is in every one
        missions: [
            { title: 'Patrol Jump Point D-34', craft: 'TIE FIGHTER', key: 'missionOne' },
            { title: 'Red Alert', craft: 'TIE FIGHTER', key: 'missionRedAlert',
                setting: {   // Outpost D-34 in the distance, the Rebel corvettes at it, TIEs flying out to it
                    ships: [
                        { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                        { model: 'PLATFORM', at: [150, 10, -340], heading: 20 },
                        // the Rebel corvettes standing off the outpost, in formation: both
                        // heading for it, the second behind the first and off its side
                        { model: 'CORVETTE', at: [10, 45, -520], heading: -147 },
                        { model: 'CORVETTE', at: [-12, 35, -589], heading: -147 },
                        // out under the Star Destroyer to the outpost, over it, round its far
                        // side and back under the Star Destroyer (kept left of the mission list)
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 50, route: [
                            [-40, -40, 50], [-10, -46, -60], [40, -24, -180], [75, 20, -230], [105, 58, -285], [140, 62, -360],
                            [125, 50, -440], [60, 24, -410], [20, -8, -290], [-25, -34, -160],
                        ] },
                        { model: 'Y_WING', behaviour: 'patrol', count: 2, speed: 18, around: [150, 66, -340], radius: 85 },
                    ],
                } },
            { title: 'Counter-Attack', craft: 'TIE BOMBER', key: 'missionCounterAttack',
                setting: {   // a TIE Bomber squadron on its way, FRG Fogger in the distance
                    ships: [
                        { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                        { model: 'FRIGATE', at: [165, 20, -330], heading: -60 },
                        // the first flight keeps to the Star Destroyer's starboard side, out over
                        // Fogger, turning back past it, then home off the right of the screen
                        // to turn round out of sight; the second flies under it
                        { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, speed: 40, route: [
                            [175, 28, 130], [95, 30, 50], [120, 36, -130], [150, 50, -230], [200, 62, -320],
                            [245, 50, -380], [230, 25, -440], [160, 10, -430], [100, 0, -300], [100, 6, -150], [150, 16, 0], [215, 24, 110],
                        ] },
                        { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, speed: 40, route: [
                            // in low past the camera, under the Star Destroyer's keel, out round
                            // Fogger's far end and back under it
                            [-40, -30, 95], [-35, -44, 10], [-20, -48, -90], [40, -32, -210], [130, -14, -330],
                            [210, -8, -420], [250, 0, -350], [190, -16, -240], [100, -34, -130], [20, -46, -30], [-30, -40, 60],
                        ] },
                    ],
                } },
            { key: 'missionOutpostFallen', title: 'Outpost D-34 Has Fallen', craft: 'TIE INTERCEPTOR',
                setting: {   // the outpost nearer, in Rebel hands: X-wings about it, an escort shuttle, Interceptors going in
                    ships: [
                        { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                        { model: 'PLATFORM', at: [110, 0, -230], heading: -15 },
                        // a shuttle down out of the Star Destroyer's hangar to the station's
                        // pad and back (points in each ship's own frame: the hangar on the keel,
                        // where the hull is thick enough to hide it; the pad is the arm toward us)
                        { model: 'SHUTTLE', behaviour: 'ferry', wait: 4,
                            from: { ship: 'ISD', bay: [0, -5, 24], drop: 22, out: [55, -26, 14] },
                            to: { ship: 'PLATFORM', pad: [0, 8.5, 28], above: 12 } },
                        { model: 'X_WING', behaviour: 'patrol', count: 2, speed: 22, around: [110, 48, -230], radius: 90 },
                        // out under the Star Destroyer to the station, over it,
                        // round its far side and back under the Star Destroyer
                        { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, speed: 58, route: [
                            [-40, -40, 50], [-10, -46, -60], [45, -30, -120], [62, 32, -160], [88, 58, -215],
                            [125, 56, -290], [100, 45, -345], [40, 20, -320], [0, -10, -240], [-30, -34, -130],
                        ] },
                    ],
                } },
            { key: 'missionAttackCruiser', title: 'Attack Rebel Lt. Cruiser', craft: 'ASSAULT GUNBOAT',
                setting: {   // the Rebel light cruiser (the Arquitens model) and its fighter screen; gunboats going in
                    ships: [
                        { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                        { model: 'LIGHT_CRUISER', at: [170, 15, -350], heading: 120 },
                        { model: 'A_WING', behaviour: 'patrol', count: 2, speed: 30, around: [170, 30, -350], radius: 85 },
                        { model: 'B_WING', behaviour: 'patrol', count: 2, speed: 18, around: [170, -20, -350], radius: 70 },
                        // out under the Star Destroyer to the cruiser, over it, round its far
                        // side and back under the Star Destroyer
                        { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, speed: 42, route: [
                            [-40, -40, 50], [-10, -46, -60], [40, -24, -180], [85, 20, -240], [125, 55, -310],
                            [175, 58, -400], [140, 50, -460], [70, 24, -430], [25, -8, -300], [-25, -34, -160],
                        ] },
                    ],
                } },
            { key: 'missionDestroyLulsla', title: 'Destroy the Lulsla', craft: 'ASSAULT GUNBOAT',
                setting: {   // the Lulsla, a light cruiser, trying to get away, her last fighters, gunboats after her
                    ships: [
                        { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                        { model: 'LIGHT_CRUISER', at: [210, 5, -420], heading: -100 },
                        { model: 'X_WING', behaviour: 'patrol', count: 2, speed: 24, around: [210, 40, -420], radius: 80 },
                        // out under the Star Destroyer to the Lulsla, over her, round her far
                        // side and back under the Star Destroyer
                        { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, speed: 42, route: [
                            [-40, -40, 50], [-10, -46, -60], [50, -24, -200], [110, 20, -290], [165, 55, -370],
                            [215, 58, -470], [175, 50, -530], [95, 24, -500], [35, -8, -340], [-25, -34, -170],
                        ] },
                    ],
                } },
        ],
    },
    {
        id: 'B2', title: 'THE SEPAN CIVIL WAR', place: 'SEPAN SYSTEM',
        // COMING SOON for now, whatever the pilot has flown: ALL MISSIONS OPEN (Settings → DEVELOPER) opens it.
        // Missions 3 to 5 have `comingSoon` of their own too, until they have been flown by hand
        devOnly: true,
        summary: 'End a prolonged civil war.',
        system: { color: 0xffaa55 },
        setting: {   // Sepan: a desert world, the fleet and a corvette, Interceptors on patrol
            sky: { color: 0x0a0604, nebula: [0x8a4a1a, 0x5a2a10] },
            sun: { color: 0xffd8a8, direction: [1, 0.4, 0.3] },
            planet: { color: 0xc8823c, accent: 0xe8c080, radius: 300, at: [240, -160, -700], atmosphere: 0xffaa66 },
            ships: [
                { model: 'VSD', at: [-30, -10, -60], heading: -15 },
                { model: 'MOD_CORVETTE', at: [80, 20, -150], heading: 120 },
                // in under the Star Destroyer's keel, out past the corvette, round
                // well beyond it, and back under the Star Destroyer
                { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, speed: 50, route: [
                    // (round behind the camera, out of sight, and wide at the far end, clear of Sepan)
                    [-25, -38, 120], [-30, -40, 30], [-15, -38, -110], [30, -20, -200], [90, 5, -270], [140, 40, -340],
                    [155, 70, -420], [140, 85, -485], [85, 92, -515], [20, 65, -470], [-10, 20, -360], [-30, -10, -240],
                    [-70, -34, -60], [-100, -38, 100], [-80, -38, 230], [-30, -38, 230],
                ] },
            ],
        },
        missions: [
            { title: 'Respond to S.O.S.', craft: 'TIE FIGHTER', key: 'missionRespondSOS' },
            { title: 'Intercept Attack', craft: 'TIE BOMBER', key: 'missionInterceptAttack',
                setting: {   // the Dimok station Youst under a Ripoblus raid, TIE Bombers flying out to it
                    ships: [
                        { model: 'VSD', at: [-30, -10, -60], heading: -15 },
                        { model: 'PLATFORM', at: [150, 10, -360], heading: 20 },
                        // the raiders: a corvette and two assault transports closing on the station
                        { model: 'MOD_CORVETTE', at: [35, 40, -450], heading: -50 },
                        { model: 'ASSAULT_TRANSPORT', at: [100, 75, -480], heading: -60 },
                        { model: 'ASSAULT_TRANSPORT', at: [-15, 22, -400], heading: -40 },
                        // the station's Z-95s about it
                        { model: 'Z_95', behaviour: 'patrol', count: 2, speed: 24, around: [140, 60, -360], radius: 135 },
                        // out under the Star Destroyer to the raid, torpedoes at the corvette, round
                        // beyond it and back under the Star Destroyer
                        { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, speed: 42, fires: { at: ['MOD_CORVETTE'], weapon: 'torpedo' }, route: [
                            [-25, -38, 120], [-30, -40, 30], [-15, -38, -110], [0, -15, -230], [5, 10, -340], [15, 70, -440],
                            [60, 100, -530], [50, 112, -600], [0, 118, -635], [-60, 100, -610], [-100, 50, -450], [-90, 0, -280],
                            [-70, -34, -60], [-100, -38, 100], [-80, -38, 230], [-30, -38, 230],
                        ] },
                    ],
                } },
            { title: 'Rescue War Refugees', craft: 'TIE INTERCEPTOR', key: 'missionRescueRefugees', comingSoon: true,
                setting: {   // the stolen patrol craft Glas making for the Protector, Y-wings after it
                    ships: [
                        { model: 'VSD', at: [-30, -10, -60], heading: -15 },
                        { model: 'PATROL_CRAFT', at: [70, 12, -190], heading: 150 },
                        // the refugees' Lambda shuttles alongside it
                        { model: 'SHUTTLE', behaviour: 'patrol', count: 2, speed: 14, around: [70, 22, -190], radius: 120 },
                        // the Ripoblus Y-wings on their attack runs
                        { model: 'Y_WING', behaviour: 'patrol', count: 2, speed: 24, around: [90, 75, -390], radius: 135 },
                        // Interceptors out under the Star Destroyer, past the Glas to the Y-wings, and back
                        { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, speed: 55, fires: ['Y_WING'], route: [
                            [-25, -38, 120], [-30, -40, 30], [-15, -38, -110], [25, -30, -230], [65, 0, -330], [105, 45, -410],
                            [125, 80, -480], [105, 98, -540], [50, 108, -565], [-10, 88, -520], [-45, 40, -390], [-55, 0, -250],
                            [-70, -34, -60], [-100, -38, 100], [-80, -38, 230], [-30, -38, 230],
                        ] },
                    ],
                } },
            { title: 'Capture Enemies', craft: 'ASSAULT GUNBOAT', key: 'missionCaptureEnemies', comingSoon: true,
                setting: {   // the rendezvous off Sepan 8: both sides' frigates, the leaders' shuttles between
                    ships: [
                        { model: 'FRIGATE', at: [-35, -5, -110], heading: 35 },
                        { model: 'FRIGATE', at: [185, 35, -460], heading: -120 },
                        // the leaders' shuttles, Keydon and Phantele, each on its own slow loop
                        // about the meeting point, half a lap apart, below their escorts
                        { model: 'SHUTTLE', behaviour: 'patrol', count: 1, speed: 12, start: 0, around: [65, -10, -265], radius: 120, height: 0.1 },
                        { model: 'SHUTTLE', behaviour: 'patrol', count: 1, speed: 12, start: 0.5, around: [105, 5, -295], radius: 120, height: 0.1 },
                        { model: 'ESCORT_SHUTTLE', behaviour: 'patrol', count: 2, speed: 18, around: [85, 45, -280], radius: 120 },
                        { model: 'Z_95', behaviour: 'patrol', count: 3, speed: 26, around: [-30, 60, -150], radius: 120 },
                        // gunboats in from behind the camera, round the shuttles and back out
                        { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, speed: 40, fires: ['ESCORT_SHUTTLE'], route: [
                            [55, -28, 90], [50, -25, -40], [35, -15, -170], [20, 0, -290], [50, 20, -400], [100, 32, -450], [155, 36, -435],
                            [185, 28, -370], [170, 5, -260], [135, -20, -150], [115, -30, 60], [95, -30, 220], [50, -30, 230],
                        ] },
                    ],
                } },
            { title: 'Guard Resupply', craft: 'TIE FIGHTER', key: 'missionGuardResupply', comingSoon: true,
                setting: {   // the escort carrier Tropsobor bringing TIE Advanced to the Protector, the Dimok coming
                    ships: [
                        { model: 'VSD', at: [-30, -10, -60], heading: -15 },
                        { model: 'ESCORT_CARRIER', at: [110, 15, -250], heading: -100 },
                        { model: 'LIGHT_CRUISER', at: [40, 75, -600], heading: 160 },
                        // the TIE Advanced flying out of the carrier and round it
                        { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, speed: 32, around: [110, 35, -250], radius: 120 },
                        // the Dimok attack coming in
                        { model: 'Y_WING', behaviour: 'patrol', count: 2, speed: 24, around: [20, 95, -440], radius: 130 },
                        { model: 'Z_95', behaviour: 'patrol', count: 3, speed: 28, around: [0, 45, -380], radius: 120 },
                        // TIE Fighters out under the Star Destroyer, past the carrier into the attack, and back
                        { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 50, fires: ['Y_WING', 'Z_95'], route: [
                            [-25, -38, 120], [-30, -40, 30], [-15, -38, -110], [20, -25, -200], [40, -5, -320], [70, 35, -410],
                            [95, 75, -480], [45, 100, -520], [-25, 80, -490], [-55, 35, -380], [-55, -5, -250],
                            [-70, -34, -60], [-100, -38, 100], [-80, -38, 230], [-30, -38, 230],
                        ] },
                    ],
                } },
        ],
    },
    {
        id: 'B3', title: 'BATTLE ON THE FRONTIER', place: 'THE FRONTIER',
        summary: 'Establish a new Imperial base.',
        system: { color: 0x88ffcc },
        setting: {   // the Frontier: deep space, space station NL-1 and its supply freighters
            sky: { color: 0x020807, nebula: [0x1a7a66, 0x104a50] },
            sun: { color: 0xd8fff0, direction: [-0.6, 0.8, 0.5] },
            planet: { color: 0x3a5a58, accent: 0x6a8a80, radius: 90, at: [-300, 120, -700] },
            ships: [
                { model: 'PLATFORM', at: [-20, -5, -40], heading: 20 },
                { model: 'FREIGHTER', at: [90, 25, -120], heading: 80 },
                { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, speed: 40, around: [0, 10, 50], radius: 55 },
            ],
        },
        missions: [
            { title: 'Load Base Equipment', craft: 'TIE BOMBER' },
            { title: 'Destroy Pirate Outpost', craft: 'TIE BOMBER' },
            { title: 'Hold Position', craft: 'TIE FIGHTER' },
            { title: 'Guard Space Station NL-1', craft: 'ASSAULT GUNBOAT' },
            { title: 'Thrawn Inspects NL-1', craft: 'TIE BOMBER' },
            { title: 'Wait for Relief Forces', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B4', title: 'CONFLICT AT MYLOK IV', place: 'MYLOK IV',
        summary: 'Battle pirates in the Outer Rim.',
        system: { color: 0xff7755 },
        setting: {   // Mylok IV: a red world, pirate freighters and a corvette
            sky: { color: 0x0a0303, nebula: [0x7a2a1a, 0x4a1a2a] },
            sun: { color: 0xffc8b0, direction: [-1, 0.3, 0.6] },
            planet: { color: 0x8a3a24, accent: 0xc87a4a, radius: 280, at: [-200, -150, -650], atmosphere: 0xff6644 },
            ships: [
                { model: 'CORVETTE', at: [-30, 0, -40], heading: -40 },
                { model: 'FREIGHTER', at: [70, 10, -110], heading: 60 },
                { model: 'LITE_FREIGHTER', at: [40, 30, -20], heading: 100 },
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 40, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Escort Convoy', craft: 'TIE FIGHTER' },
            { title: 'Attack the Nharwaak', craft: 'TIE BOMBER' },
            { title: 'Defend Tech Center', craft: 'TIE BOMBER' },
            { title: 'Diplomatic Meeting', craft: 'TIE INTERCEPTOR' },
            { title: 'Rebel Arms Deal', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B5', title: 'BATTLE FOR HONOR',
        summary: 'Capture a defecting officer.',
        system: { color: 0xcc88ff },
        setting: {   // a Rebel frigate in a violet nebula, Assault Gunboats closing in
            sky: { color: 0x06030a, nebula: [0x6a2a9a, 0x3a1a6a, 0x8a3a7a] },
            sun: { color: 0xf0e0ff, direction: [1, 0.6, 0.4] },
            ships: [
                { model: 'FRIGATE', at: [-20, -5, -60], heading: 60 },
                { model: 'ISD', at: [180, 40, -420], heading: -60 },
                { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, around: [0, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Mineclearing', craft: 'TIE INTERCEPTOR' },
            { title: 'Assault Gunboat Recon', craft: 'ASSAULT GUNBOAT' },
            { title: 'Convoy Attack', craft: 'ASSAULT GUNBOAT' },
            { title: 'Tactical Superiority', craft: 'TIE ADVANCED' },
            { title: 'Capture Harkov', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B6', title: 'ARMS RACE',
        summary: 'Zaarin builds new technology.',
        system: { color: 0xffdd66 },
        setting: {   // Zaarin's research platform and its TIE Advanced prototypes
            sky: { color: 0x0a0802, nebula: [0x8a6a1a, 0x5a4a10] },
            sun: { color: 0xfff0c0, direction: [-0.8, 0.6, 0.5] },
            planet: { color: 0x6a5a30, accent: 0xa89058, radius: 180, at: [260, -100, -620], atmosphere: 0xffdd88, rings: 0xc8b080 },
            ships: [
                { model: 'PLATFORM', at: [-25, -5, -50], heading: -10 },
                { model: 'TRANSPORT', at: [80, 25, -130], heading: 100 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, speed: 40, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Protect Prototypes', craft: 'TIE ADVANCED' },
            { title: 'Prevent Rebel Ambush', craft: 'TIE ADVANCED' },
            { title: 'Convoy Escort', craft: 'ASSAULT GUNBOAT' },
            { title: 'Punitive Raid', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B7', title: 'TREACHERY AT OTTEGA', place: 'OTTEGA SYSTEM',
        summary: 'Stop a revolt by rogue Imperials.',
        system: { color: 0xff5566 },
        setting: {   // Ottega: Imperial against Imperial
            sky: { color: 0x0a0204, nebula: [0x9a1a2a, 0x5a1020] },
            sun: { color: 0xffd0d0, direction: [0.8, 0.5, 0.6] },
            planet: { color: 0x5a2a30, accent: 0x9a5a50, radius: 240, at: [-260, -140, -640], atmosphere: 0xff5566 },
            ships: [
                { model: 'ISD', at: [-40, -10, -50], heading: -50 },
                { model: 'ISD', at: [160, 30, -420], heading: 130 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, speed: 40, around: [10, 12, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Trap the Protector', craft: 'TIE ADVANCED' },
            { title: 'Destroy the Akaga', craft: 'TIE ADVANCED' },
            { title: 'Retribution', craft: 'TIE ADVANCED' },
            { title: 'TIE Defender', craft: 'TIE DEFENDER' },
            { title: 'Save the Emperor', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B8', title: 'STRATEGIC WARFARE',
        summary: 'Zaarin attempts sabotage.',
        system: { color: 0x66ddff },
        setting: {   // a TIE Advanced plant under threat of sabotage
            sky: { color: 0x02070a, nebula: [0x1a6a8a, 0x104a6a] },
            sun: { color: 0xe0f8ff, direction: [-1, 0.4, 0.4] },
            planet: { color: 0x2a4a5a, accent: 0x5a8aa0, radius: 220, at: [240, -130, -640], atmosphere: 0x66ddff },
            ships: [
                { model: 'PLATFORM', at: [-20, -5, -50], heading: 30 },
                { model: 'FREIGHTER', at: [-120, 30, -200], heading: -70 },
                { model: 'TIE_DEFENDER', behaviour: 'patrol', count: 3, speed: 40, around: [10, 10, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Evacuate TIE Advanced Plants', craft: 'TIE DEFENDER' },
            { title: 'Save TIE Advanced Factory', craft: 'TIE DEFENDER' },
            { title: 'Secure TIE Advanced Plant', craft: 'TIE DEFENDER' },
            { title: 'Supply TIE Advanced Plant', craft: 'TIE DEFENDER' },
            { title: 'Capture Mag Pulse Weapon', craft: 'TIE DEFENDER' },
            { title: 'Trapped', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B9', title: 'T/D TECHNOLOGY',
        summary: 'Secure TIE Defender technology.',
        system: { color: 0xaaff66 },
        setting: {   // the TIE Defender platform, held against all comers
            sky: { color: 0x040a02, nebula: [0x4a8a1a, 0x2a5a10] },
            sun: { color: 0xf0ffe0, direction: [0.9, 0.6, 0.4] },
            planet: { color: 0x3a5a2a, accent: 0x7a9a4a, radius: 200, at: [-250, -120, -640], atmosphere: 0xaaff66 },
            ships: [
                { model: 'PLATFORM', at: [-15, -5, -50], heading: -20 },
                { model: 'CORVETTE', at: [90, 20, -140], heading: 110 },
                { model: 'TIE_DEFENDER', behaviour: 'patrol', count: 3, speed: 40, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Capture Platform', craft: 'TIE DEFENDER' },
            { title: 'Hold Platform', craft: 'TIE DEFENDER' },
            { title: 'Protect Evacuation', craft: 'TIE DEFENDER' },
            { title: 'Escort to Rendezvous', craft: 'TIE DEFENDER' },
            { title: 'Trapped by Pirates!', craft: 'TIE DEFENDER' },
            { title: 'Transfer Prototypes', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B10', title: 'NEW THREATS',
        summary: 'Counter-attack!',
        system: { color: 0xff9944 },
        setting: {   // counter-attack: a Rebel frigate and corvette under the gunboats' guns
            sky: { color: 0x0a0602, nebula: [0x8a4a10, 0x6a2a10] },
            sun: { color: 0xffe0c0, direction: [-0.9, 0.5, 0.5] },
            planet: { color: 0x7a5a3a, accent: 0xb08a5a, radius: 260, at: [230, -170, -680] },
            ships: [
                { model: 'FRIGATE', at: [-25, -5, -70], heading: 50 },
                { model: 'CORVETTE', at: [70, 15, -150], heading: 40 },
                { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Ransom', craft: 'ASSAULT GUNBOAT' },
            { title: 'Rescue', craft: 'ASSAULT GUNBOAT' },
            { title: 'Under the Gun', craft: 'TIE ADVANCED' },
            { title: 'Missile Boat Diplomacy', craft: 'MISSILE BOAT' },
            { title: 'Rebel Assault', craft: 'MISSILE BOAT' },
            { title: 'Eliminate TIE Defender Factory', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B11', title: 'HUNT FOR ZAARIN',
        summary: 'Thrawn seeks the traitor Zaarin.',
        system: { color: 0x9999ff },
        setting: {   // the hunt for Zaarin: a convoy under the Star Destroyer's watch
            sky: { color: 0x04040c, nebula: [0x3a3a9a, 0x2a2a6a] },
            sun: { color: 0xe8e8ff, direction: [0.8, 0.5, 0.5] },
            planet: { color: 0x3a3a6a, accent: 0x7a7ab0, radius: 230, at: [-250, -130, -650], atmosphere: 0x9999ff },
            ships: [
                { model: 'ISD', at: [-30, -10, -60], heading: -25 },
                { model: 'FREIGHTER', at: [90, 20, -150], heading: 95 },
                { model: 'FREIGHTER', at: [130, 30, -210], heading: 95 },
                { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, speed: 40, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Intercept Convoy', craft: 'MISSILE BOAT' },
            { title: 'Preemptive Strike!', craft: 'MISSILE BOAT' },
            { title: 'Bait and Switch', craft: 'MISSILE BOAT' },
            { title: 'An Unexpected Attack', craft: 'MISSILE BOAT' },
            { title: 'The Real Thing', craft: 'MISSILE BOAT' },
            { title: 'Protect Vorknkx Project', craft: 'MISSILE BOAT' },
            { title: 'Evacuate!', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B12', title: 'PRELUDE TO ENDOR', place: 'BOTHUWUI',
        summary: 'Investigate the Bothan connection.',
        system: { color: 0x55ffaa },
        setting: {   // Bothuwui: a green world, the Rebels' frigate and their X-wings
            sky: { color: 0x020a06, nebula: [0x1a8a5a, 0x105a3a] },
            sun: { color: 0xf0fff0, direction: [-0.8, 0.6, 0.5] },
            planet: { color: 0x3a7a4a, accent: 0x9ac08a, radius: 290, at: [240, -150, -680], atmosphere: 0x77ffaa },
            ships: [
                { model: 'FRIGATE', at: [-25, -5, -60], heading: -60 },
                { model: 'CORVETTE', at: [-110, 25, -180], heading: -70 },
                { model: 'X_WING', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Escort Prison Ship', craft: 'TIE ADVANCED' },
            { title: 'Deliver Prisoners', craft: 'TIE ADVANCED' },
            { title: 'Attack at Bothuwui', craft: 'ASSAULT GUNBOAT' },
            { title: 'Strike on Kothlis', craft: 'MISSILE BOAT' },
            { title: 'Bothan Treachery', craft: 'MISSILE BOAT' },
            { title: 'Recon Military Summit', craft: 'MISSILE BOAT' },
            { title: 'Delay Strike Force', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B13', title: 'THE EMPEROR\'S WILL',
        summary: 'Final triumph...?',
        system: { color: 0xff3333 },
        setting: {   // the Emperor's will: the last trap
            sky: { color: 0x0a0202, nebula: [0xaa1a1a, 0x5a0a1a] },
            sun: { color: 0xffe0d8, direction: [0.9, 0.4, 0.5] },
            planet: { color: 0x3a1a1a, accent: 0x7a3a2a, radius: 280, at: [-240, -160, -660], atmosphere: 0xff3333 },
            ships: [
                { model: 'ISD', at: [-30, -10, -60], heading: -35 },
                { model: 'CORVETTE', at: [90, 25, -140], heading: 120 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, speed: 40, around: [10, 12, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Surprise Attack', craft: 'MISSILE BOAT' },
            { title: 'Capture the Turncoat', craft: 'MISSILE BOAT' },
            { title: 'Track Down Rebels', craft: 'MISSILE BOAT' },
            { title: 'Missile Boat Trouble', craft: 'MISSILE BOAT' },
            { title: 'Return to Vorknkx', craft: 'TIE ADVANCED' },
            { title: 'Corvette Attack!', craft: 'TIE ADVANCED' },
            { title: 'Zaarin Takes the Bait!', craft: 'TIE ADVANCED' },
            { title: 'The Trap Is Sprung!', craft: 'TIE ADVANCED' },
        ],
    },
];

// Where each battle sits on the galaxy map: along a spiral arm, outward from
// the core, so the campaign reads as a route. In map units (the disc is about
// 400 across), y a little above or below the disc. The prologue sits just
// before the arm starts, nearer the core.
const ARM_START = 60, ARM_STEP = 11, TURN = 0.62;
const place = (radius, angle, i) => ({
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(i * 1.7) * 6),
    z: Math.round(Math.sin(angle) * radius),
});
let numbered = 0;
battles.forEach(battle => {
    if (battle.prologue) {
        battle.number = null;
        battle.name = 'PROLOGUE';
        battle.system.position = place(ARM_START - 22, -0.9, -1);
        return;
    }
    const i = numbered++;
    battle.number = i + 1;
    battle.name = `BATTLE ${battle.number}`;
    battle.system.position = place(ARM_START + i * ARM_STEP, i * TURN, i);
});

// The custom missions' own system on the map: off the route, in the open space
// left of the core. Not a battle; shown while there are missions of theirs.
export const CUSTOM_SYSTEM = {
    id: 'CUSTOM', title: 'CUSTOM MISSIONS', mark: '★', place: 'UNCHARTED SECTOR',
    summary: 'Missions made in the mission builder. They don\'t count toward the campaign or your service record.',
    system: { color: 0xc08bff, position: { x: -56, y: 3, z: -12 } },
};

// how many numbered battles there are (the prologue is not one)
export const BATTLE_COUNT = numbered;

export default battles;

// the battle a playable mission belongs to, by its campaign.js key
export function battleOfMission(key) {
    return battles.find(battle => battle.missions.some(mission => mission.key === key)) || null;
}

// the scene behind a battle's mission list with one of its missions picked:
// the battle's setting, with the mission's own ships if it has them
export function missionSetting(battle, missionIndex) {
    const mission = battle.missions[missionIndex];
    return mission && mission.setting ? { ...battle.setting, ...mission.setting } : battle.setting;
}
