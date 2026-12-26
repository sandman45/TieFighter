// Who gives the briefings, as in the original: an unnamed flight officer the
// orders, and a hooded agent of the Secret Order what the Emperor wants besides
// (a briefing's `agent`: missionBriefing.js shows them in the officer's place on
// the SECONDARY OBJECTIVES page). Their portraits are the original's own.

// `posting`: the ship or station the pilot flies from
export const flightOfficer = (posting, speech) => ({
    name: 'FLIGHT OFFICER',
    rank: `IMPERIAL NAVY · ${posting}`,
    image: './images/impirials/flight-officer.png',
    speech,
});

export const secretOrder = speech => ({
    name: 'SECRET ORDER',
    rank: 'ENVOY OF THE EMPEROR',
    image: './images/impirials/secret-order.png',
    speech,
});
