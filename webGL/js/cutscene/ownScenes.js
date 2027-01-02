import { SALUTE, ARCH, COMES, JUMP } from './academyShots.js';
import { SNAP } from './ceremonyShots.js';

// Cutscenes of our own, which need nothing of the original's: the same shape as
// the scene.json the others have (cutsceneFrames.js), but every shot is a 3D one
// (`space`: academyShots.js), the music is the game's own, and the sounds are
// played one by one: [seconds into the shot, sound, how loud]. They are in the
// repo, so the live site has them. {pilot} and {rank} in a line are the player's;
// `wide`: shot for a cinema's screen, through lens.js;
// a shot with `honours` is only for a distinguished graduate.

const EFFECTS = './assets/original-sounds', AUDIO = './assets/audio';
const TIE = `${EFFECTS}/ti-lr-1.wav`, SHUTTLE = `${EFFECTS}/sh-nf-3.wav`, LASER = `${EFFECTS}/tl-sht-1.wav`;

// shots one after another, their sounds on the scene's own time
function scene({ music, shots, wide = false }) {
    let from = 0;
    const placed = shots.map(shot => {
        const made = { ...shot, name: shot.space, from };
        from += shot.seconds;
        return made;
    });
    const sounds = shots.flatMap((shot, i) => (shot.sounds || []).map(([at, file, volume = 1]) => ({ at: placed[i].from + at, file, volume }))).sort((a, b) => a.at - b.at);
    return { fps: 10, width: 320, height: 240, images: [], seconds: from, music, sounds, wide, shots: placed };
}

export const OWN = {
    arrival: scene({
        wide: true,
        music: `${AUDIO}/register.mp3`,
        shots: [
            { space: 'approach', seconds: 12, text: [[10, 54, 'Montross. High above its storms, Skystrike Academy.'], [60, 114, 'The Empire sends its best cadets here. Most are sent home again.']],
                sounds: [[0.2, SHUTTLE, 0.8], [0.9, TIE, 0.5]] },
            { space: 'trainees', seconds: 9, text: [[4, 32, 'INSTRUCTOR GORAN: "Look up, cadets."'], [44, 88, '"One in ten of you will fly one of those."']],
                sounds: [[3.1, TIE, 1], [3.5, TIE, 0.8]] },
            { space: 'landing', seconds: 5.5, text: [], sounds: [[0.3, SHUTTLE, 1], [2.6, `${EFFECTS}/door-1a.wav`, 0.5]] },
            { space: 'docking', seconds: 6.5, text: [[12, 50, '"Welcome to Skystrike."']], sounds: [[4.9, `${EFFECTS}/dr-cls-1.wav`, 0.6]] },
            { space: 'welcome', seconds: 11.5, text: [[6, 42, '"The Rebels do not fly drills. They shoot back."'], [46, 80, '"When I have finished with you, so will you."']],
                sounds: [[0.3, `${EFFECTS}/door-1a.wav`, 0.6], [2.8, `${EFFECTS}/dr-cls-1.wav`, 0.4]] },
            { space: 'rings', seconds: 6.9, text: [[4, 30, '"Ten rings, cadet."'], [33, 66, '"Show me that you belong here."']],
                sounds: [...[1.7, 3, 4.3, 5.5].map(at => [at, `${EFFECTS}/tgt-02.wav`, 0.5]), [5.6, TIE, 1]] },
        ],
    }),
    graduation: scene({
        wide: true,
        music: `${AUDIO}/imp-march.mp3`,
        shots: [
            { space: 'parade', seconds: 8, text: [[8, 60, 'Skystrike Academy. Six exercises later.']] },
            // the ceremony, in the hangar; gold: the wings are, for a distinguished graduate
            { space: 'assembly', seconds: 8, gold: true, text: [[12, 50, 'INSTRUCTOR GORAN: "Ten cadets came here with you."']], sounds: [[0.2, `${EFFECTS}/door-1a.wav`, 0.4]] },
            { space: 'goran', seconds: 7, gold: true, text: [[3, 33, '"You are the one still standing."'], [38, 66, '"Cadets, take a good look."']] },
            { space: 'ranks', seconds: 5, gold: true, text: [[4, 42, '"Only one in ten of you will stand here."']] },
            { space: 'pinning', seconds: 7.5, gold: true, text: [[4, 42, '"Congratulations. You are a cadet no longer."']], sounds: [[2.7, `${EFFECTS}/tgt-02.wav`, 0.25]] },
            { space: 'wings', seconds: 9, text: [[14, 48, '{rank} {pilot}'], [52, 86, '"These are yours. You earned them."']],
                gold: '"With distinction. I do not say that often."' },
            { space: 'formation', seconds: 7.5, gold: true, text: [[2, 31, '"Skystrike! Salute your newest pilot!"']], sounds: [[SNAP + 0.3, `${EFFECTS}/dr-cls-1.wav`, 0.35]] },
            { space: 'salute', seconds: 8, text: [],
                sounds: [[1, TIE, 1], [1.3, TIE, 0.8],
                    // one shot heard for each of the three flights
                    ...[...new Set(SALUTE.map(([at]) => at))].flatMap(at => [0, 0.03, 0.07].map(late => [at + late, LASER, 0.5]))] },
            { space: 'guard', seconds: 11, honours: true, text: [[6, 46, '"You met every mark we set. Every one."'], [54, 98, '"For that, your instructors fly the guard."']],
                sounds: [[0.1, TIE, 0.8], ...[...new Set(ARCH.map(([at]) => at))].flatMap(at => [0, 0.04].map(late => [at + late, LASER, 0.45])), [9.1, TIE, 0.9]] },
            { space: 'executor', seconds: 11.5, honours: true, text: [[26, 64, '"The Executor. Lord Vader\'s own ship."'], [70, 110, '"He asked who you were. I told him."']],
                sounds: [[COMES, `${EFFECTS}/hyp-ot-4.wav`, 1], [3.1, TIE, 0.9]] },
            { space: 'aboard', seconds: 6, text: [[3, 56, '"You are posted to the Star Destroyer Victorious."']], sounds: [[0.1, TIE, 0.8], [0.7, TIE, 0.6]] },
            { space: 'away', seconds: 8.5, text: [[3, 48, '"The Rebels are running from Hoth."'], [56, 82, '"See that they do not get far."']],
                sounds: [[JUMP - 0.15, `${EFFECTS}/hyp-in-7.wav`, 1]] },
        ],
    }),
};
// a walk round each of the hangars scenes can be set in (hangars.js), for the DEVELOPER panel
OWN['landing-bay'] = scene({ music: `${AUDIO}/imp-march.mp3`, shots: [{ space: 'landingBay', seconds: 16, text: [] }] });
OWN['tie-bay'] = scene({ music: `${AUDIO}/register.mp3`, shots: [{ space: 'tieBay', seconds: 16, text: [] }] });
// the graduation as a distinguished graduate sees it, whoever is flying (the DEVELOPER panel's)
OWN.distinguished = { ...OWN.graduation, distinguished: true };

// A scene as this pilot sees it: their name and rank in its lines, and for a
// distinguished graduate gold wings, a better word with them, and the shots that
// are only for them
export function forPilot(made, { name = '', rank = '', distinguished = false } = {}) {
    const said = line => line.replace('{pilot}', name || 'CADET').replace('{rank}', rank).trim();
    const honoured = distinguished || !!made.distinguished;
    return scene({ music: made.music, wide: made.wide, shots: made.shots.filter(({ honours }) => honoured || !honours).map(({ gold, ...shot }) => ({
        ...shot, gold: !!gold && honoured,
        text: (shot.text || []).map(([from, to, line], i, all) => [from, to, typeof gold === 'string' && honoured && i === all.length - 1 ? gold : said(line)]),
    })) });
}
