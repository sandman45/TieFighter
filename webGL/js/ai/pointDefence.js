// Point defence, as the original's AI has it (ai_states c08): a craft whose
// launchers hold missiles (concussion 0x90 or advanced 0x95) aims one at the
// nearest warhead homing on it that no missile is already after. Torpedoes and
// bombs are never used this way. Only computer-flown craft: the player shoots
// their own down (I targets an incoming warhead).
//
// Not fighters: the original runs c08 only in the AI states of the starship
// and wait orders (states 54-66, orders 19-29), never in a fighter's attack
// or dogfight states, so a fighter on the attack never shoots warheads down.
// Here that is the craft flying a flight plan (ModelLoader#pilotFor 'craft'),
// and never a starfighter, whatever its orders (a B-wing given a route in the
// mission builder still doesn't).
export const STARFIGHTERS = ['TIE_FIGHTER', 'TIE_INTERCEPTOR', 'TIE_BOMBER', 'TIE_ADVANCED', 'TIE_DEFENDER', 'GUN_BOAT',
    'X_WING', 'Y_WING', 'A_WING', 'B_WING', 'Z_95'];
export const defendsAgainstWarheads = (pilot, name) => pilot === 'craft' && !STARFIGHTERS.includes(name);

const MISSILES = ['MISSILE', 'ADV_MISSILE'];
// it fires once the warhead is this close, and not when it is nearer than
// this: too late to meet it
const RANGE = [40, 400];
// a lock good enough to turn with it (the original fires with its own lock)
const QUALITY = 5;
// between two launches, in steps (a pair of launchers fires one at a time)
const REST = 30;

export function createPointDefence({ modelGroup, warheads }) {
    const covered = new WeakSet();   // warheads a missile of ours is already after
    let rest = 0;

    function update() {
        if(rest > 0) { rest--; return; }
        if(!warheads || !warheads.homingOn || !MISSILES.includes(modelGroup.warheadType)) return;
        if(!(modelGroup.warheads > 0) || !(modelGroup.hull > 0) || modelGroup.disabled
            || modelGroup.arrived === false || modelGroup.jumping) return;
        const threat = warheads.homingOn(modelGroup).find(w => {
            const range = w.mesh.position.distanceTo(modelGroup.position);
            return !covered.has(w) && range >= RANGE[0] && range <= RANGE[1];
        });
        if(!threat) return;
        if(warheads.launch(modelGroup, threat.mesh, QUALITY)) {
            covered.add(threat);
            rest = REST;
        }
    }

    return { update };
}
