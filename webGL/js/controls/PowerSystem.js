import { DURABILITY_SCALE } from "../data/shipStats.js";

// Laser and shield power settings, as the original TIE Fighter (1995) had
// them. Each setting runs 0-4 and starts at 2:
//   - 2 holds the charge where it is;
//   - 3 and 4 recharge, 1 and 0 drain (that energy goes to the engines);
//   - top speed is scaled by 1 + (6 - lasers - shields - beam) / 8, so every
//     step taken from lasers or shields adds an eighth of top speed, and every
//     step given to them costs an eighth (a sixteenth for the TIE Advanced).
// The original applies a step once per update, every 236 ticks of its 250 Hz
// clock; here the same amounts are spread smoothly over that time.

export const SETTING_MIN = 0;
export const SETTING_MAX = 4;
export const SETTING_DEFAULT = 2;
const BEAM_SETTING = 2;                     // no craft here carries a beam weapon
const UPDATE_SECONDS = 236 / 250;

// lasers: a charge of 0-127 per cannon, +2 per step above 2 per update, and a
// shot costs the player 4 from each cannon that fires
export const CANNON_CHARGE_MAX = 127;
export const CANNON_SHOT_COST = 4;
const CANNON_CHARGE_PER_STEP = 2 / UPDATE_SECONDS;

// shields: +20 per step above 2 per update (original units), up to the cap
export const SHIELD_PER_STEP = 20 * DURABILITY_SCALE / UPDATE_SECONDS;

export default ({ cannons = 2, hasShields = false, name = '' } = {}) => {
    let laserSetting = SETTING_DEFAULT;
    let shieldSetting = SETTING_DEFAULT;
    const maxCharge = cannons * CANNON_CHARGE_MAX;
    let charge = maxCharge;
    const speedStep = name === 'TIE_ADVANCED' ? 1 / 16 : 1 / 8;

    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const next = (setting) => (setting >= SETTING_MAX ? SETTING_MIN : setting + 1);

    // one key press steps a setting up, wrapping from 4 back to 0
    function cycleLaser() {
        laserSetting = next(laserSetting);
        return laserSetting;
    }

    // a craft without a shield generator keeps its shield setting at 2
    function cycleShield() {
        if (!hasShields) return null;
        shieldSetting = next(shieldSetting);
        return shieldSetting;
    }

    function speedFactor() {
        return 1 + (6 - laserSetting - shieldSetting - BEAM_SETTING) * speedStep;
    }

    // one volley fires every cannon
    function trySpendLaser() {
        const cost = cannons * CANNON_SHOT_COST;
        if (charge < cost) return false;
        charge -= cost;
        return true;
    }

    // advances by dt seconds; ship carries shields and shieldCap
    function update(dt, ship) {
        charge = clamp(charge + (laserSetting - 2) * CANNON_CHARGE_PER_STEP * cannons * dt, 0, maxCharge);
        if (hasShields && ship && ship.hull > 0) {
            ship.shields = clamp(ship.shields + (shieldSetting - 2) * SHIELD_PER_STEP * dt, 0, ship.shieldCap);
        }
    }

    return {
        cycleLaser,
        cycleShield,
        speedFactor,
        trySpendLaser,
        update,
        getLaserSetting: () => laserSetting,
        getShieldSetting: () => shieldSetting,
        hasShields: () => hasShields,
        getLaserCharge: () => charge,
        getMaxLaserCharge: () => maxCharge,
    };
};
