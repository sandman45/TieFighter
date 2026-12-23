// A mission's map: the scene's floor size, with the mission's own (`floor.size`)
// over it, and kept clear of its backdrop planet. The planet is scenery with no
// collision, so the map's height limit (size.z, half above the middle and half
// below) stops short of it: CLEARANCE above its top when it lies below, or
// below its bottom when it lies above.
export const PLANET_CLEARANCE = 100;

// a backdrop's planets: its `planet`, and any in `planets` (the mission builder's)
export const planetsOf = (backdrop = {}) => [backdrop.planet, ...(backdrop.planets || [])].filter(Boolean);

export function mapSize(base, mission = {}) {
    const size = { ...base, ...(mission.floor && mission.floor.size) };
    planetsOf(mission.backdrop).forEach(planet => {
        // (a distant one, Battle 1's Hoth, keeps its distance from the camera: never in reach)
        if(!planet.at || !planet.radius || planet.distant) return;
        const [, y] = planet.at;
        const gap = y < 0 ? -(y + planet.radius) : y - planet.radius;   // middle to its near side
        if(gap > PLANET_CLEARANCE) size.z = Math.min(size.z, 2 * (gap - PLANET_CLEARANCE));
    });
    return size;
}
