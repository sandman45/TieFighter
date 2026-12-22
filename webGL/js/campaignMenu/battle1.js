// Battle 1, The Aftermath of Hoth: missions after the first (Mission One is
// still in campaign.js). Each is built from the original's own mission file
// (MISSION/B1MnFM.TIE): its flight groups, their orders and arrival triggers,
// its goals and its radio messages.

// Battle 1 is fought in the Javin sector, on the Rebels' way out from Hoth: the
// planet hangs far off, as the menu's battle scene shows it. It is `distant`:
// kept that far from the camera wherever you fly, behind everything, so it can
// never be reached (and the map keeps its full height). `sun` lights the
// mission and the planet, from the
// battle scene's direction.
export const HOTH = { planet: { color: 0x9fb4c8, accent: 0xe6eef6, radius: 750, at: [-2200, -1500, -3200], atmosphere: 0x88bbff, distant: true },
    sun: { color: 0xe8f0ff, direction: [-1, 0.5, 0.6] } };

// Mission 2, Red Alert (B1M2FM). The original's map coordinates, x and y,
// with its altitude added to the height the battle is fought at; stretched a
// little (SPREAD) so the platform has room around it, and the farthest arrival
// point still inside the map.
const SPREAD = 1.1;
const HEIGHT = 40;
const at = (x, y, z = 0) => ({ x: Math.round(x * SPREAD), y: HEIGHT + z, z: Math.round(y * SPREAD) });
const point = (x, y, z = 0) => { const p = at(x, y, z); return [p.x, p.y, p.z]; };

const facing = { y: 3.15, x: 0, z: 0 };   // the models' noses turned to -Z

// a flight group of n craft: designations NAME_1..n, side by side
function flight(prefix, count, name, origin, extra = {}, spacing = 24) {
    return Array.from({ length: count }, (_, i) => ({
        designation: `${prefix}_${i + 1}`,
        name,
        position: { x: origin.x + (i - (count - 1) / 2) * spacing, y: origin.y + (i % 2) * 8, z: origin.z + i * 10 },
        rotation: { ...facing },
        autoForward: false,
        weapons: { firing: false },
        ...extra,
    }));
}
const names = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}_${i + 1}`);

// A flight group of several waves, as the original's (flight-group byte
// 0x40): the first wave arrives on `when`, each later one once the wave
// before is all gone (destroyed, or jumped out), unless `until` has been met
// by then (no more bombers once their targets are gone). Designations go on
// counting: ETA_B_4 is the second wave's first craft.
function waves(prefix, count, total, name, origin, { when, until, toward, ...extra }) {
    return Array.from({ length: total }, (_, wave) => {
        const before = Array.from({ length: count }, (_, i) => `${prefix}_${(wave - 1) * count + i + 1}`);
        const arrives = wave === 0 ? when : { all: [{ destroyed: before }], ...(until ? { not: until } : {}) };
        return flight(prefix, count, name, origin, { ...extra, arrival: { when: arrives, toward } })
            .map((ship, i) => ({ ...ship, designation: `${prefix}_${wave * count + i + 1}` }));
    }).flat();
}

const GOLD = names('GOLD', 5), PETDUR = names('PETDUR', 3), LAIRE = names('LAIRE', 3);
const DERK = names('DERK', 3), BLUE = names('BLUE', 3), RED = names('RED', 2);
const BETA = names('BETA', 3), GAMMA = names('GAMMA', 3), DELTA = names('DELTA', 3), ETA = names('ETA', 3);
const UBOTE = names('UBOTE', 3);

// Beta's and Gamma's patrols round the station, from their waypoints
const BETA_PATROL = [point(-595, -153), point(-516, 279), point(15, 476), point(449, 240), point(-170, -456)];
const GAMMA_PATROL = [point(212, 261), point(449, -191), point(75, -506), point(-536, -349), point(-285, 398)];
// the run in from Buoy 18, as every rebel flight group's orders have it
const toStation = 'D_34';
// The torpedo Y-wings come in on the original's bearing but much farther
// out, REACH from the station (on a map made bigger for it, MAP_SIZE across,
// where the others have 5000; 7000 keeps Counter-Attack's start, Theta and
// Thor 900 or more from the edge): from the original's arrival points they were
// on the station before the TIEs could meet them.
const MAP_SIZE = 7000;
const REACH = 2500;
const fromAfar = (x, y) => {
    const p = at(x, y), reach = REACH / Math.hypot(p.x, p.z);
    return { x: Math.round(p.x * reach), y: p.y, z: Math.round(p.z * reach) };
};

// the TIE squadrons go first for whatever still carries torpedoes
const imperialTie = (extra) => ({ faction: 'IMPERIAL', dogfight: true, interceptWarheads: true, ...extra });

const missionRedAlert = {
    backdrop: HOTH,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE } },
    type: 'CAMPAIGN',
    menuName: 'Red Alert',
    title: 'Red Alert',
    tagline: 'Hold Outpost D-34 against the Rebels and the Mugaari until the ISD Hammer arrives.',
    prelude: 'Following the capture of the freighter at Outpost D-34, the Imperials realised that the Rebels would retaliate by destroying the outpost. Three TIE Fighters each from Alpha, Beta and Gamma squadrons were to patrol the station and hold off any attack until the Star Destroyer Hammer, under Admiral Flanken, arrived to relieve them.',
    aftermath: 'The attack by the Rebels and the Mugaari was beaten off and Outpost D-34 was saved. The Rebel officers found aboard the stolen shuttle would tell the Empire the whereabouts of other Rebel terrorists, and the attack was traced to a Mugaari cargo loading area in the Tungra sector, where the Empire would strike next.',
    briefing: {
        officer: {
            name: 'ADM. THRAWN',
            rank: 'FLEET ADMIRAL · ISD CHIMAERA',
            image: './images/impirials/thrawn.png',
            speech: '"Hold the outpost, pilot, until Admiral Flanken brings the Hammer."',
        },
        sector: 'JAVIN SECTOR · OUTPOST D-34',
        // above the goals on the SECONDARY OBJECTIVES page: the Emperor's envoy, as in the original
        goalsIntro: '<p>A special envoy of the Emperor: in the mission ahead, locate the Rebel officers fleeing from Hoth in a stolen Imperial shuttle. We have forces standing by who will disable and capture it once you have found it. Don\'t let anyone on your side destroy it: we want them alive.</p>',
        // the original's briefing map: the outpost, the buoys, the patrols, where the attack comes from
        mapWaypoints: [
            { id: 'd34',    x: 0.50, y: 0.50, label: 'OUTPOST D-34',  type: 'friendly' },
            { id: 'start',  x: 0.45, y: 0.51, label: 'ALPHA (YOU)',   type: 'player' },
            { id: 'beta',   x: 0.42, y: 0.38, label: 'BETA',          type: 'friendly' },
            { id: 'gamma',  x: 0.40, y: 0.62, label: 'GAMMA',         type: 'friendly' },
            { id: 'b16',    x: 0.50, y: 0.49, label: '',              type: 'nav', hidden: true },
            { id: 'b17',    x: 0.38, y: 0.44, label: 'BUOY B-17',     type: 'nav' },
            { id: 'b18',    x: 0.85, y: 0.22, label: 'BUOY B-18',     type: 'nav', primary: true },
            { id: 'b19',    x: 0.84, y: 0.93, label: 'BUOY B-19',     type: 'nav' },
            { id: 'rebels', x: 0.90, y: 0.12, label: 'ATTACK FORCE',  type: 'enemy' },
            { id: 'run',    x: 0.62, y: 0.47, label: '',              type: 'enemy', hidden: true },
            { id: 'hammer', x: 0.64, y: 0.84, label: 'ISD HAMMER',    type: 'friendly' },
            { id: 'meet',   x: 0.70, y: 0.36, label: '',              type: 'player', hidden: true },
        ],
        flightPath: ['start', 'meet', 'd34', 'hammer'],
        enemyFlightPath: ['rebels', 'run', 'd34'],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA FLIGHT', count: 3, side: 'player', status: 'YOUR FLIGHT' },
            { name: 'TIE_FIGHTER', label: 'BETA · GAMMA', count: 6, side: 'friendly', status: 'PATROL' },
            { name: 'PLATFORM', label: 'OUTPOST D-34', side: 'friendly', status: 'PROTECT' },
            { name: 'Y_WING', label: 'Y-WINGS', count: 13, side: 'enemy', status: 'CONFIRMED', threat: 'HIGH' },
            { name: 'X_WING', label: 'X-WINGS', count: 6, side: 'enemy', status: 'POSSIBLE', threat: 'MEDIUM' },
            { name: 'SHUTTLE', label: 'STOLEN SHUTTLE', side: 'enemy', status: 'INSPECT' },
            { name: 'ISD', label: 'ISD HAMMER', side: 'friendly', status: 'EN ROUTE' },
        ],
        // the waves as they come (a minute of the mission is about two seconds here)
        timeline: [
            { label: 'MUGAARI Y-WINGS', craft: 'Y_WING', side: 'enemy', path: ['rebels', 'run', 'd34'], start: 0, duration: 4, until: 6 },
            { label: 'GOLD SQUADRON', craft: 'Y_WING', side: 'enemy', path: ['rebels', 'run', 'd34'], start: 2, duration: 4, until: 8 },
            { label: 'ALPHA FLIGHT', craft: 'TIE_FIGHTER', side: 'player', legs: [
                { path: ['start', 'meet'], start: 1, duration: 3 },
                { path: ['meet', 'd34'], start: 12, duration: 3 },
                { path: ['d34', 'hammer'], start: 20, duration: 4 },
            ] },
            { label: 'X-WINGS', craft: 'X_WING', side: 'enemy', path: ['rebels', 'run'], start: 8, duration: 3, possible: true, until: 12 },
            { label: 'STOLEN SHUTTLE', craft: 'SHUTTLE', side: 'enemy', path: ['rebels', 'run', 'd34', 'b17'], start: 10, duration: 7, until: 18 },
            { label: 'ISD HAMMER', craft: 'ISD', side: 'friendly', path: ['hammer'], start: 18, duration: 1 },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>After interrogating the Rebel prisoners captured aboard the Mugaari freighter, we are sure that the Rebels plan to launch an assault on <span class="highlight">OUTPOST D-34</span>. You must hold off the attacking forces until help arrives from the Imperial Star Destroyer <span class="highlight">HAMMER</span>.</p>
                <p>Three TIE Fighters from each of <span class="highlight">ALPHA</span>, <span class="highlight">BETA</span> and <span class="highlight">GAMMA</span> squadrons will patrol the area around the station and destroy any incoming enemy ships before they can destroy it. Assume any trouble will come from the direction of <span class="highlight">BUOY 18</span>, where we stopped the smuggled Rebel cargo.</p>
                <p>Concentrate your defence on the attacking Y-wings and X-wings: they carry proton torpedoes, which do the heaviest damage to our installation.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                <div class="objective-item"><span class="obj-marker">►</span><span><span class="highlight">OUTPOST D-34</span> must survive</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>Hold out until the <span class="highlight">ISD HAMMER</span> arrives, then return to its hangar</span></div>
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Stop every Y-wing before it can make its torpedo run on the station.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: <span class="highlight">TIE/LN FIGHTER</span></p>
                <p>DESIGNATION: <span class="highlight">ALPHA ONE</span> · WINGMEN <span class="highlight">ALPHA TWO · ALPHA THREE</span></p>
                <p style="margin-top:8px;">LOADOUT:</p>
                <div class="objective-item"><span class="obj-marker">·</span><span>LASER CANNONS — STANDARD</span></div>
                <div class="objective-item"><span class="obj-marker">·</span><span>2 CONCUSSION MISSILE LAUNCHERS · 2 MISSILES EACH</span></div>
                <p style="margin-top:8px; color: var(--text-dim); font-size:12px;">Your weapon arming crew has added the missiles for more firepower.</p>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>We expect the Mugaari and the Rebels to be joining forces to attack us. It is likely that they only have the more obsolete starfighters, like the Y-wing, to use in this assault. However, they may use more advanced fighters like the X-wing as well.</p>
                <p style="margin-top:8px;">During the battle watch your sensors for any enemy shuttle, and inspect it.</p>
            `,
            },
        },
    },
    player: {
        designation: 'ALPHA_1',
        playerName: 'PLAYER1',
        name: 'TIE_FIGHTER',
        position: at(-110, 30, 5),
        rotation: { ...facing },
        autoForward: false,
        faction: 'IMPERIAL',
    },
    objectives: {
        protectDesignations: ['D_34'],
        arriveDesignations: ['HAMMER'],
        dockDesignation: 'HAMMER',
        dockName: 'ISD HAMMER',
        secondary: [
            { text: 'Inspect the shuttle <span class="highlight">SCUTZ</span>', inspect: ['SCUTZ'] },
        ],
        bonus: [
            { text: 'Capture the Rebel officers aboard <span class="highlight">SCUTZ</span>', captured: ['SCUTZ'] },
            { text: 'Destroy the corvettes of group <span class="highlight">UBOTE</span>', destroy: UBOTE },
        ],
    },
    // the original's in-flight messages, on its own triggers
    messages: [
        { text: 'Sector alert! There are unknown craft entering our area', when: { at: 0 } },
        { text: 'Beta and Gamma Squadrons, engaging enemy forces', when: { arrived: ['PETDUR_1'] } },
        { text: 'Alpha Squadron, join the attack and engage the enemy', when: { arrived: ['PETDUR_1'] } },
        { text: 'Stop all Y-wings from making torpedo runs on D-34', when: { arrived: ['PETDUR_1'] } },
        { text: 'The base is being attacked! We need to defend the station!', when: { attacked: ['D_34'] } },
        // ours, not the original's: the Hammer waits for Red to be gone, and
        // nothing in the original tells the player so
        { text: "Red Group Y-wings inbound to D-34! The Hammer can't come in until they're destroyed", when: { arrived: RED } },
        { text: "Good work, you've discovered a shuttle carrying Rebel officers", when: { inspected: ['SCUTZ'] } },
        { text: 'Assault gunboats have been dispatched to disable and capture it', when: { inspected: ['SCUTZ'] } },
        { text: 'We have lost our outpost. Our situation is desperate', when: { destroyed: ['D_34'] } },
        { text: 'The ISD Hammer is here to recover station defense forces', when: { arrived: ['HAMMER'] } },
        { text: "Alpha 1, return to the Hammer's hangar immediately!", when: { arrived: ['HAMMER'] } },
    ],
    weapons: [
        { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
        { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    ],
    imperials: [
        {
            designation: 'ALPHA_1',
            playerName: 'PLAYER1',
            name: 'TIE_FIGHTER',
            position: at(-110, 30, 5),
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            // the arming crew's addition: 2 concussion-missile launchers, 2 missiles each
            warhead: 'MISSILE',
            launchers: { launchers: 2, perLauncher: 2 },
            weapons: { firing: false },
        },
        ...['ALPHA_2', 'ALPHA_3'].map((designation, i) => ({
            designation,
            name: 'TIE_FIGHTER',
            wingman: { leader: 'ALPHA_1', slot: i + 1 },
            position: { x: at(-110, 30).x + (i ? 22 : -22), y: HEIGHT + 5, z: at(-110, 30).z + 22 },
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            // the original sets warheads for the whole flight group: Alpha's
            // wingmen carry the same missiles as Alpha 1
            warhead: 'MISSILE',
            launchers: { launchers: 2, perLauncher: 2 },
            weapons: { firing: false },
        })),
        // Beta and Gamma fly their patrols round the station and engage whatever comes
        ...flight('BETA', 3, 'TIE_FIGHTER', at(-170, -456), imperialTie({ patrol: BETA_PATROL })),
        ...flight('GAMMA', 3, 'TIE_FIGHTER', at(-285, 398), imperialTie({ patrol: GAMMA_PATROL })),
        // reinforcements, each when the flight before is wiped out
        ...flight('DELTA', 3, 'TIE_FIGHTER', at(-29, 1010), imperialTie({ arrival: { when: { destroyed: BETA }, toward: toStation }, patrol: BETA_PATROL })),
        ...flight('ETA', 3, 'TIE_FIGHTER', at(168, 1010), imperialTie({ arrival: { when: { destroyed: GAMMA }, toward: toStation }, patrol: GAMMA_PATROL })),
        ...flight('THETA', 3, 'TIE_FIGHTER', at(345, 1010), imperialTie({ arrival: { when: { any: [{ destroyed: DELTA }, { destroyed: ETA }] }, toward: toStation }, patrol: BETA_PATROL })),
        {
            designation: 'D_34',
            name: 'PLATFORM',
            position: at(0, -16, -20),
            rotation: { y: 0, x: 0, z: 0 },
            speed: 0,
            scale: 0.15,
            rollSpeed: 0,
            autoForward: false,
            faction: 'IMPERIAL',
            cargo: 'Imperial Outpost',
            // it fires back, as the original's platforms do (craft class 5 gets
            // a turret fire mode; D-34 has a pilot rank and the AI's weapons
            // pass in its orders). Its guns' number, range and rate are not
            // decoded: these are tuned. Its hits count toward a Y-wing's four
            // that spoil a torpedo run
            turrets: { interval: 0.25 },
            weapons: { firing: false },
        },
        // sent to disable the stolen shuttle once it is found (Mu), and to board it (Epsilon)
        ...flight('MU', 3, 'GUN_BOAT', at(528, -512), {
            faction: 'IMPERIAL', disableTarget: 'SCUTZ', warhead: 'MISSILE',
            arrival: { when: { inspected: ['SCUTZ'], delay: 5 }, toward: 'SCUTZ' },
        }, 30),
        ...flight('EPSILON', 2, 'TRANSPORT', at(80, 0), {
            faction: 'IMPERIAL', scale: 0.4, cargo: 'Troopers', turnRate: 0.015,
            arrival: { when: { disabled: ['SCUTZ'] }, toward: 'SCUTZ', throttle: 0.5 },
            board: { target: 'SCUTZ', seconds: 12, capture: true },
            route: [point(-1013, 1031)], then: 'depart',
        }, 60),
        {
            designation: 'HAMMER',
            name: 'ISD',
            position: at(583, 1017),
            rotation: { y: 0, x: 0, z: 0 },
            scale: 40,
            speed: 0.002,
            rollSpeed: 0.009,
            autoForward: false,
            faction: 'IMPERIAL',
            // 35 s after the last Y-wings are gone; and to take the survivors off if the outpost falls
            arrival: { when: { any: [{ destroyed: RED }, { destroyed: ['D_34'] }], delay: 35 }, toward: toStation, throttle: 0 },
            // turbolasers for the corvettes (the original's 400 a bolt, a quarter
            // of it on a corvette), and lighter guns for fighters that come close.
            // Range and rate are tuned: the original's gun count isn't decoded
            turrets: [
                { targets: 'capital', heavy: true, range: 1600, interval: 0.3 },
                { targets: 'fighters', interval: 0.5 },
            ],
            weapons: { firing: false },
        },
        // TIE Bombers from the Hammer, after the corvettes: Eta in 5 waves of
        // 3, Iota in 2, armed with concussion missiles (the original's
        // flight groups: warhead 3), until the corvettes are gone
        ...waves('ETA_B', 3, 5, 'TIE_BOMBER', at(721, 1183), {
            faction: 'IMPERIAL', attackTarget: UBOTE, warhead: 'MISSILE',
            when: { attacked: ['HAMMER'] }, until: { destroyed: UBOTE }, toward: 'HAMMER',
        }),
        ...waves('IOTA', 3, 2, 'TIE_BOMBER', at(653, 1115), {
            faction: 'IMPERIAL', attackTarget: UBOTE, warhead: 'MISSILE',
            when: { arrived: ['UBOTE_1'], delay: 15 }, until: { destroyed: UBOTE }, toward: toStation,
        }),
    ],
    rebels: [
        // the Mugaari (the original's green flight groups): old Y-wings without warheads, then X-wings
        ...flight('PETDUR', 3, 'Y_WING', at(989, -661), {
            faction: 'REBELLION', attackTarget: toStation, warhead: 'NONE',
            arrival: { when: { at: 5 }, toward: toStation },
        }),
        ...flight('LAIRE', 3, 'Y_WING', at(856, -632), {
            faction: 'REBELLION', attackTarget: toStation, warhead: 'NONE',
            arrival: { when: { destroyed: PETDUR, delay: 30 }, toward: toStation },
        }),
        ...flight('DERK', 3, 'X_WING', at(1126, -698), {
            faction: 'REBELLION', dogfight: true, warhead: 'NONE',
            arrival: { when: { destroyed: LAIRE, delay: 30 }, toward: toStation },
        }),
        // the Rebels: torpedo runs from Gold, then Blue's X-wings, then Red
        ...flight('GOLD', 5, 'Y_WING', fromAfar(955, -815), {
            faction: 'REBELLION', attackTarget: toStation, warhead: 'TORPEDO',
            // (the original has them at 0:15, hard on Petdur's heels: spaced out here)
            arrival: { when: { at: 50 }, toward: toStation },
        }),
        ...flight('BLUE', 3, 'X_WING', at(1048, -888), {
            faction: 'REBELLION', dogfight: true,
            arrival: { when: { at: 245 }, toward: toStation },
        }),
        ...flight('RED', 2, 'Y_WING', fromAfar(1144, -936), {
            faction: 'REBELLION', attackTarget: toStation, warhead: 'TORPEDO',
            arrival: { when: { at: 430 }, toward: toStation },
        }),
        // the stolen shuttle with the Rebel officers: in past the station, a wait, then away
        {
            designation: 'SCUTZ',
            name: 'SHUTTLE',
            position: at(1304, -1032),
            rotation: { ...facing },
            autoForward: false,
            faction: 'REBELLION',
            cargo: 'Rebel Officers',
            throttle: 0.7,
            turnRate: 0.012,
            route: [point(240, -16), point(0, -176), point(-136, -184)],
            wait: 14,
            then: 'depart',
            arrival: { when: { at: 300 }, toward: toStation, throttle: 0.7 },
            weapons: { firing: false },
        },
        // three Corellian corvettes, once the Hammer is here: round the station, turrets firing
        ...flight('UBOTE', 3, 'CORVETTE', at(952, -1096), {
            faction: 'REBELLION', scale: 0.6, throttle: 0.9, turnRate: 0.004,
            route: [point(240, -16), point(0, -176), point(-240, -16), point(0, 176)], then: 'loop',
            turrets: [
                // turbolasers on the Hammer only (it is what they came for; the
                // original's attack order): its first hit brings Eta's bombers out
                { targets: ['HAMMER'], heavy: true, range: 1600, interval: 1 },
                { targets: 'fighters', interval: 0.6 },
            ],
            arrival: { when: { arrived: ['HAMMER'], delay: 25 }, toward: toStation, throttle: 0.9 },
        }, 120),
    ],
};

// Mission 3, Counter-Attack (B1M3BM): Alpha's TIE Bombers strike the Mugaari
// cargo loading area in the Tungra sector, where the Mugaari and the Rebels
// are trading weapons. The same map coordinates as Red Alert (at, point).
//
// The original's wait orders (19/20) are counted in units of 0x49C ticks,
// 4.72 s: the cargo ferries load for that long, then fly for their
// hyperspace point (waypoint 13) and jump; the transports and shuttles, after
// theirs, fly their waypoints and fight with their laser batteries.
const WAIT = 4.72;
const FERRIES = ['GALLON', 'ROMOLD', 'KANN', 'WESS'];
const CA_TRANSPORTS = ['PRINCE', 'DAWN', 'DESTION'];
const CA_SHUTTLES = ['XESRE', 'DUNNS'];
const CARGO = [...FERRIES, ...CA_TRANSPORTS, ...CA_SHUTTLES];
// the cargo craft on the Rebels' side (the original's IFF 0), not the Mugaari's
const REBEL_CARGO = ['KANN', 'WESS', 'DAWN'];
const YWINGS = ['BLUE_2', 'BLUE_4', 'BLUE_6', 'RED_1', 'RED_2', 'RED_3'];
const CA_GOLD = names('GOLD', 3), CA_RED = names('RED_X', 3), CA_GAMMA = names('GAMMA', 2);
const BOMBER_TARGETS = [...REBEL_CARGO, ...CA_GOLD, ...CA_RED];
// the Mugaari (the original's green flight groups), for the radio's tallies
const MUGAARI = ['GALLON', 'ROMOLD', 'PRINCE', 'DESTION', 'XESRE', 'DUNNS', ...YWINGS];

const ferry = (designation, start, legs, waits, cargo) => ({
    designation,
    name: 'CARGO_FERRY',
    position: at(...start),
    rotation: { ...facing },
    autoForward: false,
    faction: 'REBELLION',
    cargo,
    turnRate: 0.006,
    waitFirst: Math.round(waits * WAIT),
    route: legs.map(leg => point(...leg)),
    then: 'depart',
    weapons: { firing: false },
});
// a transport or shuttle: its loading wait, then round its waypoints, guns firing
// a transport's loop: a third of its top speed and a slow turn (at 60% and
// 0.01 a step it went about like a fighter)
const SLOW_TRANSPORT = { throttle: 0.3, turnRate: 0.004 };
const armedCraft = (designation, name, start, legs, waits, cargo, extra = {}) => ({
    designation,
    name,
    position: at(...start),
    rotation: { ...facing },
    autoForward: false,
    faction: 'REBELLION',
    cargo,
    throttle: 0.6,
    turnRate: 0.01,
    waitFirst: Math.round(waits * WAIT),
    route: [point(...legs[0]), ...legs.slice(1).map(leg => point(...leg)), point(...start)],
    then: 'loop',
    // the briefing's "laser batteries": the original's gun range (turrets.js), rate tuned
    turrets: { interval: 0.9 },
    weapons: { firing: false },
    ...extra,
});
// a Mugaari Y-wing guarding the site: its patrol, until a TIE comes near
const guard = (designation, start, patrol) => ({
    designation,
    name: 'Y_WING',
    position: at(...start),
    rotation: { ...facing },
    autoForward: false,
    faction: 'REBELLION',
    dogfight: true,
    engageRange: 900,
    warhead: 'TORPEDO',
    patrol: [point(...start), ...patrol.map(p => point(...p))],
    weapons: { firing: false },
});

const ALPHA_START = at(-1824, 128, 48);
// Alpha starts facing the cargo area ("Enemy targets dead ahead"): a craft
// flies along its own -Z, so a heading h points it along (-sin h, 0, -cos h)
const SITE = at(-250, -900);
const TO_SITE = Math.atan2(-(SITE.x - ALPHA_START.x), -(SITE.z - ALPHA_START.z));

const missionCounterAttack = {
    backdrop: HOTH,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE } },
    type: 'CAMPAIGN',
    menuName: 'Counter-Attack',
    title: 'Counter-Attack',
    tagline: 'Strike the Mugaari cargo loading area and destroy every craft carrying weapons for the Rebels.',
    prelude: 'The arms used in the attack on Outpost D-34 were traced to a Mugaari cargo loading area in the Tungra sector, where the Mugaari were supplying the Rebels. The Empire timed its strike to catch both sides in their next illicit weapons exchange.',
    aftermath: 'The timing of the attack was perfect: it came while both parties to the weapons deal were still in the area, and every Mugaari and Rebel craft was destroyed.',
    briefing: {
        officer: {
            name: 'ADM. THRAWN',
            rank: 'FLEET ADMIRAL · ISD CHIMAERA',
            image: './images/impirials/thrawn.png',
            speech: '"Destroy everything, pilot. Take no prisoners."',
        },
        sector: 'TUNGRA SECTOR · MUGAARI CARGO AREA',
        // the original's briefing map: Fogger and the bombers, the loading
        // area, the Y-wing patrols, and where the Rebels come from
        mapWaypoints: [
            { id: 'fogger',  x: 0.10, y: 0.62, label: 'FRG FOGGER',    type: 'friendly' },
            { id: 'start',   x: 0.20, y: 0.55, label: 'ALPHA (YOU)',   type: 'player' },
            { id: 'run',     x: 0.42, y: 0.35, label: '',              type: 'player', hidden: true },
            { id: 'site',    x: 0.62, y: 0.15, label: 'CARGO AREA',    type: 'target', primary: true },
            { id: 'guards',  x: 0.48, y: 0.20, label: 'Y-WINGS',       type: 'enemy' },
            { id: 'jump',    x: 0.69, y: 0.60, label: '',              type: 'enemy', hidden: true },
            { id: 'rebels',  x: 0.92, y: 0.30, label: 'REBEL FIGHTERS', type: 'enemy' },
            { id: 'hammer',  x: 0.18, y: 0.78, label: '',              type: 'friendly', hidden: true },
        ],
        flightPath: ['start', 'run', 'site', 'fogger'],
        enemyFlightPath: ['site', 'jump'],
        craft: [
            { name: 'TIE_BOMBER', label: 'ALPHA FLIGHT', count: 3, side: 'player', status: 'YOUR FLIGHT' },
            { name: 'TIE_BOMBER', label: 'BETA · THETA', count: 4, side: 'friendly', status: 'ATTACK' },
            { name: 'TIE_INTERCEPTOR', label: 'GAMMA', count: 2, side: 'friendly', status: 'ESCORT' },
            { name: 'FRIGATE', label: 'FRG FOGGER', side: 'friendly', status: 'COMMAND SHIP' },
            { name: 'CARGO_FERRY', label: 'CARGO FERRIES', count: 4, side: 'enemy', status: 'DESTROY' },
            { name: 'TRANSPORT', label: 'TRANSPORTS', count: 3, side: 'enemy', status: 'DESTROY', threat: 'LASERS' },
            { name: 'SHUTTLE', label: 'SHUTTLES', count: 2, side: 'enemy', status: 'DESTROY' },
            { name: 'Y_WING', label: 'MUGAARI Y-WINGS', count: 6, side: 'enemy', status: 'CONFIRMED', threat: 'HIGH' },
            { name: 'B_WING', label: 'B-WINGS', count: 3, side: 'enemy', status: 'POSSIBLE', threat: 'HIGH' },
            { name: 'X_WING', label: 'X-WINGS', count: 3, side: 'enemy', status: 'POSSIBLE', threat: 'MEDIUM' },
        ],
        // the strike as it goes (a minute of the mission is about two seconds here)
        timeline: [
            { label: 'ALPHA FLIGHT', craft: 'TIE_BOMBER', side: 'player', legs: [
                { path: ['start', 'run', 'site'], start: 0, duration: 4 },
                { path: ['site', 'fogger'], start: 14, duration: 4 },
            ] },
            { label: 'MUGAARI Y-WINGS', craft: 'Y_WING', side: 'enemy', path: ['guards', 'site'], start: 2, duration: 3, until: 8 },
            { label: 'CARGO FERRIES', craft: 'CARGO_FERRY', side: 'enemy', path: ['site', 'jump'], start: 3, duration: 6, until: 9 },
            { label: 'B-WINGS', craft: 'B_WING', side: 'enemy', path: ['rebels', 'site'], start: 8, duration: 3, possible: true, until: 11 },
            { label: 'X-WINGS', craft: 'X_WING', side: 'enemy', path: ['rebels', 'site'], start: 11, duration: 3, possible: true, until: 14 },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>We have traced the arms used in the recent attack on <span class="highlight">OUTPOST D-34</span> to a Mugaari cargo loading area in the <span class="highlight">TUNGRA SECTOR</span>. We suspect that the Mugaari are providing arms and other aid to the Rebels.</p>
                <p>Our attack on this cargo area is timed to catch the Mugaari and Rebels in their next illicit weapons exchange. Destroy everything, take no prisoners.</p>
                <p>Two TIE Interceptors will be launched to engage the Y-wings. The TIE Bombers of Beta and Theta will assist. Do not let anyone escape, and be ready for any enemy reinforcements.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                <div class="objective-item"><span class="obj-marker">►</span><span>Stop the <span class="highlight">CARGO FERRIES</span> from escaping with their contraband</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>Then stop the <span class="highlight">TRANSPORTS</span> and <span class="highlight">SHUTTLES</span>: destroy anything that might be carrying weapons</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>Return to the <span class="highlight">FRG FOGGER</span> and dock</span></div>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: <span class="highlight">TIE BOMBER</span></p>
                <p>DESIGNATION: <span class="highlight">ALPHA ONE</span> · WINGMEN <span class="highlight">ALPHA TWO · ALPHA THREE</span></p>
                <p style="margin-top:8px;">LOADOUT:</p>
                <div class="objective-item"><span class="obj-marker">·</span><span>LASER CANNONS — STANDARD</span></div>
                <div class="objective-item"><span class="obj-marker">·</span><span>12 PROTON TORPEDOES — AN EXTRA HEAVY LOAD FOR THIS ASSAULT</span></div>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>We expect this weapons site to be heavily protected by starfighters. The Mugaari have only the more antiquated fighters, so we expect to see mainly Y-wings defending the site.</p>
                <p style="margin-top:8px;">Your TIE Bomber is not designed for heavy dogfighting, so avoid direct engagements with enemy starfighters unless you are sure you can get on their tail and stay there. A number of the enemy freighters are armed with laser batteries: use your proton torpedoes from long range only.</p>
            `,
            },
        },
    },
    player: {
        designation: 'ALPHA_1',
        playerName: 'PLAYER1',
        name: 'TIE_BOMBER',
        position: ALPHA_START,
        rotation: { ...facing },
        heading: TO_SITE,
        autoForward: false,
        faction: 'IMPERIAL',
    },
    objectives: {
        destroyDesignations: CARGO,
        // "stop the Cargo Ferries from escaping with their contraband"
        noEscape: FERRIES,
        dockDesignation: 'FOGGER',
        dockName: 'FRG FOGGER',
        // the Hammer comes to recover the TIEs if Fogger is lost
        fallbackDock: { designation: 'HAMMER', name: 'ISD HAMMER' },
        // the original has no secondary goal here; its bonus-points goals
        bonus: [
            { text: 'Inspect the transport <span class="highlight">DAWN</span>', inspect: ['DAWN'] },
            { text: 'Destroy the B-wings of <span class="highlight">GOLD</span> group', destroy: CA_GOLD },
            { text: 'Destroy the X-wings of <span class="highlight">RED</span> group', destroy: CA_RED },
        ],
    },
    // the original's in-flight messages, on its own triggers
    messages: [
        { text: 'Enemy targets dead ahead', when: { at: 0 } },
        { text: 'Switch to torpedoes and fire at will', when: { at: 0 } },
        { text: 'The attack on the Mugaari pirates has begun', when: { attacked: MUGAARI, count: 1 } },
        { text: 'The Mugaari forces have taken 50% losses', when: { destroyed: MUGAARI, count: MUGAARI.length / 2 } },
        { text: 'Well done. The Mugaari forces have been completely destroyed', when: { destroyed: MUGAARI } },
        { text: 'Our command ship, the FRG Fogger, has been destroyed', when: { destroyed: ['FOGGER'] } },
        { text: 'The ISD Hammer is here to recover all TIE starfighters', when: { arrived: ['HAMMER'] } },
        { text: "Return to the Hammer's hangar bay and report in now", when: { arrived: ['HAMMER'] } },
        // ours: the original's Thor comes unannounced
        { text: 'Transport Thor is on its way with torpedoes: hold still alongside it to rearm', when: { arrived: ['THOR'] } },
    ],
    weapons: [
        { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
        { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    ],
    imperials: [
        {
            designation: 'ALPHA_1',
            playerName: 'PLAYER1',
            name: 'TIE_BOMBER',
            position: ALPHA_START,
            rotation: { ...facing },
            heading: TO_SITE,
            autoForward: false,
            faction: 'IMPERIAL',
            // "an extra heavy load of 12 proton torpedoes" (twice a bomber's
            // usual 6; launchers count missiles, a torpedo takes 4/3 the room)
            warhead: 'TORPEDO',
            launchers: { launchers: 2, perLauncher: 8 },
            weapons: { firing: false },
        },
        ...['ALPHA_2', 'ALPHA_3'].map((designation, i) => ({
            designation,
            name: 'TIE_BOMBER',
            // Alpha's order, the Mugaari's cargo: ferries, then transports, then
            // shuttles, torpedoes and all; the Y-wings once those are gone
            wingman: { leader: 'ALPHA_1', slot: i + 1, strike: [FERRIES, CA_TRANSPORTS, CA_SHUTTLES] },
            position: { x: ALPHA_START.x + (i ? 22 : -22), y: ALPHA_START.y, z: ALPHA_START.z + 22 },
            rotation: { ...facing },
            heading: TO_SITE,
            autoForward: false,
            faction: 'IMPERIAL',
            // (the original sets warheads per flight group: the wingmen's load too)
            warhead: 'TORPEDO',
            launchers: { launchers: 2, perLauncher: 8 },
            weapons: { firing: false },
        })),
        // Beta and Theta make their own torpedo runs, on the original's orders
        // "attack IFF Rebel": the Rebels' own craft, Kann, Wess and Dawn. The
        // Mugaari's are Alpha's
        // the original's orders: attack, then any Rebel craft (Gold's B-wings and
        // Red's X-wings, once they come), then hold; no hyperdrive to leave by
        ...flight('BETA', 2, 'TIE_BOMBER', at(-1798, 104, 45), { faction: 'IMPERIAL', attackTarget: BOMBER_TARGETS, warhead: 'TORPEDO', present: true }),
        ...flight('THETA', 2, 'TIE_BOMBER', at(-2352, 320, 45), { faction: 'IMPERIAL', attackTarget: BOMBER_TARGETS, warhead: 'TORPEDO', present: true }),
        // Gamma's Interceptors go for the Y-wings; Delta's come when Gamma is
        // lost or Fogger is attacked
        ...flight('GAMMA', 2, 'TIE_INTERCEPTOR', at(-1799, 107, 42), { faction: 'IMPERIAL', dogfight: true }),
        ...flight('DELTA', 2, 'TIE_INTERCEPTOR', at(-2179, 1018), {
            faction: 'IMPERIAL', dogfight: true,
            arrival: { when: { any: [{ destroyed: CA_GAMMA }, { attacked: ['FOGGER'] }] }, toward: 'FOGGER' },
        }),
        // the command ship: on toward the site at 30%, its guns for fighters
        {
            designation: 'FOGGER',
            name: 'FRIGATE',
            position: at(-2207, 299, 51),
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            throttle: 0.3,
            turnRate: 0.002,
            route: [point(-63, -413), point(-15, -93), point(-2079, 467)],
            then: 'loop',
            turrets: { interval: 0.4 },
            weapons: { firing: false },
        },
        // the resupply, once Alpha 1 has spent its torpedoes
        {
            designation: 'THOR',
            name: 'TRANSPORT',
            position: at(-2240, 16),
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            scale: 0.4,
            cargo: 'Warheads',
            turnRate: 0.015,
            // (the original's comes in at its own point; it comes out nearer here)
            arrival: { when: { outOfWarheads: ['ALPHA_1'], delay: 5 }, toward: 'ALPHA_1', throttle: 0.5, near: { target: 'ALPHA_1', distance: 400 } },
            rearm: { target: 'ALPHA_1', seconds: 10 },
            // then back the way it came, and out
            route: [point(-2240, 16)],
            then: 'depart',
            weapons: { firing: false },
        },
        {
            designation: 'HAMMER',
            name: 'ISD',
            position: at(-1898, 729),
            rotation: { y: 0, x: 0, z: 0 },
            scale: 40,
            speed: 0.002,
            rollSpeed: 0.009,
            autoForward: false,
            faction: 'IMPERIAL',
            arrival: { when: { destroyed: ['FOGGER'] }, toward: 'ALPHA_1', throttle: 0 },
            turrets: { targets: 'fighters', interval: 0.5 },
            weapons: { firing: false },
        },
        ...flight('ETA', 1, 'TIE_BOMBER', at(-1834, 793), {
            faction: 'IMPERIAL', dogfight: true,
            arrival: { when: { attacked: ['HAMMER'] }, toward: 'HAMMER' },
        }),
    ],
    rebels: [
        // the cargo ferries: Gallon and Romold the Mugaari's, Kann and Wess the Rebels' with the weapons
        ferry('GALLON', [-340, -980], [[-340, -842], [16, 256]], 24, 'Contraband'),
        ferry('ROMOLD', [-340, -848], [[-340, -904], [-432, -904], [16, 240]], 12, 'Contraband'),
        ferry('KANN', [-160, -848], [[-156, -908], [-52, -908], [16, 272]], 13, 'Weapons'),
        ferry('WESS', [-160, -980], [[-160, -853], [16, 256]], 17, 'Weapons'),
        armedCraft('PRINCE', 'TRANSPORT', [-436, -808], [[-437, -748], [-505, -748]], 12, 'Warheads', { scale: 0.4, ...SLOW_TRANSPORT }),
        armedCraft('DAWN', 'TRANSPORT', [-247, -1069], [[-243, -770], [-294, -770]], 13, 'Advisors', { scale: 0.4, ...SLOW_TRANSPORT }),
        armedCraft('DESTION', 'TRANSPORT', [-41, -801], [[-41, -764], [-137, -767]], 14, 'Warheads', { scale: 0.4, ...SLOW_TRANSPORT }),
        armedCraft('XESRE', 'SHUTTLE', [-455, -928], [[-514, -1026]], 6, 'Supplies'),
        armedCraft('DUNNS', 'SHUTTLE', [-29, -921], [[29, -1026]], 2, 'Supplies'),
        // the Mugaari Y-wings round the site
        guard('BLUE_2', [-253, -1220], [[197, -871]]),
        guard('RED_1', [-774, -1112], [[-774, -1155], [-664, -1158], [-871, -789]]),
        guard('RED_2', [-773, -773], [[-837, -744], [-769, -673], [-639, -701], [-855, -765]]),
        guard('RED_3', [-266, -593], [[-837, -744]]),
        guard('BLUE_6', [245, -1104], [[197, -833], [321, -773], [201, -845]]),
        guard('BLUE_4', [258, -801], [[222, -796], [153, -741], [337, -757], [201, -837]]),
        // the Rebels' reinforcements: Gold's B-wings once the Y-wings are
        // gone, Red's X-wings once the B-wings are (the original's triggers on
        // craft types 1 and 3, the Y-wing and B-wing), with missiles
        ...flight('GOLD', 3, 'B_WING', at(865, -541), {
            faction: 'REBELLION', dogfight: true, warhead: 'MISSILE',
            arrival: { when: { destroyed: YWINGS, delay: 10 }, toward: 'ALPHA_1' },
        }),
        ...flight('RED_X', 3, 'X_WING', at(929, -477), {
            faction: 'REBELLION', dogfight: true, warhead: 'MISSILE',
            arrival: { when: { destroyed: CA_GOLD, delay: 30 }, toward: 'ALPHA_1' },
        }),
    ],
};


// Mission 4, Outpost D-34 Has Fallen (B1M4IM). While the Empire hit the
// Mugaari, the Rebels took Outpost D-34 and are looting it. The FRG Fogger
// sends Sigma's troopers to take it back; the TIE Interceptors keep the
// Rebels off the Fogger meanwhile. Flight groups, orders, waits and triggers
// are the original's (its coordinates as Red Alert's, through at/point); the
// groups the original brings in only when the player calls reinforcements
// (Gamma, and after it Theta and Eta) come on a timer instead (REINFORCE).
const OF_SIGMA_AT = 330;          // Sigma's arrival: the original's +330 s
const REINFORCE = 120;            // ours: Gamma's bombers, in place of a call for reinforcements
const OF_ALPHA = at(562, -18, 0);
const OF_D34 = at(0, -16, -20);
const TO_D34 = Math.atan2(-(OF_D34.x - OF_ALPHA.x), -(OF_D34.z - OF_ALPHA.z));
const OF_BETA = names('BETA', 8), OF_DELTA = names('DELTA', 8), OF_GAMMA = names('GAMMA', 6);
const POST = names('POST', 2), CLAF = names('CLAF', 3), GINGER = names('GINGER', 3);
const RED_A = names('RED_A', 2), GOLD_A = names('GOLD_A', 2), RED_Y = names('RED_Y', 2);
const BLUE_X = names('BLUE_X', 2), RED_X = names('RED_X', 2), GOLD_Y = names('GOLD_Y', 2);
const OF_XY = [...RED_Y, ...BLUE_X, ...RED_X, ...GOLD_Y];
// Beta's prey (its order: "destroy enemy shuttles and transports"), never the
// container transport: that one is to be inspected
const OF_CARRIERS = [...POST, ...CLAF, ...GINGER];
// the Escort Shuttle's "rear mounted, flexible laser turret" (range and rate tuned)
const REAR_TURRET = { arc: 'rear', interval: 0.7, spread: 0.01 };

const rebelFighter = (prefix, count, name, origin, extra) =>
    flight(prefix, count, name, origin, { faction: 'REBELLION', ...extra });

const missionOutpostFallen = {
    backdrop: HOTH,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE } },
    type: 'CAMPAIGN',
    menuName: 'Outpost D-34 Has Fallen',
    title: 'Outpost D-34 Has Fallen',
    tagline: 'Cover the Fogger while its troopers retake Outpost D-34 from the Rebels.',
    prelude: 'Outpost D-34 has been captured. The Rebels and the Mugaari are looting it for arms and equipment. The Frigate Fogger will launch a transport to recapture the station, and several flight groups of TIE starfighters will provide cover for the operation, and hunt down the renegade craft making off with the station\'s equipment.',
    aftermath: 'Despite a heavy and intense battle, our forces prevailed in recapturing Outpost D-34. The Rebellion\'s plan to loot and pillage Imperial property has been thwarted.',
    briefing: {
        officer: {
            name: 'ADM. THRAWN',
            rank: 'FLEET ADMIRAL · ISD CHIMAERA',
            image: './images/impirials/thrawn.png',
            speech: '"Keep the Rebels off the Fogger until our troopers have the outpost back."',
        },
        sector: 'JAVIN SECTOR · OUTPOST D-34',
        // "How may I serve the Emperor?"
        goalsIntro: '<p>The Emperor is concerned by the Rebels\' capture of Outpost D-34. The most disturbing element is that they seem to know exactly how to time their attack, when Imperial forces are engaged in another sector. Be alert for clues and opportunities to inspect or capture any Rebel craft leaving the Outpost when we recapture it.</p>',
        // the original's briefing map: the outpost, the Fogger and Alpha, the
        // buoys, and where the Rebels come from
        mapWaypoints: [
            { id: 'd34',    x: 0.45, y: 0.50, label: 'OUTPOST D-34',   type: 'target', primary: true },
            { id: 'fogger', x: 0.60, y: 0.51, label: 'FRG FOGGER',     type: 'friendly' },
            { id: 'start',  x: 0.62, y: 0.47, label: 'ALPHA (YOU)',    type: 'player' },
            { id: 'sigma',  x: 0.59, y: 0.56, label: '',               type: 'friendly', hidden: true },
            { id: 'b17',    x: 0.39, y: 0.55, label: 'BUOY B-17',      type: 'nav' },
            { id: 'b18',    x: 0.76, y: 0.66, label: 'BUOY B-18',      type: 'nav' },
            { id: 'b19',    x: 0.60, y: 0.34, label: 'BUOY B-19',      type: 'nav' },
            { id: 'rebels', x: 0.86, y: 0.35, label: 'REBEL FIGHTERS', type: 'enemy' },
            { id: 'ginger', x: 0.85, y: 0.74, label: 'TRANSPORTS',     type: 'enemy' },
            { id: 'escape', x: 0.65, y: 0.96, label: '',               type: 'enemy', hidden: true },
            { id: 'omega',  x: 0.20, y: 0.57, label: '',               type: 'friendly', hidden: true },
            { id: 'meet',   x: 0.70, y: 0.42, label: '',               type: 'player', hidden: true },
        ],
        flightPath: ['start', 'meet', 'd34', 'fogger'],
        enemyFlightPath: ['rebels', 'fogger'],
        craft: [
            { name: 'TIE_INTERCEPTOR', label: 'ALPHA FLIGHT', count: 3, side: 'player', status: 'YOUR FLIGHT' },
            { name: 'TIE_INTERCEPTOR', label: 'BETA · DELTA · IOTA', count: 6, side: 'friendly', status: 'COVER' },
            { name: 'FRIGATE', label: 'FRG FOGGER', side: 'friendly', status: 'PROTECT' },
            { name: 'TRANSPORT', label: 'TRN SIGMA', side: 'friendly', status: 'TROOPERS' },
            { name: 'PLATFORM', label: 'OUTPOST D-34', side: 'enemy', status: 'RECAPTURE' },
            { name: 'CONTAINER_TRANSPORT', label: 'CONTAINER TRANSPORT', side: 'enemy', status: 'INSPECT' },
            { name: 'ESCORT_SHUTTLE', label: 'ESCORT SHUTTLES', count: 5, side: 'enemy', status: 'CONFIRMED', threat: 'REAR TURRET' },
            { name: 'TRANSPORT', label: 'TRANSPORTS', count: 3, side: 'enemy', status: 'CONFIRMED' },
            { name: 'A_WING', label: 'A-WINGS', count: 4, side: 'enemy', status: 'CONFIRMED', threat: 'HIGH' },
            { name: 'X_WING', label: 'X-WINGS', count: 4, side: 'enemy', status: 'CONFIRMED', threat: 'TORPEDOES' },
            { name: 'Y_WING', label: 'Y-WINGS', count: 4, side: 'enemy', status: 'CONFIRMED', threat: 'TORPEDOES' },
        ],
        // the operation as it goes (a minute of the mission is about two seconds here)
        timeline: [
            { label: 'ALPHA FLIGHT', craft: 'TIE_INTERCEPTOR', side: 'player', legs: [
                { path: ['start', 'meet'], start: 0, duration: 2 },
                { path: ['meet', 'd34'], start: 4, duration: 3 },
                { path: ['d34', 'fogger'], start: 13, duration: 2 },
            ] },
            { label: 'REBEL FIGHTERS', craft: 'X_WING', side: 'enemy', path: ['rebels', 'fogger'], start: 1, duration: 3, until: 9 },
            { label: 'TRANSPORTS', craft: 'TRANSPORT', side: 'enemy', path: ['ginger', 'd34'], start: 0.5, duration: 5, until: 10 },
            { label: 'CONTAINER TRANSPORT', craft: 'CONTAINER_TRANSPORT', side: 'enemy', path: ['d34', 'escape'], start: 6, duration: 5, until: 11 },
            { label: 'TRN SIGMA', craft: 'TRANSPORT', side: 'friendly', path: ['sigma', 'd34'], start: 11, duration: 1.5 },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>During our attack on the Mugaari/Rebel weapons area, the Rebels launched a raid on <span class="highlight">OUTPOST D-34</span>. It fell to the Rebels despite a valiant fight. The Rebel terrorists are in the process of looting the station for any arms or equipment they can steal.</p>
                <p>Our objective for this mission is to retake the Outpost, recovering as much stolen material as we can. The <span class="highlight">FRG FOGGER</span> will launch a transport to recapture the station; several flight groups of TIE starfighters will cover the operation and hunt down the renegade craft making off with the station's equipment.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                <div class="objective-item"><span class="obj-marker">►</span><span>Transport <span class="highlight">SIGMA</span> must board and capture <span class="highlight">OUTPOST D-34</span></span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>The <span class="highlight">FRG FOGGER</span> must survive</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>Return to the <span class="highlight">FRG FOGGER</span> and dock</span></div>
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Concentrate on the craft firing torpedoes at your command ship. If they get their warheads away, shoot the torpedoes down with laser fire or your missiles (I targets an incoming warhead).</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: <span class="highlight">TIE INTERCEPTOR</span></p>
                <p>DESIGNATION: <span class="highlight">ALPHA ONE</span> · WINGMEN <span class="highlight">ALPHA TWO · ALPHA THREE</span></p>
                <p style="margin-top:8px;">LOADOUT:</p>
                <div class="objective-item"><span class="obj-marker">·</span><span>LASER CANNONS — STANDARD</span></div>
                <div class="objective-item"><span class="obj-marker">·</span><span>12 CONCUSSION MISSILES</span></div>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>Besides the usual Y-wings and X-wings, our intelligence believes that the Mugaari have sold the Rebels a squadron of the new <span class="highlight">ESCORT SHUTTLES</span> that they stole from Cygnus Spaceworks. These craft are a design modification of the Lambda Class Tyderian shuttle for use as military assault and heavily armed escort vehicles.</p>
                <p style="margin-top:8px;">What makes them particularly deadly is their rear mounted, flexible laser turret. Give it respect.</p>
            `,
            },
        },
    },
    player: {
        designation: 'ALPHA_1',
        playerName: 'PLAYER1',
        name: 'TIE_INTERCEPTOR',
        position: OF_ALPHA,
        rotation: { ...facing },
        heading: TO_D34,
        autoForward: false,
        faction: 'IMPERIAL',
    },
    objectives: {
        captureDesignations: ['D_34'],
        protectDesignations: ['FOGGER', 'SIGMA', 'D_34'],
        dockDesignation: 'FOGGER',
        dockName: 'FRG FOGGER',
        secondary: [
            { text: 'Inspect the container transport <span class="highlight">GOPHER</span>', inspect: ['GOPHER'] },
        ],
        bonus: [
            { text: 'Destroy the Mugaari escort shuttles of <span class="highlight">CLAF</span>', destroy: CLAF },
            { text: 'Capture the container transport <span class="highlight">GOPHER</span>', captured: ['GOPHER'] },
        ],
    },
    // the original's in-flight messages and goal lines, on its own triggers
    messages: [
        { text: 'TIE Interceptors Beta, destroy enemy shuttles and transports', when: { at: 0 } },
        { text: 'All TIE Interceptors, good hunting', when: { at: 0 } },
        { text: 'TIE Interceptors Iota to Alpha 1, we will help you', when: { arrived: ['IOTA_1'] } },
        { text: 'TIE Interceptors Alpha and Delta, stop the X-wings and Y-wings', when: { arrived: ['BLUE_X_1'] } },
        { text: 'The FRG Fogger is taking damage!', when: { attacked: ['FOGGER'] } },
        { text: 'Be careful, Alpha 1', when: { attacked: ['ALPHA_1'] } },
        { text: "You have located the Rebels' cache of our stolen equipment", when: { inspected: ['GOPHER'] } },
        { text: 'TRN Omega will disable and capture this transport', when: { inspected: ['GOPHER'] } },
        // ours: the original's Sigma comes unannounced
        { text: 'Transport Sigma is away from the Fogger with the troopers', when: { arrived: ['SIGMA'] } },
        { text: 'We have recaptured Outpost D-34 and have driven off the Rebels', when: { captured: ['D_34'] } },
        { text: 'Space Station D-34 has been destroyed!', when: { destroyed: ['D_34'] } },
    ],
    weapons: [
        { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
        { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    ],
    imperials: [
        {
            designation: 'ALPHA_1',
            playerName: 'PLAYER1',
            name: 'TIE_INTERCEPTOR',
            position: OF_ALPHA,
            rotation: { ...facing },
            heading: TO_D34,
            autoForward: false,
            faction: 'IMPERIAL',
            // "equipped with 12 concussion missiles" (the T/I has no launchers of its own)
            warhead: 'MISSILE',
            launchers: { launchers: 2, perLauncher: 6 },
            weapons: { firing: false },
        },
        ...['ALPHA_2', 'ALPHA_3'].map((designation, i) => ({
            designation,
            name: 'TIE_INTERCEPTOR',
            wingman: { leader: 'ALPHA_1', slot: i + 1 },
            position: { x: OF_ALPHA.x + (i ? 22 : -22), y: OF_ALPHA.y, z: OF_ALPHA.z + 22 },
            rotation: { ...facing },
            heading: TO_D34,
            autoForward: false,
            faction: 'IMPERIAL',
            // (the original's warheads are the flight group's: the wingmen's too)
            warhead: 'MISSILE',
            launchers: { launchers: 2, perLauncher: 6 },
            weapons: { firing: false },
        })),
        // Iota comes to Alpha 1's help; Beta goes for the shuttles and
        // transports, Delta for the X-wings and Y-wings, four waves each
        ...flight('IOTA', 2, 'TIE_INTERCEPTOR', at(626, 46), imperialTie({
            // (the original's Iota has Alpha's warhead setting: the same launchers)
            warhead: 'MISSILE', launchers: { launchers: 2, perLauncher: 6 }, arrival: { when: { at: 10 }, toward: 'ALPHA_1' },
        })),
        ...waves('BETA', 2, 4, 'TIE_INTERCEPTOR', at(536, -14, -16), imperialTie({ when: { at: 0 }, toward: 'D_34', hunt: OF_CARRIERS })),
        ...waves('DELTA', 2, 4, 'TIE_INTERCEPTOR', at(548, -38, 17), imperialTie({ when: { at: 0 }, toward: 'D_34', hunt: OF_XY })),
        // the reinforcements: Gamma's bombers on a timer (ours), then Theta once
        // Gamma is gone, and Eta once Gamma and Delta are (the original's triggers)
        ...waves('GAMMA', 2, 3, 'TIE_BOMBER', at(-29, 1010), {
            faction: 'IMPERIAL', warhead: 'MISSILE', attackTarget: GINGER,
            when: { at: REINFORCE }, toward: 'D_34',
        }),
        ...flight('THETA', 2, 'TIE_FIGHTER', at(345, 1010), imperialTie({
            arrival: { when: { destroyed: OF_GAMMA, delay: 5 }, toward: 'D_34' },
        })),
        ...flight('ETA', 3, 'TIE_FIGHTER', at(168, 1010), imperialTie({
            arrival: { when: { all: [{ destroyed: OF_DELTA }, { destroyed: OF_GAMMA }], delay: 35 }, toward: 'D_34' },
        })),
        // the command ship, round the outpost at 30%, its guns for fighters
        {
            designation: 'FOGGER',
            name: 'FRIGATE',
            position: at(470, -33),
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            throttle: 0.3,
            turnRate: 0.002,
            route: [point(61, 90), point(-93, 58, 128), point(-157, -70), point(-73, -146)],
            then: 'loop',
            turrets: { interval: 0.4 },
            weapons: { firing: false },
        },
        // the troopers: out from beside the Fogger, to board and capture D-34
        // (the original's board-to-capture order), then back
        {
            designation: 'SIGMA',
            name: 'TRANSPORT',
            position: at(460, -209),
            rotation: { ...facing },
            autoForward: false,
            faction: 'IMPERIAL',
            scale: 0.4,
            cargo: 'Troopers',
            turnRate: 0.015,
            arrival: { when: { at: OF_SIGMA_AT }, toward: 'D_34', throttle: 0.5 },
            board: { target: 'D_34' },
            route: [point(460, -209)],
            then: 'hold',
            weapons: { firing: false },
        },
        // sent once the container transport is inspected: ion cannons on it
        // until it is dead in space (the original's disable order), then aboard
        ...flight('OMEGA', 3, 'TRANSPORT', at(-800, -240), {
            faction: 'IMPERIAL', scale: 0.4, cargo: 'Troopers', turnRate: 0.015,
            arrival: { when: { inspected: ['GOPHER'], delay: 10 }, toward: 'GOPHER' },
            board: { target: 'GOPHER', standoff: 90 },
            turrets: { targets: ['GOPHER'], ion: true, interval: 0.4 },
            route: [point(-800, -240)],
            then: 'depart',
        }, 30),
        // the original's nav buoys
        ...[['B_16', -10, -19, -112], ['B_17', -198, -181, 0], ['B_18', 1013, -544, 0], ['B_19', 501, 519, 0]].map(([designation, x, y, z]) => ({
            designation,
            name: 'NAV_BUOY',
            position: at(x, y, z),
            rotation: { y: 0, x: 0, z: 0 },
            autoForward: false,
            faction: 'IMPERIAL',
            weapons: { firing: false },
        })),
    ],
    rebels: [
        // the outpost, left dead in space by the raid (its first order: disabled)
        {
            designation: 'D_34',
            name: 'PLATFORM',
            position: OF_D34,
            rotation: { y: 0, x: 0, z: 0 },
            speed: 0,
            scale: 0.15,
            rollSpeed: 0,
            autoForward: false,
            faction: 'REBELLION',
            cargo: 'Imperial Outpost',
            disabled: true,
            weapons: { firing: false },
        },
        // the container transport with the loot: loading for 36 of the
        // original's wait units, then away home
        {
            designation: 'GOPHER',
            name: 'CONTAINER_TRANSPORT',
            position: at(60, 40, -33),
            rotation: { ...facing },
            autoForward: false,
            faction: 'REBELLION',
            cargo: 'Rebels',
            turnRate: 0.006,
            waitFirst: Math.round(36 * WAIT),
            route: [point(656, -1552)],
            then: 'depart',
            weapons: { firing: false },
        },
        // the escort shuttles: Post's on patrol by the outpost from the start,
        // the Mugaari's Claf out from it at 50 s
        ...rebelFighter('POST', 2, 'ESCORT_SHUTTLE', at(272, 0, 48), {
            cargo: 'Equipment', dogfight: true, engageRange: 700, turrets: REAR_TURRET,
            patrol: [point(272, 0, 48), point(416, 0), point(337, 11)],
        }),
        ...rebelFighter('CLAF', 3, 'ESCORT_SHUTTLE', at(-9, -47, 48), {
            cargo: 'Equipment', dogfight: true, turrets: REAR_TURRET,
            arrival: { when: { at: 50 }, toward: 'FOGGER' },
        }),
        // Ginger's transports, at 10 s, round the outpost, guns firing
        ...rebelFighter('GINGER', 3, 'TRANSPORT', at(1285, -797, 48), {
            scale: 0.4, ...SLOW_TRANSPORT,
            arrival: { when: { at: 10 }, toward: 'D_34' },
            route: [point(240, -16), point(0, -176), point(1285, -797, 48)],
            then: 'loop',
            turrets: { interval: 0.9 },
        }, 30),
        // the fighters, from the original's arrival points and times: Red's
        // A-wings after Alpha 1 with advanced missiles, Gold's dogfighting;
        // the X-wings and Y-wings make torpedo runs on the Fogger
        // (Red's A-wings: the original's "attack Alpha", then whoever is left)
        ...rebelFighter('RED_A', 2, 'A_WING', at(1246, 634, -80), { dogfight: true, hunt: ['ALPHA_1'], warhead: 'ADV_MISSILE', arrival: { when: { at: 30 }, toward: 'ALPHA_1' } }),
        ...rebelFighter('GOLD_A', 2, 'A_WING', at(1201, 513, -80), { dogfight: true, arrival: { when: { at: 35 }, toward: 'FOGGER' } }),
        ...rebelFighter('RED_Y', 2, 'Y_WING', at(1283, 431, -80), { warhead: 'TORPEDO', attackTarget: ['FOGGER'], arrival: { when: { at: 40 }, toward: 'FOGGER' } }),
        ...rebelFighter('BLUE_X', 2, 'X_WING', at(1365, 348, -80), { warhead: 'TORPEDO', attackTarget: ['FOGGER'], arrival: { when: { at: 45 }, toward: 'FOGGER' } }),
        ...rebelFighter('RED_X', 2, 'X_WING', at(1518, 426, -80), { warhead: 'TORPEDO', attackTarget: ['FOGGER'], arrival: { when: { at: 45 }, toward: 'FOGGER' } }),
        ...rebelFighter('GOLD_Y', 2, 'Y_WING', at(1447, 534, -80), {
            warhead: 'TORPEDO', attackTarget: ['FOGGER'],
            arrival: { when: { any: [{ destroyed: RED_X }, { destroyed: BLUE_X }], delay: 35 }, toward: 'FOGGER' },
        }),
    ],
};

export default { missionRedAlert, missionCounterAttack, missionOutpostFallen };
