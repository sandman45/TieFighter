"""Remaster the original game's layered cutscenes for the browser.

Reads your own copy of TIE Fighter CD (1995), upscales each part of the scene on its
own and writes webGL/cutscenes/<key>/: scene.json (what is drawn where, frame by frame),
the parts as WebP, voices.mp3 and music.mp3. That folder is git-ignored: the pictures and
voices are LucasArts', so they stay on this computer, and the game plays no scene
without them (js/cutscene/CutscenePlayer.js).

    python tools/cutscene-from-original.py harkov|opening --esrgan DIR [--fluidsynth EXE] [--game DIR]

--esrgan      folder of the Real-ESRGAN ncnn-vulkan portable build (its .exe and models/)
--fluidsynth  fluidsynth.exe, to play the scene's MIDI with Windows' own gm.dls; no music without it
Needs ffmpeg on the path, and Python with numpy and Pillow.

A scene is one shot or several. Most shots are a FILM (or some of its frames); one with `space`
is a 3D shot of our own (js/cutscene/spaceShots.js) in place of the original's, for which this
tool only lays down the film's sounds, or, with `draw`, what is drawn over it.

A FILM is a list of parts, each with commands at given frames (place, move, layer, picture,
show/hide); it runs at 10 frames a second. How each part is upscaled:
  points   the stars and running lights, a pixel or two each, become soft round dots
  patches  eyes, mouths and the like sit still on a picture: upscaled together with what is
           behind them and cut out again, so no seam shows
  the rest on its own, and its outline as a picture of its own; `lights` get their single bright pixels put back,
           as the upscaler takes a lit window for noise
"""
import argparse, glob, hashlib, json, os, struct, subprocess, tempfile, time, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, FPS, RATE = 320, 200, 10, 22050
ZOOM = 4                      # the upscaler's
OUT_X, OUT_Y = 4, 4.8         # 320x200 was shown at 4:3, so its pixels were taller than wide
EFFECTS = 0.4                 # how loud the effects are beside the voices
PAD = 6                       # room round a part, so its edge upscales as well as its middle

# A shot: film [and frames: the first, and the one after the last], text: [first frame, last
# frame, words] (frames of the film; the original's own words, TIETEXT0 268-286 and 303-311),
# keep: the stretches of the film's frames a 3D shot plays, one after another, instead of them all,
# lights: parts with single bright pixels to keep, without: parts left out.
# music: [track, the shot it starts with], each until the next.
SCENES = {
    'harkov': {
        'music': [[('TIEMUSIC', 'harktalk'), 'rendezvous']],
        'shots': [{
            'name': 'rendezvous', 'film': ('SCENE1', 'scene1_f'),
            'lights': ['city4', 'citybk2', 'backgrda', 'backgrdb', 'backplt'],
            'text': [
                [6, 64, 'A shuttle carries Admiral Harkov to a secret rendezvous with the Rebellion.'],
                [198, 230, 'I have come with an offer for the Rebellion.'],
                [235, 262, 'We have little reason to trust you, Admiral Harkov,'],
                [263, 287, 'but we are willing to hear your offer.'],
                [300, 357, 'The fleet under my command is willing to join the Rebel Alliance, for a price.'],
                [361, 411, 'Very interesting, Admiral. We have great need for officers of your caliber.'],
                [412, 434, 'Here is what I propose...'],
            ],
        }],
    },
    # which track goes with which shot is a guess from the tracks' names: the game's code doesn't say
    'opening': {
        'music': [[('TIEMUSIC', 'title'), 'crawl'], [('TIEMUSIC', 'tocity'), 'fleet'], [('TIEMUSIC', 'emperor'), 'emperor'],
                  [('TIEMUSIC', 'bridge'), 'swarm'], [('TIEMUSIC', 'battle'), 'platform'], [('TIEMUSIC', 'title'), 'logo']],
        'shots': [
            {'name': 'crawl', 'space': 'crawl', 'seconds': 50, 'pictures': ('TITLE', 'title', ['starwars']),
             'along': ['A long time ago in a galaxy far,', 'far away....'], 'crawl': [
                'At the battle of Yavin Rebel terrorists, aided by spies and traitors within the Empire, struck a cowardly blow at the new symbol of Imperial power... The Death Star!',
                'Darth Vader brought swift justice to the Rebels by destroying their main base on Hoth. The pitiful remnants of the Alliance have now scattered to the Outer Rim.',
                'In the days ahead, the Emperor will call upon the Imperial Navy to eradicate the last vestiges of rebellion and restore law and order to the galaxy!']},
            {'name': 'fleet', 'space': 'fleet', 'film': ('STARDEST', 'stard_f'), 'text': [
                [20, 110, 'Star Destroyers on approach to Coruscant, the Imperial Seat of the galaxy!'],
                [130, 235, 'The Emperor has summoned his fleets to unveil the future of the Empire!']]},
            {'name': 'city', 'space': 'city', 'film': ('CITY', 'city1_f'), 'text': [
                [8, 92, 'TIE fighters escort shuttles to Coruscant City where the Emperor is about to speak.']]},
            {'name': 'emperor', 'film': ('EMPEROR', 'emp1_f'), 'text': [
                [6, 54, 'The Empire is on the verge of success.'],
                [58, 120, 'Soon, Peace and Order will be restored throughout the galaxy.'],
                [125, 215, 'Even now, our capable forces, led by Darth Vader, are striking back at the Rebel insurgents.']]},
            {'name': 'swarm', 'space': 'swarm', 'film': ('SWARM', 'swarma_f'), 'text': [
                [4, 66, 'Imperial Armada under the command of Darth Vader. Outer Rim Sector near a Rebel Base.']]},
            {'name': 'vader', 'film': ('BRIDGE', 'brdg1b_f'), 'frames': (0, 50), 'text': [
                [7, 36, 'The Rebels are unprepared for our attack.'],
                [38, 50, 'Signal Vice Admiral Thrawn to launch his TIE Squadrons immediately!']]},
            {'name': 'launch', 'space': 'launch', 'film': ('BRIDGE', 'brdg1b_f'), 'frames': (50, 132), 'text': [
                [50, 78, 'Signal Vice Admiral Thrawn to launch his TIE Squadrons immediately!']]},
            {'name': 'thrawn', 'film': ('BRIDGE', 'brdg1b_f'), 'frames': (132, 217), 'text': [
                [154, 192, 'This Rebel stronghold has no hope of escape.'],
                [194, 206, 'Commence the attack!'], [207, 217, 'Yes Sir!']]},
            {'name': 'platform', 'space': 'platform', 'film': ('PLATFORM', 'plat_f')},
            {'name': 'deck', 'space': 'deck', 'film': ('PLATFORM', 'platb2_f')},
            {'name': 'escape', 'space': 'escape', 'film': ('CHASE', 'chasea1f')},
            {'name': 'cockpit', 'film': ('CHASE', 'chaseb_f')},
            {'name': 'kill', 'space': 'kill', 'film': ('CHASE', 'chasec_f')},
            {'name': 'logo', 'space': 'logo', 'film': ('TIELOGO', 'logo'),
             # without most of the ten seconds TIE stands there alone
             'keep': [(0, 60), (99, 125), (167, 310)]},
        ],
    },
}


# ---- the original's files -------------------------------------------------------------

def archives(game):
    found = {}
    for path in glob.glob(os.path.join(game, 'RESOURCE', '*.LFD')):
        data, i = open(path, 'rb').read(), 0
        archive = os.path.basename(path)[:-4].upper()
        while i + 16 <= len(data):
            kind = data[i:i + 4].decode('latin1')
            name = data[i + 4:i + 12].split(b'\0')[0].decode('latin1').lower()
            size = struct.unpack_from('<I', data, i + 12)[0]
            found.setdefault((kind, name), {})[archive] = data[i + 16:i + 16 + size]
            i += 16 + size
    def get(kind, name, archive):
        places = found[(kind, name.lower())]
        return places.get(archive) or next(iter(places.values()))
    return get

def read_film(data):
    _, frames, count = struct.unpack_from('<3H', data, 0)
    parts, p = [], 6
    for _ in range(count):
        kind, name = data[p:p + 4].decode('latin1'), data[p + 4:p + 12].split(b'\0')[0].decode('latin1').lower()
        size, _, chunks, _ = struct.unpack_from('<I3H', data, p + 12)
        q, at, commands = p + 22, 0, {}
        for _ in range(chunks):
            length, op = struct.unpack_from('<2H', data, q)
            args = struct.unpack_from('<%dh' % ((length - 4) // 2), data, q + 4)
            if op == 3: at = args[0]
            elif op != 2: commands.setdefault(at, []).append((op, args))
            q += length
        parts.append({'kind': kind, 'name': name, 'commands': commands})
        p += size
    return frames, parts

def read_picture(b):
    """(left, top, palette indices, which pixels are drawn)"""
    left, top, right, bottom = struct.unpack_from('<4h', b, 0)
    w, h = right - left + 1, bottom - top + 1
    pixels, drawn, p = np.zeros((h, w), np.uint8), np.zeros((h, w), bool), 8
    while p + 2 <= len(b):
        head = struct.unpack_from('<H', b, p)[0]
        if not head: break
        x, y = struct.unpack_from('<hh', b, p + 2)
        p, n, row = p + 6, head >> 1, bytearray()
        if head & 1:
            while len(row) < n:
                op = b[p]; p += 1
                if op & 1: row += bytes([b[p]]) * (op >> 1); p += 1
                else: row += b[p:p + (op >> 1)]; p += op >> 1
        else:
            row += b[p:p + n]; p += n
        x, y = x - left, y - top
        n = min(n, w - x)
        pixels[y, x:x + n] = np.frombuffer(bytes(row[:n]), np.uint8)
        drawn[y, x:x + n] = True
    return left, top, pixels, drawn

def read_pictures(kind, data):
    if kind == 'DELT': return [read_picture(data)]
    pictures, p = [], 2
    for _ in range(struct.unpack_from('<H', data, 0)[0]):
        size = struct.unpack_from('<I', data, p)[0]
        pictures.append(read_picture(data[p + 4:p + 4 + size])); p += 4 + size
    return pictures

def lay_palette(data, palette):
    first, last = data[0], data[1]
    palette[first:last + 1] = np.frombuffer(data[2:2 + 3 * (last - first + 1)], np.uint8).reshape(-1, 3)

def read_voice(data):
    p, rate, sound = struct.unpack_from('<H', data, 20)[0], 11000, []
    while p < len(data) and data[p]:
        size = data[p + 1] | data[p + 2] << 8 | data[p + 3] << 16
        if data[p] == 1: rate = 1e6 / (256 - data[p + 4]); sound.append(data[p + 6:p + 4 + size])
        elif data[p] == 2: sound.append(data[p + 4:p + 4 + size])
        p += 4 + size
    wave8 = (np.frombuffer(b''.join(sound), np.uint8).astype(float) - 128) / 128
    n = int(len(wave8) * RATE / rate)
    return np.interp(np.arange(n) * rate / RATE, np.arange(len(wave8)), wave8)


# ---- playing the film: what is drawn in each frame ------------------------------------

def mirrored(pictures, across, down):
    turn = (slice(None, None, -1 if down else 1), slice(None, None, -1 if across else 1))
    return [(left, top, pixels[turn], drawn[turn]) for left, top, pixels, drawn in pictures]

def play(film, get, archive, without=()):
    frames, parts = film
    palette = np.zeros((256, 3), np.uint8)
    lay_palette(get('PLTT', 'standard', 'EMPIRE'), palette)
    actors, palettes, cuts = [], {}, set()
    for order, part in enumerate(parts):
        if part['kind'] == 'PLTT':
            for at in part['commands']: palettes.setdefault(at, []).append(get('PLTT', part['name'], archive))
        elif part['kind'] == 'VIEW':
            cuts |= {at for at, all_ in part['commands'].items() if any(op == 18 for op, _ in all_)}
        elif part['kind'] in ('DELT', 'ANIM') and part['name'] not in without:
            actors.append({'id': order, 'name': part['name'], 'commands': part['commands'], 'x': 0, 'y': 0, 'vx': 0, 'vy': 0,
                           'picture': 0, 'step': 0, 'layer': 0, 'shown': False, 'clip': None,
                           'pictures': read_pictures(part['kind'], get(part['kind'], part['name'], archive))})
            actors[-1]['as read'] = actors[-1]['pictures']
    drawn = []
    for t in range(frames):
        for data in palettes.get(t, []):
            palette = palette.copy(); lay_palette(data, palette)
        for a in actors:
            for op, v in a['commands'].get(t, []):
                if op == 4: a['x'], a['y'] = v[0] + v[2] / 256, v[1] + v[3] / 256
                elif op == 5: a['vx'], a['vy'] = v[0] + v[2] / 256, v[1] + v[3] / 256
                elif op == 6: a['layer'] = v[0]
                elif op == 7: a['picture'] = v[0] + v[1] / 256
                elif op == 8: a['step'] = v[0] + v[1] / 256
                elif op == 13: a['shown'] = bool(v[0])
                elif op == 11: a['clip'] = v if v[0] > 0 or v[1] > 0 or v[2] < W or v[3] < H else None
                elif op == 14: a['pictures'] = mirrored(a['as read'], *v[:2])
        drawn.append([{'actor': a, 'n': int(a['picture']) % len(a['pictures']), 'x': a['x'], 'y': a['y'], 'palette': palette, 'clip': a['clip']}
                      for a in sorted(actors, key=lambda a: (-a['layer'], a['id'])) if a['shown']])
        for a in actors:
            a['x'] += a['vx']; a['y'] += a['vy']; a['picture'] += a['step']
    return drawn, sorted(c for c in cuts if 0 < c < frames)

def put(canvas, item, pad=0):
    left, top, pixels, mask = item['actor']['pictures'][item['n']]
    x, y = int(left + np.floor(item['x'])) + pad, int(top + np.floor(item['y'])) + pad
    h, w = pixels.shape
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, canvas.shape[1]), min(y + h, canvas.shape[0])
    if item.get('clip'):
        c = item['clip']
        x0, y0, x1, y1 = max(x0, c[0] + pad), max(y0, c[1] + pad), min(x1, c[2] + pad), min(y1, c[3] + pad)
    if x1 <= x0 or y1 <= y0: return
    part = (slice(y0 - y, y1 - y), slice(x0 - x, x1 - x))
    canvas[y0:y1, x0:x1][mask[part]] = item['palette'][pixels[part]][mask[part]]


# ---- the parts, one picture at a time -------------------------------------------------

def spread(rgb, mask):
    """Carry the edge colours outward, so no black creeps in at the edge."""
    rgb, mask = rgb.astype(float), mask.copy()
    rgb[~mask] = 0
    for _ in range(PAD + 2):
        total, count = np.zeros_like(rgb), np.zeros(mask.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            near = np.roll(mask, (dy, dx), (0, 1))
            total += np.roll(rgb, (dy, dx), (0, 1)) * near[..., None]; count += near
        new = ~mask & (count > 0)
        rgb[new] = total[new] / count[new][:, None]
        mask |= new
    return rgb.astype(np.uint8)

def dots(points, w, h, radius=1.35):
    """Soft round dots, one for each (x, y, colour), as colour and alpha."""
    colour, alpha = np.zeros((h, w, 3)), np.zeros((h, w))
    reach = 5
    for x, y, c in points:
        cx, cy = (x + 0.5) * OUT_X, (y + 0.5) * OUT_Y
        x0, x1, y0, y1 = max(int(cx) - reach, 0), min(int(cx) + reach + 1, w), max(int(cy) - reach, 0), min(int(cy) + reach + 1, h)
        if x1 <= x0 or y1 <= y0: continue
        yy, xx = np.mgrid[y0:y1, x0:x1]
        a = np.exp(-((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2) / (2 * radius ** 2))
        better = a > alpha[y0:y1, x0:x1]
        colour[y0:y1, x0:x1][better] = np.clip(np.array(c, float) * 1.15, 0, 255)
        alpha[y0:y1, x0:x1][better] = a[better]
    return colour, alpha

def lit_points(rgb, mask):
    """The single pixels much brighter than all but one or two round them."""
    light = rgb.astype(float).max(axis=2) * mask
    around = np.sort(np.stack([np.roll(light, (dy, dx), (0, 1)) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx]), axis=0)
    ys, xs = np.nonzero(mask & (light > 70) & (light - around[5] > 40))
    return [(x, y, rgb[y, x]) for y, x in zip(ys, xs)]

# The Emperor's eye is ten pixels across: no upscaler makes an eye of that, and each of his
# mouths gave another. So it is painted, once for each way he holds it (empeyes' pictures):
# the upper lid's and the lower lid's curves, in the original's pixels (corner, pull, corner).
EYES = {
    ('empeyes', 0): ([(126.8, 57.4), (132.8, 54.7), (138.9, 59.7)], [(126.8, 57.4), (132.0, 61.3), (138.9, 59.7)]),
    ('empeyes', 1): ([(127.0, 58.1), (134.0, 54.3), (138.9, 59.8)], [(127.0, 58.1), (132.0, 61.5), (138.9, 59.8)]),
    ('empeyes', 2): ([(127.2, 57.9), (133.2, 56.4), (138.6, 59.2)], [(127.2, 57.9), (132.5, 60.3), (138.6, 59.2)]),
}
EYE_AT = (120, 49, 24, 19)          # where it is painted: left, top, width, height
IRIS = (133.7, 57.9, 2.7)           # middle and radius

def paint_eye(upper, lower, fine=6):
    """The eye as colour and alpha, at the size it is shown."""
    left, top, w, h = EYE_AT
    size = (round(w * OUT_X), round(h * OUT_Y)); big = (size[0] * fine, size[1] * fine)
    place = lambda x, y: ((x - left) * OUT_X * fine, (y - top) * OUT_Y * fine)
    def curve(points, down=0.0):
        a, b, c = (np.array(p, float) + (0, down) for p in points)
        return [place(*((1 - k) ** 2 * a + 2 * k * (1 - k) * b + k * k * c)) for k in np.linspace(0, 1, 40)]
    def shape(points, soft):
        im = Image.new('L', big); ImageDraw.Draw(im).polygon(points, fill=255)
        return np.asarray(im.filter(ImageFilter.GaussianBlur(soft * fine)), float) / 255
    def line(points, width, soft):
        im = Image.new('L', big); ImageDraw.Draw(im).line(points, fill=255, width=round(width * fine), joint='curve')
        return np.asarray(im.filter(ImageFilter.GaussianBlur(soft * fine)), float) / 255
    colour, alpha = np.zeros((big[1], big[0], 3)), np.zeros((big[1], big[0]))
    def lay(c, a):
        nonlocal colour, alpha
        colour = colour * (1 - a[..., None]) + np.asarray(c, float) * a[..., None]
        alpha = alpha + a * (1 - alpha)
    yy, xx = np.mgrid[0:big[1], 0:big[0]]
    x, y = xx / fine / OUT_X + left, yy / fine / OUT_Y + top
    # the socket, dark round the eye, over what the upscaler made of it
    lay((27, 23, 28), shape(curve(upper, -1.6) + curve(lower, 2.0)[::-1], 2.2))
    lay((27, 23, 28), line([place(124.9, 55.9), place(126.0, 57.2), place(128.2, 58.3)], 9, 2.0) * 0.95)     # and its inner corner
    # the lower lid, red and sore, heavier to the outside, its wet edge catching the light
    lay((104, 48, 56), shape(curve(lower, 0.5) + curve([lower[0], (134.5, 65.4), (139.6, 62.4)], 0.4)[::-1], 2.0) * 0.95)
    lay((158, 92, 98), line(curve(lower, 1.15)[9:34], 2.4, 1.3) * 0.75)
    lay((92, 52, 58), line(curve(upper, -0.9)[6:36], 2.0, 1.2) * 0.6)          # the upper lid's fold
    # the ball: dim, yellowish, darker to the corners and under the lid
    opening = shape(curve(upper) + curve(lower)[::-1], 0.7)
    far = np.hypot((x - IRIS[0]) * OUT_X, (y - IRIS[1]) * OUT_Y) / (IRIS[2] * OUT_X)
    white = np.array((118, 102, 80)) * np.clip(1.3 - 0.5 * far, 0.15, 1)[..., None]
    lay(white, opening)
    # the iris: amber, brighter below and toward the light, streaked, dark at its rim
    turn = np.arctan2(y - IRIS[1], x - IRIS[0])
    streaks = 1 + 0.10 * np.sin(turn * 17) + 0.07 * np.sin(turn * 29 + 1)
    bright = np.clip(0.80 + 0.22 * (y - IRIS[1]) / IRIS[2] - 0.20 * (x - IRIS[0]) / IRIS[2], 0.4, 1.15) * streaks
    rim = np.clip((1.02 - far) / 0.3, 0, 1)
    amber = (np.array((255, 176, 38)) * rim[..., None] + np.array((96, 44, 8)) * (1 - rim[..., None])) * bright[..., None]
    lay(amber, opening * np.clip((1.06 - far) / 0.12, 0, 1))
    lay((8, 5, 4), opening * np.clip((0.40 - far) / 0.10, 0, 1))                # the pupil
    lay((10, 8, 10), line(curve(upper, 0.25), 2.6, 1.0) * 0.9)                  # the lid's shadow and edge
    lay((16, 10, 12), line(curve(lower, 0.1), 1.3, 0.7) * 0.8)
    glint = np.hypot((x - IRIS[0] + 1.15) * OUT_X, (y - IRIS[1] + 0.25) * OUT_Y)
    lay((255, 250, 226), np.clip((2.3 - glint) / 1.2, 0, 1) * opening)
    picture = np.dstack([colour / np.maximum(alpha, 1e-3)[..., None], alpha * 255]).clip(0, 255).astype(np.uint8)
    return np.asarray(Image.fromarray(picture, 'RGBA').resize(size, Image.BOX))

class Parts:
    """Every different picture of the scene, upscaled together at the end."""
    def __init__(self, work):
        self.lights, self.work = set(), work
        self.jobs, self.index = [], {}
        os.makedirs(os.path.join(work, 'in')); os.makedirs(os.path.join(work, 'up'))

    def paint(self, name, n):
        """The picture painted over this one, if there is one."""
        if (name, n) not in EYES: return None
        if (name, n) not in self.index:
            self.index[name, n] = len(self.jobs)
            self.jobs.append({'painted': paint_eye(*EYES[name, n]), 'name': name + '-painted'})
        return self.index[name, n]

    def add(self, item, behind, patch):
        left, top, pixels, mask = item['actor']['pictures'][item['n']]
        h, w = mask.shape
        rgb = item['palette'][pixels]
        name = item['actor']['name']
        point = mask.sum() <= 4 or name == 'stars'
        # nothing but transparent pixels
        if not mask.any(): return None
        if patch and not point:
            x, y = int(np.floor(item['x'])) + left, int(np.floor(item['y'])) + top
            big = np.pad(behind, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
            put(big, item, PAD)
            rgb = big[max(y, 0):max(y, 0) + h + 2 * PAD, max(x, 0):max(x, 0) + w + 2 * PAD]
        key = hashlib.sha1(b'%d' % patch + name.encode() + rgb.tobytes() + mask.tobytes()).hexdigest()
        # the sides of the screen it reaches, where it is placed
        x, y = np.floor(item['x']) + left, np.floor(item['y']) + top
        touches = {side for side, there in (('left', left <= 0 and x <= 0), ('right', left + w >= W and x + w >= W), ('top', top <= 0 and y <= 0), ('bottom', top + h >= H and y + h >= H)) if there}
        if key in self.index:
            self.jobs[self.index[key]]['touches'] |= touches
            return self.index[key]
        job = {'point': point, 'patch': patch, 'mask': mask, 'rgb': rgb, 'left': left, 'top': top, 'name': name, 'light': name in self.lights, 'w': w, 'h': h, 'touches': touches}
        if not point:
            if not patch:
                around = np.pad(mask, PAD)      # upscaled as a picture too: that gives a clean edge
                Image.fromarray((around * 255).astype(np.uint8)).convert('RGB').save(os.path.join(self.work, 'in', '%04d-edge.png' % len(self.jobs)))
                rgb = spread(np.pad(rgb, ((PAD, PAD), (PAD, PAD), (0, 0))), np.pad(mask, PAD))
            Image.fromarray(rgb).save(os.path.join(self.work, 'in', '%04d.png' % len(self.jobs)))
        self.index[key] = len(self.jobs)
        self.jobs.append(job)
        return self.index[key]

    def upscale(self, esrgan):
        subprocess.run([os.path.join(esrgan, 'realesrgan-ncnn-vulkan.exe'), '-i', os.path.join(self.work, 'in'), '-o', os.path.join(self.work, 'up'),
                        '-n', 'realesrgan-x4plus', '-s', str(ZOOM), '-m', os.path.join(esrgan, 'models')], check=True, capture_output=True)

    def write(self, out):
        with ThreadPoolExecutor(6) as pool:
            return list(pool.map(lambda numbered: self.write_one(out, *numbered), enumerate(self.jobs)))

    def write_one(self, out, i, job):
        if 'painted' in job:
            file, (left, top, w, h) = '%03d-%s.webp' % (i, job['name']), EYE_AT
            Image.fromarray(job['painted'], 'RGBA').save(os.path.join(out, file), quality=95, alpha_quality=100, method=4)
            return {'file': file, 'x': left, 'y': top, 'w': w, 'h': h, 'cx': left + w / 2, 'cy': top + h / 2, 'area': w * h, 'patch': True}
        pad = 1 if job['point'] else 2          # what is kept round the part, in the original's pixels
        w, h = job['w'] + 2 * pad, job['h'] + 2 * pad
        size = (round(w * OUT_X), round(h * OUT_Y))
        mask = np.pad(job['mask'], pad)
        if job['point']:
            ys, xs = np.nonzero(job['mask'])
            rgb, alpha = dots([(x + pad, y + pad, job['rgb'][y, x]) for y, x in zip(ys, xs)], *size)
        else:
            cut = (PAD - pad) * ZOOM
            up = Image.open(os.path.join(self.work, 'up', '%04d.png' % i)).convert('RGB')
            rgb = np.asarray(up.crop((cut, cut, cut + w * ZOOM, cut + h * ZOOM)).resize(size, Image.LANCZOS), float)
            if job['patch']:                    # its surroundings came with it: a wide soft edge hides the join
                wide = Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)).resize(size, Image.BICUBIC)
                alpha = np.asarray(wide.filter(ImageFilter.GaussianBlur(2)), float) / 255
            else:
                edge = Image.open(os.path.join(self.work, 'up', '%04d-edge.png' % i)).convert('L')
                edge = edge.crop((cut, cut, cut + w * ZOOM, cut + h * ZOOM)).resize(size, Image.LANCZOS)
                alpha = np.clip((np.asarray(edge, float) / 255 - 0.4) * 2 + 0.4, 0, 1)
                if job['light']:
                    points = [(x + pad, y + pad, c) for x, y, c in lit_points(job['rgb'], job['mask'])]
                    glow, strength = dots(points, *size)
                    rgb = np.maximum(rgb, glow * strength[..., None])
                    alpha = np.maximum(alpha, strength)
            # a part that runs to the edge of the screen must fill it: no soft edge there
            strip = round((pad + 1) * OUT_X)
            if 'left' in job['touches']: alpha[:, :strip] = alpha[:, strip][:, None]
            if 'right' in job['touches']: alpha[:, -strip:] = alpha[:, -strip - 1][:, None]
            strip = round((pad + 1) * OUT_Y)
            if 'top' in job['touches']: alpha[:strip] = alpha[strip]
            if 'bottom' in job['touches']: alpha[-strip:] = alpha[-strip - 1]
        picture = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).round().astype(np.uint8)
        file = '%03d-%s.webp' % (i, job['name'])
        Image.fromarray(picture, 'RGBA').save(os.path.join(out, file), quality=92, alpha_quality=100, method=4)
        ys, xs = np.nonzero(job['mask'])
        return {'file': file, 'x': job['left'] - pad, 'y': job['top'] - pad, 'w': w, 'h': h,
                       'cx': xs.mean() + job['left'], 'cy': ys.mean() + job['top'], 'area': int(len(xs)), 'patch': job['patch']}

def is_patch(uses):
    """Sits still, in one place, through a shot: eyes, a mouth, a head turning."""
    if len({(u['x'], u['y']) for u in uses}) > 1: return False
    pictures = [uses[0]['actor']['pictures'][n] for n in {u['n'] for u in uses}]
    h, w = max(p[2].shape[0] for p in pictures), max(p[2].shape[1] for p in pictures)
    return w * h < 12000 and all(max(p[i] for p in pictures) - min(p[i] for p in pictures) <= 3 for i in (0, 1)) \
        and w - min(p[2].shape[1] for p in pictures) <= 4

def timeline(drawn, cuts, parts):
    shots = list(zip([0] + cuts, cuts + [len(drawn)]))
    frames = []
    for first, last in shots:
        uses = {}
        for t in range(first, last):
            for item in drawn[t]: uses.setdefault(item['actor']['id'], []).append(item)
        patches = {actor for actor, all_ in uses.items() if is_patch(all_) and all_[0]['actor']['name'] not in parts.lights}
        for t in range(first, last):
            behind, row = np.zeros((H, W, 3), np.uint8), []
            for item in drawn[t]:
                n = parts.add(item, behind, item['actor']['id'] in patches)
                put(behind, item)
                if n is not None: row.append([n, round(item['x'], 2), round(item['y'], 2), item['actor']['id'], *([item['clip']] if item['clip'] else [])])
                over = parts.paint(item['actor']['name'], item['n'])
                if over is not None: row.append([over, 0, 0, item['actor']['id'] + 1000])
            frames.append(row)
    return frames


# ---- sound ----------------------------------------------------------------------------

def to_mp3(source, target, *filters):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', source, *filters, '-c:a', 'libmp3lame', '-q:a', '3', target], check=True)

def ramp(events, length, default):
    """A level through a sound, from [sample, level, samples to get there]."""
    level, now = np.empty(length), default
    if not events or events[0][0] > 0: level[:] = default
    for at, to, over in events:
        if at >= length: break
        now = level[at - 1] if at else to
        over = max(1, min(over, length - at))
        level[at:at + over] = np.linspace(now, to, over)
        level[at + over:] = to
    return level

FIRE = {'T': ('tl-sht-1', 0.2), 'G': ('reb-ls-7', 0.15), 'X': ('reb-ls-2', 0.17), 'boom': ('ex-sm-1', 0.24)}      # the original's own, and how loud

def gunfire():
    """Who fires when in our own shots: GUNFIRE in js/cutscene/gunfireTimes.js, which the picture goes by too."""
    text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'webGL', 'js', 'cutscene', 'gunfireTimes.js'), encoding='utf8').read()
    return json.loads(text[text.index('GUNFIRE = ') + 10:text.rindex('}') + 1])

def add_gunfire(sound, shots, film, get, start):
    """A sound for each bolt and blast of a shot, but where the film has its own for it."""
    def heard(kinds):
        return [at / FPS for part in film[1] if part['kind'] == 'VOIC' and part['name'].startswith(kinds) for at in part['commands'] if at / FPS < 60]
    guns, booms = heard(('tl-', 'cannon')), heard(('ex-',))
    made = {kind: read_voice(get('VOIC', name, '')) * level for kind, (name, level) in FIRE.items()}
    def lay(kind, at, n):
        from_ = int((start + at) * RATE); piece = made[kind][:max(0, len(sound) - from_)]; side = 0.5 + ((n * 0.37) % 1 - 0.5) * 0.6
        sound[from_:from_ + len(piece), 0] += piece * np.sqrt(2 * (1 - side)); sound[from_:from_ + len(piece), 1] += piece * np.sqrt(2 * side)
    for n, (at, shooter, _, flight, _, size) in enumerate(shots):
        if all(abs(at - t) > 0.06 for t in guns): lay(shooter[0], at, n)
        if size and all(abs(at + flight - t) > 0.15 for t in booms): lay('boom', at + flight, n)

def add_sounds(sound, film, get, archive, first, last, start):
    """The film's voices and effects of frames first to last, into the scene's sound from `start` seconds.

    Commands 25 and 28: (1, volume, ...) starts a sound (volume 0: as it is), (0, 0, volume, ticks) takes
    it to a volume; 28 goes on with (side, to side, ticks), 1 left to 127 right. 60 ticks a second."""
    ends, tail = int((start + (last - first) / FPS) * RATE), RATE // 2
    for part in film[1]:
        if part['kind'] != 'VOIC': continue
        wave8 = read_voice(get('VOIC', part['name'], archive))
        speech = any(op == 24 for all_ in part['commands'].values() for op, _ in all_)
        events = sorted((at, op, v) for at, all_ in part['commands'].items() for op, v in all_ if op in (20, 25, 28) and first <= at < last)
        starts = [i for i, (_, op, v) in enumerate(events) if op != 20 and v[0] == 1]
        for i, after in zip(starts, starts[1:] + [len(events)]):
            from_ = int((start + (events[i][0] - first) / FPS) * RATE)
            # words are said to their end, over the next shot if need be; the rest dies away as the shot ends
            room = len(sound) - from_ if speech else min(ends + tail, len(sound)) - from_
            piece = np.resize(wave8, room) if '-lp-' in part['name'] else wave8[:room].copy()
            over = from_ + len(piece) - ends
            if over > 0 and not speech: piece[-over:] *= np.linspace(1, 0, tail)[:over]
            volume, side = [], []
            for at, op, v in events[i:after]:
                at = int((at - events[i][0]) / FPS * RATE)
                if op == 20: volume.append([at, 0, RATE // 20]); continue
                if v[0] == 1: volume.append([at, (v[1] or 127) / 127, 1])
                if v[3] > 0: volume.append([at, v[2] / 127, int(v[3] / 60 * RATE)])
                if op == 28 and v[4]: side.append([at, v[4] / 127, 1])
                if op == 28 and v[6] > 0: side.append([at, v[5] / 127, int(v[6] / 60 * RATE)])
            piece = piece * ramp(volume, len(piece), 1) * (1 if speech else EFFECTS)
            across = 0.5 + (ramp(side, len(piece), 0.5) - 0.5) * (0.2 if speech else 0.8)
            sound[from_:from_ + len(piece), 0] += piece * np.sqrt(2 * (1 - across))
            sound[from_:from_ + len(piece), 1] += piece * np.sqrt(2 * across)

def write_wav(path, sound, rate):
    with wave.open(path, 'wb') as f:
        f.setparams((2, 2, rate, 0, 'NONE', ''))
        # where voice and effects add up past 0.7 the peaks are rounded off, not cut
        loud = np.abs(sound)
        sound = np.where(loud > 0.7, np.sign(sound) * (0.7 + 0.2 * np.tanh((loud - 0.7) / 0.2)), sound)
        f.writeframes((sound * 32000).astype('<i2').tobytes())

def write_voices(shots, seconds, work, out, get):
    sound, fire = np.zeros((int(seconds * RATE), 2)), gunfire()
    for shot in shots:
        if 'parsed' not in shot: continue
        start = shot['from']
        for first, last in shot['keep']:
            add_sounds(sound, shot['parsed'], get, shot['film'][0], first, last, start)
            start += (last - first) / FPS
        if shot.get('space') in fire: add_gunfire(sound, fire[shot['space']], shot['parsed'], get, shot['from'])
    path = os.path.join(work, 'voices.wav')
    write_wav(path, sound, RATE)
    to_mp3(path, os.path.join(out, 'voices.mp3'))

def write_music(scene, shots, get, seconds, fluidsynth, work, out):
    starts = [next(shot['from'] for shot in shots if shot['name'] == name) for _, name in scene['music']]
    rate, fade = 44100, 2
    def track(i):
        archive, name = scene['music'][i][0]
        data = get('GMID', name, archive)
        midi, sound = os.path.join(work, 'music%d.mid' % i), os.path.join(work, 'music%d.wav' % i)
        song = bytearray(data[data.find(b'MThd'):])
        song[8:10] = b'\0\0'      # iMUSE's is format 2, which players skip; with its one track it is the same as format 0
        open(midi, 'wb').write(song)
        subprocess.run([fluidsynth, '-ni', '-g', '0.7', '-r', str(rate), '-F', sound, 'C:/Windows/System32/drivers/gm.dls', midi], check=True, capture_output=True, timeout=60)
        with wave.open(sound) as f: return np.frombuffer(f.readframes(f.getnframes()), '<i2').reshape(-1, 2) / 32768
    whole = np.zeros((int(seconds * rate), 2))
    with ThreadPoolExecutor(4) as pool: tracks = list(pool.map(track, range(len(starts))))
    for sound, start, end in zip(tracks, starts, starts[1:] + [seconds]):
        # over the next one's start by a moment, but for the last
        at, n = int(start * rate), int((min(end + (0.8 if end < seconds else 0), seconds) - start) * rate)
        piece = sound[:n].copy()
        out_ = min(len(piece), fade * rate)
        piece[len(piece) - out_:] *= np.linspace(1, 0, out_)[:, None]
        whole[at:at + len(piece)] += piece
    path = os.path.join(work, 'music.wav')
    write_wav(path, whole, rate)
    to_mp3(path, os.path.join(out, 'music.mp3'))


def read_shots(scene, get):
    """The scene's shots with their films read and their places in it: from (seconds), seconds, frames."""
    shots, at = [], 0
    for shot in scene['shots']:
        shot = dict(shot)
        if 'film' in shot:
            shot['parsed'] = read_film(get('FILM', shot['film'][1], shot['film'][0]))
            shot['frames'] = shot.get('frames', (0, shot['parsed'][0]))
            shot['keep'] = shot.get('keep', [shot['frames']])
            shot['seconds'] = sum(b - a for a, b in shot['keep']) / FPS
        shot['from'] = at
        at = round(at + shot['seconds'], 3)
        shots.append(shot)
    return shots, at

def write_shot(shot, get, parts):
    """What the player needs of a shot (js/cutscene/cutsceneFrames.js)."""
    made = {'name': shot['name'], 'from': shot['from'], 'seconds': shot['seconds']}
    first, last = shot.get('frames', (0, 0))
    if shot.get('text'): made['text'] = [[a - first, b - first, words] for a, b, words in shot['text']]
    for key in ('space', 'along', 'crawl'):
        if key in shot: made[key] = shot[key]
    if 'pictures' in shot:
        archive, colours, names = shot['pictures']
        palette = np.zeros((256, 3), np.uint8)
        lay_palette(get('PLTT', 'standard', 'EMPIRE'), palette); lay_palette(get('PLTT', colours, archive), palette)
        made['pictures'] = {name: parts.add({'actor': {'name': name, 'pictures': read_pictures('DELT', get('DELT', name, archive))},
                                             'n': 0, 'x': 0, 'y': 0, 'palette': palette}, None, False) for name in names}
    if 'space' not in shot or shot.get('draw'):
        parts.lights = set(shot.get('lights', []))
        drawn, cuts = play(shot['parsed'], get, shot['film'][0], shot.get('without', ()))
        made['cuts'] = [c - first for c in cuts if first < c < last]
        made['frames'] = timeline(drawn[first:last], made['cuts'], parts)
    return made


def main():
    ask = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ask.add_argument('scene', choices=SCENES)
    ask.add_argument('--game', default='D:/Games/Star Wars - TIE Fighter CD (1995)')
    ask.add_argument('--esrgan', required=True)
    ask.add_argument('--fluidsynth')
    ask.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'webGL', 'cutscenes'))
    args = ask.parse_args()
    scene, get = SCENES[args.scene], archives(args.game)
    shots, seconds = read_shots(scene, get)
    out = os.path.join(args.out, args.scene)
    os.makedirs(out, exist_ok=True)
    for old in glob.glob(os.path.join(out, '[0-9][0-9][0-9]-*.webp')): os.remove(old)      # this tool's own, from before
    with tempfile.TemporaryDirectory() as work:
        parts = Parts(work)
        started = time.time()
        def done(what): print('%5.1fs %s' % (time.time() - started, what), flush=True)
        with ThreadPoolExecutor(2) as pool:
            sound = [pool.submit(write_voices, shots, seconds, work, out, get)]
            if args.fluidsynth: sound.append(pool.submit(write_music, scene, shots, get, seconds, args.fluidsynth, work, out))
            made = [write_shot(shot, get, parts) for shot in shots]; done('%d different pictures' % len(parts.jobs))
            parts.upscale(args.esrgan); done('upscaled')
            images = parts.write(out); done('written')
            for job in sound: job.result()
        done('sound')
    json.dump({'fps': FPS, 'width': W, 'height': H, 'seconds': seconds, 'shots': made, 'images': images,
               'music': bool(args.fluidsynth)}, open(os.path.join(out, 'scene.json'), 'w'), separators=(',', ':'))
    size = sum(os.path.getsize(f) for f in glob.glob(os.path.join(out, '*')))
    print('%s: %.1f s in %d shots, %d pictures (%d patches), %.1f MB' % (args.scene, seconds, len(shots), len(images), sum(i['patch'] for i in images), size / 1e6))

if __name__ == '__main__':
    main()
