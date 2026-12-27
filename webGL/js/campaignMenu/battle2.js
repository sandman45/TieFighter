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

// a flight group of n craft: designations NAME_1..n, side by side. Each flies
// its own lane of a route they share, as far from the others as it started,
// so they don't run together at its points or its end
function flight(prefix, count, name, origin, extra = {}, spacing = 24) {
    return Array.from({ length: count }, (_, i) => ({
        designation: `${prefix}_${i + 1}`,
        name,
        position: { x: origin.x + (i - (count - 1) / 2) * spacing, y: origin.y + (i % 2) * 8, z: origin.z + i * 10 },
        rotation: { ...facing },
        autoForward: false,
        weapons: { firing: false },
        ...extra,
        ...(extra.route ? { route: extra.route.map(([x, y, z]) => [x + (i - (count - 1) / 2) * spacing, y + (i % 2) * 8, z + i * 10]) } : {}),
    }));
}

// a place beside another, for a craft on the same heading: right, up and back
// (all in our units) of it
const beside = (from, heading, right, up = 0, back = 0) => ({
    x: Math.round(from.x + Math.cos(heading) * right + Math.sin(heading) * back),
    y: from.y + up,
    z: Math.round(from.z - Math.sin(heading) * right + Math.cos(heading) * back),
});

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
        }), 95).map(ship => (ship.designation === 'ASBO_1' ? { ...ship, cargo: 'Imp. Arms' } : ship)),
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
        dimokEscort('NIPASA', 2164, 1164, { present: true, patrol: [I.point(2050, 1000), I.point(2164, 1164)] }),
        // then, once Epsilon comes for the station, the escort shuttles turn on it
        dimokEscort('MALAT', 2180, 1180, { hunt: IA_EPSILON, arrival: { when: { arrived: ['EPSILON_1'], delay: 15 }, toward: 'EPSILON_1', near: { target: 'YOUST', distance: 300 } } }),
        ...['RETEC_1', 'RETEC_2'].map((designation, i) => dimokEscort(designation, 2244 + i * 30, 1244, {
            hunt: IA_EPSILON, arrival: { when: { any: [{ disabled: ['YOUST'] }, { destroyed: ['MALAT'] }] }, toward: 'EPSILON_1', near: { target: 'YOUST', distance: 320 } },
        })),
    ],
};

// ── Missions 3 to 5: shared ───────────────────────────────────────────────
// A flight about the player: the leader (1) to the right and a little ahead,
// the rest to the left and further right, each its own place
const FORMATION = { 1: [38, 8, -16], 3: [-38, 4, 14], 4: [76, 12, 14] };
const wingmates = (prefix, numbers, name, origin, heading, extra) => numbers.map(number => {
    const [right, up, back] = FORMATION[number];
    return {
        designation: `${prefix}_${number}`, name,
        position: beside(origin, heading, right, up, back), rotation: { ...facing }, heading,
        autoForward: false, present: true, weapons: { firing: false }, ...extra,
    };
});
// a craft in the battle from the start, already headed for `toward`
const ready = (ships, toward) => ships.map(ship => ({ ...ship, heading: headingTo(ship.position, toward), present: true }));
const objective = (text, marker = '►') => `<div class="objective-item"><span class="obj-marker">${marker}</span><span>${text}</span></div>`;
const hl = text => `<span class="highlight">${text}</span>`;
const fromHyperspace = (config, extra) => ({ rotation: { ...facing }, autoForward: false, weapons: { firing: false }, ...config, ...extra });

// ── Mission 3: Rescue War Refugees (B2M3IW) ───────────────────────────────
// Ripoblus scientists have stolen the System Patrol Craft Glas and ask for
// asylum. She has no hyperdrive: she has to reach the Protector and hand her
// people over, with Y-wings out to disable her and shuttles to board her,
// first the Ripoblus's, then the Dimok's. Her two shuttles, Nazaar, go into
// the hangar. The Glas is then abandoned, a decoy for the escort shuttles.
const F = placer(-1200, 200);
const WR_PROTECTOR = F.at(-512, 0);
const WR_RENDEZVOUS = F.point(-800, 0);   // (the original's is at -960, among its own buoys)
const WR_GLAS = F.at(-2432, -32, 368);
const WR_COURSE = headingTo(WR_GLAS, WR_PROTECTOR);
const WR_PROTECTOR_COURSE = headingTo(WR_PROTECTOR, WR_GLAS);
// the player's flight is just out of the hangar: ahead of the Protector's
// bow and below her, as she comes on
const WR_GAMMA = beside(WR_PROTECTOR, WR_PROTECTOR_COURSE, 0, -70, -190);
const WR_LAMBDA = names('LAMBDA', 5), WR_ABLE = names('ABLE', 4), WR_TYPHON = names('TYPHON', 4), WR_NAZAAR = names('NAZAAR', 2);
const WR_SIGMA = names('SIGMA', 3), WR_BAKER = names('BAKER', 4);
const WR_SHUTTLES = [...WR_LAMBDA, ...WR_SIGMA], WR_YWINGS = [...WR_ABLE, ...WR_BAKER];
// the Ripoblus's first wave (the Dimok come once three quarters of it is gone)
const WR_FIRST_WAVE = [...WR_LAMBDA.slice(0, 4), ...WR_ABLE];
const WR_DIMOK_COME = { destroyed: WR_FIRST_WAVE, count: 6, delay: 20 };
// the Glas has handed her people over, or been stopped
const WR_GLAS_DOCKED = { boarded: ['GLAS'] };

// Y-wings: ion cannons on the Glas until she is dead in space, then the TIEs
// (no warheads, as the original's)
const wrYWing = { cargo: 'Ripoblus', disableTarget: 'GLAS', dogfight: true, warhead: 'NONE' };
// shuttles: alongside the Glas once she is disabled, and aboard
const wrBoarder = { turnRate: 0.015, board: { target: 'GLAS', standoff: 100, seconds: 40, oneAtATime: true }, then: 'depart' };

const missionRescueRefugees = {
    backdrop: SEPAN,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE, z: 6000 } },
    type: 'CAMPAIGN',
    menuName: 'Rescue War Refugees',
    title: 'Rescue War Refugees',
    tagline: 'Keep the patrol craft Glas out of both sides\' hands until her refugees are aboard the Protector.',
    prelude: 'Some Ripoblus refugees, principally scientists weary of the way their knowledge has been put to use, have stolen the System Patrol Craft Glas and a couple of Lambda-class shuttles. They are fleeing the Sepan Civil War, and ask the Empire for asylum. Their own government is trying to stop them.',
    aftermath: 'We brought a peaceful end to this war for at least some of the people. These refugees we\'ve rescued will be forever grateful to the Empire and the Imperial Navy!',
    // the refugees are under our protection
    truces: [{ sides: ['IMPERIAL', 'REFUGEES'] }],
    briefing: {
        officer: HARKOV('"Provide safe asylum to these refugees, pilot. Their knowledge will be put to better use here."'),
        sector: SECTOR,
        mapWaypoints: [
            { id: 'start',     ...F.map(-700, -110),     label: 'GAMMA (YOU)',      type: 'player' },
            { id: 'protector', ...F.map(-512, 0),     label: 'VSD PROTECTOR',    type: 'friendly' },
            { id: 'glas',      ...F.map(-2432, -32),  label: 'SPC GLAS',         type: 'neutral', primary: true },
            { id: 'lambda',    ...F.map(-1500, 560),  label: 'RIPOBLUS SHUTTLES', type: 'enemy' },
            { id: 'able',      ...F.map(-1152, 320),  label: 'RIPOBLUS Y-WINGS', type: 'enemy' },
            { id: 'dimok',     ...F.map(-1328, -416), label: '',                 type: 'enemy', hidden: true },
            { id: 'meet',      ...F.map(-900, -10),   label: '',                 type: 'neutral', hidden: true },
            { id: 'half',      ...F.map(-1600, 0),    label: '',                 type: 'neutral', hidden: true },
        ],
        flightPath: ['start', 'half'],
        enemyFlightPath: ['able', 'half'],
        timeline: [
            { label: 'SPC GLAS', craft: 'PATROL_CRAFT', side: 'neutral', path: ['glas', 'half', 'meet'], start: 0, duration: 11 },
            { label: 'T/I GAMMA', craft: 'TIE_INTERCEPTOR', side: 'player', path: ['start', 'half'], start: 0, duration: 4 },
            { label: 'RIPOBLUS Y-WINGS', craft: 'Y_WING', side: 'enemy', path: ['able', 'half'], start: 0, duration: 4, until: 9 },
            { label: 'RIPOBLUS SHUTTLES', craft: 'SHUTTLE', side: 'enemy', path: ['lambda', 'half'], start: 1, duration: 5, until: 9 },
            { label: 'T/F ALPHA', craft: 'TIE_FIGHTER', side: 'friendly', path: ['protector', 'lambda'], start: 2, duration: 5 },
            { label: 'DIMOK RAIDERS', craft: 'Y_WING', side: 'enemy', path: ['dimok', 'meet'], start: 8, duration: 4, possible: true },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>Refugees of the civil war have hijacked the System Patrol Craft ${hl('GLAS')} and are seeking asylum, with a pair of ${hl('LAMBDA')}-class shuttles, ${hl('NAZAAR')}, for escort. The SPC isn't hyperdrive capable, so it will have to dock with the ${hl('PROTECTOR')} to transfer the refugees. The shuttles can be accommodated in our hangar.</p>
                <p>Their own government is trying to stop them: a team of ${hl('Y-WINGS')} and ${hl('SHUTTLES')} has just arrived. ${hl('T/I GAMMA')} will intercept the Y-wings while ${hl('T/F ALPHA')} attacks the shuttles. Once everyone is aboard, the Glas will be fitted with decoys and abandoned.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                ${objective(`${hl('SPC GLAS')} must dock with the Protector and transfer the refugees`)}
                ${objective(`The ${hl('VSD PROTECTOR')} must survive`)}
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Break up the Y-wings' attack runs: pick one and fire at it until it starts evading, then fire at the next. If the Glas is disabled, keep the shuttles off her until our repair crew has her under way again.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: ${hl('TIE INTERCEPTOR')}</p>
                <p>DESIGNATION: ${hl('GAMMA TWO')} · FLIGHT LEADER ${hl('GAMMA ONE')}</p>
                <p style="margin-top:8px;">Your flight group consists of three craft. T/F Alpha will join you. T/B Beta will be in reserve.</p>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>The ${hl('RIPOBLUS')} government forces consist of four ${hl('Y-WINGS')} and four ${hl('LAMBDA-CLASS SHUTTLES')}. We expect that the Y-wings will attempt to disable the SPC, and one of the shuttles will then try to board and capture it.</p>
                <p style="margin-top:8px;">The ${hl('DIMOKS')} will probably try something as well, so stay alert.</p>
            `,
            },
        },
    },
    player: {
        designation: 'GAMMA_2', playerName: 'PLAYER1', name: 'TIE_INTERCEPTOR',
        position: WR_GAMMA, rotation: { ...facing }, heading: headingTo(WR_GAMMA, WR_GLAS), autoForward: false, faction: 'IMPERIAL',
    },
    objectives: {
        boarding: [{ by: 'GLAS', target: 'PROTECTOR' }],
        protectDesignations: ['PROTECTOR'],
        dockDesignation: 'PROTECTOR',
        dockName: 'VSD PROTECTOR',
        dockReach: 50,
        bonus: [
            { text: `Destroy the four Ripoblus escort shuttles, ${hl('TYPHON')}`, destroy: WR_TYPHON },
            { text: `Both of the refugees' shuttles, ${hl('NAZAAR')}, reach the Protector's hangar`, aboard: WR_NAZAAR },
        ],
    },
    messages: [
        { text: 'SPC Glas hailing VSD Protector, we formally request asylum', when: { at: 1 } },
        { text: 'Protector to Glas: Asylum granted, T/I Gamma will rendezvous', when: { at: 1 } },
        { text: 'Attention inbound craft, this is VSD Protector', when: { at: 1 } },
        { text: 'Glas and its escort are under our protection, do not attack!', when: { at: 1 } },
        { text: 'Unable to comply, our orders are to stop these ships!', when: { at: 1 } },
        { text: 'Final warning! Turn back or be destroyed!', when: { at: 1 } },
        { text: 'T/I Gamma, engage the Y-Ws and protect the shuttles', when: { at: 1 } },
        { text: 'SPC Glas has been disabled! Keep the shuttles away from her', when: { disabled: ['GLAS'] } },   // ours
        { text: 'TRN Epsilon 1 enroute to repair SPC Glas', when: { arrived: ['EPSILON_1'] } },
        { text: 'T/I Gamma, another raiding party has arrived!', when: { arrived: ['BAKER_1'] } },
        { text: 'The refugees are safely aboard the Protector', when: WR_GLAS_DOCKED },
        { text: 'SPC Glas has been set on autopilot and abandoned', when: WR_GLAS_DOCKED },
        { text: 'Warning! Four escort shuttles just came out of hyperspace!', when: { arrived: ['TYPHON_1'] } },
        { text: 'Good work, Gamma 2, the refugees are very grateful!', when: { objectivesMet: true, delay: 6 } },
        { text: 'Prepare to return to the hangar', when: { objectivesMet: true, delay: 6 } },
    ],
    weapons: LASERS,
    imperials: [
        {
            designation: 'GAMMA_2', playerName: 'PLAYER1', name: 'TIE_INTERCEPTOR',
            position: WR_GAMMA, rotation: { ...facing }, heading: headingTo(WR_GAMMA, WR_GLAS), autoForward: false, faction: 'IMPERIAL',
            weapons: { firing: false },
        },
        ...wingmates('GAMMA', [1, 3], 'TIE_INTERCEPTOR', WR_GAMMA, headingTo(WR_GAMMA, WR_GLAS), imperialTie({ hunt: WR_YWINGS })),
        // the Protector comes on to meet the Glas, and holds
        { ...protector(WR_PROTECTOR, WR_PROTECTOR_COURSE), route: [WR_RENDEZVOUS], then: 'hold', turnRate: 0.002 },
        // Alpha for the shuttles, at +15 s; Delta once half of Alpha is lost
        ...waves('ALPHA', 3, 2, 'TIE_FIGHTER', F.at(-259, -119), imperialTie({ hunt: WR_SHUTTLES, when: { at: 15 }, toward: 'GLAS' })),
        ...waves('DELTA', 3, 2, 'TIE_FIGHTER', F.at(-259, 60), imperialTie({
            hunt: [...WR_YWINGS, ...WR_TYPHON], when: { destroyed: names('ALPHA', 6), count: 3, delay: 10 }, toward: 'GLAS',
        })),
        // Beta's bombers, with missiles, for the escort shuttles; the rest of the
        // squadron one at a time as they are lost
        ...flight('BETA', 3, 'TIE_BOMBER', F.at(-195, 9), imperialTie({
            hunt: WR_TYPHON, warhead: 'MISSILE', arrival: { when: { arrived: ['TYPHON_1'], delay: 5 }, toward: 'GLAS' },
        })),
        ...[4, 5, 6].map((number, i) => fromHyperspace(imperialTie({
            designation: `BETA_${number}`, name: 'TIE_BOMBER', position: F.at(-3 + i * 64, 9 + i * 64),
            hunt: [...WR_SHUTTLES, ...WR_TYPHON], warhead: 'MISSILE',
            arrival: { when: { destroyed: names('BETA', 3), count: i + 1, delay: 10 }, toward: 'GLAS' },
        }))),
        ...flight('THETA', 3, 'TIE_INTERCEPTOR', F.at(-528, 32), imperialTie({
            hunt: [...WR_YWINGS, ...WR_TYPHON], arrival: { when: { destroyed: ['GAMMA_1', 'GAMMA_3'], delay: 10 }, toward: 'GLAS' },
        })),
        // the repair crew. (In the original they come for the player's own craft,
        // disabled; here no guns disable the player, and they see to the Glas)
        fromHyperspace(imperial({
            designation: 'EPSILON_1', name: 'TRANSPORT', position: F.at(-448, 64), scale: 0.4, cargo: 'Repair Crew', turnRate: 0.015,
            arrival: { when: { disabled: ['GLAS'], delay: 5 }, toward: 'GLAS', from: 'PROTECTOR' },
            board: { target: 'GLAS', repair: true, standoff: 100, seconds: 12 },
            turrets: { targets: 'fighters', interval: 0.9 }, then: 'dock', dockAt: 'PROTECTOR',
        })),
        // Rho's gunboats: the original's called reinforcements, on a timer
        ...waves('RHO', 4, 3, 'GUN_BOAT', F.at(-2180, -16, 32), imperialTie({
            hunt: [...WR_SIGMA, ...WR_BAKER, ...WR_TYPHON], when: { at: 120 }, toward: 'GLAS',
        })),
        fromHyperspace(imperial({ designation: 'P_87', name: 'NAV_BUOY', position: F.at(-1010, 120, -16), rotation: { x: 0, y: 0, z: 0 } })),
    ],
    rebels: [
        // ── the refugees ──
        fromHyperspace({
            designation: 'GLAS', name: 'PATROL_CRAFT', faction: 'REFUGEES', position: WR_GLAS, heading: WR_COURSE,
            cargo: 'Refugees', throttle: 0.5, turnRate: 0.01,
            board: { target: 'PROTECTOR', transfer: true, seconds: 30, side: -1 },
            // abandoned, on autopilot: round and round ahead of the Protector
            route: [F.point(-1250, 250, 60), F.point(-1500, 60, 60), F.point(-1300, 420, 60)], then: 'loop',
            warhead: 'MISSILE', launchers: { launchers: 1, perLauncher: 8 },
            turrets: { targets: 'fighters', interval: 0.8 },
        }),
        ...WR_NAZAAR.map((designation, i) => fromHyperspace({
            designation, name: 'CIVILIAN_SHUTTLE', faction: 'REFUGEES', position: beside(WR_GLAS, WR_COURSE, i ? 50 : -50, 12, 45), heading: WR_COURSE,
            cargo: 'Techns.', turnRate: 0.015,
            // beside the Glas as far as the Protector; into the hangar once she has docked
            escort: { target: 'GLAS', offset: [i ? 50 : -50, 12, 45], holdOff: { from: 'PROTECTOR', range: 200 } },
            withdraw: WR_GLAS_DOCKED, dockAt: 'PROTECTOR', dockSlot: i ? -20 : 20,
        })),
        // ── the Ripoblus ──
        ...ready([
            ...flight('LAMBDA', 3, 'SHUTTLE', F.at(-1376, 416, -864), ripoblus({ ...wrBoarder, cargo: 'Ripoblus' }), 40),
            ...flight('ABLE', 3, 'Y_WING', F.at(-1152, 320, -848), ripoblus(wrYWing), 30),
            // Able 4 covers the rest: it stays in the dogfight
            { ...flight('ABLE', 1, 'Y_WING', F.at(-1192, 356, -848), ripoblus({ cargo: 'Ripoblus', dogfight: true, warhead: 'NONE' }))[0], designation: 'ABLE_4' },
            { ...flight('LAMBDA', 1, 'SHUTTLE', F.at(-1440, 440, -896), ripoblus({ ...wrBoarder, cargo: 'Ripoblus' }))[0], designation: 'LAMBDA_4' },
        ], WR_GLAS),
        // Lambda 4's second wave
        fromHyperspace(ripoblus({
            ...wrBoarder, designation: 'LAMBDA_5', name: 'SHUTTLE', cargo: 'Ripoblus', position: F.at(-1408, 416, -896),
            arrival: { when: { destroyed: ['LAMBDA_4'] }, toward: 'GLAS' },
        })),
        // the escort shuttles, once the Glas has docked or been disabled
        ...flight('TYPHON', 4, 'ESCORT_SHUTTLE', F.at(-1060, 190, 88), ripoblus({
            cargo: 'Ripoblus', dogfight: true, hunt: ['GLAS', ...WR_NAZAAR],
            arrival: { when: { any: [WR_GLAS_DOCKED, { disabled: ['GLAS'] }], delay: 10 }, toward: 'GLAS' },
        }), 40),
        // ── the Dimok, once the Ripoblus are beaten back ──
        ...flight('SIGMA', 2, 'SHUTTLE', F.at(-1328, -416, 1232), dimok({ ...wrBoarder, cargo: 'Dimok', arrival: { when: WR_DIMOK_COME, toward: 'GLAS' } }), 40),
        fromHyperspace(dimok({
            ...wrBoarder, designation: 'SIGMA_3', name: 'SHUTTLE', cargo: 'Dimok', position: F.at(-1264, -352, 1232),
            arrival: { when: { destroyed: ['SIGMA_1', 'SIGMA_2'], count: 1, delay: 20 }, toward: 'GLAS' },
        })),
        ...flight('BAKER', 3, 'Y_WING', F.at(-1328, -304, 1192), dimok({ ...wrYWing, cargo: 'Dimok', arrival: { when: WR_DIMOK_COME, toward: 'GLAS' } }), 30),
        fromHyperspace(dimok({
            ...wrYWing, designation: 'BAKER_4', name: 'Y_WING', cargo: 'Dimok', position: F.at(-1264, -240, 1192),
            arrival: { when: { destroyed: names('BAKER', 3), count: 2, delay: 20 }, toward: 'GLAS' },
        })),
        fromHyperspace(ripoblus({ designation: 'B_145', name: 'NAV_BUOY', position: F.at(-1080, -120, -16), rotation: { x: 0, y: 0, z: 0 } })),
    ],
};

// ── Mission 4: Capture Enemies (B2M4GW) ───────────────────────────────────
// Both sides' leaders meet off Sepan 8. Two stormtrooper transports, each with
// a flight of gunboats, disable the leaders' shuttles and take them. As in the
// original's file, each shuttle is on its way from its own side's frigate to
// the other's (they carry the leaders' children, hostages to a new treaty).
// No mothership: it ends with a jump home. Dimok and Ripoblus are at peace.
const C = placer(1300, 1500);
const CE_MEETING = C.at(1471, 1440);
const CE_NU = C.at(711, 1620, 160);
const CE_COURSE = headingTo(CE_NU, CE_MEETING);
const CE_TAU = C.at(711, 1890, 160);
const CE_OMEGA_1 = C.at(690, 1712, 160), CE_OMEGA_2 = C.at(690, 1786, 160);
const CE_ADAM = names('ADAM', 4), CE_BAKER = names('BAKER', 4), CE_CHARLIE = names('CHARLIE', 4);
const CE_Z95S = [...CE_ADAM, ...CE_BAKER, ...CE_CHARLIE];
const CE_PATROL = [...names('ARABU', 2), ...names('BERONO', 2)];
const CE_ESCORTS = [...CE_PATROL, ...names('CALITANA', 2), ...names('DEGIO', 2)];
const CE_OMEGAS = ['OMEGA_1', 'OMEGA_2'];
const CE_RAIDERS = [...CE_OMEGAS, ...names('NU', 4), ...names('TAU', 4)];
const CE_CARGO = ['GLAIVE', 'GODENDAG', 'RUNKA'];
const CE_CAPITALS = ['FALARICAE', 'MANUS_FERRE', 'SHEMSHER'];
// (ours: big ships stay a while after the leaders are gone, to be inspected)
const CE_LEAVE = { objectivesMet: true, delay: 90 };
// a frigate's guns here: the original's are kept off the transports by its slow
// approach; ranges and rates tuned as the others'
const CE_FRIGATE_GUNS = [
    { targets: 'capital', heavy: true, range: 300, interval: 5 },
    { targets: 'fighters', interval: 0.7 },
];

const gunboat = extra => imperialTie({ warhead: 'MISSILE', ...extra });
// a transport of Omega's: ion guns on its shuttle, its troopers aboard for the
// leaders, and out to where it jumps
const omega = (designation, position, target, away) => fromHyperspace(imperial({
    designation, name: 'TRANSPORT', position, heading: CE_COURSE, scale: 0.4, cargo: 'ST-Troops', turnRate: 0.015,
    board: { target, standoff: 90, capture: false, seconds: 25 },
    turrets: [{ targets: [target], ion: true, interval: 0.4 }, { targets: 'fighters', interval: 0.9 }],
    route: [away], then: 'depart',
}));
const ceEscorts = (prefix, origin, extra) => flight(prefix, 2, 'ESCORT_SHUTTLE', origin, ripoblus({
    cargo: 'Ripoblus', dogfight: true, hunt: CE_RAIDERS, ...extra,
}), 40);
const ceZ95s = (prefix, origin, when, extra) => flight(prefix, 4, 'Z_95', origin, dimok({
    cargo: 'Dimok', dogfight: true, arrival: { when, toward: 'KEYDON', from: 'MANUS_FERRE' }, ...extra,
}));
const ceCargo = (designation, name, start, route, delay) => fromHyperspace(dimok({
    designation, name, position: C.at(...start), cargo: 'Imp Gds', turnRate: 0.006,
    arrival: { when: { objectivesMet: true, delay }, toward: C.point(...route[0]) },
    route: route.map(point => C.point(...point)), then: 'depart',
    turrets: { targets: 'fighters', interval: 1 },
}));

const missionCaptureEnemies = {
    backdrop: SEPAN,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE, z: 6000 } },
    type: 'CAMPAIGN',
    menuName: 'Capture Enemies',
    title: 'Capture Enemies',
    tagline: 'Disable the Dimok and Ripoblus leaders\' shuttles, and cover the transports that board them.',
    prelude: 'Intelligence has discovered the time and place of a high level meeting between the Dimok and Ripoblus leaders: a deep space rendezvous near Sepan 8. Two transports of stormtroopers, TRN Omega, will lead a Special Operations raid to capture the leaders of both sides.',
    aftermath: 'Our special operation was a success, with minimal casualties. As it turns out, the individuals we captured are not the Dimok and Ripoblus leaders, but the children of both sides\' leaders, to be used as hostages in a cynical attempt by each side to assure the other\'s adherence to a new treaty. They intend to join forces against us! It seems we have no choice but to impose a settlement.',
    truces: [{ sides: ['DIMOK', 'RIPOBLUS'] }],
    briefing: {
        officer: HARKOV('"Get in fast and disable the leaders\' shuttles. Destroy any craft that tries to interfere."'),
        agent: secretOrder('"The Dimok and Ripoblus must have another source of weapons. Find us the evidence."'),
        sector: 'SEPAN SYSTEM · NEAR SEPAN 8',
        goalsIntro: '<p>Keep an eye out for any large cargo carrying vessels. Search their cargo holds for any evidence of captured or stolen Imperial equipment. The Emperor is suspicious of how the Dimok and Ripoblus are arming themselves: their industrial capacity is not sufficient to explain the quantity of weapons they have been throwing into battle. They must have another source.</p>',
        mapWaypoints: [
            { id: 'start',    ...C.map(711, 1600),  label: 'NU (YOU)',         type: 'player' },
            { id: 'omega',    ...C.map(690, 1750),  label: '',                 type: 'friendly', hidden: true },
            { id: 'tau',      ...C.map(711, 1900),  label: 'GUN TAU',          type: 'friendly' },
            { id: 'keydon',   ...C.map(1248, 1216), label: 'SHU KEYDON',       type: 'target', primary: true },
            { id: 'phantele', ...C.map(1584, 1728), label: 'SHU PHANTELE',     type: 'target' },
            { id: 'manus',    ...C.map(1024, 464),  label: 'M/FRG MANUS FERRE', type: 'enemy' },
            { id: 'shemsher', ...C.map(1985, 2574), label: 'FRG SHEMSHER',     type: 'enemy' },
            { id: 'escorts',  ...C.map(2700, 1802), label: 'ESCORT SHUTTLES',  type: 'enemy' },
            { id: 'meet',     ...C.map(1471, 1440), label: '',                 type: 'enemy', hidden: true },
        ],
        flightPath: ['start', 'keydon'],
        enemyFlightPath: ['escorts', 'meet'],
        timeline: [
            { label: 'GUN NU', craft: 'GUN_BOAT', side: 'player', path: ['start', 'keydon'], start: 0, duration: 4 },
            { label: 'GUN TAU', craft: 'GUN_BOAT', side: 'friendly', path: ['tau', 'phantele'], start: 0, duration: 5 },
            { label: 'TRN OMEGA', craft: 'TRANSPORT', side: 'friendly', path: ['omega', 'keydon'], start: 1, duration: 7 },
            { label: 'Z-95 HEADHUNTERS', craft: 'Z_95', side: 'enemy', path: ['manus', 'keydon'], start: 3, duration: 4 },
            { label: 'ESCORT SHUTTLES', craft: 'ESCORT_SHUTTLE', side: 'enemy', path: ['escorts', 'phantele'], start: 2, duration: 6 },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>We will capture the leadership of both sides in the Sepan Civil War. They will be vulnerable during a deep space rendezvous near ${hl('SEPAN 8')}. Their shuttle craft are to be disabled, then boarded by stormtrooper transports.</p>
                <p>You will be teamed with ${hl('TRN OMEGA 1')}, while ${hl('GUN TAU')} is teamed with ${hl('TRN OMEGA 2')}. Protect the boarding operation by destroying any craft which try to interfere. Once the leaders have been captured you will all hyperspace out to a rendezvous with the Protector.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                ${objective(`${hl('TRN OMEGA 1')} must board the Dimok leaders' shuttle ${hl('KEYDON')}, and get away`)}
                ${objective(`${hl('TRN OMEGA 2')} must board the Ripoblus leaders' shuttle ${hl('PHANTELE')}, and get away`)}
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Press X for ion cannons: destroying a shuttle before it has been boarded fails the mission. Then attack the nearest escort shuttles with as many as 4 concussion missiles each, finish them with lasers, and stay close to the transports.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: ${hl('ASSAULT GUNBOAT')}</p>
                <p>DESIGNATION: ${hl('NU TWO')} · FLIGHT LEADER ${hl('NU ONE')}</p>
                <p style="margin-top:8px;">LOADOUT:</p>
                ${objective('LASER AND ION CANNONS (X)', '·')}
                ${objective('16 CONCUSSION MISSILES', '·')}
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>The Dimok flagship, the modified Nebulon-B2 frigate ${hl('MANUS FERRE')}, will be nearby, and will deploy a full squadron of ${hl('Z-95 HEADHUNTERS')}. The Ripoblus will also have a frigate present, the Nebulon-B ${hl('SHEMSHER')}, and several ${hl('ESCORT SHUTTLES')} on patrol.</p>
                <p style="margin-top:8px;">The enemy will try to prevent the capture; they may even decide to kill their own rather than let them be taken. Concentrate on any craft which attack either of our transports.</p>
            `,
            },
        },
    },
    player: {
        designation: 'NU_2', playerName: 'PLAYER1', name: 'GUN_BOAT',
        position: CE_NU, rotation: { ...facing }, heading: CE_COURSE, autoForward: false, faction: 'IMPERIAL',
    },
    objectives: {
        boarding: [{ by: 'OMEGA_1', target: 'KEYDON' }, { by: 'OMEGA_2', target: 'PHANTELE' }],
        complete: CE_OMEGAS.map(designation => ({ designations: [designation] })),
        hyperspaceHome: true,
        secondary: [
            { text: `Inspect the cargo ferries ${hl('GLAIVE')} and ${hl('GODENDAG')} and the corvette ${hl('RUNKA')}`, inspect: CE_CARGO },
        ],
        bonus: [
            { text: `Inspect the enemy's capital ships: ${hl('MANUS FERRE')}, ${hl('SHEMSHER')} and ${hl('FALARICAE')}`, inspect: CE_CAPITALS },
        ],
    },
    messages: [
        { text: "Nu 2, target craft ahead! We'll take SHU Keydon", when: { at: 1 } },
        { text: 'Remember, the escort shuttles can take at least 4 missiles!', when: { at: 5 } },
        { text: 'Try not to waste any on the Z-95s. Use cannons instead', when: { at: 5 } },
        { text: 'GUN Tau, keep those Headhunters away from Omega 2!', when: { arrived: ['ADAM_1'] } },
        { text: 'GUN Nu, intercept the Escort Shuttles!', when: { disabled: ['PHANTELE'] } },
        { text: 'Omega 2: preparing to board SHU Phantele', when: { disabled: ['PHANTELE'] } },
        { text: 'Omega 1: preparing to board SHU Keydon', when: { disabled: ['KEYDON'] } },
        { text: 'Omega 1 is under attack, please assist!', when: { attacked: ['OMEGA_1'] } },
        { text: 'Omega 2 is under attack, please assist!', when: { attacked: ['OMEGA_2'] } },
        { text: 'Omega 1 has captured the Dimok leaders', when: { boarded: ['OMEGA_1'] } },
        { text: 'Go ahead and destroy SHU Keydon', when: { boarded: ['OMEGA_1'] } },
        { text: 'Omega 2 has captured the Ripoblus leaders', when: { boarded: ['OMEGA_2'] } },
        { text: 'Go ahead and destroy SHU Phantele', when: { boarded: ['OMEGA_2'] } },
        { text: "All craft, we've captured both sides' leaders, let's go!", when: { boarded: CE_OMEGAS } },
        { text: "Well done, we have them now! Let's return to base", when: { objectivesMet: true } },
        { text: 'Maybe now we can force an end to this civil war!', when: { objectivesMet: true } },
        { text: 'Good work, you have uncovered a shipment of Imperial supplies', when: { inspected: CE_CARGO } },
        { text: 'This material was either stolen or sold to these smugglers', when: { inspected: CE_CARGO } },
    ],
    weapons: LASERS,
    imperials: [
        {
            designation: 'NU_2', playerName: 'PLAYER1', name: 'GUN_BOAT',
            position: CE_NU, rotation: { ...facing }, heading: CE_COURSE, autoForward: false, faction: 'IMPERIAL', warhead: 'MISSILE',
            weapons: { firing: false },
        },
        // (in the original all ten craft start within 20 units of each other: set apart here)
        ...wingmates('NU', [1, 3, 4], 'GUN_BOAT', CE_NU, CE_COURSE, gunboat({
            disableTarget: 'KEYDON', hunt: CE_ESCORTS, withdraw: { destroyed: ['OMEGA_1'] },
        })),
        ...flight('TAU', 4, 'GUN_BOAT', CE_TAU, gunboat({ hunt: [...CE_Z95S, ...CE_ESCORTS], present: true, withdraw: { destroyed: ['OMEGA_2'] } }))
            .map((ship, i) => ({
                ...ship, heading: CE_COURSE, position: beside(CE_TAU, CE_COURSE, (1.5 - i) * 38, (i % 2) * 8, (i % 2) * 24),
                ...(i < 2 ? { disableTarget: 'PHANTELE' } : {}),   // Tau 3 and 4 keep the fighters off
            })),
        omega('OMEGA_1', CE_OMEGA_1, 'KEYDON', C.point(1190, 1440, 110)),
        omega('OMEGA_2', CE_OMEGA_2, 'PHANTELE', C.point(1230, 1440, 130)),
        // Rho's gunboats: the original's called reinforcements, on a timer
        ...flight('RHO', 2, 'GUN_BOAT', C.at(981, 785, 160), gunboat({ hunt: CE_Z95S, arrival: { when: { at: 75 }, toward: 'OMEGA_1' } }), 40),
        ...[3, 4].map(number => fromHyperspace(gunboat({
            designation: `RHO_${number}`, name: 'GUN_BOAT', position: C.at(1652 + (number - 3) * 26, 2188 - (number - 3) * 26, 160),
            hunt: CE_ESCORTS, arrival: { when: { at: 80 }, toward: 'OMEGA_2' },
        }))),
    ],
    rebels: [
        // ── the Dimok ──
        fromHyperspace(dimok({
            designation: 'KEYDON', name: 'SHUTTLE', position: C.at(1248, 1216, -16), heading: headingTo({ x: 1248, z: 1216 }, { x: 1546, z: 1624 }),
            cargo: 'D. Children', throttle: 0.6, turnRate: 0.015, route: [C.point(1546, 1624, -30)], then: 'dock', dockAt: 'SHEMSHER',
        })),
        fromHyperspace(dimok({
            designation: 'MANUS_FERRE', name: 'FRIGATE', position: C.at(1024, 464, 208), heading: headingTo({ x: 1024, z: 464 }, { x: 1255, z: 1023 }),
            cargo: 'Dimok', throttle: 0.2, turnRate: 0.003, route: [C.point(1255, 1023, 48)], then: 'hold',
            turrets: CE_FRIGATE_GUNS, withdraw: CE_LEAVE,
        })),
        ...ceZ95s('ADAM', C.at(889, 365, -192), { at: 25 }, { hunt: CE_RAIDERS }),
        ...ceZ95s('BAKER', C.at(889, 255, 80), { destroyed: CE_ADAM, count: 2, delay: 10 }, { hunt: [...names('NU', 4), ...names('TAU', 4)] }),
        ...ceZ95s('CHARLIE', C.at(908, 131), { any: [{ destroyed: CE_ADAM, count: 4 }, { destroyed: CE_BAKER, count: 2 }] }),
        // the light cruiser, once either side's first wave is half gone
        fromHyperspace(dimok({
            designation: 'FALARICAE', name: 'LIGHT_CRUISER', position: C.at(-390, 1146, 424), cargo: 'Dimok', throttle: 0.6, turnRate: 0.003,
            arrival: { when: { any: [{ destroyed: CE_ADAM, count: 2 }, { destroyed: CE_PATROL, count: 2 }], delay: 15 }, toward: C.point(955, 1401) },
            route: [C.point(955, 1401)], then: 'hold', turrets: CE_FRIGATE_GUNS, withdraw: CE_LEAVE,
        })),
        // the smugglers' ships, with their Imperial goods, once the leaders are taken
        ceCargo('GLAIVE', 'CARGO_FERRY', [1969, 222, -400], [[1348, 1295], [528, 1424], [1040, 1840]], 60),
        ceCargo('GODENDAG', 'CARGO_FERRY', [2286, 420, -400], [[1540, 1593, 48], [1232, 2032], [944, 1408, 80]], 75),
        ceCargo('RUNKA', 'MOD_CORVETTE', [2137, 271, -416], [[1455, 1423, -48], [688, 1776, 144], [1200, 1664, -112]], 90),
        // ── the Ripoblus ──
        fromHyperspace(ripoblus({
            designation: 'PHANTELE', name: 'SHUTTLE', position: C.at(1584, 1728, 16), heading: headingTo({ x: 1584, z: 1728 }, { x: 1364, z: 1350 }),
            cargo: 'R. Children', throttle: 0.6, turnRate: 0.015, route: [C.point(1364, 1350, 30)], then: 'dock', dockAt: 'MANUS_FERRE',
        })),
        fromHyperspace(ripoblus({
            designation: 'SHEMSHER', name: 'FRIGATE', position: C.at(1985, 2574), heading: headingTo({ x: 1985, z: 2574 }, { x: 1656, z: 1897 }),
            cargo: 'Ripoblus', throttle: 0.5, turnRate: 0.003, route: [C.point(1656, 1897), C.point(560, 1549, -32)], then: 'hold',
            turrets: CE_FRIGATE_GUNS, withdraw: CE_LEAVE,
        })),
        ...ready([
            ...ceEscorts('ARABU', C.at(1760, 2800, -304)),
            ...ceEscorts('BERONO', C.at(2980, 1770, 1008)),   // (the original's start is off our map)
        ], CE_MEETING),
        ...ceEscorts('CALITANA', C.at(2388, 2428, 240), { arrival: { when: { destroyed: CE_PATROL, count: 1, delay: 10 }, toward: 'PHANTELE' } }),
        ...ceEscorts('DEGIO', C.at(512, 2192, -336), { arrival: { when: { destroyed: CE_PATROL, count: 2, delay: 10 }, toward: 'PHANTELE' } }),
    ],
};

// ── Mission 5: Guard Resupply (B2M5FW) ────────────────────────────────────
// The escort carrier Tropsobor brings the Protector twelve of the new TIE
// Advanced, three at a time; Dimok and Ripoblus, allied now, attack together
// to stop it. A shuttle comes for Harkov once it is over: the Secret Order
// wants to know who is aboard.
const G = placer(600, 1600);
const GR_PROTECTOR = G.at(64, 1560);
const GR_CARRIER = G.at(1328, 1808);
const GR_COURSE = headingTo(GR_PROTECTOR, GR_CARRIER);
const GR_ALPHA = G.at(16, 1650, 48);
const GR_FLIGHTS = ['AA', 'AB', 'AC', 'AD'];
const GR_ADVANCED = GR_FLIGHTS.flatMap(prefix => names(prefix, 3));
const GR_CAPITALS = ['BEN_HET', 'SHEMSHER', 'LONG_TAN', 'SUOI_TRE', 'CAN_GIOUC'];
const GR_Z_GROUPS = ['ABO', 'ELBA', 'FUZZUM', 'INGO', 'JENET'];
const GR_KILLAM = names('KILLAM', 4);
const GR_Y_GROUPS = ['BORDOK', 'CHUBB', 'GIVIN', 'LARKMA', 'FARSI', 'HURCHA'];
const GR_Z95S = [...GR_Z_GROUPS.flatMap(prefix => names(prefix, 4)), ...GR_KILLAM];
const GR_YWINGS = GR_Y_GROUPS.flatMap(prefix => names(prefix, 2));
const GR_ESCORTS = [...names('RAVEN', 6), ...names('SEAKYTE', 6)];
const GR_REPLACE = { hunt: [...GR_YWINGS, ...GR_ESCORTS], toward: 'TROPSOBOR' };

// a flight of TIE Advanced: out of the carrier and across to the hangar at 40%
// of their speed, unarmed, each in its own lane; the next once they are done
const advanced = (prefix, index) => flight(prefix, 3, 'TIE_ADVANCED', G.at(1440 + index * 96, 1792 + index * 16), imperial({
    warhead: 'NONE', throttle: 0.4, turnRate: 0.02, then: 'dock', dockAt: 'PROTECTOR',
    arrival: {
        when: index ? { destroyed: names(GR_FLIGHTS[index - 1], 3), delay: 3 } : { arrived: ['TROPSOBOR'], delay: 25 },
        toward: 'PROTECTOR', from: 'TROPSOBOR',
    },
})).map((ship, i) => {
    // (lanes on the sides they come out on, 1 in the middle, so none cross)
    const side = [0, 1, -1][i], [x, y, z] = G.point(464, 1680, -32);
    return { ...ship, dockSlot: side * 18, route: [[x, y, z + side * 26]] };
});
// Z-95s, four at a time from the cruiser, the next once three are gone
const grZ95s = (prefix, y, when, extra) => flight(prefix, 4, 'Z_95', G.at(560, y, 272), dimok({
    cargo: 'Dimok', dogfight: true, arrival: { when, toward: 'TROPSOBOR', from: 'BEN_HET' }, ...extra,
}));
// Y-wings in pairs, with torpedoes, for the carrier and the Protector
const grYWings = (prefix, x, y, z, when) => flight(prefix, 2, 'Y_WING', G.at(x, y, z), dimok({
    cargo: 'Dimok', attackTarget: ['TROPSOBOR', 'PROTECTOR'], warhead: 'TORPEDO', arrival: { when, toward: 'TROPSOBOR' },
}), 34);
const grEscorts = (prefix, x, when) => flight(prefix, 6, 'ESCORT_SHUTTLE', G.at(x, 2560, -400), ripoblus({
    cargo: 'Ripoblus', dogfight: true, arrival: { when, toward: 'TROPSOBOR' },
}), 40);
const GR_LIGHT_GUNS = { targets: 'fighters', interval: 0.8 };
const GR_HEAVY_GUNS = { targets: 'capital', heavy: true, range: 900, interval: 5 };
const grFerry = (designation, start, route) => fromHyperspace(dimok({
    designation, name: 'CARGO_FERRY', position: G.at(...start), cargo: 'Dimok', turnRate: 0.006,
    arrival: { when: { destroyed: ['BEN_HET'], delay: 25 }, toward: G.point(...route[0]) },
    route: route.map(point => G.point(...point)), then: 'depart', turrets: GR_LIGHT_GUNS,
}));

const missionGuardResupply = {
    backdrop: SEPAN,
    active: true,
    floor: { size: { x: MAP_SIZE, y: MAP_SIZE, z: 6000 } },
    type: 'CAMPAIGN',
    menuName: 'Guard Resupply',
    title: 'Guard Resupply',
    tagline: 'Guard the escort carrier Tropsobor while she delivers the new TIE Advanced to the Protector.',
    prelude: 'Admiral Harkov\'s flagship, the VSD Protector, is to receive new TIE Advanced, or "Avengers" as the test pilots like to call them, to replace the TIE Fighters and Interceptors lost during this operation. Both sides of the Sepan Civil War have determined that the Empire is their common enemy, and are hoping to catch us while we\'re vulnerable.',
    aftermath: 'You fulfilled your duties as required. The TIE Advanced will be entered into service immediately. It would appear that the attack was a desperate last ditch attempt to thwart Imperial ambitions in this sector. We expect this sector to be much more cooperative from now on!',
    truces: [{ sides: ['DIMOK', 'RIPOBLUS'] }],
    briefing: {
        officer: HARKOV('"They have put aside their differences to drive us out. There is, of course, no possibility of their succeeding."'),
        agent: secretOrder('"We believe there may be another ship coming to this rendezvous. We want you to inspect it."'),
        sector: SECTOR,
        goalsIntro: '<p>Do as your commander orders, and, as always, keep an eye out for anything unusual. We believe there may be another ship coming to this rendezvous. If so, we want you to inspect it if you can. Disregard any order to return to the hangar until you have.</p>',
        mapWaypoints: [
            { id: 'start',     ...G.map(16, 1700),   label: 'ALPHA (YOU)',      type: 'player' },
            { id: 'protector', ...G.map(64, 1560),   label: 'VSD PROTECTOR',    type: 'friendly' },
            { id: 'carrier',   ...G.map(1328, 1808), label: 'ESC TROPSOBOR',    type: 'friendly', primary: true },
            { id: 'dimok',     ...G.map(17, 602),    label: 'DIMOK FORCES',     type: 'enemy' },
            { id: 'ywings',    ...G.map(1504, 1248), label: 'Y-WINGS',          type: 'enemy' },
            { id: 'ripoblus',  ...G.map(0, 2500),    label: 'RIPOBLUS FORCES',  type: 'enemy' },
            { id: 'middle',    ...G.map(640, 1690),  label: '',                 type: 'friendly', hidden: true },
        ],
        flightPath: ['start', 'middle', 'carrier'],
        enemyFlightPath: ['ywings', 'carrier'],
        timeline: [
            { label: 'T/F ALPHA', craft: 'TIE_FIGHTER', side: 'player', path: ['start', 'middle', 'carrier'], start: 0, duration: 5 },
            { label: 'TIE ADVANCED', craft: 'TIE_ADVANCED', side: 'friendly', path: ['carrier', 'middle', 'protector'], start: 2, duration: 8 },
            { label: 'Z-95 HEADHUNTERS', craft: 'Z_95', side: 'enemy', path: ['dimok', 'middle'], start: 4, duration: 4 },
            { label: 'Y-WINGS', craft: 'Y_WING', side: 'enemy', path: ['ywings', 'carrier'], start: 6, duration: 3 },
            { label: 'T/B BETA', craft: 'TIE_BOMBER', side: 'friendly', path: ['protector', 'dimok'], start: 5, duration: 5 },
            { label: 'RIPOBLUS FORCES', craft: 'ESCORT_SHUTTLE', side: 'enemy', path: ['ripoblus', 'middle'], start: 8, duration: 4, possible: true },
        ],
        topics: {
            situation: {
                header: 'SITUATION REPORT',
                text: `
                <p>The ${hl('VSD PROTECTOR')} is to rendezvous with the escort carrier ${hl('TROPSOBOR')}, which is delivering the new ${hl('TIE ADVANCED')}. ${hl('T/F ALPHA')} will be deployed to patrol the area during the transfer.</p>
                <p>The Dimok and the Ripoblus have put aside their differences to drive us out. Our probes have intercepted a frenzy of communications traffic that indicates they are preparing a major operation, while this rendezvous takes place. ${hl('T/B BETA')} and ${hl('T/I GAMMA')} are on standby in case of trouble.</p>
            `,
            },
            objectives: {
                header: 'PRIMARY OBJECTIVES',
                text: `
                ${objective(`At least nine of the twelve ${hl('TIE ADVANCED')} must reach the Protector's hangar`)}
                ${objective(`${hl('ESC TROPSOBOR')} must complete her delivery and get away`)}
                ${objective(`The ${hl('VSD PROTECTOR')} must survive`)}
                <p style="margin-top:10px; color: var(--text-dim); font-size:12px;">Follow the orders you receive over the radio: take out the Y-wings first, then help with the Z-95s. Protect the TIE Bombers as much as you can: they will do a lot of damage, but they are vulnerable to the Headhunters.</p>
            `,
            },
            craft: {
                header: 'FLIGHT ASSIGNMENT',
                text: `
                <p>ASSIGNED CRAFT: ${hl('TIE FIGHTER')}</p>
                <p>DESIGNATION: ${hl('ALPHA TWO')} · FLIGHT LEADER ${hl('ALPHA ONE')}</p>
                <p style="margin-top:8px;">You will conduct defense of the rendezvous area. Any hostile craft which enter it are to be immediately attacked and destroyed. T/F Delta stands by to replace losses.</p>
            `,
            },
            threats: {
                header: 'THREAT ASSESSMENT',
                text: `
                <p>The ${hl('DIMOK')} are expected with a light cruiser and its ${hl('Z-95 HEADHUNTERS')}, a modified corvette, and ${hl('Y-WINGS')} with proton torpedoes.</p>
                <p style="margin-top:8px;">The ${hl('RIPOBLUS')} have a frigate and a strong force of ${hl('ESCORT SHUTTLES')} to commit.</p>
            `,
            },
        },
    },
    player: {
        designation: 'ALPHA_2', playerName: 'PLAYER1', name: 'TIE_FIGHTER',
        position: GR_ALPHA, rotation: { ...facing }, heading: GR_COURSE, autoForward: false, faction: 'IMPERIAL',
    },
    objectives: {
        complete: [
            { designations: GR_ADVANCED, atLeast: 9, name: 'the TIE Advanced' },
            { designations: ['TROPSOBOR'] },
        ],
        protectDesignations: ['PROTECTOR'],
        dockDesignation: 'PROTECTOR',
        dockName: 'VSD PROTECTOR',
        dockReach: 50,
        secondary: [
            { text: 'Inspect any other ship that comes to the rendezvous', inspect: ['OMLAUT'] },
        ],
        bonus: [
            { text: `All twelve ${hl('TIE ADVANCED')} reach the hangar`, aboard: GR_ADVANCED },
            { text: `Destroy the light cruiser ${hl('BEN HET')}`, destroy: ['BEN_HET'] },
            { text: `Destroy the frigate ${hl('SHEMSHER')}, the corvette ${hl('LONG TAN')} and the ferries ${hl('SUOI TRE')} and ${hl('CAN GIOUC')}`, destroy: GR_CAPITALS.slice(1) },
            { text: `Destroy the Ripoblus escort shuttles, ${hl('RAVEN')} and ${hl('SEAKYTE')}`, destroy: GR_ESCORTS },
            { text: `Destroy every ${hl('Z-95')} and ${hl('Y-WING')}`, destroy: [...GR_Z95S, ...GR_YWINGS] },
        ],
    },
    messages: [
        { text: 'Escort Carrier Tropsobor hailing VSD Protector', when: { arrived: ['TROPSOBOR'] } },
        { text: "We're ready to ferry over the new TIE Advanced", when: { arrived: ['TROPSOBOR'] } },
        { text: 'T/F Alpha, rendezvous with the Tropsobor', when: { arrived: ['TROPSOBOR'] } },
        { text: "T/F Alpha, escort T/A AA to Protector's hangar", when: { arrived: ['AA_1'] } },
        { text: 'Battle stations! Hostile ships have entered the system!', when: { arrived: ['BEN_HET'] } },
        { text: 'T/B Beta here, initiating torpedo attack on enemy cruiser!', when: { arrived: ['BETA_1'] } },
        { text: 'T/F Alpha, stay on escort. T/I Gamma will intercept the Z-95s!', when: { arrived: ['ABO_1'] } },
        { text: 'T/F Alpha, Y-wings are attacking the carrier, move to intercept', when: { all: [{ arrived: ['BORDOK_1'] }, { attacked: ['TROPSOBOR'] }] } },
        { text: 'Dimok cruiser is at zero shield strength, finish it off!', when: { shieldsDown: ['BEN_HET'] } },
        { text: 'Ripoblus frigate is at zero shields, go for the kill!', when: { shieldsDown: ['SHEMSHER'] } },
        { text: "Tropsobor's shields just failed, you must defend him!", when: { shieldsDown: ['TROPSOBOR'] } },
        { text: 'The Protector is under attack, all forces respond!', when: { attacked: ['PROTECTOR'] } },
        { text: "Your wingmen are gone, Alpha 2, you're on your own", when: { destroyed: ['ALPHA_1', 'ALPHA_3'] } },
        { text: "Take evasive action, Alpha 2, you're under attack!", when: { attacked: ['ALPHA_2'] } },
        { text: 'Good work, Alpha 2, the new fighters are safely aboard!', when: { objectivesMet: true } },
        { text: "Return to the Protector's hangar now, Alpha 2!", when: { objectivesMet: true, delay: 8 } },
        { text: 'Alpha 2, stick to your mission profile please!', when: { inspected: ['OMLAUT'] } },
        { text: "Alpha 2, don't attack this shuttle or face a severe penalty", when: { attacked: ['OMLAUT'] } },
    ],
    weapons: LASERS,
    imperials: [
        {
            designation: 'ALPHA_2', playerName: 'PLAYER1', name: 'TIE_FIGHTER',
            position: GR_ALPHA, rotation: { ...facing }, heading: GR_COURSE, autoForward: false, faction: 'IMPERIAL',
            weapons: { firing: false },
        },
        ...wingmates('ALPHA', [1, 3], 'TIE_FIGHTER', GR_ALPHA, GR_COURSE, imperialTie({ hunt: GR_YWINGS })),
        protector(GR_PROTECTOR, GR_COURSE),
        // the carrier, making slowly for the Protector; away once her TIEs are delivered
        fromHyperspace(imperial({
            designation: 'TROPSOBOR', name: 'ESCORT_CARRIER', position: GR_CARRIER, cargo: 'T/Advanced', throttle: 0.2, turnRate: 0.002,
            arrival: { when: { at: 10 }, toward: 'PROTECTOR', throttle: 0.2 },
            route: [G.point(464, 1760, -32)], then: 'hold', turrets: [{ targets: 'fighters', interval: 0.5 }],
            withdraw: { destroyed: GR_ADVANCED, delay: 5 },
        })),
        ...GR_FLIGHTS.flatMap(advanced),
        // Delta replaces Alpha, a flight at a time
        ...waves('DELTA', 3, 3, 'TIE_FIGHTER', G.at(112, 1744, 64), imperialTie({ ...GR_REPLACE, when: { destroyed: ['ALPHA_1', 'ALPHA_3'], delay: 5 } })),
        // Beta's torpedo bombers for the cruiser, then Eta's
        ...waves('BETA', 3, 2, 'TIE_BOMBER', G.at(-32, 1728), imperial({
            attackTarget: GR_CAPITALS, warhead: 'TORPEDO', when: { arrived: ['BEN_HET'], delay: 5 }, toward: 'BEN_HET',
        })),
        ...waves('ETA', 3, 2, 'TIE_BOMBER', G.at(-32, 1920), imperial({
            attackTarget: GR_CAPITALS, warhead: 'TORPEDO', when: { destroyed: names('BETA', 6), delay: 20 }, toward: 'BEN_HET',
        })),
        ...waves('GAMMA', 3, 2, 'TIE_INTERCEPTOR', G.at(-192, 1744), imperialTie({ hunt: GR_Z95S, when: { arrived: ['BETA_1'], delay: 20 }, toward: 'TROPSOBOR' })),
        // Rho's gunboats: the original's called reinforcements, on a timer
        ...waves('RHO', 2, 3, 'GUN_BOAT', G.at(576, 1776, 416), imperialTie({ hunt: [...GR_YWINGS, ...GR_ESCORTS], warhead: 'MISSILE', when: { at: 180 }, toward: 'TROPSOBOR' })),
        // the rendezvous's buoys, above the TIE Advanced's lane
        ...[1, 2].map(number => fromHyperspace(imperial({
            designation: `IDSNB_G${number}`, name: 'NAV_BUOY', position: G.at(480 + number * 64, 1616 + number * 64, 50), rotation: { x: 0, y: 0, z: 0 },
        }))),
    ],
    rebels: [
        // ── the Dimok ──
        fromHyperspace(dimok({
            designation: 'BEN_HET', name: 'LIGHT_CRUISER', position: G.at(17, 602, 576), cargo: 'Dimok', throttle: 0.6, turnRate: 0.002,
            arrival: { when: { arrived: ['TROPSOBOR'], delay: 45 }, toward: G.point(500, 1456, 96), throttle: 0.6 },
            route: [G.point(500, 1440, 120), G.point(760, 1500, 60)], then: 'hold', turrets: [GR_HEAVY_GUNS, GR_LIGHT_GUNS],
        })),
        fromHyperspace(dimok({
            designation: 'LONG_TAN', name: 'MOD_CORVETTE', position: G.at(-112, 784, 560), cargo: 'Dimok', throttle: 0.5, turnRate: 0.004,
            arrival: { when: { arrived: ['TROPSOBOR'], delay: 40 }, toward: G.point(-48, 1000, 300), throttle: 0.5 },
            route: [G.point(240, 1300, 140), G.point(816, 1860, 190)], then: 'hold', turrets: [GR_HEAVY_GUNS, GR_LIGHT_GUNS],
        })),
        ...GR_Z_GROUPS.flatMap((prefix, i) => grZ95s(prefix, 1536 - i * 96,
            i ? { destroyed: names(GR_Z_GROUPS[i - 1], 4), count: 3 } : { arrived: ['BEN_HET'], delay: 20 },
            i % 2 ? { hunt: GR_ADVANCED } : {})),
        // Killam, one after another, with missiles: the first for Alpha, the rest for the TIE Advanced
        ...GR_KILLAM.map((designation, i) => fromHyperspace(dimok({
            designation, name: 'Z_95', position: G.at(736, 1488 - i * 96, 272), cargo: 'Dimok', dogfight: true,
            warhead: 'MISSILE', launchers: { launchers: 2, perLauncher: 3 }, hunt: i ? GR_ADVANCED : names('ALPHA', 3),
            arrival: { when: i ? { destroyed: [GR_KILLAM[i - 1]] } : { arrived: ['BEN_HET'], delay: 50 }, toward: 'TROPSOBOR', from: 'BEN_HET' },
        }))),
        ...grYWings('BORDOK', 1504, 1248, 464, { destroyed: names('ABO', 4), count: 2, delay: 20 }),
        ...grYWings('CHUBB', 1632, 2144, 80, { all: [{ destroyed: names('ELBA', 4), count: 2 }, { destroyed: names('BORDOK', 2) }], delay: 20 }),
        ...grYWings('GIVIN', 880, 1264, 400, { any: [{ destroyed: names('FUZZUM', 4), count: 2 }, { destroyed: GR_YWINGS, count: 3 }] }),
        ...grYWings('LARKMA', 896, 2128, 80, { any: [{ destroyed: names('INGO', 4), count: 2 }, { destroyed: GR_YWINGS, count: 6 }] }),
        ...grYWings('FARSI', 336, 1296, 400, { any: [{ destroyed: names('JENET', 4), count: 2 }, { destroyed: GR_YWINGS, count: 6 }], delay: 55 }),
        ...grYWings('HURCHA', 272, 2144, 80, { destroyed: GR_YWINGS, count: 9 }),
        // the cargo ferries, once the cruiser is lost
        grFerry('SUOI_TRE', [1500, 1500, -416], [[1000, 1700, -90], [448, 1712, -100], [300, 1700, -110]]),
        grFerry('CAN_GIOUC', [1400, 1400, -416], [[900, 1600, -90], [330, 1560, -100], [240, 1420, -100]]),
        // ── the Ripoblus, once the Dimok have lost their cruiser and half the rest ──
        fromHyperspace(ripoblus({
            designation: 'SHEMSHER', name: 'FRIGATE', position: G.at(0, 2500, -400), cargo: 'Ripoblus', throttle: 0.6, turnRate: 0.003,
            arrival: { when: { all: [{ destroyed: ['BEN_HET'] }, { destroyed: ['SUOI_TRE', 'CAN_GIOUC', 'LONG_TAN'], count: 2 }], delay: 25 }, toward: G.point(512, 1960), throttle: 0.6 },
            route: [G.point(512, 1960)], then: 'hold', turrets: [GR_HEAVY_GUNS, GR_LIGHT_GUNS],
        })),
        ...grEscorts('RAVEN', -240, { arrived: ['SHEMSHER'], delay: 20 }),
        ...grEscorts('SEAKYTE', 240, { destroyed: names('RAVEN', 6), count: 3, delay: 20 }),
        // ── the shuttle nobody announced ──
        fromHyperspace({
            designation: 'OMLAUT', name: 'CIVILIAN_SHUTTLE', faction: 'NEUTRAL', position: G.at(-1080, 2300, 700), cargo: 'Rebel Ldr', throttle: 0.6, turnRate: 0.015,
            arrival: { when: { objectivesMet: true, delay: 15 }, toward: 'PROTECTOR', throttle: 0.6 },
            route: [G.point(-500, 1960, 250)], then: 'dock', dockAt: 'PROTECTOR',
        }),
    ],
};

export default { missionRespondSOS, missionInterceptAttack, missionRescueRefugees, missionCaptureEnemies, missionGuardResupply };
