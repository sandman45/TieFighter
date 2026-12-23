// Warheads (concussion missiles and proton torpedoes), from the original
// TIE Fighter (1995, CD edition). The numbers come from its weapon tables and
// from the code that locks on, fires and steers them; see the comments by
// each value. Units are converted the same way as shipStats.js.
//
// The original runs on a 250 Hz clock and treats 236 ticks as one second,
// so its "seconds" are 0.944 real seconds. Every time below is converted.

import { DURABILITY_SCALE, SPEED_SCALE, sizeClass, sizeClassDivisor } from './shipStats.js';

export const GAME_SECOND = 236 / 250;   // real seconds in one of the original's seconds
const FRAME_RATE = 60;                  // ships and bolts move per frame, tuned at 60 fps
const ANGLE_UNIT = (2 * Math.PI) / 65536;

// damage and speed: tables 0xC531A and 0xC534A; lifetime in the original's
// seconds: 0xC537A. turn[q] and slow[q] are indexed by lock quality 0-6:
// turn is how far the warhead can turn per second (65536 = a full circle,
// table 0xC57C4), slow is how much speed it sheds per second while the
// target is outside that turn (table 0xC580A). factor scales the craft's
// per-launcher warhead count (table 0xC18A2).
export const WARHEADS = {
    MISSILE: {
        label: 'CONCUSSION MISSILE', damage: 3000, speed: 500, life: 30, factor: 1.0,
        turn: [0, 1024, 2048, 3072, 5120, 7168, 9216],
        slow: [0, 50, 100, 200, 300, 400, 500],
    },
    TORPEDO: {
        label: 'PROTON TORPEDO', damage: 10000, speed: 250, life: 60, factor: 0.75,
        turn: [0, 512, 1024, 2048, 3072, 4608, 6144],
        slow: [0, 25, 50, 100, 150, 200, 250],
    },
    ADV_MISSILE: {
        label: 'ADVANCED MISSILE', damage: 6000, speed: 600, life: 25, factor: 1.0,
        turn: [0, 2048, 4096, 5120, 10240, 14336, 18432],
        slow: [0, 100, 200, 400, 600, 800, 1000],
    },
    ADV_TORPEDO: {
        label: 'ADVANCED TORPEDO', damage: 15000, speed: 300, life: 50, factor: 0.75,
        turn: [0, 1024, 2048, 3072, 5120, 7168, 9216],
        slow: [0, 50, 100, 200, 300, 400, 500],
    },
    // the heavy rocket (0x97): damage, speed and factor from the tables; its
    // lifetime and homing are not decoded, so the torpedo's (ours)
    HEAVY_ROCKET: {
        label: 'HEAVY ROCKET', damage: 35000, speed: 175, life: 60, factor: 0.5,
        turn: [0, 512, 1024, 2048, 3072, 4608, 6144],
        slow: [0, 25, 50, 100, 150, 200, 250],
    },
};

// a warhead never slows below this while turning (original speed units)
const MIN_SPEED = 200;

// Launchers per craft: the count is the warhead hardpoints in the craft's
// model, perLauncher is craft-table byte +0x47, and type is what the craft
// carries when a mission does not choose (craft-table +0x3F; the Advanced
// and Defender have missile launchers in their models). The TIE Fighter,
// TIE Interceptor and shuttle carry none.
const LAUNCHERS = {
    X_WING:       { launchers: 2, perLauncher: 3, type: 'TORPEDO' },
    Y_WING:       { launchers: 2, perLauncher: 4, type: 'TORPEDO' },
    A_WING:       { launchers: 2, perLauncher: 6, type: 'MISSILE' },
    B_WING:       { launchers: 2, perLauncher: 6, type: 'TORPEDO' },
    TIE_BOMBER:   { launchers: 2, perLauncher: 4, type: 'TORPEDO' },
    TIE_ADVANCED: { launchers: 2, perLauncher: 4, type: 'MISSILE' },
    TIE_DEFENDER: { launchers: 2, perLauncher: 4, type: 'MISSILE' },
    // not read from the craft table: the manual's 16 concussion missiles
    GUN_BOAT:     { launchers: 2, perLauncher: 8, type: 'MISSILE' },
};

// What a craft carries. `requested` is the ship config's `warhead` (as a
// mission's flight group chooses it in the original): a WARHEADS key, or
// null / 'NONE' for none; left out, the craft's own default is used.
// A craft without launchers never carries any, unless the mission fits
// some: `fitted` ({ launchers, perLauncher }), as Red Alert's TIE Fighters
// carry 2 concussion-missile launchers of 2 missiles each.
export function warheadLoadout(craftName, requested, fitted) {
    const launcher = fitted ? { type: 'MISSILE', ...fitted } : LAUNCHERS[craftName];
    if (!launcher) return { type: null, count: 0 };
    const type = requested === undefined ? launcher.type : requested;
    const warhead = WARHEADS[type];
    if (!warhead) return { type: null, count: 0 };
    const perLauncher = Math.max(1, Math.round(launcher.perLauncher * warhead.factor));
    return { type, count: launcher.launchers * perLauncher };
}

// Lock-on (0x2CDD0): the lock builds while the target is in the sights and
// in range, drains at the same rate when it is not, and is complete after 5
// of the original's seconds. Quality, kept by the warhead when it is fired,
// is the whole seconds of lock, at most 6 — so a full lock gives 5.
export const LOCK_SECONDS = 5 * GAME_SECOND;

export function lockQuality(lockSeconds) {
    return Math.max(0, Math.min(6, Math.floor(lockSeconds / GAME_SECOND + 1e-6)));
}

// Lock range: 101,805 units for small craft and 244,332 for capital ships in
// the original, converted through the TIE's length (566 there, 1.98 here).
const TIE_LENGTH_RATIO = 1.98 / 566;
export const LOCK_RANGE_SMALL = Math.round(101805 * TIE_LENGTH_RATIO);
export const LOCK_RANGE_LARGE = Math.round(244332 * TIE_LENGTH_RATIO);
// ours: transports and freighters (size class 1 and up, below the capital
// ships) lock from further out than a fighter, so a bomber can lock on
// outside their turrets' reach (the original's small-craft range, 356, made
// every run a close one)
export const LOCK_RANGE_MEDIUM = 600;
// ours: the player's missiles lock on fighters and shuttles from 500, where
// the original's 356 left too little time to hold a dogfighting craft in the
// sights for a lock; computer pilots keep the original's
export const PLAYER_LOCK_RANGE_SMALL = 500;

export function lockRange(targetName) {
    if (sizeClassDivisor(targetName) > 1) return LOCK_RANGE_LARGE;
    return sizeClass(targetName) >= 1 ? LOCK_RANGE_MEDIUM : LOCK_RANGE_SMALL;
}

// Too close to launch: nobody fires a warhead at a target nearer than this,
// measured to the nearest side of its bounds. The original's AI breaks off a
// warhead run inside 0x1400-0x2800 of a fighter and 0x2000-0x4000 of a
// capital ship (0x3A364), and its player has no limit. These distances are
// this game's own, longer than those (about 18-57 here), because its ships
// are scaled differently, and they hold for the player as well.
export const MIN_LAUNCH_RANGE_SMALL = 50;    // fighters and shuttles (was 100: too far to close in for a missile)
export const MIN_LAUNCH_RANGE_LARGE = 150;   // transports and capital ships

export function minLaunchRange(targetName) {
    return sizeClass(targetName) >= 1 ? MIN_LAUNCH_RANGE_LARGE : MIN_LAUNCH_RANGE_SMALL;
}

// In the sights (0x60080): ahead, and the target's centre within three times
// its own apparent radius of the boresight (never tighter than 9/256 rad,
// about 2 degrees), and inside the forward view (about 21 degrees).
export const MIN_LOCK_CONE = 9 / 256;
const MAX_LOCK_CONE = 0x65 / 256;
export const MEDIUM_LOCK_CONE = 0.1;

export function lockCone(radius, distance, targetName) {
    // ours: transports and freighters (below the capital ships, which are big
    // enough to fill the cone) lock within about 6 degrees at any range, so the
    // lock builds from LOCK_RANGE_MEDIUM without holding them dead centre
    const least = targetName && sizeClass(targetName) >= 1 ? MEDIUM_LOCK_CONE : MIN_LOCK_CONE;
    return Math.min(MAX_LOCK_CONE, Math.max(least, 3 * radius / distance));
}

// per-frame values for the game, from the original's per-second ones
export function warheadSpeed(type) {
    return WARHEADS[type].speed * SPEED_SCALE;
}

export function warheadMinSpeed() {
    return MIN_SPEED * SPEED_SCALE;
}

export function warheadTurnPerFrame(type, quality) {
    return WARHEADS[type].turn[quality] * ANGLE_UNIT / GAME_SECOND / FRAME_RATE;
}

export function warheadSlowPerFrame(type, quality) {
    return WARHEADS[type].slow[quality] * SPEED_SCALE / GAME_SECOND / FRAME_RATE;
}

export function warheadLifetime(type) {
    return WARHEADS[type].life * GAME_SECOND;
}

// damage one warhead does to a craft of type targetName, after the size-class divisor
export function warheadDamage(type, targetName) {
    return WARHEADS[type].damage * DURABILITY_SCALE / sizeClassDivisor(targetName);
}
