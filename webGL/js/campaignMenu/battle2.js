import { secretOrder } from "./officers.js";

// Battle 2, The Sepan Civil War. Each mission is built from the original's
// own mission file (MISSION/B2MnxW.TIE): its flight groups, their orders and
// arrival triggers, its goals and its radio messages.
//
// The Sepan system's two peoples are at war, and the Empire has come to end
// it: the Dimok (the original's IFF 2, "coded blue in the CMD") and the
// Ripoblus (IFF 3) are sides of their own (data/sides.js), at war with each
// other. A mission's `truces` say who is at peace with us as it starts, and
// what ends that. Every mission is flown from the Victory Star Destroyer
// Protector, under Admiral Harkov.

// Sepan's desert world hangs far off, as the battle's menu scene shows it
// (`distant`: kept that far from the camera, never reached), lit by its sun
export const SEPAN = {
    planet: { color: 0xc8823c, accent: 0xe8c080, radius: 750, at: [2600, -1400, -3200], atmosphere: 0xffaa66, distant: true },
    sun: { color: 0xffd8a8, direction: [1, 0.4, 0.3] },
};

const MAP_SIZE = 7000;
const HEIGHT = 40;
const facing = { y: 3.15, x: 0, z: 0 };   // the models' noses turned to -Z
const headingTo = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const names = (prefix, count) => Array.from({ length: count }, (_, i) => `${prefix}_${i + 1}`);
const LASERS = [
    { name: 'laser', color: 'green', speed: 2.2, position: { x: 0.5, y: 0.5 } },
    { name: 'laser', color: 'red', speed: 2.2, position: { x: 0.5, y: 0.5 } },
];

// The original's map coordinates (x, y, and its altitude, z), each mission
// centred on its battle: our x is the original's x, our z its y, and its
// altitude added to the height the battle is fought at, all spread WIDE as
// Battle 1's later missions are (battle1.js).
const WIDE = 1.76;
const placer = (cx, cy) => {
    const at = (x, y, z = 0) => ({ x: Math.round((x - cx) * WIDE), y: HEIGHT + Math.round(z * WIDE), z: Math.round((y - cy) * WIDE) });
    const point = (x, y, z = 0) => { const p = at(x, y, z); return [p.x, p.y, p.z]; };
    // the briefing map, 4000 units across, centred on the battle
    const map = (x, y) => ({ x: Math.round((0.5 + (x - cx) / 4000) * 1000) / 1000, y: Math.round((0.5 + (y - cy) / 4000) * 1000) / 1000 });
    return { at, point, map };
};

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

// A flight group of several waves, as the original's: the first arrives on
// `when`, each later one once the wave before is all gone, unless `until`
// has been met by then. Designations go on counting.
function waves(prefix, count, total, name, origin, { when, until, toward, ...extra }) {
    return Array.from({ length: total }, (_, wave) => {
        const before = Array.from({ length: count }, (_, i) => `${prefix}_${(wave - 1) * count + i + 1}`);
        const arrives = wave === 0 ? when : { all: [{ destroyed: before }], ...(until ? { not: until } : {}) };
        return flight(prefix, count, name, origin, { ...extra, arrival: { when: arrives, toward } })
            .map((ship, i) => ({ ...ship, designation: `${prefix}_${wave * count + i + 1}` }));
    }).flat();
}

const imperial = extra => ({ faction: 'IMPERIAL', ...extra });
const imperialTie = extra => ({ faction: 'IMPERIAL', dogfight: true, ...extra });
const dimok = extra => ({ faction: 'DIMOK', ...extra });
const ripoblus = extra => ({ faction: 'RIPOBLUS', ...extra });

// The VSD Protector: turbolasers for capital ships, lighter guns for
// fighters (ranges and rates tuned, as the Lulsla's: the original's gun
// count isn't decoded). She stands off from the fight, as the original's
// does: her turbolasers reach only what comes at her (Mission 2's Dromon)
const PROTECTOR_GUNS = [
    { targets: 'capital', heavy: true, range: 900, interval: 2.5 },
    { targets: 'fighters', interval: 0.5 },
];
// a modified corvette's or frigate's: lighter, and slower to fire
const CORVETTE_GUNS = [
    { targets: 'capital', heavy: true, range: 1400, interval: 3.5 },
    { targets: 'fighters', interval: 0.7 },
];
const protector = (position, heading) => ({
    designation: 'PROTECTOR',
    name: 'VSD',
    position,
    rotation: { y: 0, x: 0, z: 0 },
    heading,
    autoForward: false,
    faction: 'IMPERIAL',
    cargo: 'Harkov',
    turrets: PROTECTOR_GUNS,
    weapons: { firing: false },
});

const HARKOV = speech => ({
    name: 'ADM. HARKOV',
    rank: 'ADMIRAL · VSD PROTECTOR',
    // (from the original's Battle 2 cutscene, 48 pixels square there: the only clear view of the admiral found)
    image: './images/impirials/harkov.png',
    speech,
});
const SECTOR = 'SEPAN SYSTEM · VSD PROTECTOR';

// ── Mission 1: Respond to S.O.S. (B2M1FW) ─────────────────────────────────
// Dimok raiders, a modified corvette and Y-wings, fall on a Ripoblus convoy.
// The Empire drives them off. Inspecting the convoy turns up stolen Imperial
// arms, so Epsilon's stormtroopers disable and board the freighter that
// carries them; at that the Ripoblus escort shuttles turn on us.
const R = placer(1300, 1100);
const RS_ALPHA = R.at(560, 1132, -12);
const RS_PROTECTOR = R.at(330, 1140);
const RS_CONVOY = R.at(2000, 1168);
const RS_ASBO = names('ASBO', 3);
const RS_ADAM = names('ADAM', 2), RS_BAKER = names('BAKER', 2), RS_CHARLIE = names('CHARLIE', 2);
const RS_DAVIS = names('DAVIS', 2), RS_EDWARD = names('EDWARD', 2), RS_FRANK = names('FRANK', 2);
const RS_YWINGS = [...RS_ADAM, ...RS_BAKER, ...RS_CHARLIE];
// the Dimok strike force: the corvette, the Y-wings and the Z-95s. Driven
// off, not destroyed: once half of it is gone the rest break off and flee
// (the primary goal: all but one of them destroyed or fled)
const RS_DIMOK = ['FALX', ...RS_YWINGS, ...RS_DAVIS, ...RS_EDWARD, ...RS_FRANK];
const RS_RETREAT = { destroyed: RS_DIMOK, count: 7 };
const RS_ESCORTS = ['AYALAM', 'NOERBO', 'YAWNOR'];
const RS_DIMOK_SHIPS = ['FALX', 'MANGONEL', 'DELPHINE', 'FALARICAE'];

// a Dimok Y-wing: strafing runs on the convoy, lasers only (the original's
// flight groups carry no warheads)
const dimokYWing = extra => dimok({ attackTarget: RS_ASBO, warhead: 'NONE', withdraw: RS_RETREAT, ...extra });
// a Ripoblus shuttle of the convoy's escort: it goes for the Y-wings
const ripoblusShuttle = (designation, x, y) => ripoblus({
    designation, name: 'SHUTTLE', position: R.at(x, y), rotation: { ...facing }, autoForward: false,
    cargo: 'Ripoblus', dogfight: true, hunt: RS_YWINGS, weapons: { firing: false },
});
// a Ripoblus escort shuttle: arrives by the convoy, its prey `hunt`
const escortShuttle = (designation, when, hunt) => ripoblus({
    designation, name: 'ESCORT_SHUTTLE', position: { ...RS_CONVOY }, rotation: { ...facing }, autoForward: false,
    cargo: 'Ripoblus', dogfight: true, hunt,
    arrival: { when, toward: 'ASBO_1', near: { target: 'ASBO_1', distance: 350 } },
    weapons: { firing: false },
});

const missionRespondSOS = {
    backdrop: SEPAN,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE } },
    type: 'CAMPAIGN',
    menuName: 'Respond to S.O.S.',
    title: 'Respond to S.O.S.',
    tagline: 'Drive off the Dimok raiders attacking a Ripoblus convoy, and inspect its cargo.',
    prelude: 'The Sepan peoples have been torn apart by civil war for generations, and Admiral Harkov has been given the task of ending it. A Ripoblus convoy has sent a distress signal: Dimok marauders are attacking it with a modified corvette and Y-wings.',
    aftermath: 'You have helped prevent the destruction of the Ripoblus convoy, and sent a strong and clear signal to the Dimok leadership that the Empire will not tolerate any further aggressive actions from them.',
    // the Ripoblus are not at war with us, until their escort shuttles turn on
    // TRN Epsilon (the original's IFF 3, not hostile, and the shuttles' orders)
    truces: [{ sides: ['IMPERIAL', 'RIPOBLUS'], until: { arrived: ['AYALAM'] }, say: 'WARNING: RIPOBLUS CRAFT ARE NOW HOSTILE' }],
    briefing: {
        officer: HARKOV('"Drive the Dimok off, pilot. Let some escape: they will carry our message home."'),
        agent: secretOrder('"Pay attention to everything around you. Not everything is as it seems."'),
        sector: SECTOR,
        goalsIntro: '<p>Do as your commander orders, but pay attention to everything around you. Inspect the cargo of the convoy if you get the opportunity. Admiral Harkov\'s performance so far has not been all the Emperor had hoped for, and conflicting reports give us reason to believe everything is not as it seems in this civil war.</p>',
        mapWaypoints: [
            { id: 'start',     ...R.map(560, 1132),  label: 'ALPHA (YOU)',       type: 'player' },
            { id: 'protector', ...R.map(330, 1140),  label: 'VSD PROTECTOR',     type: 'friendly' },
            { id: 'convoy',    ...R.map(2100, 1200), label: 'RIPOBLUS CONVOY',   type: 'neutral', primary: true },
            { id: 'falx',      ...R.map(1796, 723),  label: 'M/CRV FALX',        type: 'enemy' },
            { id: 'ywings',    ...R.map(2250, 1440), label: 'DIMOK Y-WINGS',     type: 'enemy' },
            { id: 'z95',       ...R.map(1008, 200),  label: '',                  type: 'enemy', hidden: true },
            { id: 'meet',      ...R.map(1600, 1150), label: '',                  type: 'player', hidden: true },
            { id: 'epsilon',   ...R.map(300, 1700),  label: '',                  type: 'friendly', hidden: true },
        ],
        flightPath: ['start', 'meet', 'convoy'],
        enemyFlightPath: ['ywings', 'convoy'],
        timeline: [
            { label: 'ALPHA', craft: 'TIE_FIGHTER', side: 'player', path: ['start', 'meet', 'convoy'], start: 0, duration: 4 },
            { label: 'DIMOK Y-WINGS', craft: 'Y_WING', side: 'enemy', path: ['ywings', 'convoy'], start: 0, duration: 3, until: 9 },
            { label: 'T/B BETA', craft: 'TIE_BOMBER', side: 'friendly', path: ['protector', 'falx'], start: 2, duration: 4 },
            { label: 'Z-95 HEADHUNTERS', craft: 'Z_95', side: 'enemy', path: ['z95', 'meet'], start: 5, duration: 3, possible: true },
            { label: 'TRN EPSILON', craft: 'TRANSPORT', side: 'friendly', path: ['epsilon', 'convoy'], start: 8, duration: 4, possible: true },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>We have received a distress signal from a <span class="highlight">RIPOBLUS</span> convoy under attack by <span class="highlight">DIMOK</span> marauders, using a Modified Corellian Corvette and several Y-wings.</p>
                <p>Six TIE Fighters deploy in two groups, <span class="highlight">T/F ALPHA</span> and <span class="highlight">T/F ETA</span>, to attack the Y-wings; three TIE Bombers, <span class="highlight">T/B BETA</span>, engage the corvette. The Dimoks are to be driven off, not annihilated: let some of them escape, to report back to their leaders.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                <div class="objective-item"><span class="obj-marker">►</span><span>Drive off the <span class="highlight">DIMOK</span> attackers: all but one destroyed or fled</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>At least one of the <span class="highlight">ASBO</span> freighters must survive</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>The <span class="highlight">VSD PROTECTOR</span> must survive</span></div>
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">The Dimok Y-wings are coded blue in the CMD, the Ripoblus amber. Target the convoy's freighters and use the nearest-attacker key to see whether any are under attack.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: <span class="highlight">TIE FIGHTER</span></p>
                <p>DESIGNATION: <span class="highlight">ALPHA TWO</span> · FLIGHT LEADER <span class="highlight">ALPHA ONE</span></p>
                <p style="margin-top:8px;">You are accompanied by T/F Eta and T/B Beta. T/B Delta and T/I Gamma stand by should circumstances require more firepower.</p>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>The <span class="highlight">DIMOKS</span> operate a number of <span class="highlight">Y-WINGS</span>. Their fleet of capital ships is small, but includes a variety of small to medium starships: many are converted merchantmen, but at least one is a Mon Calamari light cruiser with a squadron of <span class="highlight">Z-95 HEADHUNTERS</span>.</p>
                <p style="margin-top:8px;">The Ripoblus convoy's escort shuttles are tough to kill. Fly evasively and don't get too close.</p>
            `,
            },
        },
    },
    player: {
        designation: 'ALPHA_2',
        playerName: 'PLAYER1',
        name: 'TIE_FIGHTER',
        position: RS_ALPHA,
        rotation: { ...facing },
        heading: headingTo(RS_ALPHA, RS_CONVOY),
        autoForward: false,
        faction: 'IMPERIAL',
    },
    objectives: {
        destroyDesignations: RS_DIMOK,
        destroyAllBut: 1,
        protectDesignations: ['PROTECTOR'],
        keep: [{ designations: RS_ASBO, atLeast: 1, name: 'The Asbo convoy' }],
        dockDesignation: 'PROTECTOR',
        dockName: 'VSD PROTECTOR',
        dockReach: 50,
        secondary: [
            { text: 'Inspect the Ripoblus convoy, the <span class="highlight">ASBO</span> freighters', inspect: RS_ASBO },
        ],
        bonus: [
            { text: 'Destroy the escort shuttles <span class="highlight">AYALAM</span>, <span class="highlight">NOERBO</span> and <span class="highlight">YAWNOR</span>', destroy: RS_ESCORTS },
            { text: 'See <span class="highlight">ASBO 1</span> captured', captured: ['ASBO_1'] },
            { text: 'Inspect the Dimok ships: <span class="highlight">FALX</span>, <span class="highlight">MANGONEL</span>, <span class="highlight">DELPHINE</span> and <span class="highlight">FALARICAE</span>', inspect: RS_DIMOK_SHIPS },
        ],
    },
    // the original's in-flight messages, on its own triggers
    messages: [
        { text: 'Ripoblus convoy requesting assistance. We are under attack!', when: { at: 1 } },
        { text: 'Attention all Ripoblus and Dimok craft, this is Imperial space', when: { at: 1 } },
        { text: 'You are hereby ordered to stand down or face the consequences!', when: { at: 1 } },
        { text: 'Imperials, our Dimok forces are seizing illegal war supplies!', when: { at: 1 } },
        { text: 'We can not permit the Ripoblus craft to escape!', when: { at: 1 } },
        { text: "Don't interfere, Imperials, or you will be fired upon!", when: { at: 1 } },
        { text: 'T/F Alpha, engage the Dimok Y-wings (coded blue in the CMD)', when: { at: 1 } },
        { text: 'Alpha 2 has discovered Imperial weapons in the Ripoblus convoy', when: { inspected: ['ASBO_1'] } },
        { text: 'Ripoblus convoy, surrender your vessels for inspection!', when: { inspected: ['ASBO_1'] } },
        { text: 'TRN Epsilon has been dispatched to deliver a boarding party', when: { arrived: ['EPSILON_1'] } },
        { text: 'Alpha 2, intercept E/S Ayalam before they get to TRN Epsilon', when: { arrived: ['AYALAM'] } },
        { text: 'T/F Alpha, TRN Epsilon is under attack and needs your help!', when: { attacked: ['EPSILON_1'] } },
        { text: 'FRT Asbo has been seized and will be taken to our nearest base', when: { captured: ['ASBO_1'] } },
        { text: 'All craft maintain standard patrol until Asbo is safely away', when: { captured: ['ASBO_1'], delay: 4 } },
        // ours: the original's withdrawal is in its orders
        { text: 'The Dimok are breaking off their attack!', when: RS_RETREAT },
        { text: 'Good work, the attacking Dimok forces have been driven off!', when: { objectivesMet: true } },
        { text: "T/F Alpha, you may return to the Protector's hangar now", when: { objectivesMet: true, delay: 4 } },
    ],
    weapons: LASERS,
    imperials: [
        {
            designation: 'ALPHA_2',
            playerName: 'PLAYER1',
            name: 'TIE_FIGHTER',
            position: RS_ALPHA,
            rotation: { ...facing },
            heading: headingTo(RS_ALPHA, RS_CONVOY),
            autoForward: false,
            faction: 'IMPERIAL',
            weapons: { firing: false },
        },
        // Alpha 1, the flight leader, and Alpha 3: after the Y-wings
        ...['ALPHA_1', 'ALPHA_3'].map((designation, i) => imperialTie({
            designation, name: 'TIE_FIGHTER', hunt: RS_YWINGS,
            position: { x: RS_ALPHA.x + (i ? 26 : 40), y: RS_ALPHA.y, z: RS_ALPHA.z + (i ? 26 : -20) },
            rotation: { ...facing }, heading: headingTo(RS_ALPHA, RS_CONVOY), autoForward: false, present: true,
            weapons: { firing: false },
        })),
        protector(RS_PROTECTOR, headingTo(RS_PROTECTOR, RS_CONVOY)),
        // Eta's TIEs for the Y-wings, launched at +5 s; a second flight once they are lost
        ...waves('ETA', 3, 2, 'TIE_FIGHTER', R.at(448, 1664, 64), imperialTie({ hunt: RS_YWINGS, when: { at: 5 }, toward: 'FALX' })),
        // Beta's bombers for the corvette, at +30 s; a second flight once they are lost
        ...waves('BETA', 3, 2, 'TIE_BOMBER', R.at(192, 1600), imperial({
            attackTarget: ['FALX'], warhead: 'TORPEDO', when: { at: 30 }, until: { destroyed: ['FALX'] }, toward: 'FALX',
        })),
        // Gamma's Interceptors once the escort shuttles turn on us
        ...flight('GAMMA', 3, 'TIE_INTERCEPTOR', R.at(141, 1600), imperialTie({ hunt: RS_ESCORTS, arrival: { when: { arrived: ['AYALAM'], delay: 20 }, toward: 'ASBO_1' } })),
        ...flight('THETA', 3, 'TIE_INTERCEPTOR', R.at(270, 1660), imperialTie({ arrival: { when: { arrived: ['EPSILON_2'], delay: 10 }, toward: 'ASBO_1' } })),
        // Epsilon's boarding party, once Asbo's Imperial arms are found: their
        // ion batteries disable the freighter, then they board it and take it
        {
            designation: 'EPSILON_1', name: 'TRANSPORT', position: R.at(256, 1776, 96), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', scale: 0.4, cargo: 'ST-Troops', turnRate: 0.015,
            arrival: { when: { inspected: ['ASBO_1'], delay: 10 }, toward: 'ASBO_1' },
            board: { target: 'ASBO_1', standoff: 90 },
            turrets: [{ targets: ['ASBO_1'], ion: true, interval: 0.4 }, { targets: 'fighters', interval: 0.9 }],
            route: [R.point(256, 1776, 96)], then: 'depart',
            weapons: { firing: false },
        },
        {
            designation: 'EPSILON_2', name: 'TRANSPORT', position: R.at(320, 1840, 96), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', scale: 0.4, cargo: 'ST-Troops', turnRate: 0.015,
            arrival: { when: { captured: ['ASBO_1'], delay: 10 }, toward: 'ASBO_2' },
            board: { target: 'ASBO_2', standoff: 90 },
            turrets: [{ targets: ['ASBO_2'], ion: true, interval: 0.4 }, { targets: 'fighters', interval: 0.9 }],
            route: [R.point(320, 1840, 96)], then: 'depart',
            weapons: { firing: false },
        },
    ],
    rebels: [
        // ── the Dimok ──
        // the corvette Falx, round the convoy, her guns on it and its escort
        dimok({
            designation: 'FALX', name: 'MOD_CORVETTE', position: R.at(1796, 723, -224), rotation: { ...facing }, autoForward: false,
            cargo: 'Dimok', throttle: 0.5, turnRate: 0.006,
            route: [R.point(1840, 1024, -48), R.point(1881, 1073, -16), R.point(1480, 1028, 16), R.point(1448, 780)], then: 'loop',
            turrets: [{ targets: RS_ASBO, heavy: true, range: 1200, interval: 4 }, { targets: 'fighters', interval: 0.8 }],
            withdraw: RS_RETREAT,
            weapons: { firing: false },
        }),
        ...flight('ADAM', 2, 'Y_WING', R.at(2170, 1440, -192), dimokYWing({ cargo: 'Dimok' })),
        ...flight('BAKER', 2, 'Y_WING', R.at(2298, 864, 200), dimokYWing({ cargo: 'Dimok' })),
        // Baker 3 runs for home at once: someone has to carry the word back
        dimok({
            designation: 'BAKER_3', name: 'Y_WING', position: R.at(2314, 880, 200), rotation: { ...facing }, autoForward: false,
            cargo: 'Dimok', throttle: 1, route: [R.point(2900, 300, 200)], then: 'depart', weapons: { firing: false },
        }),
        ...flight('CHARLIE', 2, 'Y_WING', R.at(1168, 1536, 128), dimokYWing({
            cargo: 'Dimok', arrival: { when: { destroyed: [...RS_ADAM, ...RS_BAKER], count: 2 }, toward: 'ASBO_1' },
        })),
        // the Z-95s, from the cruiser's direction, one pair after another
        ...flight('DAVIS', 2, 'Z_95', R.at(1008, -568, 272), dimok({ cargo: 'Dimok', dogfight: true, withdraw: RS_RETREAT, arrival: { when: { arrived: ['BETA_1'], delay: 30 }, toward: 'ASBO_1' } })),
        ...flight('EDWARD', 2, 'Z_95', R.at(1072, -504, 272), dimok({ cargo: 'Dimok', dogfight: true, withdraw: RS_RETREAT, arrival: { when: { arrived: ['DAVIS_1'], delay: 30 }, toward: 'ASBO_1' } })),
        ...flight('FRANK', 2, 'Z_95', R.at(1136, -440, 272), dimok({
            cargo: 'Dimok', dogfight: true, withdraw: RS_RETREAT,
            arrival: { when: { any: [{ destroyed: RS_DAVIS }, { destroyed: RS_EDWARD }], delay: 30 }, toward: 'ASBO_1' },
        })),
        // the cargo ferries come for the convoy's goods, and away again
        dimok({
            designation: 'MANGONEL', name: 'CARGO_FERRY', position: R.at(2068, 963, 240), rotation: { ...facing }, autoForward: false,
            cargo: 'Dimok', turnRate: 0.006, throttle: 0.6,
            arrival: { when: { at: 25 }, toward: R.point(1740, 1064, 64) },
            route: [R.point(1740, 1064, 64), R.point(1816, 1116, 32), R.point(1672, 1084, 32), R.point(1624, 892, 48), R.point(2400, 500, 100)],
            then: 'depart', withdraw: RS_RETREAT, weapons: { firing: false },
        }),
        dimok({
            designation: 'DELPHINE', name: 'CARGO_FERRY', position: R.at(1008, 752, -336), rotation: { ...facing }, autoForward: false,
            cargo: 'Dimok', turnRate: 0.006, throttle: 0.6,
            arrival: { when: { any: [{ destroyed: ['FALX'] }, { destroyed: ['MANGONEL'] }], delay: 15 }, toward: R.point(1456, 896, -80) },
            route: [R.point(1456, 896, -80), R.point(1216, 600, -64)], then: 'depart', weapons: { firing: false },
        }),
        // the light cruiser Falaricae, once Baker 3 has got away: she holds,
        // and goes once her side has given up
        dimok({
            designation: 'FALARICAE', name: 'LIGHT_CRUISER', position: R.at(1008, -556, 272), rotation: { ...facing }, autoForward: false,
            cargo: 'Dimok', throttle: 0.2, turnRate: 0.002,
            arrival: { when: { destroyed: ['BAKER_3'], delay: 85 }, toward: 'ASBO_1' },
            route: [R.point(1008, -476, 112)], then: 'hold',
            turrets: [{ targets: 'fighters', interval: 0.6 }],
            withdraw: { any: [RS_RETREAT, { objectivesMet: true }] },
            weapons: { firing: false },
        }),
        // ── the Ripoblus ──
        // the convoy: three modular conveyors, Asbo 1 carrying the Imperial
        // arms, edging along their route and holding
        ...flight('ASBO', 3, 'MODULAR_CONVEYOR', R.at(2288, 1280), ripoblus({
            cargo: 'Munitions', throttle: 0.15, turnRate: 0.003,
            route: [R.point(2176, 1208), R.point(2000, 1168, 16), R.point(1848, 1166, 32)], then: 'hold',
        }), 70).map(ship => (ship.designation === 'ASBO_1' ? { ...ship, cargo: 'Imp. Arms' } : ship)),
        ripoblusShuttle('BEZIL', 2192, 1344),
        ripoblusShuttle('GAMU_1', 2304, 1152),
        ripoblusShuttle('GAMU_2', 2330, 1182),
        ripoblusShuttle('BREDIS', 2160, 1200),
        // the escort shuttles: Ayalam for Epsilon once Asbo is disabled, Noerbo
        // and Yawnor for us once it is taken
        escortShuttle('AYALAM', { disabled: ['ASBO_1'], delay: 30 }, ['EPSILON_1', 'EPSILON_2']),
        escortShuttle('NOERBO', { captured: ['ASBO_1'] }, ['ALPHA_2', 'ALPHA_1', 'ALPHA_3']),
        escortShuttle('YAWNOR', { destroyed: ['AYALAM'] }, ['ALPHA_2', 'ALPHA_1', 'ALPHA_3']),
    ],
};

// ── Mission 2: Intercept Attack (B2M2BW) ──────────────────────────────────
// A Ripoblus reprisal raid, two modified corvettes and assault transports,
// on the Dimok science station Youst. The Empire drives it off; the station
// turns out to be a weapons lab, and Epsilon's troops take it and its lab
// modules. The Dimok escort shuttles then turn on Epsilon.
const I = placer(2300, 1100);
const IA_BETA = I.at(3000, 1040, -16);
const IA_PROTECTOR = I.at(3200, 1020);
const IA_YOUST = I.at(2100, 1100, 16);
const IA_LABS = names('LAB', 4);
const IA_ATRS = ['PIKE', 'MUSKET', 'SABRE', 'SWORD', 'HALBERD', 'PILUM'];
// the Ripoblus raid: driven off once it has lost enough (the primary goal:
// all but one of it destroyed or fled)
const IA_RIPOBLUS = ['SELANDER', 'GALLIOT', ...IA_ATRS];
const IA_RETREAT = { destroyed: IA_RIPOBLUS, count: 4 };
const IA_DIMOK_ESCORTS = ['MALAT', 'RETEC_1', 'RETEC_2'];
const IA_EPSILON = ['EPSILON_1', 'EPSILON_2'];

// a Ripoblus assault transport: torpedo runs on the station, guns for
// fighters ("well armed and dangerous from almost any angle of approach")
const assaultTransport = (designation, x, y, z, extra = {}) => ripoblus({
    designation, name: 'ASSAULT_TRANSPORT', position: I.at(x, y, z), rotation: { ...facing }, autoForward: false,
    cargo: 'Ripoblus', attackTarget: ['YOUST'], warhead: 'TORPEDO', launchers: { launchers: 1, perLauncher: 2 },
    turrets: { targets: 'fighters', interval: 0.9 }, withdraw: IA_RETREAT,
    weapons: { firing: false },
    ...extra,
});
const dimokEscort = (designation, x, y, extra) => dimok({
    designation, name: 'ESCORT_SHUTTLE', position: I.at(x, y), rotation: { ...facing }, autoForward: false,
    cargo: 'Dimok', dogfight: true, weapons: { firing: false }, ...extra,
});

const missionInterceptAttack = {
    backdrop: SEPAN,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE } },
    type: 'CAMPAIGN',
    menuName: 'Intercept Attack',
    title: 'Intercept Attack',
    tagline: 'Drive a Ripoblus raid off the Dimok science station Youst, and find out what it researches.',
    prelude: 'The Ripoblus are angered by the Dimoks\' raid on their supply convoy, and seek revenge by attacking a Dimok space installation. The Empire\'s goal is to stop this conflict spilling into neighbouring systems: neither side may gain the advantage.',
    aftermath: 'By intercepting the Ripoblus attack on the Dimoks we demonstrated that the Empire favours neither side in this conflict. Soon they will all learn to obey Imperial rule.',
    // the Dimok are not at war with us, until their escort shuttles turn on
    // TRN Epsilon (the original's IFF 2, not hostile here)
    truces: [{ sides: ['IMPERIAL', 'DIMOK'], until: { arrived: ['MALAT'] }, say: 'WARNING: DIMOK CRAFT ARE NOW HOSTILE' }],
    briefing: {
        officer: HARKOV('"Make an example of one corvette. The Ripoblus must be taught that aggression will be punished."'),
        agent: secretOrder('"We are concerned to know what kind of research. Be prepared to receive new orders."'),
        sector: SECTOR,
        goalsIntro: '<p>The Dimoks claim this is a scientific research station. Naturally, we are concerned to know what kind of research. As opportunity allows, inspect the platform and the nearby cargo containers. Anything out of the ordinary may require further actions: be prepared to receive new orders.</p>',
        mapWaypoints: [
            { id: 'start',     ...I.map(3000, 1040), label: 'BETA (YOU)',        type: 'player' },
            { id: 'protector', ...I.map(3200, 1020), label: 'VSD PROTECTOR',     type: 'friendly' },
            { id: 'youst',     ...I.map(2100, 1100), label: 'STATION YOUST',     type: 'neutral', primary: true },
            { id: 'selander',  ...I.map(1184, 1824), label: 'M/CRV SELANDER',    type: 'enemy' },
            { id: 'galliot',   ...I.map(1408, 544),  label: 'M/CRV GALLIOT',     type: 'target' },
            { id: 'atrs',      ...I.map(1500, 1500), label: 'RIPOBLUS ATRS',     type: 'enemy' },
            { id: 'meet',      ...I.map(2500, 1100), label: '',                  type: 'player', hidden: true },
            { id: 'dromon',    ...I.map(3229, 931),  label: '',                  type: 'enemy', hidden: true },
        ],
        flightPath: ['start', 'meet', 'galliot'],
        enemyFlightPath: ['atrs', 'youst'],
        timeline: [
            { label: 'T/B BETA', craft: 'TIE_BOMBER', side: 'player', path: ['start', 'meet', 'galliot'], start: 0, duration: 5 },
            { label: 'RIPOBLUS ATRS', craft: 'ASSAULT_TRANSPORT', side: 'enemy', path: ['atrs', 'youst'], start: 0, duration: 4, until: 9 },
            { label: 'M/CRV SELANDER', craft: 'MOD_CORVETTE', side: 'enemy', path: ['selander', 'youst'], start: 1, duration: 6 },
            { label: 'M/FRG DROMON', craft: 'FRIGATE', side: 'enemy', path: ['dromon', 'protector'], start: 8, duration: 3, possible: true },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>We are going to intercept a <span class="highlight">RIPOBLUS</span> reprisal raid on a <span class="highlight">DIMOK</span> deep space research facility, the station <span class="highlight">YOUST</span>. The raiders are a pair of Modified Corellian Corvettes and several Assault Transports.</p>
                <p><span class="highlight">T/B BETA</span> will deploy to destroy one of the corvettes as an example to the rest. The loss should convince the Ripoblus to break off their attack; if not, continue your assault. We are not seeking their complete destruction, merely a withdrawal.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                <div class="objective-item"><span class="obj-marker">►</span><span>Drive off the <span class="highlight">RIPOBLUS</span> raid: all but one destroyed or fled</span></div>
                <div class="objective-item"><span class="obj-marker">►</span><span>The station <span class="highlight">YOUST</span> and the <span class="highlight">VSD PROTECTOR</span> must survive</span></div>
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Stay with your flight leader: enemy gunners are more likely to become confused when facing several threats. Stay outside cannon range as much as you can. A Combat Utility Vehicle can reload your torpedoes when they are spent.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: <span class="highlight">TIE BOMBER</span></p>
                <p>DESIGNATION: <span class="highlight">BETA TWO</span> · FLIGHT LEADER <span class="highlight">BETA ONE</span></p>
                <p style="margin-top:8px;">LOADOUT:</p>
                <div class="objective-item"><span class="obj-marker">·</span><span>LASER CANNONS</span></div>
                <div class="objective-item"><span class="obj-marker">·</span><span>8 PROTON TORPEDOES</span></div>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>Two <span class="highlight">MODIFIED CORVETTES</span> and four <span class="highlight">ASSAULT TRANSPORTS</span> are attacking the station; the transports are within torpedo range. The Ripoblus have a <span class="highlight">MODIFIED FRIGATE</span> and more transports in reserve.</p>
                <p style="margin-top:8px;">The Dimok station is itself well armed, and defended by a handful of <span class="highlight">Z-95 HEADHUNTERS</span> and a pair of <span class="highlight">ESCORT SHUTTLES</span>.</p>
            `,
            },
        },
    },
    player: {
        designation: 'BETA_2',
        playerName: 'PLAYER1',
        name: 'TIE_BOMBER',
        position: IA_BETA,
        rotation: { ...facing },
        heading: headingTo(IA_BETA, IA_YOUST),
        autoForward: false,
        faction: 'IMPERIAL',
    },
    objectives: {
        destroyDesignations: IA_RIPOBLUS,
        destroyAllBut: 1,
        protectDesignations: ['PROTECTOR', 'YOUST'],
        dockDesignation: 'PROTECTOR',
        dockName: 'VSD PROTECTOR',
        dockReach: 50,
        secondary: [
            { text: 'Inspect the station <span class="highlight">YOUST</span> and its four <span class="highlight">LAB MODULES</span>', inspect: ['YOUST', ...IA_LABS] },
        ],
        bonus: [
            { text: 'See the weapons lab <span class="highlight">LAB 1</span> captured', captured: ['LAB_1'] },
            { text: 'Destroy the frigate <span class="highlight">DROMON</span>', destroy: ['DROMON'] },
            { text: 'Inspect the shuttle <span class="highlight">TOTEN</span>', inspect: ['TOTEN'] },
        ],
    },
    messages: [
        { text: 'This is Science Station Youst requesting assistance!', when: { at: 1 } },
        { text: 'Attention Imperials, we are under attack, can you help us?', when: { at: 1 } },
        { text: 'Attention Ripoblus forces, cease your attack at once!', when: { at: 1 } },
        { text: 'Imperials, this is no science station, it is a weapons lab!', when: { at: 1 } },
        { text: 'T/B Beta, M/FRG Dromon is attacking the Protector!', when: { arrived: ['DROMON'] } },
        { text: 'The Ripoblus should begin to feel the pressure now!', when: { destroyed: IA_RIPOBLUS, count: 2 } },
        { text: 'Beta 2 has discovered a weapons lab on the station!', when: { inspected: ['LAB_1'] } },
        { text: 'TRN Epsilon has been dispatched to deliver a boarding party', when: { inspected: ['LAB_1'], delay: 4 } },
        { text: 'Dimok Station Youst, prepare to receive Imperial inspectors!', when: { inspected: ['LAB_1'], delay: 8 } },
        { text: 'Beta 2, assist TRN Epsilon. They are taking fire!', when: { any: [{ attacked: ['EPSILON_1'] }, { attacked: ['EPSILON_2'] }] } },
        { text: 'PLT Youst is now under Imperial control!', when: { captured: ['YOUST'] } },
        { text: 'The weapons lab has been seized!', when: { captured: ['LAB_1'] } },
        { text: 'You may reload torpedoes by holding still alongside the tug CUV/L 11f5', when: { arrived: ['CUV_11F5'] } },
        { text: "Beta 1's been hit! Beta 2, take over as flight leader", when: { destroyed: ['BETA_1'] } },
        { text: 'The Ripoblus are breaking off their attack', when: IA_RETREAT },
        { text: 'Keep up the good work, Beta 2! You may return to the hangar', when: { objectivesMet: true } },
    ],
    weapons: LASERS,
    imperials: [
        {
            designation: 'BETA_2',
            playerName: 'PLAYER1',
            name: 'TIE_BOMBER',
            position: IA_BETA,
            rotation: { ...facing },
            heading: headingTo(IA_BETA, IA_YOUST),
            autoForward: false,
            faction: 'IMPERIAL',
            // "the standard load of 8 proton torpedoes"
            warhead: 'TORPEDO',
            launchers: { launchers: 2, perLauncher: 5 },
            weapons: { firing: false },
        },
        // Beta 1 and 3: the corvette Galliot, "as an example to the rest"
        ...['BETA_1', 'BETA_3'].map((designation, i) => imperial({
            designation, name: 'TIE_BOMBER', attackTarget: ['GALLIOT', 'SELANDER', ...IA_ATRS], warhead: 'TORPEDO', present: true,
            position: { x: IA_BETA.x + (i ? 26 : 40), y: IA_BETA.y, z: IA_BETA.z + (i ? 26 : -20) },
            rotation: { ...facing }, heading: headingTo(IA_BETA, IA_YOUST), autoForward: false,
            weapons: { firing: false },
        })),
        protector(IA_PROTECTOR, headingTo(IA_PROTECTOR, IA_YOUST)),
        // Alpha's TIEs patrol between the Protector and the station; a second
        // flight once they are lost
        ...waves('ALPHA', 3, 2, 'TIE_FIGHTER', I.at(2900, 870, 64), imperialTie({ when: { at: 0 }, toward: 'YOUST' })),
        ...waves('DELTA', 3, 2, 'TIE_FIGHTER', I.at(2950, 870, -64), imperialTie({ when: { arrived: ['EPSILON_2'], delay: 10 }, toward: 'YOUST' })),
        ...flight('GAMMA', 3, 'TIE_INTERCEPTOR', I.at(2544, 912), imperialTie({ arrival: { when: { any: [{ attacked: ['BETA_2'] }, { arrived: ['EPSILON_1'] }], delay: 10 }, toward: 'YOUST' } })),
        ...flight('ZETA', 3, 'TIE_INTERCEPTOR', I.at(2608, 944), imperialTie({
            hunt: IA_DIMOK_ESCORTS, arrival: { when: { any: [{ destroyed: names('GAMMA', 3) }, { arrived: ['RETEC_1'] }], delay: 10 }, toward: 'YOUST' },
        })),
        // Theta's bombers, once the weapons lab is found, for the raiders' ships
        ...flight('THETA', 3, 'TIE_BOMBER', I.at(3184, 1248, -16), imperial({
            attackTarget: ['SELANDER', 'GALLIOT', 'DROMON', ...IA_ATRS], warhead: 'TORPEDO',
            arrival: { when: { inspected: ['LAB_1'], delay: 15 }, toward: 'YOUST' },
        })),
        // Epsilon's boarding parties, once the weapons lab is found: Epsilon 1
        // for the station, Epsilon 2 for the lab, each disabled first
        {
            designation: 'EPSILON_1', name: 'TRANSPORT', position: I.at(3304, 1280, 96), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', scale: 0.4, cargo: 'Stormtrps', turnRate: 0.015,
            arrival: { when: { inspected: ['LAB_1'], delay: 5 }, toward: 'YOUST' },
            board: { target: 'YOUST', standoff: 150 },
            turrets: [{ targets: ['YOUST'], ion: true, interval: 0.3 }, { targets: 'fighters', interval: 0.9 }],
            route: [I.point(3304, 1280, 96)], then: 'hold',
            weapons: { firing: false },
        },
        {
            designation: 'EPSILON_2', name: 'TRANSPORT', position: I.at(3304, 1392, 96), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', scale: 0.4, cargo: 'Stormtrps', turnRate: 0.015,
            arrival: { when: { inspected: ['LAB_1'], delay: 10 }, toward: 'LAB_1' },
            board: { target: 'LAB_1', standoff: 90 },
            turrets: [{ targets: ['LAB_1'], ion: true, interval: 0.4 }, { targets: 'fighters', interval: 0.9 }],
            route: [I.point(3304, 1392, 96)], then: 'hold',
            weapons: { firing: false },
        },
        // the tug with torpedo reloads, once Beta 2 has spent its last
        {
            designation: 'CUV_11F5', name: 'TUG', position: I.at(2672, 1008), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', cargo: 'Warheads', turnRate: 0.02,
            arrival: { when: { outOfWarheads: ['BETA_2'], delay: 10 }, toward: 'BETA_2', throttle: 0.6, near: { target: 'BETA_2', distance: 400 } },
            rearm: { target: 'BETA_2', seconds: 10 },
            route: [I.point(2900, 1000)], then: 'hold',
            weapons: { firing: false },
        },
        // the Protector's first officer, once station and lab are taken
        {
            designation: 'TOTEN', name: 'SHUTTLE', position: I.at(2736, 1072), rotation: { ...facing }, autoForward: false,
            faction: 'IMPERIAL', cargo: '1st Officr', throttle: 0.6, turnRate: 0.015,
            arrival: { when: { captured: ['YOUST', 'LAB_1'], delay: 10 }, toward: 'YOUST' },
            route: [I.point(2250, 1100, 40)], then: 'hold',
            weapons: { firing: false },
        },
    ],
    rebels: [
        // ── the Ripoblus raid ──
        ripoblus({
            designation: 'SELANDER', name: 'MOD_CORVETTE', position: I.at(1184, 1824, 192), rotation: { ...facing }, autoForward: false,
            cargo: 'Ripoblus', throttle: 0.5, turnRate: 0.006,
            route: [I.point(2160, 1312), I.point(2352, 1088), I.point(2064, 864)], then: 'loop',
            turrets: [{ targets: ['YOUST'], heavy: true, range: 1200, interval: 4 }, { targets: 'fighters', interval: 0.7 }],
            withdraw: IA_RETREAT, weapons: { firing: false },
        }),
        ripoblus({
            designation: 'GALLIOT', name: 'MOD_CORVETTE', position: I.at(1408, 544, -144), rotation: { ...facing }, autoForward: false,
            cargo: 'Ripoblus', throttle: 0.5, turnRate: 0.006,
            route: [I.point(1872, 1168), I.point(2080, 1248), I.point(2272, 1184)], then: 'loop',
            turrets: [{ targets: ['YOUST'], heavy: true, range: 1200, interval: 4 }, { targets: 'fighters', interval: 0.7 }],
            withdraw: IA_RETREAT, weapons: { firing: false },
        }),
        // the frigate in reserve: in by the Protector once a corvette is lost
        // or the raid drags on, her guns on the Protector
        ripoblus({
            designation: 'DROMON', name: 'FRIGATE', position: I.at(3480, 700, 48), rotation: { ...facing }, autoForward: false,
            cargo: 'Ripoblus', throttle: 0.3, turnRate: 0.003,
            arrival: { when: { any: [{ destroyed: ['GALLIOT', 'SELANDER'], count: 1 }, { at: 300 }], delay: 15 }, toward: 'PROTECTOR' },
            route: [I.point(3300, 850, 64)], then: 'hold',
            turrets: [{ targets: ['PROTECTOR'], heavy: true, range: 1400, interval: 3 }, { targets: 'fighters', interval: 0.6 }],
            withdraw: IA_RETREAT, weapons: { firing: false },
        }),
        assaultTransport('PIKE', 1536, 2128, -192),
        assaultTransport('MUSKET', 1984, 512, 80),
        assaultTransport('SABRE', 2688, 1056, 0, { arrival: { when: { at: 10 }, toward: 'YOUST' } }),
        // Sword keeps clear of the fight: it flies its route and back
        ripoblus({
            designation: 'SWORD', name: 'ASSAULT_TRANSPORT', position: I.at(2241, 1684), rotation: { ...facing }, autoForward: false,
            cargo: 'Ripoblus', throttle: 0.5, turnRate: 0.008,
            route: [I.point(2112, 1264), I.point(2576, 1274), I.point(2241, 1684)], then: 'loop',
            turrets: { targets: 'fighters', interval: 0.9 }, withdraw: IA_RETREAT, weapons: { firing: false },
        }),
        assaultTransport('HALBERD', 752, 912, -112),
        assaultTransport('PILUM', 816, 1600, 300),
        // ── the Dimok station and its defenders ──
        dimok({
            designation: 'YOUST', name: 'PLATFORM', position: IA_YOUST, rotation: { x: 0, y: 0, z: 0 }, autoForward: false,
            cargo: 'Science', scale: 0.15,   // (as Outpost D-34's)
            // (its turbolasers slow and short: the raid is Beta's to break)
            turrets: [{ targets: 'capital', heavy: true, range: 800, interval: 7 }, { targets: 'fighters', interval: 0.6 }],
            weapons: { firing: false },
        }),
        // the lab modules (Container C) by the station; Lab 1 is the weapons lab
        ...flight('LAB', 4, 'CONTAINER', I.at(2100, 1240, -32), dimok({ cargo: 'Physics', rotation: { x: 0, y: 0.3, z: 0 } }), 40)
            .map(lab => (lab.designation === 'LAB_1' ? { ...lab, cargo: 'Weapons' } : lab)),
        ...flight('ABLE', 3, 'Z_95', I.at(1892, 1096), dimok({ cargo: 'Dimok', dogfight: true, present: true, patrol: [I.point(1838, 1048), I.point(2190, 980), I.point(2195, 1246)] })),
        dimokEscort('ATAWAR', 2019, 1182, { present: true, patrol: [I.point(1960, 1176), I.point(1998, 916), I.point(2291, 1123)] }),
        dimokEscort('NIPASA', 2116, 1116, { present: true, patrol: [I.point(2164, 1164), I.point(2050, 1000)] }),
        // then, once Epsilon comes for the station, the escort shuttles turn on it
        dimokEscort('MALAT', 2180, 1180, { hunt: IA_EPSILON, arrival: { when: { arrived: ['EPSILON_1'], delay: 15 }, toward: 'EPSILON_1', near: { target: 'YOUST', distance: 300 } } }),
        ...['RETEC_1', 'RETEC_2'].map((designation, i) => dimokEscort(designation, 2244 + i * 30, 1244, {
            hunt: IA_EPSILON, arrival: { when: { any: [{ disabled: ['YOUST'] }, { destroyed: ['MALAT'] }] }, toward: 'EPSILON_1', near: { target: 'YOUST', distance: 320 } },
        })),
    ],
};

export default { missionRespondSOS, missionInterceptAttack };
