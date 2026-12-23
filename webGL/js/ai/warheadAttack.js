import { createWarheadLock, tooCloseToLaunch } from "../sceneSubjects/weapons/WarheadLock.js";
import { sizeClass } from "../data/shipStats.js";

// AI warhead use: the same lock-on as the player (see WarheadLock) — the
// target has to stay in the ship's sights for the full lock time — then one
// launch, homing at full lock quality, and a pause before the next.
//
// The pause is a design choice: the original's AI launch timing is not
// established, and without one a locked ship would empty its launchers in
// a second. Nor does it launch inside minLaunchRange: it keeps the lock and
// waits until it is far enough out.
const LAUNCH_INTERVAL_MS = 4000;
// an AI that has not tracked its target for this long starts its lock over
const STALE_MS = 500;

// perPass limits the warheads fired in one attack run (newPass starts the
// next) and gapMs is the pause between launches: fighters' runs at big
// ships fire a pair a pass, a second apart (also a design choice: emptying
// the launchers in one pass left the defenders no time to stop them).
// As the original's AI (ai_states c30: warheads for target classes 3-5, else
// lasers), a computer pilot launches only at the big ships: size class 3 and
// up. alsoAt(target) names others it may (our wingmen's torpedo runs on the
// cargo they are ordered to strike). Point defence (pointDefence.js) is apart.
export const WARHEAD_CLASS = 3;
export const warheadTarget = target => !!target && sizeClass(target.name) >= WARHEAD_CLASS;

export default function createWarheadAttack({ modelGroup, warheads, perPass = Infinity, gapMs = LAUNCH_INTERVAL_MS, alsoAt = () => false }) {
    const lock = createWarheadLock();
    let lastTick = null;
    let nextLaunch = 0;
    let firedThisPass = 0;

    // call every frame while the ship is attacking target; returns the launched warhead, if any
    function update(target) {
        if (!warheads || !(modelGroup.warheads > 0) || firedThisPass >= perPass) return null;
        if (!warheadTarget(target) && !alsoAt(target)) return null;
        const now = performance.now();
        const stale = lastTick === null || now - lastTick > STALE_MS;
        if (stale) lock.reset();
        const dt = stale ? 0 : (now - lastTick) / 1000;
        lastTick = now;

        const state = lock.update(dt, modelGroup, target);
        // (who it is locking on, for the threat warning: HUD/threatWarning.js)
        modelGroup.userData.warheadLock = { target, state, at: now };
        if (state !== 'locked' || now < nextLaunch || tooCloseToLaunch(modelGroup, target)) return null;
        nextLaunch = now + gapMs;
        firedThisPass++;
        return warheads.launch(modelGroup, target, lock.quality());
    }

    // the next attack run: perPass more
    function newPass() {
        firedThisPass = 0;
    }

    return { update, newPass, getState: () => lock.getState() };
}
