// Battle 1, The Aftermath of Hoth: missions after the first (Mission One is
// still in campaign.js). Each is built from the original's own mission file
// (MISSION/B1MnFM.TIE): its flight groups, their orders and arrival triggers,
// its goals and its radio messages.

// Mission 2, Red Alert (B1M2FM). The original's map coordinates, x and y,
// with its altitude added to the height the battle is fought at; stretched a
// little (SPREAD) so the platform has room around it, and the farthest arrival
// point still inside the map's ±1500.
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
// where the others have 3000): from the original's arrival points they were
// on the station before the TIEs could meet them.
const MAP_SIZE = 6000;
const REACH = 2500;
const fromAfar = (x, y) => {
    const p = at(x, y), reach = REACH / Math.hypot(p.x, p.z);
    return { x: Math.round(p.x * reach), y: p.y, z: Math.round(p.z * reach) };
};

// the TIE squadrons go first for whatever still carries torpedoes
const imperialTie = (extra) => ({ faction: 'IMPERIAL', dogfight: true, interceptWarheads: true, ...extra });

const missionRedAlert = {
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
            turrets: { range: 800, interval: 0.25 },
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
                { targets: 'fighters', range: 800, interval: 0.5 },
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
                { targets: 'fighters', range: 700, interval: 0.6 },
            ],
            arrival: { when: { arrived: ['HAMMER'], delay: 25 }, toward: toStation, throttle: 0.9 },
        }, 120),
    ],
};

export default { missionRedAlert };
