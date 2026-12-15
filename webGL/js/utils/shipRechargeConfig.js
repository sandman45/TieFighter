import { shieldRecharge } from "../data/shipStats.js";

// Shield recharge per second at the top power setting: the same for every
// shielded small craft, none for capital ships (see js/data/shipStats.js).
// Laser charge is handled by the player's power settings (controls/PowerSystem.js).
export function resolveShieldRechargeRate(modelConfiguration) {
    if (modelConfiguration.shieldRechargeRate !== undefined) return modelConfiguration.shieldRechargeRate;
    return shieldRecharge(modelConfiguration.name);
}
