import { createWarheadLock, tooCloseToLaunch } from "../sceneSubjects/weapons/WarheadLock.js";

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

export default function createWarheadAttack({ modelGroup, warheads }) {
    const lock = createWarheadLock();
    let lastTick = null;
    let nextLaunch = 0;

    // call every frame while the ship is attacking target; returns the launched warhead, if any
    function update(target) {
        if (!warheads || !(modelGroup.warheads > 0)) return null;
        const now = performance.now();
        if (lastTick === null || now - lastTick > STALE_MS) lock.reset();
        const dt = lastTick === null ? 0 : Math.min(now - lastTick, STALE_MS) / 1000;
        lastTick = now;

        const state = lock.update(dt, modelGroup, target);
        if (state !== 'locked' || now < nextLaunch || tooCloseToLaunch(modelGroup, target)) return null;
        nextLaunch = now + LAUNCH_INTERVAL_MS;
        return warheads.launch(modelGroup, target, lock.quality());
    }

    return { update, getState: () => lock.getState() };
}
