// The campaign: the original game's battles in order, each a run of missions
// (Rea/Sources/tiefighter/tie-missions.md lists them). A mission with a `key`
// is playable: the key names its configuration in campaign.js. The rest are
// shown as coming soon.
//
// place: the battle's location, where the original names one.
// system: where the battle sits on the galaxy map (GalaxyMap.js), and its colour.
// setting: the scene behind its mission list (battleScene.js describes it).
// prologue: comes before Battle 1 and has no battle number (the flight academy).

const battles = [
    {
        // Skystrike Academy (Star Wars Rebels): the Empire's TIE pilot school,
        // a station in the upper atmosphere of Montross. Flight training
        // before the campaign; Battle 1 opens once it is done.
        id: 'P', prologue: true, title: 'SKYSTRIKE ACADEMY', place: 'MONTROSS',
        summary: 'Earn your wings at the Empire\'s flight academy above Montross.',
        system: { color: 0xffc070 },
        setting: {   // the academy station over Montross, cadets on a training circuit, a bomber flight
            sky: { color: 0x0a0604, nebula: [0x8a4a22, 0x4a2a18] },
            sun: { color: 0xfff0d8, direction: [0.8, 0.6, 0.4] },
            planet: { color: 0xc2703a, accent: 0xe8b070, radius: 300, at: [120, -330, -520], atmosphere: 0xffb070 },
            ships: [
                { model: 'PLATFORM', at: [-30, 0, -60], heading: 20 },
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 30, around: [-30, 12, -60], radius: 120 },
                { model: 'TIE_BOMBER', behaviour: 'patrol', count: 2, speed: 22, around: [40, 40, -200], radius: 90 },
            ],
        },
        missions: [
            { title: 'Flight Course', craft: 'TIE FIGHTER', key: 'missionAcademyCourse' },
            { title: 'Target Practice', craft: 'TIE FIGHTER', key: 'missionAcademyGunnery' },
            { title: 'Power Management', craft: 'TIE FIGHTER', key: 'missionAcademyPower' },
            { title: 'Warheads', craft: 'TIE BOMBER', key: 'missionAcademyWarheads' },
            { title: 'Inspect and Dock', craft: 'TIE FIGHTER', key: 'missionAcademyInspection' },
            { title: 'Combat Exam', craft: 'TIE FIGHTER', key: 'missionAcademyExam' },
        ],
    },
    {
        id: 'B1', title: 'AFTERMATH OF HOTH', place: 'JAVIN SECTOR',
        summary: 'Pursue Rebels fleeing from Hoth.',
        system: { color: 0x66aaff },
        setting: {   // the Javin sector checkpoint: the Star Destroyer, Rebel transports fleeing Hoth, a TIE patrol
            sky: { color: 0x02050c, nebula: [0x2a4a88, 0x1a2f5a] },
            sun: { color: 0xe8f0ff, direction: [-1, 0.5, 0.6] },
            planet: { color: 0x9fb4c8, accent: 0xe6eef6, radius: 260, at: [-260, -120, -620], atmosphere: 0x88bbff },
            ships: [
                { model: 'ISD', at: [-25, -8, -40], heading: -30 },
                // fleeing Hoth: noses away from the planet, engines toward it
                { model: 'TRANSPORT', at: [120, 30, -260], heading: -110 },
                { model: 'TRANSPORT', at: [150, 18, -300], heading: -110 },
                // out past the transports, round behind them and back under the Star Destroyer
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, speed: 34, route: [
                    [-20, 14, 70], [40, 22, -30], [105, 40, -190], [175, 36, -290], [185, 14, -345],
                    [120, 0, -320], [65, -22, -170], [10, -40, -45], [-45, -22, 45],
                ] },
            ],
        },
        missions: [
            { title: 'Patrol Jump Point D-34', craft: 'TIE FIGHTER', key: 'missionOne' },
            { title: 'Red Alert', craft: 'TIE FIGHTER', key: 'missionRedAlert' },
            { title: 'Counter-Attack', craft: 'TIE BOMBER' },
            { title: 'Outpost D-34 Has Fallen', craft: 'TIE INTERCEPTOR' },
            { title: 'Attack Rebel Lt. Cruiser', craft: 'ASSAULT GUNBOAT' },
            { title: 'Destroy the Lulsla', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B2', title: 'THE SEPAN CIVIL WAR', place: 'SEPAN SYSTEM',
        summary: 'End a prolonged civil war.',
        system: { color: 0xffaa55 },
        setting: {   // Sepan: a desert world, the fleet and a corvette, Interceptors on patrol
            sky: { color: 0x0a0604, nebula: [0x8a4a1a, 0x5a2a10] },
            sun: { color: 0xffd8a8, direction: [1, 0.4, 0.3] },
            planet: { color: 0xc8823c, accent: 0xe8c080, radius: 300, at: [240, -160, -700], atmosphere: 0xffaa66 },
            ships: [
                { model: 'ISD', at: [-30, -10, -60], heading: -15 },
                { model: 'CORVETTE', at: [80, 20, -150], heading: 120 },
                { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, around: [0, 15, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Respond to S.O.S.', craft: 'TIE FIGHTER' },
            { title: 'Intercept Attack', craft: 'TIE BOMBER' },
            { title: 'Rescue War Refugees', craft: 'TIE INTERCEPTOR' },
            { title: 'Capture Enemies', craft: 'ASSAULT GUNBOAT' },
            { title: 'Guard Resupply', craft: 'TIE FIGHTER' },
        ],
    },
    {
        id: 'B3', title: 'BATTLE ON THE FRONTIER', place: 'THE FRONTIER',
        summary: 'Establish a new Imperial base.',
        system: { color: 0x88ffcc },
        setting: {   // the Frontier: deep space, space station NL-1 and its supply freighters
            sky: { color: 0x020807, nebula: [0x1a7a66, 0x104a50] },
            sun: { color: 0xd8fff0, direction: [-0.6, 0.8, 0.5] },
            planet: { color: 0x3a5a58, accent: 0x6a8a80, radius: 90, at: [-300, 120, -700] },
            ships: [
                { model: 'PLATFORM', at: [-20, -5, -40], heading: 20 },
                { model: 'FREIGHTER', at: [90, 25, -120], heading: 80 },
                { model: 'TIE_BOMBER', behaviour: 'patrol', count: 3, around: [0, 10, 50], radius: 55 },
            ],
        },
        missions: [
            { title: 'Load Base Equipment', craft: 'TIE BOMBER' },
            { title: 'Destroy Pirate Outpost', craft: 'TIE BOMBER' },
            { title: 'Hold Position', craft: 'TIE FIGHTER' },
            { title: 'Guard Space Station NL-1', craft: 'ASSAULT GUNBOAT' },
            { title: 'Thrawn Inspects NL-1', craft: 'TIE BOMBER' },
            { title: 'Wait for Relief Forces', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B4', title: 'CONFLICT AT MYLOK IV', place: 'MYLOK IV',
        summary: 'Battle pirates in the Outer Rim.',
        system: { color: 0xff7755 },
        setting: {   // Mylok IV: a red world, pirate freighters and a corvette
            sky: { color: 0x0a0303, nebula: [0x7a2a1a, 0x4a1a2a] },
            sun: { color: 0xffc8b0, direction: [-1, 0.3, 0.6] },
            planet: { color: 0x8a3a24, accent: 0xc87a4a, radius: 280, at: [-200, -150, -650], atmosphere: 0xff6644 },
            ships: [
                { model: 'CORVETTE', at: [-30, 0, -40], heading: -40 },
                { model: 'FREIGHTER', at: [70, 10, -110], heading: 60 },
                { model: 'LITE_FREIGHTER', at: [40, 30, -20], heading: 100 },
                { model: 'TIE_FIGHTER', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Escort Convoy', craft: 'TIE FIGHTER' },
            { title: 'Attack the Nharwaak', craft: 'TIE BOMBER' },
            { title: 'Defend Tech Center', craft: 'TIE BOMBER' },
            { title: 'Diplomatic Meeting', craft: 'TIE INTERCEPTOR' },
            { title: 'Rebel Arms Deal', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B5', title: 'BATTLE FOR HONOR',
        summary: 'Capture a defecting officer.',
        system: { color: 0xcc88ff },
        setting: {   // a Rebel frigate in a violet nebula, Assault Gunboats closing in
            sky: { color: 0x06030a, nebula: [0x6a2a9a, 0x3a1a6a, 0x8a3a7a] },
            sun: { color: 0xf0e0ff, direction: [1, 0.6, 0.4] },
            ships: [
                { model: 'FRIGATE', at: [-20, -5, -60], heading: 60 },
                { model: 'ISD', at: [180, 40, -420], heading: -60 },
                { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, around: [0, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Mineclearing', craft: 'TIE INTERCEPTOR' },
            { title: 'Assault Gunboat Recon', craft: 'ASSAULT GUNBOAT' },
            { title: 'Convoy Attack', craft: 'ASSAULT GUNBOAT' },
            { title: 'Tactical Superiority', craft: 'TIE ADVANCED' },
            { title: 'Capture Harkov', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B6', title: 'ARMS RACE',
        summary: 'Zaarin builds new technology.',
        system: { color: 0xffdd66 },
        setting: {   // Zaarin's research platform and its TIE Advanced prototypes
            sky: { color: 0x0a0802, nebula: [0x8a6a1a, 0x5a4a10] },
            sun: { color: 0xfff0c0, direction: [-0.8, 0.6, 0.5] },
            planet: { color: 0x6a5a30, accent: 0xa89058, radius: 180, at: [260, -100, -620], atmosphere: 0xffdd88, rings: 0xc8b080 },
            ships: [
                { model: 'PLATFORM', at: [-25, -5, -50], heading: -10 },
                { model: 'TRANSPORT', at: [80, 25, -130], heading: 100 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Protect Prototypes', craft: 'TIE ADVANCED' },
            { title: 'Prevent Rebel Ambush', craft: 'TIE ADVANCED' },
            { title: 'Convoy Escort', craft: 'ASSAULT GUNBOAT' },
            { title: 'Punitive Raid', craft: 'ASSAULT GUNBOAT' },
        ],
    },
    {
        id: 'B7', title: 'TREACHERY AT OTTEGA', place: 'OTTEGA SYSTEM',
        summary: 'Stop a revolt by rogue Imperials.',
        system: { color: 0xff5566 },
        setting: {   // Ottega: Imperial against Imperial
            sky: { color: 0x0a0204, nebula: [0x9a1a2a, 0x5a1020] },
            sun: { color: 0xffd0d0, direction: [0.8, 0.5, 0.6] },
            planet: { color: 0x5a2a30, accent: 0x9a5a50, radius: 240, at: [-260, -140, -640], atmosphere: 0xff5566 },
            ships: [
                { model: 'ISD', at: [-40, -10, -50], heading: -50 },
                { model: 'ISD', at: [160, 30, -420], heading: 130 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, around: [10, 12, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Trap the Protector', craft: 'TIE ADVANCED' },
            { title: 'Destroy the Akaga', craft: 'TIE ADVANCED' },
            { title: 'Retribution', craft: 'TIE ADVANCED' },
            { title: 'TIE Defender', craft: 'TIE DEFENDER' },
            { title: 'Save the Emperor', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B8', title: 'STRATEGIC WARFARE',
        summary: 'Zaarin attempts sabotage.',
        system: { color: 0x66ddff },
        setting: {   // a TIE Advanced plant under threat of sabotage
            sky: { color: 0x02070a, nebula: [0x1a6a8a, 0x104a6a] },
            sun: { color: 0xe0f8ff, direction: [-1, 0.4, 0.4] },
            planet: { color: 0x2a4a5a, accent: 0x5a8aa0, radius: 220, at: [240, -130, -640], atmosphere: 0x66ddff },
            ships: [
                { model: 'PLATFORM', at: [-20, -5, -50], heading: 30 },
                { model: 'FREIGHTER', at: [-120, 30, -200], heading: -70 },
                { model: 'TIE_DEFENDER', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Evacuate TIE Advanced Plants', craft: 'TIE DEFENDER' },
            { title: 'Save TIE Advanced Factory', craft: 'TIE DEFENDER' },
            { title: 'Secure TIE Advanced Plant', craft: 'TIE DEFENDER' },
            { title: 'Supply TIE Advanced Plant', craft: 'TIE DEFENDER' },
            { title: 'Capture Mag Pulse Weapon', craft: 'TIE DEFENDER' },
            { title: 'Trapped', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B9', title: 'T/D TECHNOLOGY',
        summary: 'Secure TIE Defender technology.',
        system: { color: 0xaaff66 },
        setting: {   // the TIE Defender platform, held against all comers
            sky: { color: 0x040a02, nebula: [0x4a8a1a, 0x2a5a10] },
            sun: { color: 0xf0ffe0, direction: [0.9, 0.6, 0.4] },
            planet: { color: 0x3a5a2a, accent: 0x7a9a4a, radius: 200, at: [-250, -120, -640], atmosphere: 0xaaff66 },
            ships: [
                { model: 'PLATFORM', at: [-15, -5, -50], heading: -20 },
                { model: 'CORVETTE', at: [90, 20, -140], heading: 110 },
                { model: 'TIE_DEFENDER', behaviour: 'patrol', count: 3, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Capture Platform', craft: 'TIE DEFENDER' },
            { title: 'Hold Platform', craft: 'TIE DEFENDER' },
            { title: 'Protect Evacuation', craft: 'TIE DEFENDER' },
            { title: 'Escort to Rendezvous', craft: 'TIE DEFENDER' },
            { title: 'Trapped by Pirates!', craft: 'TIE DEFENDER' },
            { title: 'Transfer Prototypes', craft: 'TIE DEFENDER' },
        ],
    },
    {
        id: 'B10', title: 'NEW THREATS',
        summary: 'Counter-attack!',
        system: { color: 0xff9944 },
        setting: {   // counter-attack: a Rebel frigate and corvette under the gunboats' guns
            sky: { color: 0x0a0602, nebula: [0x8a4a10, 0x6a2a10] },
            sun: { color: 0xffe0c0, direction: [-0.9, 0.5, 0.5] },
            planet: { color: 0x7a5a3a, accent: 0xb08a5a, radius: 260, at: [230, -170, -680] },
            ships: [
                { model: 'FRIGATE', at: [-25, -5, -70], heading: 50 },
                { model: 'CORVETTE', at: [70, 15, -150], heading: 40 },
                { model: 'GUN_BOAT', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Ransom', craft: 'ASSAULT GUNBOAT' },
            { title: 'Rescue', craft: 'ASSAULT GUNBOAT' },
            { title: 'Under the Gun', craft: 'TIE ADVANCED' },
            { title: 'Missile Boat Diplomacy', craft: 'MISSILE BOAT' },
            { title: 'Rebel Assault', craft: 'MISSILE BOAT' },
            { title: 'Eliminate TIE Defender Factory', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B11', title: 'HUNT FOR ZAARIN',
        summary: 'Thrawn seeks the traitor Zaarin.',
        system: { color: 0x9999ff },
        setting: {   // the hunt for Zaarin: a convoy under the Star Destroyer's watch
            sky: { color: 0x04040c, nebula: [0x3a3a9a, 0x2a2a6a] },
            sun: { color: 0xe8e8ff, direction: [0.8, 0.5, 0.5] },
            planet: { color: 0x3a3a6a, accent: 0x7a7ab0, radius: 230, at: [-250, -130, -650], atmosphere: 0x9999ff },
            ships: [
                { model: 'ISD', at: [-30, -10, -60], heading: -25 },
                { model: 'FREIGHTER', at: [90, 20, -150], heading: 95 },
                { model: 'FREIGHTER', at: [130, 30, -210], heading: 95 },
                { model: 'TIE_INTERCEPTOR', behaviour: 'patrol', count: 3, around: [0, 12, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Intercept Convoy', craft: 'MISSILE BOAT' },
            { title: 'Preemptive Strike!', craft: 'MISSILE BOAT' },
            { title: 'Bait and Switch', craft: 'MISSILE BOAT' },
            { title: 'An Unexpected Attack', craft: 'MISSILE BOAT' },
            { title: 'The Real Thing', craft: 'MISSILE BOAT' },
            { title: 'Protect Vorknkx Project', craft: 'MISSILE BOAT' },
            { title: 'Evacuate!', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B12', title: 'PRELUDE TO ENDOR', place: 'BOTHUWUI',
        summary: 'Investigate the Bothan connection.',
        system: { color: 0x55ffaa },
        setting: {   // Bothuwui: a green world, the Rebels' frigate and their X-wings
            sky: { color: 0x020a06, nebula: [0x1a8a5a, 0x105a3a] },
            sun: { color: 0xf0fff0, direction: [-0.8, 0.6, 0.5] },
            planet: { color: 0x3a7a4a, accent: 0x9ac08a, radius: 290, at: [240, -150, -680], atmosphere: 0x77ffaa },
            ships: [
                { model: 'FRIGATE', at: [-25, -5, -60], heading: -60 },
                { model: 'CORVETTE', at: [-110, 25, -180], heading: -70 },
                { model: 'X_WING', behaviour: 'patrol', count: 3, around: [10, 10, 45], radius: 50 },
            ],
        },
        missions: [
            { title: 'Escort Prison Ship', craft: 'TIE ADVANCED' },
            { title: 'Deliver Prisoners', craft: 'TIE ADVANCED' },
            { title: 'Attack at Bothuwui', craft: 'ASSAULT GUNBOAT' },
            { title: 'Strike on Kothlis', craft: 'MISSILE BOAT' },
            { title: 'Bothan Treachery', craft: 'MISSILE BOAT' },
            { title: 'Recon Military Summit', craft: 'MISSILE BOAT' },
            { title: 'Delay Strike Force', craft: 'MISSILE BOAT' },
        ],
    },
    {
        id: 'B13', title: 'THE EMPEROR\'S WILL',
        summary: 'Final triumph...?',
        system: { color: 0xff3333 },
        setting: {   // the Emperor's will: the last trap
            sky: { color: 0x0a0202, nebula: [0xaa1a1a, 0x5a0a1a] },
            sun: { color: 0xffe0d8, direction: [0.9, 0.4, 0.5] },
            planet: { color: 0x3a1a1a, accent: 0x7a3a2a, radius: 280, at: [-240, -160, -660], atmosphere: 0xff3333 },
            ships: [
                { model: 'ISD', at: [-30, -10, -60], heading: -35 },
                { model: 'CORVETTE', at: [90, 25, -140], heading: 120 },
                { model: 'TIE_ADVANCED', behaviour: 'patrol', count: 3, around: [10, 12, 45], radius: 55 },
            ],
        },
        missions: [
            { title: 'Surprise Attack', craft: 'MISSILE BOAT' },
            { title: 'Capture the Turncoat', craft: 'MISSILE BOAT' },
            { title: 'Track Down Rebels', craft: 'MISSILE BOAT' },
            { title: 'Missile Boat Trouble', craft: 'MISSILE BOAT' },
            { title: 'Return to Vorknkx', craft: 'TIE ADVANCED' },
            { title: 'Corvette Attack!', craft: 'TIE ADVANCED' },
            { title: 'Zaarin Takes the Bait!', craft: 'TIE ADVANCED' },
            { title: 'The Trap Is Sprung!', craft: 'TIE ADVANCED' },
        ],
    },
];

// Where each battle sits on the galaxy map: along a spiral arm, outward from
// the core, so the campaign reads as a route. In map units (the disc is about
// 400 across), y a little above or below the disc. The prologue sits just
// before the arm starts, nearer the core.
const ARM_START = 60, ARM_STEP = 11, TURN = 0.62;
const place = (radius, angle, i) => ({
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(i * 1.7) * 6),
    z: Math.round(Math.sin(angle) * radius),
});
let numbered = 0;
battles.forEach(battle => {
    if (battle.prologue) {
        battle.number = null;
        battle.name = 'PROLOGUE';
        battle.system.position = place(ARM_START - 22, -0.9, -1);
        return;
    }
    const i = numbered++;
    battle.number = i + 1;
    battle.name = `BATTLE ${battle.number}`;
    battle.system.position = place(ARM_START + i * ARM_STEP, i * TURN, i);
});

// how many numbered battles there are (the prologue is not one)
export const BATTLE_COUNT = numbered;

export default battles;

// the battle a playable mission belongs to, by its campaign.js key
export function battleOfMission(key) {
    return battles.find(battle => battle.missions.some(mission => mission.key === key)) || null;
}
