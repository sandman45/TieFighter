// The engines of rebel fighters and shuttles passing close to the player. A ship
// is heard as it comes near, and again every few seconds for as long as it stays
// near and keeps moving; the sound moves with it, so it can be heard going past.
//
// A scene subject, used by the campaign.

const HEARD = ['X_WING', 'Y_WING', 'A_WING', 'B_WING', 'SHUTTLE'];   // (the shuttle borrows the fighters' sounds)
const NEAR = 70;           // heard from this close: about a second before two fighters meet head-on
const AGAIN_AFTER = 5;     // seconds before the same ship is heard again
const BETWEEN_SHIPS = 0.4; // seconds between two ships, so a formation doesn't sound as one
const MOVING = 0.01;       // units per frame; a shuttle docked or waiting is silent

const canBeHeard = ship => ship.hull > 0 && ship.parent && ship.visible && !ship.jumping && ship.arrived !== false;

export default ({ ships, player, audio }) => {
    const heard = ships.filter(ship => ship !== player && HEARD.includes(ship.name));
    const lastPosition = new Map(heard.map(ship => [ship, ship.position.clone()]));
    const lastHeard = new Map();   // ship -> when
    let lastAny = -Infinity;
    let playing = [];              // { sound, ship }

    function update(elapsedTime) {
        // keep each sound with its ship
        playing = playing.filter(({ sound, ship }) => sound.isPlaying && canBeHeard(ship));
        playing.forEach(({ sound, ship }) => audio.moveSound(sound, ship));

        heard.forEach(ship => {
            const moving = ship.position.distanceTo(lastPosition.get(ship)) > MOVING;
            lastPosition.get(ship).copy(ship.position);

            if (!moving || !canBeHeard(ship) || !(player.hull > 0)) return;
            if (ship.position.distanceTo(player.position) > NEAR) return;
            if (elapsedTime - lastAny < BETWEEN_SHIPS) return;
            if (lastHeard.has(ship) && elapsedTime - lastHeard.get(ship) < AGAIN_AFTER) return;

            const sound = audio.playFlyby(ship);
            if (!sound) return;   // all in use, or not loaded yet
            playing.push({ sound, ship });
            lastHeard.set(ship, elapsedTime);
            lastAny = elapsedTime;
        });
    }

    return { update };
};
