// The prologue: flight training at Skystrike Academy, the Empire's TIE pilot
// school on a station in the upper atmosphere of Montross (Star Wars Rebels).
// Six missions, each flown from the academy station and ended by docking at
// it; each teaches what the campaign's first mission expects. Instructor
// Goran runs the exercises (TrainingScript reads each mission's `training`);
// Captain Vult Skerris flies the opposition in the combat exam.
//
// These join campaign.js's missions (the same shape, see Mission One there);
// battles.js lists them as the prologue.

const INSTRUCTOR = 'INSTRUCTOR GORAN';
const STATION = { x: 0, y: 150, z: 0 };
const START = { x: 0, y: 150, z: -230 };   // just off the station's bow, nose out (-Z)

// the briefing map's 0-1 square, from the world's x and z (ahead, -z, is up)
const toMap = ([x, , z]) => ({
    x: Math.round((0.5 + x * 0.35 / 600) * 1000) / 1000,
    y: Math.round((0.8 + z * 0.6 / 1300) * 1000) / 1000,
});

const officer = speech => ({
    name: INSTRUCTOR,
    rank: 'FLIGHT INSTRUCTOR · SKYSTRIKE ACADEMY',
    image: './images/impirials/tie-pilot-1.jpg',
    speech,
});

const player = (name = 'TIE_FIGHTER', extra = {}) => ({
    designation: 'ALPHA_ONE',
    playerName: 'PLAYER1',
    name,
    position: { ...START },
    rotation: { y: 3.15, x: 0, z: 0 },
    autoForward: false,
    faction: 'IMPERIAL',
    ...extra,
});

const station = () => ({
    designation: 'SKYSTRIKE',
    name: 'PLATFORM',
    position: { ...STATION },
    rotation: { y: 0, x: 0, z: 0 },
    speed: 0,
    scale: 0.35,
    rollSpeed: 0,
    hull: 5000,
    shields: 0,
    autoForward: false,
    faction: 'IMPERIAL',
    weapons: { firing: false },
});

// a remote target drone (DroneFSM): holds station, or loops `route`; never fires
const drone = (designation, name, at, extra = {}) => ({
    designation,
    name,
    drone: true,
    position: { x: at[0], y: at[1], z: at[2] },
    rotation: { y: 3.15, x: 0, z: 0 },
    hull: 30,
    shields: 0,
    autoForward: false,
    faction: 'REBELLION',
    cargo: 'Target drone',
    weapons: { firing: false },
    ...extra,
});

// a craft parked for inspection
const parked = (designation, name, at, cargo, scale = 1) => ({
    designation,
    name,
    position: { x: at[0], y: at[1], z: at[2] },
    rotation: { y: 1.57, x: 0, z: 0 },
    speed: 0,
    scale,
    rollSpeed: 0,
    hull: 300,
    shields: 0,
    autoForward: false,
    faction: 'NEUTRAL',
    cargo,
    weapons: { firing: false },
});

const weapons = [
    { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
];

const objectives = (extra = {}) => ({
    scripted: true,   // TrainingScript says when the exercise is done
    destroyDesignations: [],
    protectDesignations: ['SKYSTRIKE'],
    inspectDesignations: [],
    escortDesignations: [],
    dockDesignation: 'SKYSTRIKE',
    dockName: 'SKYSTRIKE STATION',
    dockReach: 60,     // from the station's hull: it is wider than the ISD's dock range
    ...extra,
});

// Montross below
const backdrop = {
    planet: { color: 0xb8642e, accent: 0xe0a060, radius: 1000, at: [300, -1950, -900], atmosphere: 0xffa060 },
    sun: { color: 0xfff0d8, direction: [0.8, 0.6, 0.4] },   // the prologue's battle scene's
};

// waypoints for the briefing map: the station, the launch point, then others
const baseWaypoints = [
    { id: 'station', ...toMap([STATION.x, 0, STATION.z]), label: 'SKYSTRIKE STATION', type: 'friendly' },
    { id: 'start', ...toMap([START.x, 0, START.z]), label: 'LAUNCH POINT', type: 'player' },
];

const topics = ({ situation, goals, craft, threats }) => ({
    situation: { header: 'EXERCISE', text: situation },
    objectives: { header: 'OBJECTIVES', text: goals },
    secondary: {
        header: 'SECONDARY OBJECTIVES',
        text: '<p>None. Fly the exercise as briefed, cadet, and return the craft in one piece.</p>',
    },
    craft: { header: 'FLIGHT ASSIGNMENT', text: craft },
    threats: { header: 'THREAT ASSESSMENT', text: threats },
});

const goal = text => `<div class="objective-item"><span class="obj-marker">►</span><span>${text}</span></div>`;
const KEYS = '<p style="margin-top:8px; color: var(--text-dim); font-size:12px;">W / S THROTTLE · MOUSE STEER · Q / E ROLL · T / Y TARGET · R TARGET AHEAD · G DOCK</p>';
const TIE_CRAFT = `<p>ASSIGNED CRAFT: <span class="highlight">TIE/LN FIGHTER</span></p><p>DESIGNATION: <span class="highlight">ALPHA ONE</span></p>${KEYS}`;

// ── 1. FLIGHT COURSE ──────────────────────────────────────────────────────────
const COURSE = [
    [0, 150, -420, 22], [40, 165, -620, 20], [130, 190, -800, 20], [270, 200, -900, 18], [420, 180, -880, 18],
    [540, 150, -760, 18], [590, 130, -580, 18], [540, 150, -400, 18], [420, 190, -280, 18], [270, 210, -250, 20],
].map(([x, y, z, radius]) => ({ at: [x, y, z], radius }));
const ringWaypoints = (course, prefix, label) => course.map((gate, i) => ({
    id: `${prefix}${i + 1}`, ...toMap(gate.at), label: i === 0 || i === course.length - 1 ? `${label} ${i + 1}` : '',
    type: 'nav', primary: i === 0,
}));

const missionAcademyCourse = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Flight Course',
    title: 'Skystrike Academy: Flight Course',
    tagline: 'Fly the academy\'s ring course against the clock.',
    prelude: 'Skystrike Academy, high above Montross. Every Imperial starfighter pilot begins here, and most never leave with wings. Your first exercise: the ring course.',
    aftermath: 'You completed the course. Instructor Goran logged your time without comment, which cadets learn to take as praise.',
    backdrop,
    briefing: {
        officer: officer('"Ten rings, cadet. Miss one and you go round again."'),
        sector: 'MONTROSS · SKYSTRIKE ACADEMY',
        mapWaypoints: [...baseWaypoints, ...ringWaypoints(COURSE, 'ring', 'RING')],
        flightPath: ['start', ...COURSE.map((_, i) => `ring${i + 1}`), 'station'],
        enemyFlightPath: [],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        timeline: [
            { label: 'ALPHA ONE', craft: 'TIE_FIGHTER', side: 'player', path: ['start', ...COURSE.map((_, i) => `ring${i + 1}`)], start: 1, duration: 14 },
        ],
        topics: topics({
            situation: '<p>Welcome to <span class="highlight">SKYSTRIKE ACADEMY</span>, cadet. Your first exercise is the ring course off the station\'s bow: ten rings, flown in order, inside two and a half minutes.</p><p>Only the next ring is lit. The marker on your display points the way to it.</p>',
            goals: goal('Fly through all ten rings in order') + goal('Finish inside <span class="highlight">2:30</span>') + goal('Return to <span class="highlight">SKYSTRIKE STATION</span> and dock'),
            craft: TIE_CRAFT,
            threats: '<p>None. Your only enemy today is the clock.</p>',
        }),
    },
    player: player(),
    objectives: objectives({
        secondary: [{ text: 'Finish the course with 30 seconds to spare', within: 120 }],
        bonus: [{ text: 'Fly the course without a scratch on your hull', noDamage: true }],
    }),
    training: {
        instructor: INSTRUCTOR,
        gates: { course: COURSE },
        steps: [
            { say: 'Welcome aboard, cadet. Throttle up with W. Steer with the mouse; roll with Q and E.', until: { seconds: 6 } },
            { say: 'Fly the rings in order: only the next one is lit. You have two and a half minutes.',
                until: { gates: 'course' }, within: 150, failReason: 'You did not finish the course in time.' },
        ],
        complete: 'Course complete. Return to the station: slow right down near its hull and press G to dock.',
    },
    weapons,
    imperials: [player(), station()],
    rebels: [],
};

// ── 2. TARGET PRACTICE ────────────────────────────────────────────────────────
const STILL = [[-70, 150, -620], [0, 175, -680], [70, 140, -620]];
const MOVING = [
    { at: [-180, 190, -850], route: [[-180, 190, -850], [0, 220, -1000], [180, 190, -850], [0, 160, -720]], name: 'Y_WING' },
    { at: [200, 150, -950], route: [[200, 150, -950], [0, 120, -1100], [-200, 150, -950], [0, 190, -820]], name: 'Y_WING' },
    { at: [0, 240, -1150], route: [[0, 240, -1150], [250, 200, -1000], [0, 160, -850], [-250, 200, -1000]], name: 'X_WING' },
];
const gunneryDrones = [
    ...STILL.map((at, i) => drone(`DRONE_${i + 1}`, 'X_WING', at)),
    ...MOVING.map(({ at, route, name }, i) => drone(`DRONE_${i + 4}`, name, at, { route, hidden: true, throttle: name === 'X_WING' ? 0.6 : 0.5 })),
];

const missionAcademyGunnery = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Target Practice',
    title: 'Skystrike Academy: Target Practice',
    tagline: 'Destroy target drones, still and then moving.',
    prelude: 'The academy\'s gunnery range: remote drones painted in Rebel colours. They do not shoot back. The Rebels will.',
    aftermath: 'Six drones destroyed. The range crew grumbled about the repair bill.',
    backdrop,
    briefing: {
        officer: officer('"A drone that holds still is a gift. Do not expect gifts in battle."'),
        sector: 'MONTROSS · GUNNERY RANGE',
        mapWaypoints: [...baseWaypoints,
            ...gunneryDrones.map(d => ({ id: d.designation, ...toMap([d.position.x, 0, d.position.z]), label: d.designation.replace('_', ' '), type: 'enemy' }))],
        flightPath: ['start', 'DRONE_2', 'station'],
        enemyFlightPath: [],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' },
            { name: 'X_WING', label: 'TARGET DRONES', count: 4, side: 'enemy', status: 'DRONE', threat: 'NONE' },
            { name: 'Y_WING', label: 'TARGET DRONES', count: 2, side: 'enemy', status: 'DRONE', threat: 'NONE' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        topics: topics({
            situation: '<p>Three drones hold still ahead of the station. Once they are down, three more launch and fly the range.</p><p>Point your nose at a drone and press <span class="highlight">R</span> to target it; <span class="highlight">T</span> and <span class="highlight">Y</span> step through the targets one way and the other. The crosshair turns <span class="highlight">green</span> when a shot fired now would hit: against a moving drone, that means aiming where it is going, not where it is.</p>',
            goals: goal('Destroy the three stationary drones') + goal('Destroy the three moving drones inside <span class="highlight">3:00</span>') + goal('Return to <span class="highlight">SKYSTRIKE STATION</span> and dock'),
            craft: TIE_CRAFT,
            threats: '<p>None. The drones are unarmed.</p>',
        }),
    },
    player: player(),
    objectives: objectives({
        destroyDesignations: gunneryDrones.map(d => d.designation),
        secondary: [{ text: 'Hit with half your laser shots', accuracy: 50 }],
        bonus: [{ text: 'Destroy all six drones within 2 minutes', within: 120 }],
    }),
    training: {
        instructor: INSTRUCTOR,
        steps: [
            { say: 'Three drones ahead, holding still. Point your nose at one and press R to target it (T and Y step through the targets), and fire when the crosshair turns green.',
                until: { destroyed: ['DRONE_1', 'DRONE_2', 'DRONE_3'] } },
            { say: 'Moving drones launched. Lead them: aim where they are going.', reveal: ['DRONE_4', 'DRONE_5', 'DRONE_6'],
                until: { destroyed: ['DRONE_4', 'DRONE_5', 'DRONE_6'] }, within: 180, failReason: 'The moving drones outlasted you.' },
        ],
        complete: 'Range clear. Return to the station and dock.',
    },
    weapons,
    imperials: [player(), station()],
    rebels: gunneryDrones,
};

// ── 3. POWER MANAGEMENT ───────────────────────────────────────────────────────
const SPRINT = [[0, 150, -450], [30, 160, -750], [-20, 170, -1050], [30, 160, -1300]].map(at => ({ at, radius: 24 }));
const powerDrones = [[-90, 170, -1000], [0, 140, -950], [90, 180, -1000]].map((at, i) => drone(`DRONE_${i + 1}`, 'X_WING', at));

const missionAcademyPower = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Power Management',
    title: 'Skystrike Academy: Power Management',
    tagline: 'Trade laser power for speed, and back again.',
    prelude: 'A TIE fighter\'s reactor feeds its engines and its cannons from the same supply. Pilots who understand that live longer.',
    aftermath: 'You beat the sprint and recharged in time. Goran made a note in your file.',
    backdrop,
    briefing: {
        officer: officer('"Your reactor will not give you more. Learn where to send what it has."'),
        sector: 'MONTROSS · SPRINT LANE',
        mapWaypoints: [...baseWaypoints, ...ringWaypoints(SPRINT, 'sprint', 'SPRINT'),
            ...powerDrones.map(d => ({ id: d.designation, ...toMap([d.position.x, 0, d.position.z]), label: '', type: 'enemy' }))],
        flightPath: ['start', ...SPRINT.map((_, i) => `sprint${i + 1}`), 'station'],
        enemyFlightPath: [],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' },
            { name: 'X_WING', label: 'TARGET DRONES', count: 3, side: 'enemy', status: 'DRONE', threat: 'NONE' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        topics: topics({
            situation: '<p>Laser power runs from 0 to 4 (<span class="highlight">F9</span> steps it). At 2 the cannons hold their charge. Below 2 they drain, and the power goes to your engines: every step down adds an eighth to your top speed. Above 2 they recharge, and you fly slower.</p><p>First, a sprint that a TIE at normal power cannot make in time. Then recharge and clear the drones.</p>',
            goals: goal('Set lasers to <span class="highlight">0</span>, then fly the four sprint rings inside <span class="highlight">0:29</span>') + goal('Set lasers to <span class="highlight">4</span> and recharge fully') + goal('Destroy the three drones') + goal('Return to <span class="highlight">SKYSTRIKE STATION</span> and dock'),
            craft: `${TIE_CRAFT}<p style="margin-top:8px;">LASER POWER: <span class="highlight">F9</span> (0 TO 4). THE TIE/LN HAS NO SHIELDS TO POWER.</p>`,
            threats: '<p>None. The drones are unarmed.</p>',
        }),
    },
    player: player(),
    objectives: objectives({
        destroyDesignations: powerDrones.map(d => d.designation),
        secondary: [{ text: 'Hit with half your laser shots', accuracy: 50 }],
        bonus: [{ text: 'Complete the exercise within 2 minutes', within: 120 }],
    }),
    training: {
        instructor: INSTRUCTOR,
        gates: { sprint: SPRINT },
        steps: [
            { say: 'Press F9 until your laser power reads 0. That power goes to your engines.', until: { power: { lasers: 0 } } },
            { say: 'Now throttle to full with W and fly the sprint rings. You have 29 seconds: at normal power you would not make it.',
                until: { gates: 'sprint' }, within: 29, failReason: 'Too slow on the sprint. Lasers to 0 means more speed.' },
            { say: 'Your cannons are drained. Press F9 until laser power reads 4 to recharge them.', until: { power: { lasers: 4 } } },
            { say: 'Recharging, and slower for it. Wait for full charge.', until: { power: { charged: true } } },
            { say: 'Full charge. Set lasers back to 2 to hold it, and destroy the three drones.', until: { destroyed: powerDrones.map(d => d.designation) } },
        ],
        complete: 'Well managed. Return to the station and dock.',
    },
    weapons,
    imperials: [player(), station()],
    rebels: powerDrones,
};

// ── 4. WARHEADS ───────────────────────────────────────────────────────────────
const warheadDrones = [[-120, 170, -750], [0, 150, -800], [120, 180, -760]].map((at, i) => drone(`DRONE_${i + 1}`, 'Y_WING', at));
const hulk = {
    designation: 'HULK',
    name: 'FREIGHTER',
    position: { x: 260, y: 140, z: -1050 },
    rotation: { y: 1.2, x: 0, z: 0 },
    speed: 0,
    scale: 1,
    rollSpeed: 0,
    hull: 1000,
    shields: 0,
    autoForward: false,
    faction: 'REBELLION',
    cargo: 'Decommissioned hulk',
    weapons: { firing: false },
};

const missionAcademyWarheads = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Warheads',
    title: 'Skystrike Academy: Warheads',
    tagline: 'Lock on and fire proton torpedoes from a TIE bomber.',
    prelude: 'Bomber training. The TIE/sa carries eight proton torpedoes, and the academy expects every one of them to count.',
    aftermath: 'The hulk broke apart on schedule. The range will need a new one.',
    backdrop,
    briefing: {
        officer: officer('"Eight torpedoes, cadet. Waste one and you will explain why."'),
        sector: 'MONTROSS · ORDNANCE RANGE',
        mapWaypoints: [...baseWaypoints,
            ...warheadDrones.map(d => ({ id: d.designation, ...toMap([d.position.x, 0, d.position.z]), label: '', type: 'enemy' })),
            { id: 'hulk', ...toMap([hulk.position.x, 0, hulk.position.z]), label: 'FREIGHTER HULK', type: 'target' }],
        flightPath: ['start', 'DRONE_2', 'hulk', 'station'],
        enemyFlightPath: [],
        craft: [
            { name: 'TIE_BOMBER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' },
            { name: 'Y_WING', label: 'TARGET DRONES', count: 3, side: 'enemy', status: 'DRONE', threat: 'NONE' },
            { name: 'FREIGHTER', label: 'FREIGHTER HULK', side: 'enemy', status: 'TARGET', threat: 'NONE' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        topics: topics({
            situation: '<p>Target a drone and keep it in your sights: the lock builds for about five seconds. When it holds, <span class="highlight">RIGHT MOUSE</span> fires a proton torpedo. Torpedoes will not launch inside 50 of their target, or 150 of a big ship.</p><p>Then the freighter hulk. Big ships shrug off lasers; torpedoes are what they fear.</p>',
            goals: goal('Destroy the three drones with torpedoes') + goal('Destroy the <span class="highlight">FREIGHTER HULK</span>') + goal('Return to <span class="highlight">SKYSTRIKE STATION</span> and dock'),
            craft: `<p>ASSIGNED CRAFT: <span class="highlight">TIE/SA BOMBER</span></p><p>DESIGNATION: <span class="highlight">ALPHA ONE</span></p><p>LOADOUT: <span class="highlight">8 PROTON TORPEDOES</span> · LASER CANNONS</p>${KEYS}`,
            threats: '<p>None. The drones are unarmed and the hulk is empty.</p>',
        }),
    },
    player: player('TIE_BOMBER', { warhead: 'TORPEDO' }),
    objectives: objectives({
        destroyDesignations: [...warheadDrones.map(d => d.designation), 'HULK'],
        secondary: [{ text: 'Every torpedo you launch hits its target', warheadAccuracy: 100 }],
        bonus: [{ text: 'Complete the exercise within 3 minutes', within: 180 }],
    }),
    training: {
        instructor: INSTRUCTOR,
        steps: [
            { say: 'Target a drone with T and hold it in your sights until the lock holds. Then right mouse to fire a torpedo.', until: { destroyed: ['DRONE_1'] } },
            { say: 'Good. Two more drones.', until: { destroyed: ['DRONE_2', 'DRONE_3'] } },
            { say: 'Now the freighter hulk. Lasers will barely scratch it: use your torpedoes.', until: { destroyed: ['HULK'] } },
        ],
        complete: 'Ordnance range clear. Return to the station and dock.',
    },
    weapons,
    imperials: [player('TIE_BOMBER', { warhead: 'TORPEDO' }), station()],
    rebels: [...warheadDrones, hulk],
};

// ── 5. INSPECT AND DOCK ───────────────────────────────────────────────────────
const lineUp = [
    parked('TRANSPORT_1', 'TRANSPORT', [-260, 140, -700], 'Machine Parts'),
    parked('FREIGHTER_1', 'LITE_FREIGHTER', [-80, 165, -760], 'Contraband: Spice', 1.6),
    parked('TRANSPORT_2', 'TRANSPORT', [100, 145, -720], 'Medical Supplies'),
    parked('FREIGHTER_2', 'FREIGHTER', [300, 155, -820], 'Ore'),
];

const missionAcademyInspection = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Inspect and Dock',
    title: 'Skystrike Academy: Inspect and Dock',
    tagline: 'Inspect a line of craft for contraband, then dock.',
    prelude: 'Much of a TIE pilot\'s life is spent on patrol, checking freighter traffic. The academy keeps a line of impounded craft for practice.',
    aftermath: 'You found the spice. The freighter\'s owner will be explaining himself to someone less patient than Goran.',
    backdrop,
    briefing: {
        officer: officer('"Every hold is hiding something until you prove it is not."'),
        sector: 'MONTROSS · IMPOUND LINE',
        mapWaypoints: [...baseWaypoints,
            ...lineUp.map(c => ({ id: c.designation, ...toMap([c.position.x, 0, c.position.z]), label: c.designation.replace('_', ' '), type: 'friendly' }))],
        flightPath: ['start', ...lineUp.map(c => c.designation), 'station'],
        enemyFlightPath: [],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA ONE', side: 'player', status: 'YOUR CRAFT' },
            { name: 'TRANSPORT', label: 'IMPOUNDED TRANSPORTS', count: 2, side: 'neutral', status: 'INSPECT' },
            { name: 'LITE_FREIGHTER', label: 'IMPOUNDED FREIGHTER', side: 'neutral', status: 'INSPECT' },
            { name: 'FREIGHTER', label: 'IMPOUNDED BULK FREIGHTER', side: 'neutral', status: 'INSPECT' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        topics: topics({
            situation: '<p>Four impounded craft wait in a line ahead. Step along the line with <span class="highlight">T</span> and <span class="highlight">Y</span>, or point at one and press <span class="highlight">R</span>, and fly within <span class="highlight">200</span> of it: your sensors identify its cargo.</p><p>Then dock: come in to the station\'s hull, throttle almost to a stop (under 15%), and press <span class="highlight">G</span>.</p>',
            goals: goal('Inspect all four craft') + goal('Find the one carrying contraband') + goal('Dock at <span class="highlight">SKYSTRIKE STATION</span>'),
            craft: TIE_CRAFT,
            threats: '<p>None. The craft are unmanned.</p>',
        }),
    },
    player: player(),
    objectives: objectives({
        inspectDesignations: lineUp.map(c => c.designation),
        secondary: [{ text: 'Inspect all four craft within 3 minutes', within: 180 }],
        bonus: [{ text: 'Come home without a scratch on your hull', noDamage: true }],
    }),
    training: {
        instructor: INSTRUCTOR,
        steps: [
            { say: 'Four craft in the line ahead. Step along it with T and Y, or point at one and press R, and fly within 200 of each until its cargo is identified.',
                until: { identified: lineUp.map(c => c.designation) } },
        ],
        complete: 'All four inspected, and the spice found. Now dock: close in on the station, throttle under 15%, and press G.',
    },
    weapons,
    // (neutral craft go with the imperials, as Mission One's transports do)
    imperials: [player(), station(), ...lineUp],
    rebels: [],
};

// ── 6. COMBAT EXAM ────────────────────────────────────────────────────────────
const sim = (designation, name, at, extra = {}) => ({
    designation,
    name,
    dogfight: true,   // InterceptorFSM: attacks the nearest Imperial fighter from the start
    // simulator pilots set for cadets (data/pilotSkill.js): they turn at 0.4 of the
    // computer's rates, an X-wing about 45 degrees a second to a TIE's 80
    skill: 'NOVICE',
    position: { x: at[0], y: at[1], z: at[2] },
    rotation: { y: 3.15, x: 0, z: 0 },
    autoForward: false,
    faction: 'REBELLION',
    weapons: { firing: false },
    ...extra,
});
const wingman = (designation, slot, x) => ({
    designation,
    name: 'TIE_FIGHTER',
    wingman: { leader: 'ALPHA_ONE', slot },
    position: { x, y: START.y, z: START.z + 22 },
    rotation: { y: 3.15, x: 0, z: 0 },
    autoForward: false,
    faction: 'IMPERIAL',
    weapons: { firing: false },
});
const waveOne = [sim('SIM_RED_1', 'X_WING', [-120, 200, -1000]), sim('SIM_RED_2', 'X_WING', [0, 230, -1080]), sim('SIM_RED_3', 'X_WING', [120, 200, -1000])];
const waveTwo = [
    sim('SIM_GOLD_1', 'Y_WING', [-300, 170, -900], { hidden: true }),
    sim('SIM_GOLD_2', 'Y_WING', [300, 170, -900], { hidden: true }),
    sim('SKERRIS', 'TIE_INTERCEPTOR', [0, 260, -1200], { hidden: true, cargo: 'Capt. Vult Skerris', skill: 'OFFICER' }),
];

const missionAcademyExam = {
    active: true,
    type: 'CAMPAIGN',
    menuName: 'Combat Exam',
    title: 'Skystrike Academy: Combat Exam',
    tagline: 'A mock battle against simulated Rebels, and Captain Skerris.',
    prelude: 'The final exam: a mock battle over Montross. Captain Vult Skerris flies the opposition, and he has never let a cadet off lightly.',
    aftermath: 'You passed. Captain Skerris said nothing at all, which the other cadets swear has never happened before. Your wings are waiting, and so is your first posting: the Javin sector.',
    backdrop,
    briefing: {
        officer: officer('"Captain Skerris flies the enemy today. He does not lose gracefully."'),
        sector: 'MONTROSS · EXAM ZONE',
        mapWaypoints: [...baseWaypoints,
            ...[...waveOne, ...waveTwo].map(s => ({ id: s.designation, ...toMap([s.position.x, 0, s.position.z]), label: s.designation === 'SKERRIS' ? 'SKERRIS' : '', type: 'enemy' }))],
        flightPath: ['start', 'SIM_RED_2', 'station'],
        enemyFlightPath: ['SIM_RED_2', 'start'],
        craft: [
            { name: 'TIE_FIGHTER', label: 'ALPHA FLIGHT', count: 3, side: 'player', status: 'YOUR FLIGHT' },
            { name: 'X_WING', label: 'SIMULATED X-WINGS', count: 3, side: 'enemy', status: 'CONFIRMED', threat: 'MEDIUM' },
            { name: 'Y_WING', label: 'SIMULATED Y-WINGS', count: 2, side: 'enemy', status: 'POSSIBLE', threat: 'LOW' },
            { name: 'TIE_INTERCEPTOR', label: 'CAPT. SKERRIS', side: 'enemy', status: 'POSSIBLE', threat: 'HIGH' },
            { name: 'PLATFORM', label: 'SKYSTRIKE STATION', side: 'friendly', status: 'HOME' },
        ],
        topics: topics({
            situation: '<p>A mock battle. Three X-wings come first; when they fall, two Y-wings jump in, and so does <span class="highlight">CAPTAIN VULT SKERRIS</span> in a TIE interceptor, flying for the Rebels today.</p><p>Your wingmen, <span class="highlight">ALPHA TWO</span> and <span class="highlight">ALPHA THREE</span>, fly on you and go after anything near the flight.</p>',
            goals: goal('Destroy the three X-wings') + goal('Destroy the Y-wings and <span class="highlight">CAPTAIN SKERRIS</span>') + goal('Return to <span class="highlight">SKYSTRIKE STATION</span> and dock'),
            craft: `${TIE_CRAFT}<p>WINGMEN: <span class="highlight">ALPHA TWO · ALPHA THREE</span></p>`,
            threats: '<p>Simulated X-wings and Y-wings fire live training bolts: they will destroy you just as surely. Skerris is the best pilot on the station. Do not fly straight for long.</p>',
        }),
    },
    player: player(),
    objectives: objectives({
        destroyDesignations: [...waveOne, ...waveTwo].map(s => s.designation),
        secondary: [{ text: 'Bring Alpha Two and Alpha Three home', survive: ['ALPHA_TWO', 'ALPHA_THREE'] }],
        bonus: [{ text: 'Shoot down Captain Skerris yourself', killedByPlayer: ['SKERRIS'] }],
    }),
    training: {
        instructor: INSTRUCTOR,
        steps: [
            { say: 'The exam begins. Three X-wings inbound. Alpha Two and Three, stay with your leader.', until: { destroyed: waveOne.map(s => s.designation) } },
            { say: 'Y-wings jumping in, and Captain Skerris with them. Bring him down, cadet.',
                reveal: { designations: waveTwo.map(s => s.designation), jump: true }, until: { destroyed: waveTwo.map(s => s.designation) } },
        ],
        complete: 'Exam passed. Return to the station and dock to receive your wings.',
    },
    weapons,
    imperials: [player(), wingman('ALPHA_TWO', 1, START.x - 22), wingman('ALPHA_THREE', 2, START.x + 22), station()],
    rebels: [...waveOne, ...waveTwo],
};

export default {
    missionAcademyCourse,
    missionAcademyGunnery,
    missionAcademyPower,
    missionAcademyWarheads,
    missionAcademyInspection,
    missionAcademyExam,
};
