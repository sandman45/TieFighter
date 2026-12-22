// How the game paces itself and how ships handle (controls/flight.js), the
// player's and the computer's. `handling` is read live: the flight tuner
// (HUD/flightTuner.js, Settings > Flight tuning) changes it in flight.
//
// Ships, bolts and warheads move a set distance per step of the game, and the
// game takes 60 x pace steps a second whatever the monitor (SceneManager), so
// pace speeds up or slows down everything that flies.
//
//   pace        steps per second / 60
//   speed       the player's top speed, against the craft's own (shipStats)
//   turn, climb degrees a second left/right and up/down, stick hard over, for
//               a craft as agile as the TIE/ln; others in proportion
//   roll        degrees a second on Q / E
//   accelerate  seconds from a stop to top speed at full throttle; 0 at once
//   brake       seconds to lose half the speed; 0 at once
//   ease        seconds for the ship to answer the stick fully; 0 at once
//   bank        how much the ship really rolls as it turns; 1 as fast as it turns
//   lean        degrees the model leans into a turn, for looks only
//   viewRolls   1: the view rolls with the ship; 0: it stays level
//   enemySkill  the share of these turn rates computer pilots use (speed and
//               acceleration they get in full); 1 flies as well as a player

export const PRESETS = {
    // fast and instant: the game as it was, tuned per frame on a 165 Hz monitor: 0.009 is half
    // the turn, in radians, so 0.018 x 165 a second
    ARCADE: {
        pace: 2.75, speed: 1, turn: 170, climb: 170, roll: 170,
        accelerate: 0, brake: 0, ease: 0, bank: 0, lean: 0, viewRolls: 0, enemySkill: 0.35,
    },
    // the original's player ship, read from its code. Its speed is taken in
    // ship lengths a second: 7.7, where pace 1 here is 18
    ORIGINAL: {
        pace: 0.43, speed: 1, turn: 80, climb: 67, roll: 160,
        accelerate: 14, brake: 3, ease: 0.25, bank: 1, lean: 0, viewRolls: 1, enemySkill: 1,
    },
    // the default: the original's handling (turns, rolls, speeding up, banking,
    // the view rolling with the ship) at a quicker pace, leaning into turns
    DEFAULT: {
        pace: 1.5, speed: 1, turn: 80, climb: 67, roll: 160,
        accelerate: 14, brake: 3, ease: 0.25, bank: 1, lean: 60, viewRolls: 1, enemySkill: 0.6,
    },
};

export const handling = { ...PRESETS.DEFAULT };

// The computer pilots' own turn, climb and roll rates, speeding up, braking and
// easing (controls/pilot.js), apart from the player's, so the player's handling
// can be tuned without changing how the missions' enemies and wingmen fly:
// these are the rates the missions were tuned with. Pace and enemySkill still
// come from `handling`.
export const COMPUTER_HANDLING = Object.freeze({
    turn: 140, climb: 120, roll: 170, accelerate: 4, brake: 1, ease: 0.2,
});

export const stepSeconds = () => 1 / (60 * handling.pace);

// units per step -> units per second
export const perSecond = units => units / stepSeconds();
