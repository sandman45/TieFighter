// The campaign: the original game's battles in order, each a run of missions
// (Rea/Sources/tiefighter/tie-missions.md lists them). A mission with a `key`
// is playable: the key names its configuration in campaign.js. The rest are
// shown as coming soon.
//
// place: the battle's location, where the original names one.
// system: where the battle sits on the galaxy map (GalaxyMap.js), and its colour.

const battles = [
    {
        id: 'B1', title: 'AFTERMATH OF HOTH', place: 'JAVIN SECTOR',
        summary: 'Pursue Rebels fleeing from Hoth.',
        system: { color: 0x66aaff },
        missions: [
            { title: 'Patrol Jump Point D-34', craft: 'TIE FIGHTER', key: 'missionOne' },
            { title: 'Red Alert', craft: 'TIE FIGHTER' },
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
// 400 across), y a little above or below the disc.
const ARM_START = 60, ARM_STEP = 11, TURN = 0.62;
battles.forEach((battle, i) => {
    battle.number = i + 1;
    const radius = ARM_START + i * ARM_STEP;
    const angle = i * TURN;
    battle.system.position = {
        x: Math.round(Math.cos(angle) * radius),
        y: Math.round(Math.sin(i * 1.7) * 6),
        z: Math.round(Math.sin(angle) * radius),
    };
});

export default battles;

// the battle a playable mission belongs to, by its campaign.js key
export function battleOfMission(key) {
    return battles.find(battle => battle.missions.some(mission => mission.key === key)) || null;
}
