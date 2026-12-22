// A computer-flown craft's power settings, as the original's AI sets them
// (Code 0x2CDD0, the once-a-second update over size classes 0 and 1: fighters,
// shuttles and transports; tie-formats.md, "Shield recharge" and "Laser charge"):
//   - shields: 4 below a quarter of the cap, 3 below the cap, 2 once full
//     (while the shield generator works; ModelLoader#regenShields recharges
//     by this setting, (setting - 2) x 20 a second in the original's units);
//   - lasers: 4 while the cannons' charge is below 32 (of 127), 3 below 96,
//     else 2; each setting above 2 adds 2 a second per cannon, and an AI shot
//     costs 1 (the player's 4: PowerSystem);
//   - speed: the same rule as the player's (Code 0x1FA6A), top speed x
//     (1 + (6 - lasers - shields - beam) / 8), a sixteenth for the TIE
//     Advanced, so a craft recharging hard is slower.
// Capital ships aren't in that update and keep every setting at 2.
// (The charge is kept as the cannons' average: AI craft fire them linked.)

import { sizeClass } from '../data/shipStats.js';

const UPDATE_SECONDS = 236 / 250;
export const AI_CHARGE_MAX = 127;
export const AI_SHOT_COST = 1;
const CHARGE_PER_STEP = 2 / UPDATE_SECONDS;   // per second, per setting above 2
const BEAM_SETTING = 2;

export const laserSettingFor = charge => (charge < 32 ? 4 : charge < 96 ? 3 : 2);
export function shieldSettingFor(ship) {
    const cap = ship.shieldCap;
    if(!(ship.shieldRechargeRate > 0) || !(cap > 0) || ship.ionDamage > 0) return 2;
    return ship.shields < cap / 4 ? 4 : ship.shields < cap ? 3 : 2;
}

// null for a craft outside the original's power update (capital ships)
export function createAiPower(ship) {
    if(sizeClass(ship.name) > 1) return null;
    const speedStep = ship.name === 'TIE_ADVANCED' ? 1 / 16 : 1 / 8;
    let charge = AI_CHARGE_MAX;
    let laser = 2, shield = 2;
    let untilChoice = 0;

    function update(seconds) {
        // the settings are picked once an update, as the original's AI does
        untilChoice -= seconds;
        if(untilChoice <= 0) {
            untilChoice += UPDATE_SECONDS;
            laser = laserSettingFor(charge);
            shield = shieldSettingFor(ship);
        }
        charge = Math.min(AI_CHARGE_MAX, Math.max(0, charge + (laser - 2) * CHARGE_PER_STEP * seconds));
    }

    // one linked volley; false (no shot) with the cannons drained
    function trySpend() {
        if(charge < AI_SHOT_COST) return false;
        charge -= AI_SHOT_COST;
        return true;
    }

    return {
        update,
        trySpend,
        speedFactor: () => 1 + (6 - laser - shield - BEAM_SETTING) * speedStep,
        laserSetting: () => laser,
        shieldSetting: () => shield,
        charge: () => charge,
    };
}
