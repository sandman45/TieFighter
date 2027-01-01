// What a cutscene shows at a moment: worked out apart from the drawing, so it
// can be tested. A scene (scene.json) has `images`, each with its place in the
// original's 320x200 pixels, the middle of what it shows (cx, cy) and how much
// of it there is (area), and `shots`, one after another: each `from` (seconds
// into the scene), `seconds` long, with its `text` and either `space`, a 3D
// shot (spaceShots.js), or `frames`, ten a second, back to front:
// [image, x, y, part, clip]; or both, the frames drawn over the 3D. A part is
// drawn on its way to where it is in the next frame, so what the original
// moved ten times a second glides.

const FARTHEST = 25;      // a longer step in one frame is a jump, not a move
const LARGEST_GROWTH = 1.2;

const atEdge = (image, x, y, scene) =>
    image.x + x <= 0 || image.y + y <= 0 || image.x + x + image.w >= scene.width || image.y + y + image.h >= scene.height;

// how a part moves until the next frame: { dx, dy, grow }
function motion(scene, [index, x, y], next) {
    const still = { dx: 0, dy: 0, grow: 1 };
    if (!next) return still;
    const image = scene.images[index], then = scene.images[next[0]];
    let grow = 1;
    if (next[0] !== index) {
        // a still part changing (eyes, a mouth), or one cut off by the screen, whose middle says nothing
        if (image.patch || then.patch || atEdge(image, x, y, scene) || atEdge(then, next[1], next[2], scene)) return still;
        grow = Math.sqrt(then.area / image.area);
        if (grow > LARGEST_GROWTH || grow < 1 / LARGEST_GROWTH) grow = 1;
    }
    const dx = next[1] + then.cx - x - image.cx, dy = next[2] + then.cy - y - image.cy;
    return Math.abs(dx) > FARTHEST || Math.abs(dy) > FARTHEST ? still : { dx, dy, grow };
}

export const lengthOf = scene => scene.seconds;

// the shot on at a moment, and how far into it that is
export function shotAt(scene, seconds) {
    const shot = scene.shots.find(({ from, seconds: length }) => seconds < from + length) || scene.shots[scene.shots.length - 1];
    return { shot, seconds: Math.max(0, seconds - shot.from) };
}

// back to front: [{ image, x, y, w, h, clip }] in the original's pixels; clip,
// if there is one, is what it shows through: [left, top, right, bottom]
export function pictureAt(scene, seconds) {
    const { shot, seconds: into } = shotAt(scene, seconds);
    if (!shot.frames) return [];
    const at = Math.min(into * scene.fps, shot.frames.length - 1);
    const frame = Math.floor(at), part = at - frame;
    const cut = shot.cuts.includes(frame + 1);
    const following = new Map(cut ? [] : (shot.frames[frame + 1] || []).map(item => [item[3], item]));
    return shot.frames[frame].map(item => {
        const image = scene.images[item[0]];
        const { dx, dy, grow } = motion(scene, item, following.get(item[3]));
        const size = 1 + (grow - 1) * part;
        return {
            image: item[0],
            x: item[1] + dx * part + image.cx + (image.x - image.cx) * size,
            y: item[2] + dy * part + image.cy + (image.y - image.cy) * size,
            w: image.w * size,
            h: image.h * size,
            clip: item[4] || null,
        };
    });
}

export function textAt(scene, seconds) {
    const { shot, seconds: into } = shotAt(scene, seconds);
    const frame = into * scene.fps;
    const line = (shot.text || []).find(([from, to]) => frame >= from && frame < to);
    return line ? line[2] : '';
}
