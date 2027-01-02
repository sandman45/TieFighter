"""Three Imperial hangars for cutscenes and the main menu's concourse, ours from nothing, in headless Blender:

  landing-bay   a Star Destroyer's main bay, after Return of the Jedi's: a black
                mirror of a deck, a wide mouth framed in light, leaning ribs with lamps
  tie-bay       a closed hall where TIEs hang from racks over a hatch in the deck
  ceremony-hall Skystrike's, for the graduation (ceremonyShots.js): the landing bay's
                walls and deck in a smaller room, with a dais
  concourse     the main menu's: a round well of a room with walkways, after the
                original's; its doors' leaves are nodes of their own (`door_0_l`)
  registry      where the pilots register, behind the pilot screen, after the original's too

  blender -b --factory-startup --python tools/imperial-hangars.py -- OUT_DIR WHICH [SIZE] [SAMPLES]

The lamps really light the room: Cycles bakes them into a light map (SIZE square;
it goes in the file as the emissive texture, on the second UVs, and hangars.js
puts it where it belongs). Thin things (rails, lattices, hoses) have their light in
their vertex colours. Metres; the deck at 0; the mouth toward +Y here, -Z in the game.
"""
import math, os, random, sys
import bpy
import numpy as np
from mathutils import Vector

OUT, WHICH = sys.argv[sys.argv.index('--') + 1:][:2]
EXTRA = sys.argv[sys.argv.index('--') + 3:]
SIZE, SAMPLES = int(EXTRA[0]) if EXTRA else 4096, int(EXTRA[1]) if len(EXTRA) > 1 else 384
if WHICH == 'ceremony-hall':
    SIZE //= 2           # (a quarter of the walls)
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# how each thing looks (linear), and how brightly the lamps burn while baking
PAINT = {
    'pale': (0.40, 0.44, 0.50), 'grey': (0.20, 0.225, 0.26), 'rib': (0.30, 0.335, 0.39), 'dark': (0.045, 0.05, 0.06), 'black': (0.012, 0.013, 0.016),
    'deck': (0.020, 0.022, 0.027), 'mark': (0.42, 0.44, 0.47), 'redpaint': (0.28, 0.022, 0.016), 'bluebox': (0.055, 0.115, 0.19), 'rust': (0.17, 0.05, 0.035),
    'bronze': (0.30, 0.245, 0.175), 'umber': (0.15, 0.13, 0.11), 'door': (0.60, 0.61, 0.60), 'slate': (0.10, 0.115, 0.15), 'steel': (0.15, 0.18, 0.30), 'navy': (0.07, 0.085, 0.15), 'yellow': (0.62, 0.38, 0.02),
}
GLOW = {
    'lamp': ((0.90, 0.95, 1.0), 15.0), 'strip': ((0.90, 0.95, 1.0), 12.0), 'mouth': ((0.92, 0.96, 1.0), 16.0), 'blue': ((0.10, 0.42, 1.0), 14.0),
    'red': ((1.0, 0.07, 0.03), 5.0), 'window': ((0.75, 0.88, 1.0), 2.5),
    'ice': ((0.22, 0.55, 1.0), 9.0), 'sun': ((1.0, 0.80, 0.55), 11.0), 'indigo': ((0.016, 0.024, 0.36), 2.5), 'violet': ((0.045, 0.06, 0.55), 3.0), 'teal': ((0.015, 0.16, 0.17), 0.8),
    'dome': ((0.86, 0.90, 1.0), 2.6), 'halo': ((0.20, 0.25, 0.72), 1.3), 'column': ((0.62, 0.74, 1.0), 4.0),
}


# ── parts: 'room' has a light map, 'thin' its light in its colours, 'glow' burns ──
class Part:
    def __init__(self):
        self.points, self.faces, self.paint = [], [], []

    def add(self, points, faces, paint):
        base = len(self.points)
        self.points += [tuple(p) for p in points]
        self.faces += [[base + i for i in f] for f in faces]
        self.paint += [paint] * len(faces)


ROOM, THIN, GLOWS, DECK = Part(), Part(), Part(), Part()
POOLS = []                      # lights with no lamp to be seen, only for the bake: from, to, colour, watts, degrees
LEAVES, LEAF = {}, None         # what moves: parts of the room with a node each; and the one being made
where = lambda name, thin: GLOWS if name in GLOW else THIN if thin else LEAF or ROOM


def toned(name, by=0.10):
    if name in GLOW:
        return name
    shade = 1 + random.uniform(-by, by)
    return tuple(c * shade for c in PAINT[name])


def prism(profile, place, a, b, name, thin=False, ends=True, tone=None):
    """a flat outline, (u, v)s, pushed from a to b; place(u, v, w) says where that is"""
    n = len(profile)
    points = [place(u, v, a) for u, v in profile] + [place(u, v, b) for u, v in profile]
    faces = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    if ends:
        faces += [list(range(n))[::-1], [n + i for i in range(n)]]
    # (whichever way round it was given, its faces look out)
    at = [Vector(p) for p in points]
    if sum((at[f[0]] - at[0]).dot((at[f[i]] - at[0]).cross(at[f[i + 1]] - at[0])) for f in faces for i in range(1, len(f) - 1)) < 0:
        faces = [f[::-1] for f in faces]
    where(name, thin).add(points, faces, tone or toned(name))


def box(x, y, z, w, d, h, name, thin=False, turn=0.0, tone=None):
    """centred on x, y, its foot at z"""
    c, s = math.cos(turn), math.sin(turn)
    prism([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)], lambda u, v, t: (x + u * c - v * s, y + u * s + v * c, t), z, z + h, name, thin, tone=tone)


def bar(a, b, r, name, sides=4):
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    across = way.cross(Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0))).normalized()
    up = way.cross(across)
    ring = [(math.cos(math.tau * (i + 0.5) / sides) * r, math.sin(math.tau * (i + 0.5) / sides) * r) for i in range(sides)]
    length = (b - a).length
    prism(ring, lambda u, v, t: a + across * u + up * v + way * t, 0, length, name, thin=True)


def hose(points, r, name='black'):
    ends = [Vector(p) for p in points]
    ends = [ends[0] * 2 - ends[1]] + ends + [ends[-1] * 2 - ends[-2]]
    line = []
    for p0, p1, p2, p3 in zip(ends, ends[1:], ends[2:], ends[3:]):
        for i in range(8):
            t = i / 8
            line.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    for a, b in zip(line, line[1:] + [ends[-2]]):
        if (b - a).length > 1e-4:
            bar(a, b + (b - a) * 0.1, r, name, 7)


def rounded(w, h, r, steps=5):
    return [(sx * (w / 2 - r) + math.cos(a) * r, sy * (h / 2 - r) + math.sin(a) * r)
            for sx, sy, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))
            for a in (math.radians(start + 90 * i / steps) for i in range(steps + 1))]


def lamp_on(at, along, out, length, width, name='lamp', rim=0.10, rim_paint='dark'):
    """a round-ended lamp lying on a surface at `at`, in its dark surround"""
    at, along, out = Vector(at), Vector(along).normalized(), Vector(out).normalized()
    across = along.cross(out)
    place = lambda u, v, t: at + along * u + across * v + out * t
    prism(rounded(length + rim * 2, width + rim * 2, width / 2 + rim, 2), place, -0.02, 0.05, rim_paint)
    shape = rounded(length, width, width / 2 * 0.999, 3)
    n = len(shape)
    where(name, False).add([place(u, v, t) for t in (0.04, 0.085) for u, v in shape], [[n + i for i in range(n)][::-1]] + [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)], toned(name))


def lattice(a, b, w, name, step=None, r=0.07):
    """a square trussed girder from a to b"""
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    side = way.cross(Vector((0, 0, 1)) if abs(way.z) < 0.9 else Vector((1, 0, 0))).normalized()
    up = side.cross(way)
    length, step = (b - a).length, step or w
    corner = [side * s * w / 2 + up * u * w / 2 for s, u in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for c in corner:
        bar(a + c, b + c, r, name)
    count = max(1, round(length / step))
    for i in range(count + 1):
        at = a + way * length * i / count
        for k in range(4):
            bar(at + corner[k], at + corner[(k + 1) % 4], r * 0.6, name)
            if i < count:
                on = at + way * length / count
                p, q = (corner[k], corner[(k + 1) % 4]) if i % 2 else (corner[(k + 1) % 4], corner[k])
                bar(at + p, on + q, r * 0.6, name)


def rail(points, name='grey', high=1.1, every=2.0):
    for a, b in zip(points, points[1:]):
        a, b = Vector(a), Vector(b)
        for h in (high, high * 0.55):
            bar(a + Vector((0, 0, h)), b + Vector((0, 0, h)), 0.035, name)
        count = max(1, round((b - a).length / every))
        for i in range(count + 1):
            p = a.lerp(b, i / count)
            bar(p, p + Vector((0, 0, high)), 0.035, name)


def stairs(top, way, drop, wide=1.3, name='dark'):
    """down from `top` toward `way` (x, y)"""
    top, way = Vector(top), Vector((*way, 0)).normalized()
    side = Vector((-way.y, way.x, 0))
    count = max(2, round(drop / 0.24))
    foot = top + way * drop * 1.05 - Vector((0, 0, drop))
    for s in (-1, 1):
        off = side * s * wide / 2
        bar(top + off, foot + off, 0.09, name)
        bar(top + off + Vector((0, 0, 1)), foot + off + Vector((0, 0, 1)), 0.035, name)
        for t in (0, 0.5, 1):
            p = top.lerp(foot, t) + off
            bar(p, p + Vector((0, 0, 1)), 0.035, name)
    for i in range(1, count):
        p = top.lerp(foot, i / count)
        bar(p - side * wide / 2, p + side * wide / 2, 0.10, name)


def crate(x, y, w, d, h, name, turn=0.0, z=0.0):
    c, s = math.cos(turn), math.sin(turn)
    box(x, y, z, w, d, h, name, turn=turn)
    box(x, y, z + h * 0.44, w + 0.06, d + 0.06, h * 0.12, 'dark', turn=turn)
    for sx in (-1, 1):
        u = sx * (w / 2 - 0.1)
        box(x + u * c, y + u * s, z, 0.13, d + 0.08, h + 0.04, 'dark', turn=turn)


def console(x, y, turn=0.0):
    c, s = math.cos(turn), math.sin(turn)
    place = lambda u, v, t: (x + t * c - u * s, y + t * s + u * c, v)
    prism([(-0.45, 0), (0.45, 0), (0.45, 0.95), (-0.15, 1.35), (-0.45, 1.35)], place, -0.8, 0.8, 'grey')
    at = lambda t, u, v: Vector(place(u, v, t))
    for t, name in ((-0.45, 'blue'), (0.05, 'red'), (0.5, 'window')):
        lamp_on(at(t, 0.16, 1.16), (c, s, 0), (-s * 0.55, c * 0.55, 0.83), 0.3, 0.1, name, 0.03)


flat = lambda z: (lambda u, v, t: (u, v, z + t))


def painted(points, name, z=0.006):
    """paint on the deck"""
    where(name, False).add([(x, y, z) for x, y in points], [list(range(len(points)))], toned(name, 0.05))


def line(a, b, w, name, dash=None, gap=0):
    a, b = Vector((*a, 0)), Vector((*b, 0))
    way, length = (b - a).normalized(), (b - a).length
    side = Vector((-way.y, way.x, 0)) * w / 2
    at, step = 0, dash or length
    while at < length - 1e-6:
        p, q = a + way * at, a + way * min(length, at + step)
        painted([(p - side)[:2], (q - side)[:2], (q + side)[:2], (p + side)[:2]], name)
        at += step + gap


def outline(points, w, name):
    for a, b in zip(points, points[1:] + points[:1]):
        line(a, b, w, name)


def deck(x0, x1, y0, y1, hole):
    """the deck, in squares, round a hole (an outline, anticlockwise)"""
    import bmesh
    bm = bmesh.new()
    edges = []
    for loop in ([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], hole):
        v = [bm.verts.new((x, y, 0)) for x, y in loop]
        edges += [bm.edges.new((a, b)) for a, b in zip(v, v[1:] + v[:1])]
    bmesh.ops.triangle_fill(bm, edges=edges, use_beauty=True, use_dissolve=False, normal=(0, 0, 1))
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    faces = []
    for f in bm.faces:
        f.normal_update()
        order = [v.index for v in f.verts]
        faces.append(order if f.normal.z > 0 else order[::-1])
    bm.verts.index_update()
    DECK.add([v.co[:] for v in bm.verts], faces, tuple(c * (0.6 if WHICH == 'tie-bay' else 0.45) for c in PAINT['deck']))


def shaft(hole, deep, rim='grey', glow='lamp', every=1.9):
    """what is under the hole: its lit wall, its floor"""
    middle = Vector((sum(x for x, y in hole) / len(hole), sum(y for x, y in hole) / len(hole), 0))
    grown = [tuple((middle + (Vector((x, y, 0)) - middle) * 1.0 + (Vector((x, y, 0)) - middle).normalized() * 0.55)[:2]) for x, y in hole]
    for i in range(len(hole)):
        a, b, c, d = hole[i], hole[(i + 1) % len(hole)], grown[(i + 1) % len(hole)], grown[i]
        ROOM.add([(*a, -deep), (*b, -deep), (*b, 0.16), (*a, 0.16)], [[3, 2, 1, 0]], toned('dark'))
        ROOM.add([(*a, 0.16), (*b, 0.16), (*c, 0.0), (*d, 0.0)], [[0, 1, 2, 3][::-1]], toned(rim))
        va, vb = Vector((*a, 0)), Vector((*b, 0))
        way, inward = (vb - va).normalized(), (middle - (va + vb) / 2).normalized()
        count = int((vb - va).length // every)
        for k in range(count):
            p = va.lerp(vb, (k + 0.5) / count)
            lamp_on(p + Vector((0, 0, -0.45)), way, inward, every * 0.62, 0.32, glow, 0.06)
            if k % 2:
                lamp_on(p + Vector((0, 0, -deep * 0.55)), (0, 0, 1), inward, deep * 0.5, 0.3, 'blue', 0.08)
            lamp_on(p + Vector((0, 0, -deep * 0.30)), way, inward, every * 0.5, 0.14, 'window', 0.05)
    ROOM.add([(x, y, -deep) for x, y in hole], [list(range(len(hole)))], toned('black'))


# ── a Star Destroyer's main bay ───────────────────────────────────────────────
def landing_bay():
    wide, back, front, tall = 52, -66, 62, 33
    pit = [(-40, 33), (-21, 33), (-21, 44), (-40, 44)]
    deck(-wide, wide, back, front, pit)
    shaft(pit, 6, glow='strip')

    # the mouth: a wall with a round-cornered hole, framed in light, its sill on the deck
    gape, high, sill = 82, 24.5, 0.5
    hole = [(u, v + sill + high / 2) for u, v in rounded(gape, high, 4.2, 8)]
    half = len(hole) // 2
    for side in (1, -1):
        # (each half of the wall runs round its half of the hole)
        mine = [(u, v) for u, v in hole if u * side > 0]
        mine.sort(key=lambda p: math.atan2(p[1] - sill - high / 2, p[0] * side))
        prism([(0, 0), (wide * side, 0), (wide * side, tall), (0, tall), (0, sill + high)] + mine[::-1] + [(0, sill)], lambda u, v, t: (u, front + t, v), 0, 3, 'rib')
    outer = [(u, v + sill + high / 2) for u, v in rounded(gape + 2.6, high + 2.6, 5.5, 8)]
    for shape, near, far, name in ((outer, -0.55, 0.0, 'mouth'),):
        n = len(hole)
        for i in range(n):
            j = (i + 1) % n
            q = [(hole[i], far), (hole[j], far), (hole[j], near), (hole[i], near), (shape[i], near), (shape[j], near), (shape[j], far), (shape[i], far)]
            GLOWS.add([(u, front + w, max(v, 0.02)) for (u, v), w in q], [[0, 1, 2, 3], [3, 2, 5, 4], [4, 5, 6, 7]], name)
    # the corners either side of it: plates, pipes, blue lights along the deck
    for side in (-1, 1):
        for i in range(3):
            x = side * (gape / 2 + 2.9 + i * 2.7)
            for k in range(7):
                box(x, front - 0.25, 1.9 + k * 4.4, 2.45, 0.5, 4.1, random.choice(('grey', 'rib', 'grey', 'dark')))
            for k in range(3):
                lamp_on((x - 0.8 + k * 0.8, front - 0.06, 1.1), (1, 0, 0), (0, -1, 0), 0.5, 0.35, 'blue', 0.06)
            if i % 2:
                lamp_on((x, front - 0.52, 14), (0, 0, 1), (0, -1, 0), 3, 0.35, 'window')

    # the ribs: a foot out on the deck, leaning back to the wall, a lamp to each length of it
    pitch, thick = 8.0, 3.5
    outline_ = [(9.6, 0), (9.6, 1.5), (4.0, 6.2), (1.5, 15.2), (1.1, tall)]
    for side in (-1, 1):
        face = lambda u, v, t, s=side: (s * (wide - u), t, v)
        count = int((front - back - 6) // pitch)
        for i in range(count + 1):
            y = back + 5.5 + i * pitch
            prism([(-1, 0), *outline_, (-1, tall)], face, y - thick / 2, y + thick / 2, 'pale')
            # a dark channel down each of its edges
            for e in (-1, 1):
                prism([(u + 0.05, v) for u, v in outline_] + [(u - 0.5, v) for u, v in outline_[::-1]], face, y + e * (thick / 2 - 0.34) - 0.13, y + e * (thick / 2 - 0.34) + 0.13, 'dark')
            for (u0, v0), (u1, v1), cuts in ((outline_[1], outline_[2], 1), (outline_[2], outline_[3], 2), (outline_[3], outline_[4], 3)):
                a, b = Vector(face(u0, v0, y)), Vector(face(u1, v1, y))
                way = (b - a).normalized()
                out = Vector((-side * abs(way.z), 0, abs(way.x))).normalized()
                for k in range(cuts):
                    length = (b - a).length / cuts
                    lamp_on(a + way * length * (k + 0.5), way, out, length * 0.74, 1.35 if cuts < 3 else 1.1)
            # the foot's own box of works
            box(side * (wide - 9.9), y, 0, 0.9, 1.5, 0.95, 'dark')
            lamp_on((side * (wide - 10.36), y, 0.55), (0, 1, 0), (-side, 0, 0), 0.7, 0.16, 'red' if i % 3 else 'blue', 0.05)
            if i == count:
                continue
            # between them: the wall back in the dark, its plates and pipes, a shelf, blue light low down
            m = y + pitch / 2
            gap = pitch - thick
            for k in range(8):
                box(side * (wide - 0.1), m, 1.6 + k * 4.0, 0.7 + random.choice((0, 0.25)), gap, 3.75, random.choice(('dark', 'grey', 'dark')))
            box(side * (wide - 2.2), m, 7.4, 3.6, gap, 0.35, 'grey')
            box(side * (wide - 1.5), m, 0, 3, gap, 1.1, 'dark')
            for k in (-1, 0, 1):
                lamp_on((side * (wide - 0.5), m + k * 1.25, 2.6), (0, 0, 1), (-side, 0, 0), 1.3, 0.5, 'blue')
            if i % 2:
                lamp_on((side * (wide - 0.75), m, 11), (0, 1, 0), (-side, 0, 0), 2.6, 0.4, 'window')
            for k in (-1.4, 1.5):
                bar((side * (wide - 1.0), m + k, 1.1), (side * (wide - 1.0), m + k, tall), 0.16, 'grey', 7)

    # the far end: plates, the blast doors, and the control room's long window over them
    for i in range(-10, 11):
        for k in range(5):
            if abs(i) < 3 and k < 2:
                continue
            box(i * 4.95, back + 0.3, k * 6.6, 4.75, 0.6 + random.choice((0, 0.15, 0.3)), 6.4, random.choice(('pale', 'rib', 'pale', 'grey')))
        if i % 2 and abs(i) > 3:
            box(i * 4.95, back + 0.8, 0, 1.5, 1.6, tall, 'rib')
            for k in range(4):
                lamp_on((i * 4.95, back + 1.6, 4.5 + k * 7.6), (0, 0, 1), (0, 1, 0), 5, 0.7)
    for s in (-1, 1):
        box(s * 5.6, back + 0.4, 0, 11, 0.8, 11.6, 'grey')
        for k in range(4):
            box(s * 5.6, back + 0.95, 0.5 + k * 2.8, 10.4, 0.35, 2.4, 'rib')
        box(s * 12.1, back + 1.2, 0, 1.8, 2.4, 13, 'pale')
        lamp_on((s * 12.1, back + 2.4, 6.5), (0, 0, 1), (0, 1, 0), 10, 0.6)
        lamp_on((s * 2.2, back + 1.15, 12.6), (1, 0, 0), (0, 1, 0), 3, 0.4, 'red')
    box(0, back + 1.2, 11.6, 26, 2.4, 2.0, 'pale')
    box(0, back + 2.0, 17, 38, 4, 1.0, 'rib')
    box(0, back + 2.0, 22, 38, 4.6, 1.2, 'rib')
    box(0, back + 0.8, 18, 36, 1.2, 4, 'dark')
    for i in range(-6, 7):
        lamp_on((i * 2.8, back + 1.42, 20), (1, 0, 0), (0, 1, 0), 2.1, 1.9, 'window')
        box(i * 2.8 + 1.4, back + 2.4, 18, 0.35, 2.8, 4, 'grey')

    # the roof: deep girders, trusses between, strips of light
    for y in range(back + 6, front, 8):
        box(0, y, tall - 2.2, wide * 2, 1.3, 2.2, 'dark')
        for x in (-36, -18, 0, 18, 36):
            box(x, y + 4, tall - 0.35, 9.4, 0.75, 0.3, 'grey')
            box(x, y + 4, tall - 0.42, 8.8, 0.36, 0.08, 'strip')
    for x in (-27, -9, 9, 27):
        lattice((x, back + 2, tall - 3.4), (x, front - 1, tall - 3.4), 1.5, 'grey', 3.0)
    ROOM.add([(-wide, back, tall), (wide, back, tall), (wide, front, tall), (-wide, front, tall)], [[3, 2, 1, 0]], toned('black'))

    # gantries by the mouth
    for x, y, h, name in ((-44.5, 50, 31, 'grey'), (-39.5, 54, 22, 'rust'), (36, 50, 31, 'rust')):
        lattice((x, y, 1.2), (x, y, h), 2.5, name, 2.5, 0.11)
        box(x, y, 0, 4.4, 4.4, 1.2, 'dark')
        for z in (8, 16):
            box(x, y, z, 4.2, 4.2, 0.2, 'dark')
            c = [(x - 2.1, y - 2.1, z + 0.2), (x + 2.1, y - 2.1, z + 0.2), (x + 2.1, y + 2.1, z + 0.2), (x - 2.1, y + 2.1, z + 0.2)]
            rail(c + c[:1])
        lamp_on((x, y - 2.2, 0.7), (1, 0, 0), (0, -1, 0), 2.4, 0.25, 'red')
    lattice((-44.5, 50, 24), (-30, 50, 24), 1.4, 'grey', 1.4)
    hose([(-31, 50, 23.2), (-31, 50, 19), (-30.6, 50, 17.5), (-31, 50, 16)], 0.09)

    # on the deck: where a shuttle stands, and its lines
    ring = [(math.cos(math.tau * i / 64), math.sin(math.tau * i / 64)) for i in range(64)]
    prism([(x * 6.6, 8 + y * 6.6) for x, y in ring], flat(0), 0, 0.1, 'dark')
    prism([(x * 6.0, 8 + y * 6.0) for x, y in ring], flat(0), 0.09, 0.13, 'lamp')
    for s in (-1, 1):
        line((s * 11, -40), (s * 11, 52), 0.22, 'redpaint')
        for i in range(24):
            box(s * 25, -38 + i * 3.8, 0, 0.3, 0.3, 0.07, 'strip')
        for y in (-34, -12, 24):
            outline([(s * 29, y), (s * 37, y), (s * 37, y + 7), (s * 29, y + 7)][::s], 0.16, 'redpaint')
            outline([(s * 31.5, y + 2.2), (s * 34.5, y + 2.2), (s * 34.5, y + 4.8), (s * 31.5, y + 4.8)][::s], 0.1, 'redpaint')
    line((-38, 27), (38, 27), 0.22, 'redpaint', 3, 1.5)
    for x, y, turn in ((-17, 46, 0.1), (-12, 47, -0.2), (19, 49, 0.3), (30, 44, 0)):
        crate(x, y, 2.6, 1.5, 1.3, random.choice(('grey', 'bluebox', 'dark')), turn)
    crate(-16.6, 46, 1.5, 1.2, 0.9, 'dark', 0.3, 1.34)
    for x, y, turn in ((-19, 30, 0.6), (24, 20, -1.2), (-38, -6, 1.57), (38, -20, -1.57)):
        console(x, y, turn)
    hose([(41, -18, 0.15), (38, -15, 0.15), (39, -10, 0.15), (35, -7, 0.15), (36, -2, 0.15), (42, 1, 0.3)], 0.16)
    hose([(-42, 12, 0.3), (-37, 14, 0.15), (-38, 19, 0.15), (-33, 20, 0.15), (-31, 31, 0.15)], 0.16)


# ── a hall for TIEs ───────────────────────────────────────────────────────────
RACKS = {'x': (-16, 16), 'y': (-27, -18, -9, 0, 9, 18, 27), 'z': 13.6}     # where a TIE hangs (its middle)
def tie_bay():
    wide, back, front, tall = 31, -42, 42, 21.5
    gate = 3.0
    hatch = [(-5.5 + 0, -3.2), (-3.2, -5.5), (3.2, -5.5), (5.5, -3.2), (5.5, 3.2), (3.2, 5.5), (-3.2, 5.5), (-5.5, 3.2)]
    deck(-wide, wide, back, front, hatch)
    shaft(hatch, 13)

    # the walls, each (place, length): plates floor to roof, and columns of small lamps between
    def wall(place, out, along, length, doors=()):
        bays = round(length / 5.2)
        step = length / bays
        at = lambda u, v, t=0: Vector(place(u, v, t))
        slab = lambda u, v, w, h, t, name: prism([(u - w / 2, v), (u + w / 2, v), (u + w / 2, v + h), (u - w / 2, v + h)], place, 0, t, name)
        prism([(-length / 2, 0), (length / 2, 0), (length / 2, tall), (-length / 2, tall)], place, -0.5, 0.02, 'dark')
        for i in range(bays):
            u = -length / 2 + step * (i + 0.5)
            shut = any(a < u < b for a, b in doors)
            # four uneven plates high, each in two leaves
            v = 7.6 if shut else 1.5
            for h in ((6.4, 5.4) if shut else (4.3, 6.2, 5.0, 3.0)):
                for s in (-1, 1):
                    slab(u + s * (step - 1.3) / 4, v, (step - 1.3) / 2 - 0.07, h - 0.1, 0.5 + random.choice((0, 0, 0.1)), 'pale')
                v += h
            for s in (-1, 1):
                bar(at(u + s * 0.75, 7.6 if shut else 1.5, 0.66), at(u + s * 0.75, tall, 0.66), 0.07, 'grey', 6)
            if not shut:
                slab(u, 0, step, 1.5, 0.35, 'dark')
                for k in range(-2, 3):
                    lamp_on(at(u + k * 0.55, 0.85, 0.36), (0, 0, 1), out, 0.7, 0.3, 'blue', 0.05)
                if i % 3 == 1:
                    slab(u, 2.1, 1.5, 1.9, 0.75, 'grey')
                    lamp_on(at(u, 3.1, 0.76), along, out, 0.9, 0.5, 'window', 0.08)
        for i in range(bays + 1):
            u = -length / 2 + step * i
            if any(a + 0.1 < u < b - 0.1 for a, b in doors):
                continue
            slab(u, 0, 1.15, tall, 0.28, 'dark')
            for s in (-1, 1):
                slab(u + s * 0.52, 0, 0.16, tall, 0.72, 'rib')
            for k in range(14):
                v = 2.6 + k * 1.36
                lamp_on(at(u, v, 0.29), (0, 0, 1), out, 1.02, 0.3, 'strip', 0.06)
            # a wedge of a foot, its lamp on the slope
            n, a = Vector(out), Vector(along)
            base = at(u, 0)
            prism([(0, 0), (2.1, 0), (2.1, 0.35), (0.6, 2.3), (0, 2.3)], lambda p, q, t: base + n * p + Vector((0, 0, q)) + a * t, -0.62, 0.62, 'pale')
            slope = (n * 1.5 - Vector((0, 0, 1.95))).normalized()
            lamp_on(base + n * 1.35 + Vector((0, 0, 1.33)), slope, n * 1.95 + Vector((0, 0, 1.5)), 1.5, 0.42)

    wall(lambda u, v, t: (-wide + t, u, v), (1, 0, 0), (0, 1, 0), front - back)
    wall(lambda u, v, t: (wide - t, u, v), (-1, 0, 0), (0, 1, 0), front - back)
    wall(lambda u, v, t: (u, back + t, v), (0, 1, 0), (1, 0, 0), wide * 2)
    wall(lambda u, v, t: (u, front - t, v), (0, -1, 0), (1, 0, 0), wide * 2, doors=((-10.4, 10.4),))

    # the great door in the far wall
    for s in (-1, 1):
        for k in range(3):
            prism([(0.08, 0.05 + k * 2.4), (9.0, 0.05 + k * 2.4), (9.0, 2.35 + k * 2.4), (0.08, 2.35 + k * 2.4)], lambda u, v, t, s=s: (s * u, front - t, v), 0, 0.55 + 0.1 * (k % 2), 'grey')
        prism([(9.0, 0), (10.6, 0), (10.6, 9.2), (0, 9.2), (0, 7.4), (8.0, 7.4), (9.0, 6.6)], lambda u, v, t, s=s: (s * u, front - t, v), 0, 1.5, 'rib')
        lamp_on((s * 9.8, front - 1.5, 3.9), (0, 0, 1), (0, -1, 0), 5, 0.5)
        lamp_on((s * 4.2, front - 1.5, 8.3), (1, 0, 0), (0, -1, 0), 5, 0.4, 'red')

    # the roof: shallow beams with a strip of light in every gap, and the two racks' rails
    ROOM.add([(-wide, back, tall), (wide, back, tall), (wide, front, tall), (-wide, front, tall)], [[3, 2, 1, 0]], toned('grey'))
    for i in range(28):
        y = back + 1.5 + i * 3
        box(0, y, tall - 0.9, wide * 2, 0.8, 0.9, 'dark')
        for x in (-20.5, 0, 20.5):
            box(x, y + 1.5, tall - 0.14, 17.5, 0.34, 0.1, 'strip')
    for x in RACKS['x']:
        for s in (-1, 1):
            lattice((x + s * 1.5, back + 1, tall - 1.7), (x + s * 1.5, front - 1, tall - 1.7), 1.1, 'dark', 1.5)
        for y in RACKS['y']:
            top, hang = tall - 1.2, RACKS['z']
            box(x, y, tall - 2.9, 4.2, 1.7, 1.1, 'grey')
            box(x, y, tall - 3.9, 2.5, 1.2, 1.0, 'bluebox')
            lamp_on((x + 2.12, y, tall - 2.4), (0, 1, 0), (1, 0, 0), 0.9, 0.2, 'red')
            for s in (-1, 1):
                bar((x, y + s * 0.45, tall - 3.9), (x, y + s * 1.55, hang + 1.0), 0.13, 'dark', 6)
                bar((x, y + s * 1.55, hang + 1.0), (x, y + s * 1.55, hang + 0.1), 0.2, 'grey', 6)
    lattice((0, back + 1, tall - 1.8), (0, front - 1, tall - 1.8), 1.2, 'grey', 2.4)

    # a walk along both sides and across the near end, high up, and stairs to it
    walk, out = 8.6, 2.1
    for s in (-1, 1):
        x = s * (wide - 1.7)
        box(x, 0, walk, out, front - back - 2, 0.22, 'dark')
        rail([(s * (wide - 2.75), back + 3, walk + 0.2), (s * (wide - 2.75), front - 1, walk + 0.2)], every=2.6)
        for i in range(17):
            y = back + 2 + i * 5.2
            bar((s * (wide - 0.6), y, walk - 1.5), (s * (wide - 2.7), y, walk), 0.08, 'dark')
        for i in range(8):
            box(s * (wide - 2.76), back + 7 + i * 10, walk + 0.03, 0.06, 3.2, 0.14, 'strip')
    box(0, back + 1.7, walk, wide * 2 - 2, out, 0.22, 'dark')
    rail([(-wide + 2.8, back + 2.75, walk + 0.2), (wide - 2.8, back + 2.75, walk + 0.2)], every=2.6)
    for s in (-1, 1):
        box(s * (wide - 4.2), 17, walk / 2, 3.0, 2.2, 0.2, 'dark')
        stairs((s * (wide - 3.4), 26.0 - 8.0, walk), (0, -1), 0.01 + walk / 2 - 0.2)
        stairs((s * (wide - 5.0), 16.4, walk / 2 + 0.1), (0, 1), walk / 2)
        for y in (16.1, 17.9):
            for x in (wide - 5.5, wide - 2.9):
                bar((s * x, y, 0), (s * x, y, walk / 2), 0.1, 'dark')

    # platforms to work on a TIE from
    def platform(x, y, w, d, h, way):
        box(x, y, h, w, d, 0.22, 'dark')
        for i in range(int(w // 1.2)):
            box(x - w / 2 + 0.9 + i * 1.2, y, h + 0.22, 0.9, d - 0.5, 0.03, 'grey')
        for sx in (-1, 1):
            for sy in (-1, 1):
                lattice((x + sx * (w / 2 - 0.6), y + sy * (d / 2 - 0.6), 0), (x + sx * (w / 2 - 0.6), y + sy * (d / 2 - 0.6), h), 0.6, 'dark', 0.8, 0.045)
        corner = [(x - w / 2, y - d / 2, h + 0.2), (x + w / 2, y - d / 2, h + 0.2), (x + w / 2, y + d / 2, h + 0.2), (x - w / 2, y + d / 2, h + 0.2)]
        rail(corner[:2])
        rail(corner[2:])
        stairs((x + way * w / 2, y, h + 0.1), (way, 0), h)
        for s in (-1, 1):
            lamp_on((x, y + s * (d / 2), h + 0.1), (1, 0, 0), (0, s, 0), w * 0.6, 0.1, 'strip', 0.03)
    platform(-14, -24, 9, 3.2, 2.7, 1)
    platform(-14, -16.5, 9, 3.2, 2.7, 1)
    platform(15, 20, 10, 3.4, 3.2, -1)

    # the crew's cabin, long and low against a wall
    box(-wide + 4.4, 1, 0, 4.2, 15, 3.5, 'pale')
    box(-wide + 4.4, 1, 3.5, 4.5, 15.3, 0.4, 'grey')
    for i in range(10):
        box(-wide + 4.4, -5.6 + i * 1.46, 3.9, 3.4, 1.0, 0.45, 'dark')
    for y, w in ((-3.6, 4.2), (4.6, 4.2)):
        lamp_on((-wide + 6.5, y, 2.0), (0, 1, 0), (1, 0, 0), w, 1.35, 'window', 0.16)
    box(-wide + 6.5, 0.6, 0.05, 0.14, 1.5, 2.4, 'dark')
    lamp_on((-wide + 6.58, 0.6, 2.75), (0, 1, 0), (1, 0, 0), 0.8, 0.14, 'red', 0.04)

    # the deck's paint: lanes, a stand for a TIE at each bracket, arrows to the hatch
    for s in (-1, 1):
        for x, w in ((7.6, 0.42), (24.3, 0.42)):
            line((s * x, back + 4), (s * x, front - 4), w, 'mark', 0.75, 0.75)
        for y in (-28, 9, 28) if s > 0 else (-30, 12, 30):
            x = s * 16
            for e in (-1, 1):
                shape = [(-4.2, 2.6), (-3.2, 3.6), (3.2, 3.6), (4.2, 2.6)]
                for a, b in zip(shape, shape[1:]):
                    line((x + a[0], y + e * a[1]), (x + b[0], y + e * b[1]), 0.14, 'mark')
                line((x - 2.4, y + e * 3.25), (x + 2.4, y + e * 3.25), 0.07, 'mark')
                line((x - 0.9, y + e * 0.5), (x + 0.9, y + e * 0.5), 0.07, 'mark')
            for e in (-1, 1):
                box(x + e * 5.2, y - 4.2, 0, 0.3, 0.3, 0.08, 'red')
        tip = s * 11
        painted([(-2.6, tip + s * 5), (0, tip), (2.6, tip + s * 5), (2.6, tip + s * 8), (0, tip + s * 3.2), (-2.6, tip + s * 8)][::s], 'mark')
    for i in range(44):
        y = back + 4.5 + i * 1.72
        painted([(27.3, y), (29.0, y + 0.8), (29.0, y + 1.5), (27.3, y + 0.7)], 'mark')
    for i in range(8):
        a, b = Vector((*hatch[i], 0)), Vector((*hatch[(i + 1) % 8], 0))
        line((a * 1.17)[:2], (b * 1.17)[:2], 0.18, 'redpaint')

    # what lies about
    for x, y, w, d, h, name, turn in ((8.6 + 2, -9, 2.2, 1.4, 1.3, 'bluebox', 0.1), (13.2, -8.6, 2.0, 1.4, 1.0, 'grey', -0.15), (11.2, -11.2, 1.5, 1.5, 1.5, 'dark', 0.4),
                                      (-9.6, 8.2, 2.6, 1.5, 1.2, 'grey', 0.2), (-9.9, 10.4, 1.6, 1.4, 1.1, 'bluebox', -0.3), (25.6, -20, 2.4, 3.6, 2.1, 'grey', 0), (25.7, -15.6, 2.2, 3.4, 1.7, 'dark', 0.05),
                                      (-22, 25, 4.4, 2.3, 2.2, 'dark', 1.57), (-22.2, 31, 3.0, 2.3, 1.7, 'grey', 1.5), (19, -38.5, 5.0, 2.1, 1.9, 'dark', 0), (12.8, -38.3, 3.0, 2.0, 1.6, 'bluebox', 0.1)):
        crate(x, y, w, d, h, name, turn)
    crate(10.7, -9, 1.5, 1.2, 0.8, 'dark', 0.5, 1.34)
    crate(25.6, -19.6, 1.9, 1.6, 1.1, 'bluebox', 0.2, 2.14)
    for x, y, turn in ((9.5, 3.0, -1.57), (-9.5, -3.0, 1.57), (-7.5, -19.5, -1.57)):
        console(x, y, turn)
    hose([(9.3, 2, 0.3), (11, 0, 0.14), (14, 1.5, 0.14), (14.5, 5, 0.14), (18, 5.6, 0.14), (19, 8.4, 0.14)], 0.15)
    hose([(-10, -22, 2.5), (-8.9, -21.6, 0.9), (-8.3, -20, 0.14), (-10, -18, 0.14), (-9, -15, 0.14), (-11, -13, 0.14)], 0.13)
    hose([(-24, 9.5, 0.4), (-21, 10.5, 0.14), (-20, 14, 0.14), (-17, 13, 0.14)], 0.15)


# ── Skystrike's, for the graduation ──────────────────────────────────────────
def ceremony_hall():
    # (ceremonyShots.js has everyone's places: the mouth, the far end and the dais are where it says)
    wide, back, front, tall = 17, -25, 17, 13
    DECK.add([(-wide, back, 0), (wide, back, 0), (wide, front, 0), (-wide, front, 0)], [[0, 1, 2, 3]], tuple(c * 0.45 for c in PAINT['deck']))

    # the mouth, framed in light
    gape, high, sill = 28, 10.9, 0.3
    hole = [(u, v + sill + high / 2) for u, v in rounded(gape, high, 1.9, 8)]
    for side in (1, -1):
        mine = sorted(((u, v) for u, v in hole if u * side > 0), key=lambda p: math.atan2(p[1] - sill - high / 2, p[0] * side))
        prism([(0, 0), (wide * side, 0), (wide * side, tall), (0, tall), (0, sill + high)] + mine[::-1] + [(0, sill)], lambda u, v, t: (u, front + t, v), 0, 1.2, 'rib')
    outer = [(u, v + sill + high / 2) for u, v in rounded(gape + 0.9, high + 0.9, 2.3, 8)]
    for i in range(len(hole)):
        j = (i + 1) % len(hole)
        q = [(hole[i], 0), (hole[j], 0), (hole[j], -0.25), (hole[i], -0.25), (outer[i], -0.25), (outer[j], -0.25), (outer[j], 0), (outer[i], 0)]
        GLOWS.add([(u, front + w, max(v, 0.02)) for (u, v), w in q], [[0, 1, 2, 3], [3, 2, 5, 4], [4, 5, 6, 7]], 'mouth')
    for side in (-1, 1):
        for k in range(5):
            box(side * 15.8, front - 0.1, 0.9 + k * 2.4, 2.2, 0.25, 2.25, random.choice(('grey', 'rib', 'grey', 'dark')))
        for k in (-0.5, 0, 0.5):
            lamp_on((side * 15.5 + k, front - 0.02, 0.5), (1, 0, 0), (0, -1, 0), 0.34, 0.2, 'blue', 0.04)

    # the ribs, as the landing bay's: a foot on the deck, leaning back to the wall, its lamps
    pitch, thick = 4.0, 1.6
    edge = [(2.5, 0), (2.5, 0.6), (1.35, 2.5), (0.7, 6.3), (0.5, tall)]
    for side in (-1, 1):
        face = lambda u, v, t, s=side: (s * (wide - u), t, v)
        count = 10
        for i in range(count):
            y = back + 2.6 + i * pitch
            prism([(-0.4, 0), *edge, (-0.4, tall)], face, y - thick / 2, y + thick / 2, 'pale')
            for e in (-1, 1):
                prism([(u + 0.03, v) for u, v in edge] + [(u - 0.2, v) for u, v in edge[::-1]], face, y + e * (thick / 2 - 0.17) - 0.06, y + e * (thick / 2 - 0.17) + 0.06, 'dark')
            for (u0, v0), (u1, v1), cuts in ((edge[1], edge[2], 1), (edge[2], edge[3], 2), (edge[3], edge[4], 3)):
                a, b = Vector(face(u0, v0, y)), Vector(face(u1, v1, y))
                way = (b - a).normalized()
                out = Vector((-side * abs(way.z), 0, abs(way.x))).normalized()
                for k in range(cuts):
                    length = (b - a).length / cuts
                    lamp_on(a + way * length * (k + 0.5), way, out, length * 0.74, 0.56 if cuts < 3 else 0.48, rim=0.06)
            lamp_on((side * (wide - 2.5), y, 0.32), (0, 1, 0), (-side, 0, 0), 0.5, 0.09, 'red' if i % 3 else 'blue', 0.04)
            if i == count - 1:
                continue
            # between them: plates, a shelf, pipes, blue light low down
            m, gap = y + pitch / 2, pitch - thick
            for k in range(6):
                box(side * (wide - 0.05), m, 0.9 + k * 2.05, 0.4 + random.choice((0, 0.12)), gap, 1.95, random.choice(('grey', 'rib', 'grey', 'dark')))
            box(side * (wide - 0.75), m, 3.3, 1.2, gap, 0.16, 'grey')
            box(side * (wide - 0.55), m, 0, 1.1, gap, 0.75, 'dark')
            for k in (-1, 0, 1):
                lamp_on((side * (wide - 0.34), m + k * 0.62, 1.7), (0, 0, 1), (-side, 0, 0), 0.8, 0.24, 'blue', 0.05)
            if i % 2:
                lamp_on((side * (wide - 0.36), m, 5.2), (0, 1, 0), (-side, 0, 0), 1.3, 0.2, 'window', 0.05)
            for k in (-0.75, 0.8):
                bar((side * (wide - 0.45), m + k, 0.7), (side * (wide - 0.45), m + k, tall), 0.07, 'grey', 7)

    # the far end, which the cameras look at most: plates, ribs with their lamps, the
    # blast doors, and the dark round the Empire's wheel (the game hangs it there)
    place = lambda u, v, t: (u, back + t, v)
    slab = lambda u, v, w, h, t, name: prism([(u - w / 2, v), (u + w / 2, v), (u + w / 2, v + h), (u - w / 2, v + h)], place, 0, t, name)
    slab(0, 0, wide * 2, tall, 0.05, 'dark')
    for s in (-1, 1):
        for x, w in ((6.95, 2.5), (10.65, 2.5), (14.2, 2.2)):
            v = 1.0
            for h in (1.75, 2.7, 3.1, 2.2, 2.1):
                for half in (-1, 1):
                    slab(s * x + half * w / 4, v, w / 2 - 0.05, h - 0.07, 0.3 + random.choice((0, 0, 0.07)), random.choice(('pale', 'rib', 'pale')))
                v += h
            slab(s * x, 0, w, 1.0, 0.45, 'dark')
            for k in (-0.7, 0, 0.7):
                lamp_on((s * x + k, back + 0.45, 0.55), (1, 0, 0), (0, 1, 0), 0.46, 0.22, 'blue', 0.04)
        for x in (5.1, 8.8, 12.5):
            lean = [(1.5, 0), (1.5, 0.5), (0.95, 2.2), (0.75, tall), (0, tall), (0, 0)]
            prism(lean, lambda u, v, t, x=s * x: (x + t, back + u, v), -0.55, 0.55, 'pale')
            for e in (-1, 1):
                prism([(u + 0.03, v) for u, v in lean[:4]] + [(u - 0.15, v) for u, v in lean[:4][::-1]], lambda u, v, t, x=s * x: (x + t, back + u, v), e * 0.44 - 0.04, e * 0.44 + 0.04, 'dark')
            for low, top in ((0.5, 2.2), (2.2, 4.9), (4.9, 7.6), (7.6, 10.2), (10.2, 12.8)):
                depth = lambda v: 1.5 + (0.95 - 1.5) * (v - 0.5) / 1.7 if v < 2.2 else 0.95 - 0.2 * (v - 2.2) / (tall - 2.2)
                a, b = Vector((s * x, back + depth(low), low)), Vector((s * x, back + depth(top), top))
                way = (b - a).normalized()
                lamp_on((a + b) / 2, way, (0, way.z, -way.y), (b - a).length * 0.76, 0.42, rim=0.06)
        # a leaf of the doors, and its frame
        for k in range(3):
            slab(s * 1.52, 0.04 + k * 1.58, 2.96, 1.5, 0.35 + 0.06 * (k % 2), 'grey')
        prism([(3.05, 0), (4.1, 0), (4.1, 5.9), (0, 5.9), (0, 4.85), (2.5, 4.85), (3.05, 4.3)], lambda u, v, t, s=s: (s * u, back + t, v), 0, 0.85, 'rib')
        lamp_on((s * 3.58, back + 0.85, 2.4), (0, 0, 1), (0, 1, 0), 3.2, 0.24, 'lamp', 0.06)
        lamp_on((s * 1.5, back + 0.85, 5.38), (1, 0, 0), (0, 1, 0), 2.0, 0.18, 'red', 0.05)
    slab(0, 5.9, 8.9, 0.4, 1.2, 'rib')
    disc = [(math.cos(math.tau * i / 48) * 2.45, 9.1 + math.sin(math.tau * i / 48) * 2.45) for i in range(48)]
    slab(0, 6.3, 8.9, tall - 6.3, 0.25, 'grey')
    prism(disc, place, 0.2, 0.42, 'dark')

    # the roof: girders, trusses, strips of light
    for i in range(10):
        y = back + 2.6 + i * pitch
        box(0, y, tall - 0.95, wide * 2, 0.6, 0.95, 'dark')
        for x in (-10.5, -3.5, 3.5, 10.5):
            if i < 9:
                box(x, y + 2, tall - 0.16, 4.2, 0.4, 0.14, 'grey')
                box(x, y + 2, tall - 0.2, 3.9, 0.18, 0.05, 'strip')
    for x in (-7, 7):
        lattice((x, back + 1, tall - 1.5), (x, front - 0.5, tall - 1.5), 0.8, 'grey', 1.6, 0.04)
    ROOM.add([(-wide, back, tall), (wide, back, tall), (wide, front, tall), (-wide, front, tall)], [[3, 2, 1, 0]], toned('black'))

    # the dais, lit round its foot, and the deck's lines
    box(0, 1.7, 0.09, 7.2, 4.6, 0.15, 'pale')
    box(0, 1.7, 0, 7.0, 4.4, 0.09, 'strip')
    rim = [(-3.45, -0.45), (3.45, -0.45), (3.45, 3.85), (-3.45, 3.85)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        side = Vector((a.y - b.y, b.x - a.x, 0)).normalized() * 0.04
        where('dark', False).add([(*(a - side)[:2], 0.243), (*(b - side)[:2], 0.243), (*(b + side)[:2], 0.243), (*(a + side)[:2], 0.243)], [[0, 1, 2, 3]], toned('dark'))
    for s in (-1, 1):
        line((s * 0.95, back + 1.6), (s * 0.95, -1.2), 0.09, 'mark')
        line((s * 6.2, back + 1.6), (s * 6.2, front - 1), 0.12, 'redpaint')
        for i in range(19):
            box(s * 7.0, back + 2.4 + i * 2.1, 0, 0.16, 0.16, 0.04, 'strip')
    for x, y, w, d, h, name, turn in ((-13.2, -22.2, 1.7, 1.1, 1.0, 'grey', 0.1), (-11.3, -22.4, 1.2, 1.0, 0.9, 'bluebox', -0.2), (13.3, -22.3, 1.6, 1.2, 1.1, 'dark', -0.1)):
        crate(x, y, w, d, h, name, turn)


# ── a Star Destroyer's concourse, which the main menu stands in ────────────────
# After the original's main menu: a round well of a room, a great column up its middle,
# walkways at three heights with lit edges and striped rails, doors with teeth. Round
# about the column: `a` is degrees from straight ahead (+Y here), clockwise; `r` from
# the middle. concourse.js has the doors' places and the walkways' too: keep them alike.
DOORS = ((-60, 0.0, True), (-35, 0.0, True), (-15, 5.6, False), (35, 5.6, False), (55, 5.6, False))     # where, how high, round-headed or not
def facing(points, toward, name, tone=None, thin=False):
    """one flat piece, its face to `toward`"""
    p = [Vector(q) for q in points]
    n = (p[1] - p[0]).cross(p[2] - p[0])
    order = list(range(len(p)))
    where(name, thin).add(p, [order if n.dot(Vector(toward) - p[0]) > 0 else order[::-1]], tone or toned(name))



def blast_door(number, foot, out, round_, hub_=True):
    """a door in a wall at `foot`, `out` the way through it: its frame, the passage behind, its two leaves (nodes `door_N_l/_r`)"""
    global LEAF
    foot, out = Vector(foot), Vector(out).normalized()
    side = Vector((out.y, -out.x, 0))
    place = lambda u, v, t: foot + out * t + side * u + Vector((0, 0, v))
    wide, high = 1.9, 3.3
    hole = [(-wide, 0), (-wide, high * 0.35), (-wide, high * 0.7), (-wide, high - 0.45), (-wide + 0.45, high), (-0.6, high), (0.6, high), (wide - 0.45, high), (wide, high - 0.45), (wide, high * 0.7), (wide, high * 0.35), (wide, 0)]
    if round_:
        rim_ = [(-2.9, 0), (-3.12, 1.0), (-3.02, 1.9), (-2.6, 2.85), (-1.95, 3.55), (-0.75, 4.15), (0.75, 4.15), (1.95, 3.55), (2.6, 2.85), (3.02, 1.9), (3.12, 1.0), (2.9, 0)]
    else:
        rim_ = [(-2.75, 0), (-2.75, 1.3), (-2.75, 2.6), (-2.75, 3.5), (-2.1, 4.1), (-0.6, 4.1), (0.6, 4.1), (2.1, 4.1), (2.75, 3.5), (2.75, 2.6), (2.75, 1.3), (2.75, 0)]
    near, far = -0.55, 0.6
    for i in range(len(hole) - 1):
        p, q, r, s = hole[i], hole[i + 1], rim_[i + 1], rim_[i]
        tone = toned('door', 0.07)
        front = Vector(place(0, 1.6, -9))
        facing([place(*p, near), place(*q, near), place(*r, near + 0.12), place(*s, near + 0.12)], front, 'door', tone)
        facing([place(*p, near), place(*q, near), place(*q, far), place(*p, far)], place(0, 1.5, 0), 'grey')
        mid = Vector(place((r[0] + s[0]) / 2 * 1.6, 1 + (r[1] + s[1]) / 2 * 1.3, near))
        facing([place(*s, near + 0.12), place(*r, near + 0.12), place(*r, 0.3), place(*s, 0.3)], mid, 'grey')
    # its lights: a line inside the frame, a lamp over it
    for s in (-1, 1):
        prism([(s * (wide + 0.16), 0.5), (s * (wide + 0.24), 0.5), (s * (wide + 0.24), high - 0.7), (s * (wide + 0.16), high - 0.7)], place, near - 0.03, near + 0.05, 'ice')
    lamp_on(place(0, high + 0.38, near + 0.07), side, -out, 1.5, 0.2, 'lamp', 0.07)
    # the wall close about it
    for s in (-1, 1):
        facing([place(s * 2.5, 0, 0.1), place(s * 3.4, 0, 0.1), place(s * 3.4, 4.5, 0.1), place(s * 2.5, 4.5, 0.1)], place(0, 2, -9), 'umber')
    facing([place(-3.4, 3.6, 0.12), place(3.4, 3.6, 0.12), place(3.4, 4.6, 0.12), place(-3.4, 4.6, 0.12)], place(0, 2, -9), 'umber')
    # what is behind: a passage, its ribs and lights
    deep, w, h = 7.0, wide + 0.25, high + 0.15
    for i in range(5):
        t0, t1 = far + (deep - far) * i / 5, far + (deep - far) * (i + 1) / 5
        inside = place(0, 1.5, (t0 + t1) / 2)
        for p, q, name in (((-w, 0), (w, 0), 'grey'), ((-w, h), (w, h), 'dark'), ((-w, 0), (-w, h), 'pale'), ((w, 0), (w, h), 'pale')):
            facing([place(*p, t0), place(*q, t0), place(*q, t1), place(*p, t1)], inside, name)
        for s in (-1, 1):
            prism([(s * w, 0), (s * (w - 0.3), 0), (s * (w - 0.16), h), (s * w, h)], place, t1 - 0.25, t1, 'rib')
            lamp_on(place(s * (w - 0.02), 1.7, (t0 + t1) / 2 - 0.1), (0, 0, 1), -side * s, 1.5, 0.22, 'window' if number % 2 else 'lamp', 0.06)
    facing([place(-w, 0, deep), place(w, 0, deep), place(w, h, deep), place(-w, h, deep)], place(0, 1, 0), 'grey')
    for s in (-1, 1):
        prism([(s * 0.05, 0), (s * 1.0, 0), (s * 1.0, 2.5), (s * 0.05, 2.5)], place, deep - 0.15, deep, 'rib')
    lamp_on(place(0, 2.85, deep), side, -out, 1.6, 0.16, 'red', 0.05)
    # its two leaves: teeth that close on each other, spokes from a hub
    TEETH, bite = 6, 0.13
    teeth = [(bite * (1 if k % 2 else -1), high * k / TEETH) for k in range(TEETH + 1)]
    for s in (-1, 1):
        LEAF = LEAVES.setdefault(f"door_{number}_{'l' if s < 0 else 'r'}", Part())
        edge = [(wide * s, 0), *teeth, (wide * s, high)]
        prism(edge, place, 0.02, 0.18, 'slate')
        # (the pale work on it follows the teeth)
        prism([*teeth, *[(u + s * 0.3, v) for u, v in teeth[::-1]]], place, -0.03, 0.03, 'door')
        for v0, v1 in ((0, 0.24), (high - 0.24, high)):
            prism([(s * 0.16, v0), (s * wide, v0), (s * wide, v1), (s * 0.16, v1)], place, -0.03, 0.03, 'door')
        if round_ or not hub_:
            spokes = ((1.05, 0.62), (2.15, 2.35))
            for v0, v1 in spokes:
                prism([(s * 0.3, v0 - 0.1), (s * wide, v1 - 0.1), (s * wide, v1 + 0.1), (s * 0.3, v0 + 0.1)], place, -0.03, 0.03, 'door')
        else:
            hub = [(s * max(0.16, math.cos(k / 8 * math.pi - math.pi / 2) * 1.05), high * 0.47 + math.sin(k / 8 * math.pi - math.pi / 2) * 0.82) for k in range(9)]
            prism(hub, place, -0.05, 0.03, 'door')
            for v0, v1 in ((1.1, 0.35), (1.55, 1.55), (2.0, 2.9)):
                prism([(s * 0.7, v0 - 0.11), (s * wide, v1 - 0.11), (s * wide, v1 + 0.11), (s * 0.7, v0 + 0.11)], place, -0.03, 0.03, 'door')
        LEAF = None


LOW, MIDDLE, TOP, PIT, WALL = 0.0, 5.6, 10.6, -8.0, 20.0
RISE = 2.4                               # how much higher the roof is than the gallery's wall once was, for a taller window
VIEW = (TOP + 0.45, 15.5 + RISE)         # the gallery's window, all the way round: its sill and head


def concourse():
    def at(a, r, z):
        a = math.radians(a)
        return Vector((math.sin(a) * r, math.cos(a) * r, z))

    def swept(profile, a0, a1, name, step=2.5, thin=False, tone=None):
        """an outline of (r, z)s taken round from a0 to a1"""
        count, n = max(1, round((a1 - a0) / step)), len(profile)
        whole = abs(a1 - a0 - 360) < 1e-6
        rows = count if whole else count + 1
        points = [at(a0 + (a1 - a0) * i / count, r, z) for i in range(rows) for r, z in profile]
        faces = [[i * n + k, i * n + (k + 1) % n, ((i + 1) % rows) * n + (k + 1) % n, ((i + 1) % rows) * n + k] for i in range(count) for k in range(n)]
        if not whole:
            faces += [list(range(n))[::-1], [(rows - 1) * n + k for k in range(n)]]
        if sum(points[f[0]].dot(points[f[i]].cross(points[f[i + 1]])) for f in faces for i in range(1, len(f) - 1)) < 0:
            faces = [f[::-1] for f in faces]
        where(name, thin).add(points, faces, tone or toned(name))

    def striped(points, every=0.34):
        """the top rail, in black and yellow, and its posts"""
        left = 0
        for a, b in zip(points, points[1:]):
            a, b = Vector(a), Vector(b)
            count = max(1, round((b - a).length / every))
            for i in range(count):
                bar(a.lerp(b, i / count) + Vector((0, 0, 1.08)), a.lerp(b, (i + 1) / count) + Vector((0, 0, 1.08)), 0.055, 'yellow' if (i + left) % 2 else 'black')
            left += count
            bar(a + Vector((0, 0, 0.55)), b + Vector((0, 0, 0.55)), 0.022, 'grey')
        run = 0
        for i, p in enumerate(points):
            p = Vector(p)
            run += (p - Vector(points[i - 1])).length if i else 9
            if run > 1.9 or i == len(points) - 1:
                bar(p, p + Vector((0, 0, 1.08)), 0.045, 'dark')
                run = 0
    arc = lambda a0, a1, r, z, step=2.5: [at(a0 + (a1 - a0) * i / max(1, round(abs(a1 - a0) / step)), r, z) for i in range(max(1, round(abs(a1 - a0) / step)) + 1)]

    # the wall: plates, with pillars of pipes, and holes where the doors and the gallery's window are
    def open_at(a0, a1, z0, z1):
        if any(a0 < a + 7.4 and a1 > a - 7.4 and z0 < z + 4.3 and z1 > z + 0.05 for a, z, _ in DOORS):
            return True
        return z0 < VIEW[1] - 0.1 and z1 > VIEW[0] + 0.1
    bands = (PIT, -4.2, LOW - 0.35, 2.2, 4.35, MIDDLE - 0.35, 7.8, 9.95, TOP - 0.3, *VIEW, 16.2 + RISE)
    for z0, z1 in zip(bands, bands[1:]):
        a = -180.0
        while a < 180 - 1e-6:
            seen = -125 < a < 125
            for wide in ((7.5, 5.0, 2.5) if random.random() < 0.3 else (5.0, 2.5)) if seen else (15.0, 5.0, 2.5):
                if a + wide <= 180 and not any(open_at(a + k * 2.5, a + (k + 1) * 2.5, z0, z1) for k in range(round(wide / 2.5))):
                    break
            else:
                a += 2.5
                continue
            deep = random.choice((0, 0.06, 0.12, 0.2)) if seen else 0
            name = random.choice(('bronze', 'bronze', 'bronze', 'bronze', 'grey', 'umber') if z0 < TOP - 1 else ('umber', 'grey', 'umber'))
            gap = 0.12
            swept([(WALL - deep, z0 + 0.04), (WALL - deep, z1 - 0.04), (WALL + 0.25, z1), (WALL + 0.25, z0)], a + gap, a + wide - gap, name, 2.5)
            # a raised strip or two on some
            if seen and wide >= 5 and random.random() < 0.45 and z1 - z0 > 1.5:
                for k in range(random.choice((1, 2, 3))):
                    c = a + wide * (0.25 + 0.22 * k)
                    swept([(WALL - deep - 0.1, z0 + 0.3), (WALL - deep - 0.1, z1 - 0.3), (WALL - deep + 0.02, z1 - 0.3), (WALL - deep + 0.02, z0 + 0.3)], c, c + 0.55, 'umber', 2.5)
            a += wide
    # (dark behind the gaps)
    a = -180.0
    while a < 180:
        for z0, z1 in zip(bands, bands[1:]):
            if not open_at(a, a + 2.5, z0, z1):
                facing([at(a, WALL + 0.24, z0), at(a + 2.5, WALL + 0.24, z0), at(a + 2.5, WALL + 0.24, z1), at(a, WALL + 0.24, z1)], (0, 0, 5), 'black')
        a += 2.5
    for a in (-112, -95, -76, -47.5, -24.5, -4, 10, 25, 45, 66, 80, 95, 112):
        for z0, z1 in ((PIT, LOW - 0.4), (LOW, MIDDLE - 0.3), (MIDDLE, TOP - 0.3)):
            if open_at(a - 1, a + 1, z0 + 0.1, z1 - 0.1):
                continue
            for off, r in ((0, 0.34), (1.35, 0.16)):
                c = at(a + off, WALL - 0.42, 0)
                count = 3
                for k in range(count):
                    lo, hi = z0 + (z1 - z0) * k / count, z0 + (z1 - z0) * (k + 1) / count
                    prism([(math.cos(math.tau * i / 9) * r, math.sin(math.tau * i / 9) * r) for i in range(9)], lambda u, v, t: (c.x + u, c.y + v, t), lo + 0.03, hi - 0.03, 'grey')
                    prism([(math.cos(math.tau * i / 9) * r * 1.18, math.sin(math.tau * i / 9) * r * 1.18) for i in range(9)], lambda u, v, t: (c.x + u, c.y + v, t), hi - 0.16, hi + 0.02, 'dark')

    # the roof: long curved slats turning about the column, lit from a ledge round the wall's head
    raised = lambda outline: [(r, z + RISE) for r, z in outline]
    swept(raised([(WALL - 0.75, 15.95), (WALL - 0.75, 16.3), (WALL - 0.62, 16.3), (WALL - 0.62, 16.1), (WALL + 0.2, 16.1), (WALL + 0.2, 15.95)]), 0, 360, 'umber', 5)
    swept(raised([(WALL - 0.45, 16.1), (WALL - 0.45, 16.17), (WALL - 0.2, 16.17), (WALL - 0.2, 16.1)]), 0, 360, 'sun', 5)
    vault = raised([(WALL + 0.1, 16.1), (19.6, 17.6), (18.5, 18.9), (16.6, 19.8), (14.2, 20.2), (11.6, 20.15), (9.2, 19.7), (7.2, 19.1), (5.6, 18.4), (4.4, 17.5), (3.75, 16.5)])
    SLATS, TURN = 40, 3.2
    for j in range(SLATS):
        lift, tone = 0.16 * (j % 2), toned(random.choice(('bronze', 'umber', 'bronze', 'grey')), 0.16)
        for i, ((r0, z0), (r1, z1)) in enumerate(zip(vault, vault[1:])):
            wide = 360 / SLATS
            a0, a1 = j * wide + i * TURN, j * wide + (i + 1) * TURN
            down0, down1 = (lift * min(1, r / 8) for r in (r0, r1))
            n = Vector((z1 - z0, r0 - r1)).normalized()
            p = [(a0 + 0.35, r0, z0, down0), (a0 + wide - 0.35, r0, z0, down0), (a1 + wide - 0.35, r1, z1, down1), (a1 + 0.35, r1, z1, down1)]
            inside = [at(a, r - n.x * d, z - abs(n.y) * d) for a, r, z, d in p]
            shell = [at(a, r + 0.2, z + 0.25) for a, r, z, d in p]
            facing(inside[:3], (at(a0, 9, 8)), 'bronze', tone)
            facing([inside[0], inside[2], inside[3]], (at(a0, 9, 8)), 'bronze', tone)
            for k, m in ((3, 0), (1, 2)):
                side = at(a0 + (-20 if k == 3 else wide + 20), (r0 + r1) / 2, z0)
                facing([inside[k], inside[m], shell[m]], side, 'dark')
                facing([inside[k], shell[m], shell[k]], side, 'dark')
            back = [at(a0 - 1, r0 + 0.3, z0 + 0.3), at(a0 + wide + 1, r0 + 0.3, z0 + 0.3), at(a1 + wide + 1, r1 + 0.3, z1 + 0.3), at(a1 - 1, r1 + 0.3, z1 + 0.3)]
            facing(back[:3], at(a0, 9, 8), 'black')
            facing([back[0], back[2], back[3]], at(a0, 9, 8), 'black')

    # the column, and the collar the roof comes down to
    swept(raised([(2.4, 13.9), (3.1, 13.9), (3.45, 14.3), (3.45, 14.7), (3.9, 15.1), (3.95, 16.3), (4.3, 17.2), (2.4, 17.2)]), 0, 360, 'umber', 7.5)
    swept(raised([(3.45, 14.42), (3.45, 14.58), (3.53, 14.58), (3.53, 14.42)]), 0, 360, 'ice', 7.5)
    z = PIT
    while z < 14.6 + RISE:
        high = 1.3 if z < 0.2 else 1.72
        r = 2.55 + (0.1 if round(z * 7) % 2 else 0)
        swept([(r - 0.25, z), (r, z + 0.05), (r, z + high - 0.05), (r - 0.25, z + high)], 0, 360, random.choice(('grey', 'umber', 'dark')), 7.5)
        z += high
    swept([(2.2, PIT), (2.3, PIT), (2.3, 16 + RISE), (2.2, 16 + RISE)], 0, 360, 'black', 15)
    for h, name in ((0.0, 'sun'), (MIDDLE - 0.62, 'sun')):
        swept([(2.66, h + 0.02), (2.66, h + 0.1), (2.9, h + 0.1), (2.9, h + 0.02)], 0, 360, name, 7.5)
        swept([(2.9, h), (2.9, h + 0.16), (3.05, h + 0.16), (3.05, h)], 0, 360, 'pale', 7.5)

    # a floor to walk on, from r0 to r1, its edges lit
    def walkway(r0, r1, a0, a1, z, top='grey', inner=True, outer=False):
        swept([(r0, z - 0.28), (r1, z - 0.28), (r1, z - 0.02), (r0, z - 0.02)], a0, a1, 'dark')
        a = a0
        while a < a1 - 1e-6:
            for k in range(3):
                q0, q1 = r0 + (r1 - r0) * k / 3 + 0.03, r0 + (r1 - r0) * (k + 1) / 3 - 0.03
                facing([at(a + 0.08, q0, z), at(a + 2.42, q0, z), at(a + 2.42, q1, z), at(a + 0.08, q1, z)], at(a, r0, z + 9), 'teal' if top == 'teal' and k == 1 else 'grey' if top == 'grey' else 'dark')
            a += 2.5
        for edge, out in ((r0, -1),) * inner + ((r1, 1),) * outer:
            swept([(edge, z - 0.17), (edge, z - 0.05), (edge + out * 0.06, z - 0.05), (edge + out * 0.06, z - 0.17)], a0, a1, 'ice')

    def bridge(a, r0, r1, z, wide=2.3, top='teal'):
        """straight, from one ring to the other, along a"""
        out, side = at(a, 1, 0), at(a + 90, 1, 0)
        place = lambda u, v, t: out * t + side * u + Vector((0, 0, v))
        h = wide / 2
        prism([(-h, z - 0.28), (h, z - 0.28), (h, z - 0.02), (-h, z - 0.02)], place, r0, r1, 'dark')
        count = round((r1 - r0) / 1.1)
        for i in range(count):
            t0, t1 = r0 + (r1 - r0) * i / count + 0.03, r0 + (r1 - r0) * (i + 1) / count - 0.03
            for u0, u1, name in ((-h, -h * 0.45, 'dark'), (-h * 0.4, h * 0.4, top), (h * 0.45, h, 'dark')):
                facing([place(u0 + 0.02, z, t0), place(u1 - 0.02, z, t0), place(u1 - 0.02, z, t1), place(u0 + 0.02, z, t1)], place(0, z + 9, t0), name)
        for s in (-1, 1):
            prism([(s * h, z - 0.17), (s * (h + 0.06), z - 0.17), (s * (h + 0.06), z - 0.05), (s * h, z - 0.05)], place, r0, r1, 'ice')
            n = round((r1 - r0) / 1.0)
            striped([place(s * (h - 0.08), z, r0 + (r1 - r0) * i / n) for i in range(n + 1)])

    # low: the round floor about the column, with the Empire's cog in light; the walk before the two round-headed doors
    FLOOR, INNER = 8.2, 3.05
    rings = (INNER, 3.5, 4.1, 4.75, 5.25, 5.9, 6.5, 7.1, 7.7, FLOOR)
    for i, (r0, r1) in enumerate(zip(rings, rings[1:])):
        for j in range(72):
            a0, a1 = j * 5, j * 5 + 5
            spoke, tooth = (j + 1) % 12 < 3, (j + 1) % 6 < 3
            lit = spoke if i in (1, 2) else i in (3, 4) or (i in (5, 6) and tooth)
            quad = lambda c0, c1, q0, q1, z=0: [at(c0, q0, z), at(c0, q1, z), at(c1, q1, z), at(c1, q0, z)]
            DECK.add(quad(a0, a1, r0, r1), [[3, 2, 1, 0]], tuple(c * random.uniform(0.8, 1.6) for c in PAINT['deck']))
            if lit:
                # small panes, a dark line between them
                m, q = (a0 + a1) / 2, (r0 + r1) / 2
                for c0, c1 in ((a0, m), (m, a1)):
                    for q0, q1 in ((r0, q), (q, r1)):
                        e = 0.022
                        d = math.degrees(e / q)
                        GLOWS.add(quad(c0 + d, c1 - d, q0 + e, q1 - e, 0.002), [[3, 2, 1, 0]], 'indigo' if random.random() < 0.8 else 'violet')
    swept([(INNER, -0.5), (FLOOR, -0.5), (FLOOR + 0.12, -0.35), (FLOOR + 0.12, 0), (FLOOR, 0), (FLOOR, -0.02), (INNER, -0.02)], 0, 360, 'bronze', 5)
    swept([(FLOOR + 0.12, -0.2), (FLOOR + 0.12, -0.07), (FLOOR + 0.18, -0.07), (FLOOR + 0.18, -0.2)], 0, 360, 'ice', 5)
    swept([(5.6, PIT), (5.6, -1.6), (7.4, -0.5), (7.2, -0.5), (5.3, -1.7), (5.3, PIT)], 0, 360, 'bronze', 7.5)
    LINKS = {LOW: (-47.5, -118), MIDDLE: (45, 118)}
    def rim(r, gaps, z, step=5, half=10):
        """a round rail, open where the bridges come in"""
        edges = sorted(g % 360 for g in gaps)
        for g, nxt in zip(edges, edges[1:] + [edges[0] + 360]):
            striped(arc(g + half, nxt - half, r, z, step))
    rim(FLOOR - 0.1, LINKS[LOW], LOW, half=math.degrees(1.15 / FLOOR))
    ring_low, ring_mid, ring_top = (-140, -20), (-25, 140), (-130, 130)
    walkway(16.3, WALL, *ring_low, LOW)
    walkway(16.6, WALL, *ring_mid, MIDDLE)
    walkway(17.3, WALL, *ring_top, TOP)
    for a in LINKS[LOW]:
        bridge(a, FLOOR, 16.35, LOW, top='grey')
    # middle: a collar about the column, its bridges
    walkway(2.6, 5.0, 0, 360, MIDDLE, top='teal', inner=False, outer=True)
    rim(4.9, LINKS[MIDDLE], MIDDLE, 7.5, half=math.degrees(1.2 / 4.9))
    for a in LINKS[MIDDLE]:
        bridge(a, 4.95, 16.65, MIDDLE)
    for (a0, a1), r, z, gaps in ((ring_low, 16.4, LOW, LINKS[LOW]), (ring_mid, 16.7, MIDDLE, LINKS[MIDDLE]), (ring_top, 17.4, TOP, ())):
        start = a0
        for g in (*sorted(gaps), None):
            half = math.degrees(1.15 / r)
            striped(arc(start, a1 if g is None else g - half, r, z))
            if g is not None:
                start = g + half
        for end in (a0, a1):
            striped([at(end, r, z), at(end, WALL - 0.1, z)])
    # lights under the walkways, for who is below; brackets
    for (a0, a1), r, z in ((ring_mid, 18.2, MIDDLE), (ring_top, 18.6, TOP)):
        for i in range(int((a1 - a0) // 6)):
            a = a0 + 3 + i * 6
            lamp_on(at(a, r, z - 0.29), at(a + 90, 1, 0), (0, 0, -1), 0.9, 0.3, 'sun' if i % 3 else 'lamp', 0.06)
            prism([(WALL - 2.2, z - 0.28), (WALL, z - 0.28), (WALL, z - 1.3)], lambda u, v, t, a=a: at(a + 3, u, v) + at(a + 93, t, 0), -0.1, 0.1, 'umber')
    for i in range(14):
        a = -138 + i * 8.5
        if all(abs(a - door) > 10.5 for door, z, _ in DOORS if z == LOW):          # (not across a door)
            lamp_on(at(a, WALL - 0.24, LOW + 0.3), at(a + 90, 1, 0), at(a, -1, 0), 0.7, 0.12, 'ice', 0.04)
        prism([(WALL - 2.2, LOW - 0.28), (WALL, LOW - 0.28), (WALL, LOW - 1.6)], lambda u, v, t, a=a: at(a, u, v) + at(a + 90, t, 0), -0.12, 0.12, 'umber')

    # the pit: its floor, machinery in the dark, a glow from below
    facing([at(a * 15, WALL + 0.2, PIT) for a in range(24)], (0, 0, 9), 'black')
    for i in range(30):
        a, r = random.uniform(-180, 180), random.uniform(9, 17.5)
        p = at(a, r, 0)
        box(p.x, p.y, PIT, random.uniform(1.2, 3.4), random.uniform(1.2, 3), random.uniform(0.5, 2.4), random.choice(('dark', 'umber', 'grey')), turn=random.uniform(0, 3))
    for i in range(18):
        lamp_on(at(i * 20, WALL - 0.3, PIT + 1.6), (0, 0, 1), at(i * 20, -1, 0), 1.8, 0.3, 'sun' if i % 2 else 'blue', 0.08)
    for i in range(6):
        a = i * 60 + 20
        swept([(8.6 + i * 1.3, PIT + 0.1), (8.6 + i * 1.3, PIT + 0.5), (9.0 + i * 1.3, PIT + 0.5), (9.0 + i * 1.3, PIT + 0.1)], a, a + 70, 'grey', 5)

    # the gallery's window, all the way round: its sill and head, and the posts between the panes
    sill, head = VIEW
    pale = [(WALL - 0.55, 0), (WALL + 0.35, 0), (WALL + 0.35, 0.3), (WALL - 0.35, 0.3)]
    swept([(r, sill - 0.2 + z) for r, z in pale], 0, 360, 'door', 5)
    swept([(r, head + 0.2 - z) for r, z in pale], 0, 360, 'door', 5)
    for z0, z1 in ((sill + 0.1, sill + 0.18), (head - 0.18, head - 0.1)):
        swept([(WALL - 0.2, z0), (WALL - 0.2, z1), (WALL - 0.1, z1), (WALL - 0.1, z0)], 0, 360, 'ice', 5)
    def strut(a, z, b, y, wide, r0=WALL - 0.42, r1=WALL + 0.3, name='door', count=5):
        """a bar across the window, from (a, z) to (b, y)"""
        long, high = math.radians(b - a) * WALL, y - z
        u, v = -high / math.hypot(long, high), long / math.hypot(long, high)
        da, dz = math.degrees(u * wide / 2 / WALL), v * wide / 2
        points = []
        for i in range(count + 1):
            c, e = a + (b - a) * i / count, z + (y - z) * i / count
            points += [at(c + da, r0, e + dz), at(c - da, r0, e - dz), at(c - da, r1, e - dz), at(c + da, r1, e + dz)]
        faces = [[i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k] for i in range(count) for k in range(4)]
        for f in faces:
            p = [points[i] for i in f]
            c, i = sum(p, Vector()) / 4, f[0] // 4
            core = sum(points[i * 4:i * 4 + 8], Vector()) / 8
            where(name, False).add(p, [[0, 1, 2, 3] if (p[1] - p[0]).cross(p[2] - p[0]).dot(c - core) > 0 else [3, 2, 1, 0]], toned(name, 0.04))
    # (they lean by turns, as the original's window does)
    for i in range(18):
        a, lean = i * 20 + 6, 2.2 if i % 2 else -2.2
        strut(a - lean, sill, a + lean, head, 0.34, WALL - 0.45)
        strut(a - lean + 0.9, sill + 0.15, a + lean + 0.9, head - 0.15, 0.07, WALL - 0.24, WALL - 0.14, 'ice')

    # pools of light, as the original has: on the roof, the doors, about the column, along the walls
    warm, cold = (1.0, 0.80, 0.55), (0.72, 0.86, 1.0)
    for a, power in ((-50, 9000), (-15, 15000), (25, 9000), (60, 12000), (105, 7000), (-100, 7000), (180, 9000)):
        POOLS.append((at(a, 12.5, 12.0 + RISE), at(a + 8, 15.5, 20 + RISE), warm, power, 80))
    for a, z, _ in DOORS:
        POOLS.append((at(a, 14.2, z + 4.6), at(a, WALL, z + 1.3), cold, 1500, 75))
    for a in range(-165, 180, 30):
        POOLS.append((at(a, 11, 15.5), at(a, 19.5, TOP - 1 if a % 60 else MIDDLE), warm if a % 60 else cold, 5200, 62))
        POOLS.append((at(a, 9.5, MIDDLE - 1), at(a, WALL, -2.5), warm, 2200, 80))
    for a in (165, 205, 100, -75):
        POOLS.append((at(a, 11, 13.5), at(a, 3, 4.0), warm if a > 0 else cold, 5200, 46))
        POOLS.append((at(a + 15, 9, 12), at(a, 6, 0), cold, 3600, 50))

    # the doors
    for number, (a, z, round_) in enumerate(DOORS):
        blast_door(number, at(a, WALL, z), at(a, 1, 0), round_)


def registry():
    """where the pilots register, after the original's: a round hall seen from low down, before a tall desk with two
    screens (the pilot screen's own are laid over them), and a guarded door. The eye is at 0, 0, EYE and looks along
    +Y; what stands where on the screen is registry.js's, which has the same numbers."""
    MID, WALL, EYE, DESK = 5.5, 8.5, 1.25, 2.0
    def at(a, r, z):
        a = math.radians(a)
        return Vector((math.sin(a) * r, MID + math.cos(a) * r, z))

    def swept(profile, a0, a1, name, step=3.0, tone=None):
        """an outline of (r, z)s taken round"""
        n, count = len(profile), max(1, round((a1 - a0) / step))
        points = [at(a0 + (a1 - a0) * i / count, r, z) for i in range(count + 1) for r, z in profile]
        faces = [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(count) for k in range(n)]
        faces += [list(range(n))[::-1], [count * n + k for k in range(n)]]
        c = Vector((0, MID, 0))
        if sum((points[f[0]] - c).dot((points[f[i]] - c).cross(points[f[i + 1]] - c)) for f in faces for i in range(1, len(f) - 1)) < 0:
            faces = [f[::-1] for f in faces]
        where(name, False).add(points, faces, tone or toned(name))
    GATE, HALF = 45.0, 23.0                      # where the door is, and how much of the wall it has
    door_ = lambda a0, a1: a0 < GATE + HALF - 0.1 and a1 > GATE - HALF + 0.1

    # the wall: tall plates between posts with a light down them
    POSTS = [GATE + s * (HALF + k * 26) for s in (-1, 1) for k in range(8)]
    a = -180.0 + (GATE - HALF) % 4
    angles = []
    while a < 180 + (GATE - HALF) % 4 - 1e-6:
        angles.append(a)
        a += 4.0
    for a in angles:
        for z0, z1, name in ((0.42, 2.05, 'steel'), (2.05, 3.75, 'steel')):
            if door_(a, a + 4) :
                continue
            deep = random.choice((0, 0.03, 0.07))
            swept([(WALL - deep, z0 + 0.02), (WALL - deep, z1 - 0.02), (WALL + 0.2, z1), (WALL + 0.2, z0)], a + 0.14, a + 3.86, name, 4)
            if random.random() < 0.3:
                swept([(WALL - deep - 0.05, z0 + 0.25), (WALL - deep - 0.05, z1 - 0.25), (WALL - deep + 0.02, z1 - 0.25), (WALL - deep + 0.02, z0 + 0.25)], a + 1.4, a + 2.3, 'navy', 4)
        if not door_(a, a + 4):
            facing([at(a, WALL + 0.15, 0), at(a + 4, WALL + 0.15, 0), at(a + 4, WALL + 0.15, 3.8), at(a, WALL + 0.15, 3.8)], (0, MID, 2), 'black')
            swept([(WALL - 0.22, 0), (WALL - 0.22, 0.34), (WALL - 0.12, 0.42), (WALL + 0.2, 0.42), (WALL + 0.2, 0)], a, a + 4, 'navy', 4)
        else:
            # over the door, and beside it
            swept([(WALL + 0.05, 4.05), (WALL + 0.05, 4.4), (WALL + 0.3, 4.4), (WALL + 0.3, 4.05)], a, a + 4, 'steel', 4)
    out, side = at(GATE, 1, 0) - Vector((0, MID, 0)), None
    out.z = 0
    side = Vector((out.y, -out.x, 0))
    gate = at(GATE, WALL, 0)
    for s in (-1, 1):
        u0, u1 = s * 2.55, s * 3.45
        facing([gate + side * u0 - out * 0.15, gate + side * u1 - out * 0.50, gate + side * u1 - out * 0.50 + Vector((0, 0, 4.4)), gate + side * u0 - out * 0.15 + Vector((0, 0, 4.4))], (0, MID, 2), 'pale')
    for a in POSTS:
        if door_(a - 0.5, a + 0.5) and abs(abs(a - GATE) - HALF) > 1:
            continue
        for off, wide, deep, name in ((0, 1.9, 0.34, 'pale'), (0, 0.9, 0.42, 'rib')):
            swept([(WALL - deep, 0), (WALL - deep, 3.72), (WALL + 0.1, 3.72), (WALL + 0.1, 0)], a + off - wide, a + off + wide, name, 2)
        swept([(WALL - 0.455, 0.7), (WALL - 0.455, 3.3), (WALL - 0.40, 3.3), (WALL - 0.40, 0.7)], a - 0.28, a + 0.28, 'column', 1)
    # the dark frieze over it, leaning in; the stepped rings up to the light
    swept([(WALL + 0.2, 3.72), (WALL - 0.55, 3.72), (WALL - 0.80, 3.95), (WALL - 0.80, 4.25), (WALL - 0.25, 4.75), (WALL + 0.2, 4.75)], -180, 180, 'dark')
    swept([(WALL - 0.815, 4.05), (WALL - 0.815, 4.10), (WALL - 0.78, 4.10), (WALL - 0.78, 4.05)], -180, 180, 'ice')
    for a in range(-180, 180, 6):
        swept([(WALL - 0.30, 4.72), (WALL - 0.12, 5.62), (WALL + 0.3, 5.62), (WALL + 0.3, 4.72)], a + 0.2, a + 5.8, random.choice(('steel', 'navy', 'navy')), 3)
    swept([(WALL + 0.3, 5.6), (WALL - 0.45, 5.6), (WALL - 0.75, 5.78), (WALL - 0.75, 6.02), (WALL + 0.3, 6.02)], -180, 180, 'dark')
    for i in range(20):
        # slots in the ring, two lit to every dark one
        a = i * 18 + 4
        swept([(7.68, 5.985), (7.62, 6.02), (7.15, 6.17), (7.12, 6.13)], a, a + 9, 'black', 3)
    swept([(7.80, 5.98), (7.80, 6.1), (6.45, 6.50), (6.45, 6.38)], -180, 180, 'navy')
    for r0, r1, z0, z1, name in ((6.45, 5.75, 6.40, 6.50, 'halo'), (5.72, 5.05, 6.52, 6.60, 'halo')):
        for a in range(-180, 180, 9):
            facing([at(a + 0.35, r0, z0), at(a + 8.65, r0, z0), at(a + 8.65, r1, z1), at(a + 0.35, r1, z1)], (0, MID, 0), name)
    swept([(6.6, 6.56), (4.9, 6.70), (4.9, 6.74), (6.6, 6.62)], -180, 180, 'dark')
    swept([(5.05, 6.50), (5.05, 6.72), (4.85, 6.72), (4.85, 6.50)], -180, 180, 'pale')
    facing([at(a * 9, 4.86, 6.66) for a in range(40)], (0, MID, 0), 'dome')

    # the floor: dark glass in rings, a line of light round the middle of it
    rings = (0.0, 2.2, 4.3, 5.35, 5.50, 6.9, WALL)
    for i, (r0, r1) in enumerate(zip(rings, rings[1:])):
        for a in range(-180, 180, 12):
            lit = i == 3
            quad = [at(a, r0, 0), at(a, r1, 0), at(a + 12, r1, 0), at(a + 12, r0, 0)]
            quad = quad[1:] if r0 == 0 else quad
            DECK.add(quad, [list(range(len(quad)))[::-1]], tuple(c * random.uniform(0.8, 1.5) for c in PAINT['deck']))
            if lit:
                GLOWS.add([at(q, r, 0.003) for q, r in ((a + 0.3, r0 + 0.03), (a + 0.3, r1 - 0.03), (a + 11.7, r1 - 0.03), (a + 11.7, r0 + 0.03))], [[3, 2, 1, 0]], 'ice')

    # the desk. Across its front, from the left: a jamb, a screen, the post, a screen, a jamb
    X = (-1.39, -1.30, -0.50, -0.39, 0.41, 0.50)
    FOOT, HEAD, LID = 0.916, 1.866, 1.90
    B = DESK + 0.34                                              # its back
    along = lambda u, v, t: (t, u, v)                            # an outline of (y, z) pushed along x
    for x0, x1, name in ((X[0], X[1], 'umber'), (X[2], X[3], 'dark'), (X[4], X[5], 'umber')):
        prism([(DESK - 0.06, 0), (DESK - 0.06, LID), (B, LID), (B, 0)], along, x0, x1, name)
        prism([(DESK - 0.075, 0.5), (DESK - 0.075, LID - 0.05), (DESK - 0.05, LID - 0.05), (DESK - 0.05, 0.5)], along, x0 + 0.022, x1 - 0.022, 'bronze' if name == 'umber' else 'black')
        for k in range(4):
            z = 0.70 + k * 0.31
            prism([(DESK - 0.082, z), (DESK - 0.082, z + 0.012), (DESK - 0.06, z + 0.012), (DESK - 0.06, z)], along, x0 + 0.004, x1 - 0.004, 'dark')
    lamp_on((-0.445, DESK - 0.078, 1.50), (0, 0, 1), (0, -1, 0), 0.36, 0.020, 'ice', 0.014, 'black')
    for k, name in enumerate(('red', 'sun', 'ice')):
        lamp_on((-0.445, DESK - 0.078, 1.20 - k * 0.055), (1, 0, 0), (0, -1, 0), 0.030, 0.018, name, 0.008, 'black')
    for x0, x1 in ((X[1], X[2]), (X[3], X[4])):
        # the glass, sunk a little, its bevel; the shelf of keys under it
        y = DESK + 0.02
        facing([(x0, y, FOOT), (x1, y, FOOT), (x1, y, HEAD), (x0, y, HEAD)], (0, 0, 1), 'black')
        for p, q in (((x0, FOOT), (x1, FOOT)), ((x1, FOOT), (x1, HEAD)), ((x1, HEAD), (x0, HEAD)), ((x0, HEAD), (x0, FOOT))):
            facing([(p[0], DESK - 0.06, p[1]), (q[0], DESK - 0.06, q[1]), (q[0], y, q[1]), (p[0], y, p[1])], ((x0 + x1) / 2, DESK - 0.06, 1.4), 'navy')
        prism([(DESK - 0.06, HEAD), (DESK - 0.06, LID), (B, LID), (B, HEAD)], along, x0, x1, 'dark')
        prism([(DESK - 0.06, 0), (DESK - 0.14, 0.60), (DESK - 0.10, 0.76), (DESK - 0.06, FOOT - 0.012), (B, FOOT), (B, 0)], along, x0, x1, 'umber')
        for k in range(2):
            # two rows of keys, a few lit
            for n in range(13):
                z, x = 0.655 + k * 0.045, x0 + 0.06 + n * 0.0567
                y = DESK - 0.14 + 0.04 * (z - 0.60) / 0.16
                name = 'ice' if random.random() < 0.10 else 'red' if random.random() < 0.05 else 'sun' if random.random() < 0.05 else 'slate'
                prism([(y - 0.010, z), (y - 0.003, z + 0.030), (y + 0.02, z + 0.030), (y + 0.02, z)], along, x - 0.021, x + 0.021, name)
    # its hood: out over the screens and wider than they are
    near, back = 1.50, DESK + 0.30
    ring = lambda x0, x1, y, z: [(x0, y, z), (x1, y, z)]
    levels = [ring(-1.43, 0.55, DESK - 0.05, LID - 0.01), ring(-1.10, 0.42, near, 1.838), ring(-1.12, 0.44, near - 0.02, 1.86), ring(-1.12, 0.44, near - 0.02, 1.905), ring(-1.09, 0.41, near + 0.03, 1.925), ring(-1.30, 0.45, DESK + 0.1, 2.10), ring(-1.30, 0.45, back, 2.10)]
    sides = {1: [], -1: []}
    for lower, upper in zip(levels, levels[1:]):
        facing([lower[0], lower[1], upper[1], upper[0]], (-0.44, 0.2, 1.3 if upper is levels[1] else 3.2), 'dark', tuple(c * 0.8 for c in PAINT['dark']))
    for k, s in ((0, -1), (1, 1)):
        fan = [level[k] for level in levels] + [(levels[0][k][0], back, LID)]
        middle = (fan[0][0] - s * 0.12, DESK, 1.97)
        for p, q in zip(fan, fan[1:] + fan[:1]):
            facing([p, q, middle], (s * 9 - 0.44, 1, 2), 'dark')
    for k in range(3):
        # ribs under it, toward the eye
        y = near + 0.12 + k * 0.13
        t = (y - near) / (DESK - 0.05 - near)
        z = 1.838 + (LID - 0.01 - 1.838) * t
        prism([(y, z - 0.010), (y + 0.02, z - 0.010), (y + 0.02, z + 0.01), (y, z + 0.01)], along, -1.06 - 0.28 * t, 0.38 + 0.11 * t, 'black')
    swept_ = [(-1.06, near - 0.024), (0.38, near - 0.024)]
    prism([(near - 0.026, 1.878), (near - 0.026, 1.886), (near - 0.015, 1.886), (near - 0.015, 1.878)], along, -1.04, 0.36, 'ice')
    # what its keeper stands on
    box(-0.5, 2.95, 0, 1.3, 1.1, 1.0, 'dark')
    rail([(-1.10, 2.45, 1.0), (-1.10, 3.45, 1.0), (0.10, 3.45, 1.0), (0.10, 2.45, 1.0)], 'grey', 0.95, 0.6)
    for k in range(3):
        hose([(0.49, DESK + 0.12 + k * 0.07, 1.4), (0.53, DESK + 0.12 + k * 0.07, 1.3), (0.53, DESK + 0.12 + k * 0.07, 0.03)], 0.018)

    blast_door(0, gate, out, False, False)

    warm, cold = (1.0, 0.84, 0.66), (0.66, 0.76, 1.0)
    POOLS.append((at(GATE - 6, 4.2, 5.6), at(GATE, WALL, 1.6), (0.93, 0.95, 1.0), 1500, 62))
    POOLS.append(((-0.2, 0.3, 3.4), (-0.45, 2.0, 1.2), cold, 190, 70))
    POOLS.append(((1.4, 0.6, 2.2), (0.3, 2.0, 1.4), warm, 130, 60))
    for a in (-95, -60, -25, 0):
        POOLS.append((at(a, 4.5, 5.4), at(a, WALL, 1.5), cold, 500, 75))


{'landing-bay': landing_bay, 'tie-bay': tie_bay, 'ceremony-hall': ceremony_hall, 'concourse': concourse, 'registry': registry}[WHICH]()

# ── meshes ────────────────────────────────────────────────────────────────────
def made(part, name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(part.points, [], part.faces)
    thing = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(thing)
    return thing, mesh


def texture():
    """plates, for every wall and the deck: seams, tones, small works; 8 m to a side"""
    n = 1024
    rng = np.random.default_rng(3)
    light = np.ones((n, n))
    def plate(x, y, w, h, deep):
        light[y:y + h, x:x + w] *= rng.uniform(0.93, 1.04)
        light[y:y + 2, x:x + w] *= 0.55
        light[y:y + h, x:x + 2] *= 0.55
        light[y + 2:y + 4, x:x + w] *= 1.10
        if deep and min(w, h) > 90 and rng.random() < 0.8:
            if rng.random() < 0.5:
                cut = int(w * rng.choice([0.33, 0.5, 0.67]))
                plate(x, y, cut, h, deep - 1); plate(x + cut, y, w - cut, h, deep - 1)
            else:
                cut = int(h * rng.choice([0.33, 0.5, 0.67]))
                plate(x, y, w, cut, deep - 1); plate(x, y + cut, w, h - cut, deep - 1)
        elif min(w, h) > 40 and rng.random() < 0.3:
            # a vent, or bolts
            if rng.random() < 0.5:
                a, b = x + w // 4, y + h // 4
                for k in range(5):
                    light[b + k * 7:b + k * 7 + 3, a:a + min(44, w // 2)] *= 0.5
            else:
                for px in (x + 9, x + w - 12):
                    for py in (y + 9, y + h - 12):
                        light[py:py + 4, px:px + 4] *= 0.6
    for gy in range(4):
        for gx in range(4):
            plate(gx * 256, gy * 256, 256, 256, 3)
    grime = sum(np.kron(rng.random((2 ** k, 2 ** k)), np.ones((n // 2 ** k, n // 2 ** k))) / 2 ** (k - 3) for k in range(4, 9))
    for axis in (0, 1):
        for _ in range(3):
            grime = (grime + np.roll(grime, 5, axis) + np.roll(grime, -5, axis)) / 3
    light *= 1 + (grime - grime.mean()) * 0.035
    light = np.clip(light * 0.9, 0, 1)
    image = bpy.data.images.new('plates', n, n)
    image.pixels.foreach_set(np.dstack([light] * 3 + [np.ones((n, n))]).astype(np.float32).ravel())
    return saved(image, 'plates', 88)


def saved(image, name, quality):
    path = os.path.join(OUT, f'{WHICH}-{name}.jpg')
    scene.render.image_settings.file_format, scene.render.image_settings.quality = 'JPEG', quality
    image.filepath_raw, image.file_format = path, 'JPEG'
    image.save(quality=quality)
    return bpy.data.images.load(path)


def look(name, nodes):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    nodes(tree, shader)
    return material


room, room_mesh = made(ROOM, 'room')
thin, thin_mesh = made(THIN, 'thin')
glow, glow_mesh = made(GLOWS, 'glow')
floor, floor_mesh = made(DECK, 'deck')
leaves = [(*made(part, name), part) for name, part in LEAVES.items()]

# each face's own colour while baking, and in the file
def coloured(mesh, paint):
    layer = mesh.color_attributes.new('paint', 'FLOAT_COLOR', 'CORNER')
    values = np.ones((len(mesh.loops), 4), np.float32)
    at = 0
    for polygon, colour in zip(mesh.polygons, paint):
        n = polygon.loop_total
        values[at:at + n, :3] = colour
        at += n
    layer.data.foreach_set('color', values.ravel())
    mesh.color_attributes.active_color = layer
    return values


def projected(mesh, name='UVMap', size=8.0):
    """the plates, laid on from whichever side a face looks to"""
    layer = mesh.uv_layers.new(name=name)
    co = np.array([v.co for v in mesh.vertices])
    out = np.zeros((len(mesh.loops), 2), np.float32)
    for p in mesh.polygons:
        a = max(range(3), key=lambda i: abs(p.normal[i]))
        u, v = {0: (1, 2), 1: (0, 2), 2: (0, 1)}[a]
        for l in p.loop_indices:
            c = co[mesh.loops[l].vertex_index]
            out[l] = c[u] / size, c[v] / size
    layer.data.foreach_set('uv', out.ravel())


LIT = [room_mesh, floor_mesh, *[mesh for _, mesh, _ in leaves]]      # what shares the light map
for mesh, part in ((room_mesh, ROOM), (thin_mesh, THIN), (floor_mesh, DECK), *[(mesh, part) for _, mesh, part in leaves]):
    mesh.update()
    coloured(mesh, part.paint)
for mesh in LIT:
    projected(mesh)
    mesh.uv_layers.new(name='light')
    mesh.uv_layers.active = mesh.uv_layers['light']

bounce = look('bounce', lambda tree, shader: tree.links.new(
    (lambda n: (setattr(n, 'layer_name', 'paint'), n)[1])(tree.nodes.new('ShaderNodeVertexColor')).outputs['Color'], shader.inputs['Base Color']))
next(n for n in bounce.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = 1
for mesh in (thin_mesh, *LIT):
    mesh.materials.append(bounce)
burning = {}
for name, (colour, power) in GLOW.items():
    def nodes(tree, shader, colour=colour, power=power):
        shader.inputs['Emission Color'].default_value = (*colour, 1)
        shader.inputs['Emission Strength'].default_value = power
        shader.inputs['Base Color'].default_value = (0, 0, 0, 1)
    burning[name] = look(name, nodes)
    glow_mesh.materials.append(burning[name])
order = list(GLOW)
glow_mesh.polygons.foreach_set('material_index', [order.index(name) for name in GLOWS.paint])

# ── the light ─────────────────────────────────────────────────────────────────
scene.render.engine = 'CYCLES'
scene.cycles.samples = SAMPLES
try:
    gpu = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL'):
        try:
            gpu.compute_device_type = kind
            gpu.get_devices()
            if any(d.type == kind for d in gpu.devices):
                for d in gpu.devices:
                    d.use = d.type == kind
                scene.cycles.device = 'GPU'
                break
        except TypeError:
            pass
except KeyError:
    pass
scene.cycles.max_bounces = 6
scene.cycles.sample_clamp_indirect = 6
scene.world = bpy.data.worlds.new('dark')
scene.world.use_nodes = True
next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.012, 0.014, 0.02, 1)

# the second UVs: the room and the deck share the one map
bpy.ops.object.select_all(action='DESELECT')
for thing in (room, floor, *[thing for thing, _, _ in leaves]):
    thing.select_set(True)
bpy.context.view_layer.objects.active = room
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=1.2 / SIZE, margin_method='ADD', area_weight=0, correct_aspect=False, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

for start, end, colour, watts, wide in POOLS:
    lamp = bpy.data.lights.new('pool', 'SPOT')
    lamp.energy, lamp.color, lamp.spot_size, lamp.spot_blend, lamp.shadow_soft_size = watts, colour, math.radians(wide), 0.8, 0.5
    thing = bpy.data.objects.new('pool', lamp)
    thing.location, thing.rotation_euler = start, (Vector(end) - Vector(start)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(thing)

baked = bpy.data.images.new('light', SIZE, SIZE, float_buffer=True)
node = bounce.node_tree.nodes.new('ShaderNodeTexImage')
node.image = baked
bounce.node_tree.nodes.active = node
bake = scene.render.bake
bake.use_pass_direct = bake.use_pass_indirect = True
bake.use_pass_color = False
bake.margin = 3
bpy.ops.object.bake(type='DIFFUSE', use_clear=True)
light = np.empty(SIZE * SIZE * 4, np.float32)
baked.pixels.foreach_get(light)
light = light.reshape(SIZE, SIZE, 4)[:, :, :3]
lit = light[light.sum(2) > 0]
print('LIGHT middle', round(float(np.median(lit)), 3), 'high', [round(float(np.percentile(lit, p)), 2) for p in (75, 90, 97, 99.5)])

# the thin things' light, in their colours
bpy.ops.object.select_all(action='DESELECT')
thin.select_set(True)
bpy.context.view_layer.objects.active = thin
fell = thin_mesh.color_attributes.new('fell', 'FLOAT_COLOR', 'CORNER')
thin_mesh.color_attributes.active_color = fell
thin_mesh.attributes.active_color = fell
scene.render.bake.target = 'VERTEX_COLORS'
scene.cycles.samples = 256
bpy.ops.object.bake(type='DIFFUSE', use_clear=True)
values = np.empty(len(thin_mesh.loops) * 4, np.float32)
fell.data.foreach_get('color', values)
paint = np.empty_like(values)
thin_mesh.color_attributes['paint'].data.foreach_get('color', paint)
values, paint = values.reshape(-1, 4), paint.reshape(-1, 4)

# the brightest the map goes: what is brighter is white
MOST = 3.0
both = np.clip(values[:, :3] * paint[:, :3], 0, 1)
fell.data.foreach_set('color', np.hstack([both, np.ones((len(both), 1))]).astype(np.float32).ravel())
thin_mesh.color_attributes.remove(thin_mesh.color_attributes['paint'])
share = np.clip(light / MOST, 0, 1)
share = np.where(share <= 0.0031308, share * 12.92, 1.055 * np.maximum(share, 1e-9) ** (1 / 2.4) - 0.055)
flatmap = bpy.data.images.new('light8', SIZE, SIZE)
flatmap.colorspace_settings.name = 'Non-Color'
flatmap.pixels.foreach_set(np.dstack([share, np.ones((SIZE, SIZE))]).astype(np.float32).ravel())
lightmap = saved(flatmap, 'light', 90)
plates = texture()

# ── the file ──────────────────────────────────────────────────────────────────
def painted_look(tree, shader):
    for image, uv, socket in ((plates, 'UVMap', 'Base Color'), (lightmap, 'light', 'Emission Color')):
        picture, place = tree.nodes.new('ShaderNodeTexImage'), tree.nodes.new('ShaderNodeUVMap')
        picture.image, place.uv_map = image, uv
        tree.links.new(place.outputs[0], picture.inputs[0])
        tree.links.new(picture.outputs[0], shader.inputs[socket])
    shader.inputs['Emission Strength'].default_value = 1


room_look = look('lit', painted_look)
for mesh in LIT:
    mesh.materials.clear()
    mesh.materials.append(room_look)
thin_mesh.materials.clear()
thin_mesh.materials.append(look('thin', lambda tree, shader: None))
for name, (colour, power) in GLOW.items():
    shader = next(n for n in burning[name].node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Emission Strength'].default_value = 1
os.makedirs(OUT, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, WHICH + '.glb'), export_format='GLB', export_normals=False, export_animations=False, export_apply=False,
                          export_image_format='AUTO', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True)
count = lambda mesh: sum(len(p.vertices) - 2 for p in mesh.polygons)
print('HANGAR', WHICH, {m.name: count(m) for m in (room_mesh, thin_mesh, glow_mesh, floor_mesh)}, 'MOST', MOST)
