import { LENGTHS } from './battleScene.js';
import { hostile } from '../data/sides.js';

// The scene behind a custom mission's row in its list, as the battles' missions
// have (battleScene.js's `setting`), made from the mission itself: its home ship
// close by, its other big ships further off (an enemy's first), the player's
// flight going out under the home ship and back, the enemy's fighters, another
// flight of the player's side, its planet and its sun. The places are fixed and
// clear of each other whatever craft stand in them (a unit test flies it all).

const SMALL = 9;   // craft drawn up to this long fly about; longer ones stand on station

export const HOME = { at: [-30, 4, -60], heading: -20 };
export const STANDING = [   // for the others, in order; the heading of a friend, and of an enemy
    { at: [160, 5, -345], heading: -75, facing: 110 },
    { at: [75, 60, -625], heading: -60, facing: 160 },
    { at: [-185, 15, -265], heading: -15, facing: 200 },
];
// under the home ship, out between the others, over and back round its far side
const OUTBOUND = [
    [-25, -42, 120], [-30, -44, 30], [-15, -42, -110], [0, -20, -230], [18, 15, -345], [15, 60, -440],
    [-20, 82, -500], [-65, 65, -470], [-85, 20, -350], [-85, -25, -200], [-85, -44, -60], [-100, -42, 100], [-80, -42, 230], [-30, -42, 230],
];
const ENEMY_LOOP = { around: [115, 115, -425], radius: 110 };
const ESCORT_LOOP = { around: [-30, 66, -150], radius: 118 };

const DEFAULT_SKY = { color: 0x03040c, nebula: [0x3a2a78, 0x1c2a66] };
const DEFAULT_SUN = { color: 0xfff2dc, direction: [-0.8, 0.55, 0.6] };

// a colour darkened to `share` of itself
const dim = (color, share) => [16, 8, 0].reduce((sum, bits) => sum + (Math.round(((color >> bits) & 255) * share) << bits), 0);

export function customScene(mission = {}) {
    const ships = [...(mission.imperials || []), ...(mission.rebels || [])].filter(ship => LENGTHS[ship.name]);
    const player = ships.find(ship => ship.playerName) || mission.player || {};
    const side = player.faction || 'IMPERIAL';
    const enemy = ship => hostile(side, ship.faction || 'NEUTRAL');
    const dock = (mission.objectives || {}).dockDesignation;

    // the big ones: home first, then any enemy's, then by size
    const big = ships.filter(ship => LENGTHS[ship.name] > SMALL).sort((a, b) => LENGTHS[b.name] - LENGTHS[a.name]);
    const home = big.find(ship => ship.designation === dock) || big.find(ship => !enemy(ship));
    const others = big.filter(ship => ship !== home).sort((a, b) => enemy(b) - enemy(a));
    const station = (ship, at, heading) => ({
        model: ship.name, at, heading, ...(ship.name === 'CONTAINER' || ship.disabled ? { engines: false } : {}),
    });

    // the small ones: a flight of the player's craft, one of the enemy's, one of
    // the side's other craft
    const small = ships.filter(ship => LENGTHS[ship.name] <= SMALL);
    const flight = (name, most = 3) => Math.min(most, Math.max(1, small.filter(ship => ship.name === name).length));
    const foe = small.find(enemy);
    const friend = small.find(ship => !enemy(ship) && ship.name !== player.name);
    const own = LENGTHS[player.name] ? player.name : 'TIE_FIGHTER';
    const patrols = [{
        model: own, behaviour: 'patrol', count: flight(own), speed: 46, route: OUTBOUND,
        // (guns pick their targets by craft: none if both sides fly the same)
        ...(foe && foe.name !== own && !(friend && friend.name === foe.name) ? { fires: [foe.name] } : {}),
    }];
    if (foe) patrols.push({ model: foe.name, behaviour: 'patrol', count: flight(foe.name), speed: 26, ...ENEMY_LOOP });
    if (friend) patrols.push({ model: friend.name, behaviour: 'patrol', count: flight(friend.name), speed: 24, ...ESCORT_LOOP });

    const backdrop = mission.backdrop || {};
    const planet = [backdrop.planet, ...(backdrop.planets || [])].filter(Boolean)[0];
    return {
        sky: planet ? { color: dim(planet.color, 0.04), nebula: [dim(planet.color, 0.55), dim(planet.color, 0.3)] } : DEFAULT_SKY,
        sun: backdrop.sun ? { ...DEFAULT_SUN, color: backdrop.sun.color } : DEFAULT_SUN,
        ...(planet ? { planet: {
            color: planet.color, accent: planet.accent, atmosphere: planet.atmosphere, ...(planet.rings ? { rings: planet.rings } : {}),
            radius: 255, at: [-265, -140, -650],
        } } : {}),
        ships: [
            ...(home ? [station(home, HOME.at, HOME.heading)] : []),
            ...others.slice(0, STANDING.length).map((ship, i) => station(ship, STANDING[i].at, enemy(ship) ? STANDING[i].facing : STANDING[i].heading)),
            ...patrols,
        ],
    };
}
