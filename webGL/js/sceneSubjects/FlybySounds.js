// The engines of fighters and shuttles passing close to the player, of either
// side: TIEs with the TIE's scream, rebel craft (and the shuttle) with the
// X-wing's (Audio.js#playFlyby). A ship is heard as it comes near going past,
// and again every few seconds while it stays near and keeps passing; the sound
// moves with it. A ship keeping pace (a wingman in the V) is not going past.
import * as THREE from 'https://threejsfundamentals.org/threejs/resources/threejs/r119/build/three.module.js';
import { TIE_CRAFT } from '../utils/Audio.js';

// A scene subject, used by the campaign. (Audio.js picks the recording.)

const HEARD = ['X_WING', 'Y_WING', 'A_WING', 'B_WING', 'Z_95', 'SHUTTLE', 'CIVILIAN_SHUTTLE', ...TIE_CRAFT];   // (the shuttle borrows the X-wing's)
const NEAR = 70;           // heard from this close: about a second before two fighters meet head-on
const AGAIN_AFTER = 5;     // seconds before the same ship is heard again
const BETWEEN_SHIPS = 0.4; // seconds between two ships, so a formation doesn't sound as one
const MOVING = 0.01;       // units per frame; a shuttle docked or waiting is silent
const PASSING = 0.15;      // units per frame faster than the player, or toward it: going past

const canBeHeard = ship => ship.hull > 0 && ship.parent && ship.visible && !ship.jumping && ship.arrived !== false;

export default ({ ships, player, audio }) => {
    const playerWas = player.position.clone();
    const playerStep = new THREE.Vector3(), shipStep = new THREE.Vector3();
    const heard = ships.filter(ship => ship !== player && HEARD.includes(ship.name));
    const lastPosition = new Map(heard.map(ship => [ship, ship.position.clone()]));
    const lastHeard = new Map();   // ship -> when
    let lastAny = -Infinity;
    let playing = [];              // { sound, ship }

    function update(elapsedTime) {
        // keep each sound with its ship
        playing = playing.filter(({ sound, ship }) => sound.isPlaying && canBeHeard(ship));
        playing.forEach(({ sound, ship }) => audio.moveSound(sound, ship));

        playerStep.subVectors(player.position, playerWas);
        playerWas.copy(player.position);
        heard.forEach(ship => {
            shipStep.subVectors(ship.position, lastPosition.get(ship));
            const moving = shipStep.length() > MOVING
                && shipStep.sub(playerStep).length() > PASSING;   // not keeping station on the player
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
