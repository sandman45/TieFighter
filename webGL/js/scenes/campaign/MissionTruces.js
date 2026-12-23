import { setTruces, endTruce } from "../../data/sides.js";
import { showToast } from "../../HUD/hud.js";

// A mission's truces (sides.js): sides at peace as it starts, each until its
// trigger (missionTriggers.js) is met, as the original's IFF hostility
// changing mid-mission (Battle 2 Mission 1's Ripoblus, who turn on us once
// their freighter Asbo is boarded). `truces: [{ sides: [a, b], until, say }]`;
// `say` is shown when it ends. A scene subject.
export default ({ truces = [], triggers }) => {
    setTruces(truces.map(({ sides }) => sides));
    const pending = truces.filter(truce => truce.until);

    function update() {
        for (let i = 0; i < pending.length; i++) {
            const truce = pending[i];
            if (!triggers || !triggers.met(truce.until)) continue;
            endTruce(...truce.sides);
            if (truce.say) showToast(truce.say);
            pending.splice(i--, 1);
        }
    }

    return { update };
};
