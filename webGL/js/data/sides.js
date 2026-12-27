// The sides in a battle and who is at war with whom, as the original's IFFs:
// the Empire, the Rebellion, and a battle's own sides (Battle 2's Dimok and
// Ripoblus, IFF 2 and 3, "coded blue in the CMD" and yellow). Any two
// different sides fight, unless one is NEUTRAL or the mission has them at
// peace: a truce (`setTruces`), which a trigger may end (MissionTruces), as
// the Ripoblus turn on us once their freighter Asbo is boarded. The Refugees
// (Battle 2 Mission 3's IFF 6) are the scientists fleeing that war.

export const SIDES = ['IMPERIAL', 'REBELLION', 'DIMOK', 'RIPOBLUS', 'REFUGEES', 'NEUTRAL'];

// each side's colour on the HUD and the briefing (the CMD's)
export const SIDE_COLOURS = {
    IMPERIAL: '#33ff66',
    REBELLION: '#ff3333',
    DIMOK: '#3fa9ff',
    RIPOBLUS: '#ffb020',
    REFUGEES: '#c58bff',
    NEUTRAL: '#ffdd33',
};

const key = (a, b) => [a, b].sort().join('|');
const truces = new Set();

// the pairs of sides at peace in this mission ([[a, b], ...]); a new mission
// starts from none
export function setTruces(pairs = []) {
    truces.clear();
    pairs.forEach(([a, b]) => truces.add(key(a, b)));
}

export function endTruce(a, b) {
    truces.delete(key(a, b));
}

export const atPeace = (a, b) => truces.has(key(a, b));

// would these two sides fire on each other?
export function hostile(a, b) {
    return !!a && !!b && a !== b && a !== 'NEUTRAL' && b !== 'NEUTRAL' && !atPeace(a, b);
}

// how a side stands to the player's: 'friendly', 'hostile' or 'neutral'
export function standing(side, playerSide = 'IMPERIAL') {
    if (!side) return 'neutral';
    if (side === playerSide) return 'friendly';
    return hostile(side, playerSide) ? 'hostile' : 'neutral';
}

// the lasers and sounds a side's craft use: the Empire's, or everyone else's
// (Rebel-built craft, the Dimok's and Ripoblus's included)
export const imperialMade = side => side === 'IMPERIAL';
