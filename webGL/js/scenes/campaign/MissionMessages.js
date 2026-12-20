import { showToast } from "../../HUD/hud.js";

// A mission's radio messages, as the original's in-flight messages: each
// `{ text, when }` is shown once, when its trigger (missionTriggers.js) is
// met. Messages met together follow one another, GAP seconds apart, since a
// toast replaces the one before. A scene subject.
export const GAP = 4;

export default ({ messages = [], triggers }) => {
    const pending = messages.slice();
    const queue = [];
    let lastShown = -Infinity;

    function update(time) {
        for (let i = 0; i < pending.length; i++) {
            if (!triggers.met(pending[i].when)) continue;
            queue.push(pending.splice(i--, 1)[0].text);
        }
        if (queue.length > 0 && time - lastShown >= GAP) {
            lastShown = time;
            showToast(queue.shift());   // (and in the comms log)
        }
    }

    return { update };
};
