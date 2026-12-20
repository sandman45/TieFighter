// Pictures for the service record and the debrief. The medals, pins, patches,
// medallions and the Secret Order tattoo are the original game's own art
// (images/awards, from Rea/Sources/tiefighter/art/all: AWARDS_medls-a,
// AWARDS1_a-medals, AWARDS2_b-medals, AWARDS_strsnbrs, AWARDS_trnships,
// AWARDS1_mislboat, AWARDS_coins, COMPUTER_tattoo), drawn pixelated. The
// academy wings are ours: the original had no academy.

const DIR = './images/awards';

const img = (src, alt, cls = '') => `<img class="award-art ${cls}" src="${DIR}/${src}" alt="${alt}" draggable="false" />`;

// a battle's medal, as it hangs in the original's medal room
export const medalArt = (battle, alt = '') => img(`medal-${battle}.png`, alt, 'award-medal');

// mission pins: a silver star with a green gem, a gold one with a red gem
export const pinArt = which => img(`pin-${which}.png`, which === 'bonus' ? 'bonus pin' : 'secondary pin', 'award-pin');

// a craft's training patch (its silhouette)
export const patchArt = craft => img(`patch-${craft}.png`, `${craft} training patch`, 'award-patch');

// a Combat Medallion: the original has one gold coin per craft (none for the
// Missile Boat, added later); bronze and silver are the same coin tinted
const COINS = ['fighter', 'interceptor', 'bomber', 'advanced', 'gunboat', 'defender'];
export const medallionArt = (craft, medallion) => (COINS.includes(craft)
    ? img(`coin-${craft}.png`, `${medallion} combat medallion`, `award-coin coin-${String(medallion).toLowerCase()}`)
    : `<span class="award-coin-plain coin-${String(medallion).toLowerCase()}">${patchArt(craft)}</span>`);

// the Secret Order's mark on the pilot's arm: the original grows it in three
// frames, then adds pieces for the higher circles (COMPUTER_tattoo 3–5)
export function tattooArt(level) {
    if (!level) return '';
    const pieces = [img(`tattoo-${Math.min(level - 1, 2)}.png`, 'Secret Order tattoo', 'tattoo-core')];
    if (level >= 4) pieces.push(img('tattoo-3.png', '', 'tattoo-piece tattoo-piece-a'));
    if (level >= 5) pieces.push(img('tattoo-4.png', '', 'tattoo-piece tattoo-piece-b'));
    if (level >= 6) pieces.push(img('tattoo-5.png', '', 'tattoo-piece tattoo-piece-c'));
    return `<span class="award-tattoo">${pieces.join('')}</span>`;
}

// pilot's wings for graduating Skystrike Academy
export const wingsArt = () => `
    <svg class="award-wings" viewBox="0 0 120 40" aria-label="academy wings">
        <path d="M60 20 L8 8 L20 16 L4 16 L20 22 L10 26 L60 24 Z" fill="#c9cfd6" stroke="#6d7884" stroke-width="1"/>
        <path d="M60 20 L112 8 L100 16 L116 16 L100 22 L110 26 L60 24 Z" fill="#c9cfd6" stroke="#6d7884" stroke-width="1"/>
        <circle cx="60" cy="21" r="8" fill="#1a1d22" stroke="#d6a640" stroke-width="2"/>
        <circle cx="60" cy="21" r="3" fill="#d6a640"/>
    </svg>`;

// Distinguished Graduate (ours): the wings in gold, a laurel wreath about a
// star, for every academy bonus goal
export const distinguishedArt = () => `
    <svg class="award-distinguished" viewBox="0 0 120 48" aria-label="distinguished graduate">
        <path d="M60 24 L8 12 L20 20 L4 20 L20 26 L10 30 L60 28 Z" fill="#e2b84f" stroke="#8a6a1c" stroke-width="1"/>
        <path d="M60 24 L112 12 L100 20 L116 20 L100 26 L110 30 L60 28 Z" fill="#e2b84f" stroke="#8a6a1c" stroke-width="1"/>
        <g fill="#8fbf63" stroke="#2f4a1f" stroke-width="0.7">
            ${[105, 125, 145, 165, 185, 205].flatMap(left => [left, 180 - left]).map(deg => {
                // leaves up both sides of a circle about the star (y is down)
                const a = deg * Math.PI / 180;
                const x = (60 + 14 * Math.cos(a)).toFixed(1), y = (25 + 14 * Math.sin(a)).toFixed(1);
                return `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="1.9" transform="rotate(${deg + 90 + (deg > 90 ? -25 : 25)} ${x} ${y})"/>`;
            }).join('')}
        </g>
        <path d="M54 38 L60 40 L66 38 L64 43 L60 41.5 L56 43 Z" fill="#b8323a" stroke="#5a1418" stroke-width="0.6"/>
        <circle cx="60" cy="25" r="9" fill="#1a1d22" stroke="#e2b84f" stroke-width="2"/>
        <path d="M60 18.5 L61.9 23 L66.6 23.2 L62.9 26.1 L64.2 30.6 L60 28 L55.8 30.6 L57.1 26.1 L53.4 23.2 L58.1 23 Z" fill="#e2b84f"/>
    </svg>`;

// the rank insignia (ours): five squares, one lit for each step above cadet
export const rankArt = rank => `<span class="award-rank">${
    Array.from({ length: 5 }, (_, i) => `<i class="${i < rank ? 'lit' : ''}"></i>`).join('')}</span>`;

// any award from awards.js#newAwards
export function awardArt(award) {
    switch (award.kind) {
        case 'rank': return rankArt(award.rank === undefined ? 1 : award.rank);
        case 'wings': return wingsArt();
        case 'distinguished': return distinguishedArt();
        case 'medal': return medalArt(award.battle, award.name);
        case 'pin': return pinArt(award.pin);
        case 'patch': return patchArt(award.craft);
        case 'medallion': return medallionArt(award.craft, award.medallion);
        case 'secretOrder': return tattooArt(award.level);
        default: return '';
    }
}
