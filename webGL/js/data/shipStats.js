// Per-craft flight stats, taken from the craft-type table of the original
// TIE Fighter (1995, CD edition). Only the numbers are used here — the
// ratios between craft — scaled into this game's units so that the TIE/ln
// keeps the hull, top speed and agility it has always had (100, 0.6, 0.009).
//
// Original fields, per craft:
//   shields  shield strength per arc (front and rear in the original; this
//            game has one pool, so it gets one arc's worth). 0 for craft
//            without shield generators (TIE Fighter, Interceptor, Bomber).
//   hull     damage the craft takes before it is destroyed.
//   speed    top speed in the original's units; speed / 2.25 = MGLT.
//   turn     turn rates [yaw, roll, pitch]. The axis order is inferred, so
//            only their sum is used here, as one "agility" value.
//
// A ship config can still set any of hull, shields, speed, rollSpeed or scale
// itself: withShipStats() only fills in the values a config leaves out.

const ORIGINAL = {
    TIE_FIGHTER:     { shields: 0,     hull: 1000,  speed: 225, turn: [14336, 12288, 5120] },
    TIE_INTERCEPTOR: { shields: 0,     hull: 1750,  speed: 249, turn: [15424, 12800, 5632] },
    TIE_BOMBER:      { shields: 0,     hull: 3000,  speed: 180, turn: [12288, 12800, 4352] },
    TIE_ADVANCED:    { shields: 2500,  hull: 1500,  speed: 327, turn: [16384, 12800, 6144] },
    TIE_DEFENDER:    { shields: 5000,  hull: 1500,  speed: 350, turn: [18432, 13312, 7168] },
    X_WING:          { shields: 2500,  hull: 2100,  speed: 225, turn: [10560, 11264, 3840] },
    Y_WING:          { shields: 3750,  hull: 4200,  speed: 180, turn: [8256, 7168, 3328] },
    A_WING:          { shields: 2500,  hull: 1500,  speed: 270, turn: [12352, 15360, 4608] },
    B_WING:          { shields: 5000,  hull: 6300,  speed: 205, turn: [9600, 9216, 3584] },
    SHUTTLE:         { shields: 5000,  hull: 2500,  speed: 150, turn: [8960, 10240, 3328] },
    TRANSPORT:       { shields: 4000,  hull: 4000,  speed: 125, turn: [6144, 5120, 3328] },
    ISD:             { shields: 15000, hull: 15000, speed: 25,  turn: [1024, 2048, 512] },
    GUN_BOAT:        { shields: 5000,  hull: 3000,  speed: 203, turn: [10560, 16384, 3840] },
    CORVETTE:        { shields: 5000,  hull: 5000,  speed: 50,  turn: [3072, 6144, 1024] },
    PLATFORM:        { shields: 10000, hull: 10000, speed: 0,   turn: [0, 0, 0] },   // the XQ platforms
    FRIGATE:         { shields: 8000,  hull: 10000, speed: 40,  turn: [1536, 2048, 512] },   // Nebulon B (FRG)
    CARGO_FERRY:     { shields: 3000,  hull: 3500,  speed: 50,  turn: [4096, 4608, 2048] },  // CARG
    ESCORT_SHUTTLE:  { shields: 6000,  hull: 3500,  speed: 165, turn: [8192, 9216, 3328] },  // E/S
    CONTAINER_TRANSPORT: { shields: 2500, hull: 3500, speed: 75, turn: [4096, 4608, 2048] }, // CTRNS
    NAV_BUOY:        { shields: 0,     hull: 500,   speed: 0,   turn: [0, 0, 0] },
    LIGHT_CRUISER:   { shields: 8000,  hull: 8000,  speed: 30,  turn: [1024, 2048, 512] },   // CRL, Lt Calamari Cruiser
    ASSAULT_TRANSPORT: { shields: 10000, hull: 10000, speed: 150, turn: [8192, 6144, 3328] }, // ATR
    CONTAINER:       { shields: 500,   hull: 500,   speed: 0,   turn: [0, 0, 0] },   // CN/C, Container C
    // the contact mines (types 75-79, past the craft table's 69 rows: STRINGS.DAT
    // gives "5 RU hull", as for the probes and buoys)
    MINE:            { shields: 0,     hull: 500,   speed: 0,   turn: [0, 0, 0] },
    // Battle 2 (The Sepan Civil War)
    Z_95:            { shields: 1000,  hull: 1500,  speed: 225, turn: [9216, 8192, 3584] },  // Z-95 Headhunter
    CIVILIAN_SHUTTLE: { shields: 5000, hull: 2500,  speed: 150, turn: [8960, 10240, 3328] }, // SHU, a plain shuttle
    PATROL_CRAFT:    { shields: 7500,  hull: 6000,  speed: 175, turn: [7168, 3072, 3584] },  // SPC, System Patrol Craft
    TUG:             { shields: 0,     hull: 500,   speed: 25,  turn: [14336, 11264, 6144] }, // TUG
    MODULAR_CONVEYOR: { shields: 3500, hull: 3000,  speed: 60,  turn: [4096, 4608, 2048] },  // CNVYR
    MOD_CORVETTE:    { shields: 5000,  hull: 5000,  speed: 50,  turn: [3072, 6144, 1024] },  // M/CRV, Mod. Corvette
    ESCORT_CARRIER:  { shields: 9000,  hull: 9000,  speed: 30,  turn: [1536, 2048, 512] },   // ESC
    VSD:             { shields: 10000, hull: 10000, speed: 20,  turn: [1024, 2048, 512] },   // Victory Star Destroyer
};

// Model scale: each craft's .glb scaled so its size matches the original's
// models relative to the TIE/ln at 0.25. The original sizes are the extents of
// each SHIP model's most detailed version (longest side: TIE 654, X-wing
// 1064, Y-wing 1802, A-wing 782, B-wing 1366, Interceptor 780, Bomber 810,
// Advanced 655, Defender 734, Shuttle 1842); the scale is that size over the
// .glb's own longest side. The ISD and transports keep their mission scales.
const SCALE = {
    TIE_FIGHTER: 0.25, TIE_INTERCEPTOR: 3.3, TIE_BOMBER: 2.9, TIE_ADVANCED: 2.85,
    TIE_DEFENDER: 2.2, X_WING: 2.9, Y_WING: 3.9, A_WING: 2.8, B_WING: 2.85, SHUTTLE: 2.7,
    GUN_BOAT: 0.4,   // a little under three TIEs long (no size in the original's table for it)
    // (sized beside this game's ISD and transports, which are smaller than life)
    FRIGATE: 0.2,       // about 120 long
    CARGO_FERRY: 0.25,  // the BFF-1 model, about 31 long
    ESCORT_SHUTTLE: 2.7,   // the Lambda shuttle's model: a modified Lambda, as the briefing says
    CONTAINER_TRANSPORT: 0.22,   // (the BFF-1 model stands in)
    NAV_BUOY: 1,
    LIGHT_CRUISER: 5.5,      // the Arquitens model stands in, about 150 long
    ASSAULT_TRANSPORT: 0.207, // the Gamma-class shuttle's model, 12.5 long: 1.95 of the shuttle, as in the original (3596 to 1842)
    CONTAINER: 2,            // about 12 long
    MINE: 1,                 // about 3 across
    Z_95: 0.32,              // about an X-wing's size (Daniel's Sketchfab model)
    CIVILIAN_SHUTTLE: 0.25,  // the Ministry-class shuttle's model, a Lambda's size
    PATROL_CRAFT: 4,         // about 40 long
    TUG: 0.7,                // about 2.6 long: its 9 m beside the TIE fighter
    MODULAR_CONVEYOR: 0.22,  // the Heraklon-class transport's model, about 60 long
    MOD_CORVETTE: 0.75,      // the Corellian Gunship's model, as long as the CR-90 (90)
    ESCORT_CARRIER: 5,       // about 110 long
    VSD: 16.5,               // about 170 long, to the ISD's 276 at its usual 40: the original's 900 m to 1600 m
};

const sum = (values) => values.reduce((a, b) => a + b, 0);
const TIE = ORIGINAL.TIE_FIGHTER;

// original units -> game units, anchored on the TIE/ln
export const DURABILITY_SCALE = 100 / TIE.hull;   // TIE hull 1000 -> 100
export const SPEED_SCALE = 0.6 / TIE.speed;       // TIE 100 MGLT -> 0.6
export const BASE_ROLL_SPEED = 0.009;             // TIE agility

const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;

// the game-unit stats for one craft type, or null for a type not in the table
export function shipStats(name) {
    const craft = ORIGINAL[name];
    if (!craft) return null;
    return {
        hull: Math.round(craft.hull * DURABILITY_SCALE),
        shields: Math.round(craft.shields * DURABILITY_SCALE),
        speed: round(craft.speed * SPEED_SCALE, 2),
        rollSpeed: round(BASE_ROLL_SPEED * sum(craft.turn) / sum(TIE.turn), 4),
        ...(SCALE[name] !== undefined ? { scale: SCALE[name] } : {}),
    };
}

// top speed in MGLT, from the original's table (not from the game's rounded
// speed, which loses too much for the slow capital ships)
export function mglt(name) {
    const craft = ORIGINAL[name];
    return craft ? Math.round(craft.speed / 2.25) : null;
}

// fills in the stats a ship config leaves out; explicit values win
export function withShipStats(config) {
    const stats = config && shipStats(config.name);
    if (!stats) return config;
    Object.keys(stats).forEach((key) => {
        if (config[key] === undefined) config[key] = stats[key];
    });
    return config;
}

// Laser damage per bolt, from the original's weapon table: rebel craft and the
// shuttle fire type 0x89 (250), Imperial fighters and transports fire type
// 0x8B (200). The damage is fixed when the bolt is fired: no fall-off with range.
const LASER = { REBEL: 250, IMPERIAL: 200 };
const LASER_TYPE = {
    TIE_FIGHTER: 'IMPERIAL', TIE_INTERCEPTOR: 'IMPERIAL', TIE_BOMBER: 'IMPERIAL',
    TIE_ADVANCED: 'IMPERIAL', TIE_DEFENDER: 'IMPERIAL', TRANSPORT: 'IMPERIAL', GUN_BOAT: 'IMPERIAL',
    X_WING: 'REBEL', Y_WING: 'REBEL', A_WING: 'REBEL', B_WING: 'REBEL', SHUTTLE: 'REBEL', CORVETTE: 'REBEL',
    FRIGATE: 'IMPERIAL', CARGO_FERRY: 'REBEL', ESCORT_SHUTTLE: 'REBEL', CONTAINER_TRANSPORT: 'REBEL',
    LIGHT_CRUISER: 'REBEL', ASSAULT_TRANSPORT: 'IMPERIAL', MINE: 'REBEL',
    Z_95: 'REBEL', CIVILIAN_SHUTTLE: 'REBEL', MODULAR_CONVEYOR: 'REBEL', MOD_CORVETTE: 'REBEL',
    PATROL_CRAFT: 'IMPERIAL', TUG: 'IMPERIAL', ESCORT_CARRIER: 'IMPERIAL',
};
export const DEFAULT_LASER_DAMAGE = 25;

// damage one laser bolt fired by this craft type does, in game units
export function laserDamage(shooterName) {
    const type = LASER_TYPE[shooterName];
    return type ? Math.round(LASER[type] * DURABILITY_SCALE) : DEFAULT_LASER_DAMAGE;
}

// The original sorts craft into size classes, and a hit on a big ship does
// less: a quarter for class 3 (corvettes, frigates, freighters), a sixteenth
// for classes 4 and 5 (Star Destroyers, cruisers, stations). Fighters, the
// shuttle (class 0) and transports (class 1) take full damage.
// (the academy's station is class 5; a bulk freighter class 3, a light one 1)
// (the frigate is class 3 with the corvettes; a cargo ferry 1, as the
// transports: one torpedo apiece, as Counter-Attack's 12 are meant for)
// (the light cruiser is a cruiser, class 4; an assault transport and a
// container class 1, as the transports)
// (Battle 2's, ours by the same rule: the VSD 4 with the ISD, the modified
// corvette and the escort carrier 3, the conveyor, patrol craft and tug 1)
// (6 is ours, for the Super Star Destroyer, twelve times an ISD's length. The
// original's craft table has one, 53 "Superstar", but only as a copy of the ISD
// (class 4, 15000 / 15000, 11.1 MGLT), in no mission and with no model; its
// classes end at the platforms' 5. A hit does a quarter of what it does to an ISD)
const SIZE_CLASS = { ISD: 4, EXECUTOR: 6, TRANSPORT: 1, PLATFORM: 5, FREIGHTER: 3, LITE_FREIGHTER: 1, CORVETTE: 3, FRIGATE: 3, CARGO_FERRY: 1, CONTAINER_TRANSPORT: 1,
    LIGHT_CRUISER: 4, ASSAULT_TRANSPORT: 1, CONTAINER: 1,
    VSD: 4, MOD_CORVETTE: 3, ESCORT_CARRIER: 3, MODULAR_CONVEYOR: 1, PATROL_CRAFT: 1, TUG: 1 };
const CLASS_DIVISOR = { 3: 4, 4: 16, 5: 16, 6: 64 };

// the original's size class: 0 fighters and shuttles, 1 transports, 3-5 capital ships (and our 6)
export function sizeClass(name) {
    return SIZE_CLASS[name] || 0;
}

// what any hit on a craft of this type is divided by (lasers and warheads alike)
export function sizeClassDivisor(targetName) {
    return CLASS_DIVISOR[SIZE_CLASS[targetName]] || 1;
}

// Starship turbolasers, the original's double-strength lasers: type 0x8C (400)
// for the Empire's, 0x8A (500) for the Rebels'. Rebel craft (LASER_TYPE)
// fire the Rebels' kind, everyone else, the ISD included, the Empire's.
const TURBOLASER = { REBEL: 500, IMPERIAL: 400 };

export function turbolaserDamage(shooterName) {
    return Math.round(TURBOLASER[LASER_TYPE[shooterName] === 'REBEL' ? 'REBEL' : 'IMPERIAL'] * DURABILITY_SCALE);
}

// damage one laser bolt from shooterName does to a craft of type targetName
// (weapon 'TURBOLASER' for a starship's heavy guns)
export function hitDamage(shooterName, targetName, weapon) {
    const damage = weapon === 'TURBOLASER' ? turbolaserDamage(shooterName) : laserDamage(shooterName);
    return damage / sizeClassDivisor(targetName);
}

// Shield recharge, from the original's once-a-second update (every 236 ticks
// of its 250 Hz clock). At the top power setting a craft gains 40 shield per
// update; the AI runs at that setting whenever its shields are low. Each
// side can charge to twice the craft's base strength. Only fighters,
// shuttles and transports (size classes 0 and 1) recharge: capital ships
// and stations do not.
export const SHIELD_RECHARGE_PER_SECOND = round(40 * DURABILITY_SCALE * 250 / 236, 2);
export const SHIELD_CAP_MULTIPLIER = 2;

// shield recharge per second for this craft type, in game units
export function shieldRecharge(name) {
    const stats = shipStats(name);
    if (!stats || stats.shields <= 0 || (SIZE_CLASS[name] || 0) > 1) return 0;
    return SHIELD_RECHARGE_PER_SECOND;
}

// Ramming another craft, from the original's collision code: each ship takes
// four times the other's size, up to 32766, divided by its own size class. The
// sizes are the original's own collision sizes.
const COLLISION_SIZE = {
    TIE_FIGHTER: 325, TIE_INTERCEPTOR: 391, TIE_BOMBER: 356, TIE_ADVANCED: 450, TIE_DEFENDER: 400,
    X_WING: 508, Y_WING: 651, A_WING: 391, B_WING: 680, SHUTTLE: 930, TRANSPORT: 600, ISD: 64000,
};
const MAX_RAM = 32766;

// most damage that being hit by rammerName does to targetName, in game units
export function ramDamage(rammerName, targetName) {
    const size = COLLISION_SIZE[rammerName] || COLLISION_SIZE.TIE_FIGHTER;
    return Math.min(MAX_RAM, size * 4) * DURABILITY_SCALE / sizeClassDivisor(targetName);
}

export function applyShipStats(configs = []) {
    configs.forEach(withShipStats);
    return configs;
}

// Ion cannons (the original's weapon type 0x8D) drain shields and then knock
// out systems instead of harming the hull: a craft is disabled once its
// systems have taken its threshold (the craft table's system-damage column,
// crafts.txt). The same column applies to laser damage in the original; here
// only ion bolts count against it.
const SYSTEMS = {
    X_WING: 700, Y_WING: 3000, A_WING: 500, B_WING: 4500, TIE_FIGHTER: 500, TIE_INTERCEPTOR: 1000,
    TIE_BOMBER: 1500, TIE_ADVANCED: 1250, GUN_BOAT: 2500, SHUTTLE: 2000, TRANSPORT: 3500,
    CORVETTE: 4000, ISD: 12500, PLATFORM: 6000, FRIGATE: 8000, CARGO_FERRY: 3000,
    ESCORT_SHUTTLE: 2000, CONTAINER_TRANSPORT: 2750, LIGHT_CRUISER: 12000, ASSAULT_TRANSPORT: 8000,
    CONTAINER: 400,
    Z_95: 500, CIVILIAN_SHUTTLE: 2000, PATROL_CRAFT: 2000, TUG: 400, MODULAR_CONVEYOR: 2500,
    MOD_CORVETTE: 4000, ESCORT_CARRIER: 8000, VSD: 8000,
};

// how much ion damage disables a craft of this type, in game units
export function systemThreshold(name) {
    return (SYSTEMS[name] || 1000) * DURABILITY_SCALE;
}

// How many hits an AI craft takes on one attack run before it breaks off: the
// original's attack run (laser and warhead runs alike) ends once the hits taken
// this pass reach the craft table's byte +0x14 (4 for most craft, the shuttle
// included; T-wing 2, R-41 3).
const RUN_HITS = { TIE_FIGHTER: 2, TIE_INTERCEPTOR: 2, TIE_BOMBER: 3, GUN_BOAT: 5 };

export function hitsToBreakOff(name) {
    return RUN_HITS[name] || 4;
}

// Whether a craft can leave by hyperspace: the craft table's byte +0x10, which
// the original's condition c20 checks before a craft may go home that way.
// Only the platforms (XQ1-6) and buoys have none in the original's table; a
// captured platform therefore stays where it is (Outpost D-34 Has Fallen).
// The TIE/ln, Interceptor and Bomber have none here either, as in the films:
// with their targets gone they stay in the fight or hold (FighterFSM), and
// never jump out. The TIE Advanced and Defender carry one. The tug has none
// in the original's table.
const NO_HYPERDRIVE = ['PLATFORM', 'NAV_BUOY', 'TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'CONTAINER', 'MINE', 'TUG'];

// the Star Destroyers: the Imperial and the Victory class
export const isStarDestroyer = name => name === 'ISD' || name === 'VSD';

export function hasHyperdrive(name) {
    return !NO_HYPERDRIVE.includes(name);
}
