// The briefing map's plan, played out: each entry of a mission's
// briefing.timeline is a craft (or a group) flying a path of waypoints, from
// `start` for `duration` seconds, and the whole plan replays on a loop with a
// T+ clock, as the original's briefings do.
//
// timeline entry: { label, craft, side, path: [waypoint ids], start, duration, possible, until }
//   craft:    its model name (briefing.craft), so clicking it shows that craft
//   side:     player, friendly, enemy or neutral (its icon and colour)
//   possible: not yet seen: drawn dashed, fading in at its start
//   until:    gone from then on (destroyed, or jumped out), fading away
//   legs:     in place of path/start/duration, several moves one after
//             another: [{ path, start, duration }]; between them the craft
//             waits where the last one ended
//
// Everything here works on the map's own units (waypoint x and y, 0 to 1),
// so it can be checked without a canvas.

export const HOLD = 2.5;   // seconds the plan stays at its end before it starts again
const FADE = 0.8;          // seconds a possible craft takes to appear, or a lost one to go

export const legsOf = entry => entry.legs || [{ path: entry.path, start: entry.start, duration: entry.duration }];

// the plan's length: until the last craft gets where it is going, then a pause
export function loopLength(timeline) {
    return timeline.reduce((end, entry) => Math.max(end, entry.until || 0,
        ...legsOf(entry).map(leg => leg.start + leg.duration)), 0) + HOLD;
}

// where a craft is `share` (0 to 1) of the way along a path of waypoints, at
// an even speed across all its legs, and which way it is heading (radians,
// in the map's x/y)
export function pointAlong(path, waypoints, share) {
    const points = path.map(id => waypoints[id]).filter(Boolean);
    if (points.length === 0) return null;
    if (points.length === 1) return { x: points[0].x, y: points[0].y, angle: 0 };
    const legs = points.slice(1).map((point, i) => Math.hypot(point.x - points[i].x, point.y - points[i].y));
    const total = legs.reduce((a, b) => a + b, 0) || 1;
    let left = Math.min(1, Math.max(0, share)) * total;
    for (let i = 0; i < legs.length; i++) {
        const a = points[i], b = points[i + 1];
        if (left <= legs[i] || i === legs.length - 1) {
            const t = legs[i] ? Math.min(1, left / legs[i]) : 1;
            return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
        }
        left -= legs[i];
    }
    return null;
}

// every craft on the map at `seconds` into the plan: where it is, its
// heading, and how strongly to draw it. A craft waits at its first waypoint
// until its start (a possible one is hidden until then) and stays at its last.
export function timelineAt(timeline, waypointList, seconds) {
    const waypoints = {};
    waypointList.forEach(waypoint => { waypoints[waypoint.id] = waypoint; });
    const time = seconds % loopLength(timeline);
    return timeline.map(entry => {
        const legs = legsOf(entry);
        // the leg under way, or the last one done; before the first, its start
        const leg = legs.filter(each => each.start <= time).pop() || legs[0];
        const share = (time - leg.start) / leg.duration;
        const at = pointAlong(leg.path, waypoints, share);
        if (!at) return null;
        let alpha = 1;
        if (entry.possible) alpha = Math.min(1, Math.max(0, (time - legs[0].start) / FADE));
        if (entry.until !== undefined) alpha = Math.min(alpha, Math.max(0, 1 - (time - entry.until) / FADE));
        return { entry, ...at, alpha, moving: share > 0 && share < 1 };
    }).filter(icon => icon && icon.alpha > 0);
}

// T+mm:ss for the plan's clock
export function clockText(seconds) {
    const whole = Math.floor(seconds);
    return `T+${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

// the icon nearest a point on the map (in pixels), within `reach` pixels
export function iconNear(icons, x, y, width, height, reach = 14) {
    let best = null, bestDistance = reach;
    icons.forEach(icon => {
        const distance = Math.hypot(icon.x * width - x, icon.y * height - y);
        if (distance <= bestDistance) { best = icon; bestDistance = distance; }
    });
    return best;
}
