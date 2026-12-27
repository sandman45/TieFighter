export default {
    COLLISION: "COLLISION",
    EXPLOSION: "EXPLOSION",
    PLAYER_DAMAGED: "PLAYER_DAMAGED",
    TARGET_CHANGED: "TARGET_CHANGED",   // add
    TARGET_DAMAGED: "TARGET_DAMAGED",   // add
    TARGET_IDENTIFIED: "TARGET_IDENTIFIED",
    SHUTTLE_DOCKED: "SHUTTLE_DOCKED",
    SHUTTLE_LEFT_TRANSPORT: "SHUTTLE_LEFT_TRANSPORT",  // boarding done, the shuttle sets off for home
    SHUTTLE_BOARDING: "SHUTTLE_BOARDING",  // the shuttle has docked with the transport it boards
    SHIP_DESTROYED: "SHIP_DESTROYED",  // add
    PLAYER_STRANDED: "PLAYER_STRANDED",  // the dock ship is lost, so the player can't get home: { designation, dock, dockName }
    SHIP_SPINNING: "SHIP_SPINNING",    // the destroyed player ship spins for `seconds` before it explodes
    SHIP_DEPARTED: "SHIP_DEPARTED",    // an enemy jumped to hyperspace (retreated): it leaves the mission
    SHIP_ARRIVED: "SHIP_ARRIVED",    // a ship came out of hyperspace into the battle (MissionArrivals)
    SHIP_DISABLED: "SHIP_DISABLED",  // ion cannons knocked out a ship's systems: it is dead in space
    SHIP_BOARDED: "SHIP_BOARDED",  // a craft has done what it came alongside another for (CraftFSM board): { designation, target }
    SHIP_REPAIRED: "SHIP_REPAIRED",  // a disabled craft has its systems back (CraftFSM board.repair): { designation, by }
    SHIP_CAPTURED: "SHIP_CAPTURED",  // boarded and taken by the other side
    SHIP_REACHED: "SHIP_REACHED",  // a craft came to a named point of its route, or its route's end: { designation, nav? }
    SHIP_DROPPED_OFF: "SHIP_DROPPED_OFF",  // a craft dropped what it carries (CraftFSM dropOff: mines): { designation }
    WEAPON_ENERGY_CHANGED: "WEAPON_ENERGY_CHANGED",
    WARHEADS_CHANGED: "WARHEADS_CHANGED",     // player warhead count/type for the HUD
    WARHEADS_EMPTY: "WARHEADS_EMPTY",         // a craft launched its last warhead: { designation }
    WARHEADS_RELOADED: "WARHEADS_RELOADED",   // a supply craft rearmed one: { designation, by, count }
    WARHEAD_LOCK: "WARHEAD_LOCK",             // player lock state: none | locking | locked
    WARHEAD_INCOMING: "WARHEAD_INCOMING",     // a homing warhead was launched at someone
    WARHEAD_GONE: "WARHEAD_GONE",             // a warhead struck, burned out or was shot down: { userId, mesh }
    WARHEAD_SHOT_DOWN: "WARHEAD_SHOT_DOWN",   // a laser bolt or another warhead got it: { shooterId, position }
    PLAYER_FIRED: "PLAYER_FIRED",       // the player fired: { weapon: 'laser' | 'warhead', shots }
    SHOT_HIT: "SHOT_HIT",               // a bolt or warhead hit a ship: { shooterId, warhead, designation }
    MISSION_OBJECTIVES_MET: "MISSION_OBJECTIVES_MET",
    MISSION_COMPLETE: "MISSION_COMPLETE",
    MISSION_FAILED: "MISSION_FAILED",
    MISSION_FAILED_RETURNED: "MISSION_FAILED_RETURNED",
    GAME_STATE: "GAME_STATE",
    GAME_STATE_LOCAL: "GAME_STATE_LOCAL",
    GAME_STATE_LOCAL_INIT: "GAME_STATE_LOCAL_INIT",
    GAME_STATE_LOCAL_INIT_OPPONENT: "GAME_STATE_LOCAL_INIT_OPPONENT",
    GAME_STATE_OPPONENT_LEFT_GAME: "GAME_STATE_OPPONENT_LEFT_GAME",
    GAME_STATE_LOCAL_END: "GAME_STATE_LOCAL_END",
    SHIP_SELECTION_CHANGE: "SHIP_SELECTION_CHANGE",
    PLAYER_SELECTION_READY: "PLAYER_SELECTION_READY",
    START_GAME: "START_GAME",
    JOIN_ROOM: "JOIN_ROOM",
    LEAVE_ROOM: "LEAVE_ROOM",
    UPDATES: "UPDATES"
}
