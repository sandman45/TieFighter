"""Three Imperial hangars for cutscenes, ours from nothing, in headless Blender:

  landing-bay   a Star Destroyer's main bay, after Return of the Jedi's: a black
                mirror of a deck, a wide mouth framed in light, leaning ribs with lamps
  tie-bay       a closed hall where TIEs hang from racks over a hatch in the deck
  ceremony-hall Skystrike's, for the graduation (ceremonyShots.js): the landing bay's
                walls and deck in a smaller room, with a dais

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
}
GLOW = {
    'lamp': ((0.90, 0.95, 1.0), 15.0), 'strip': ((0.90, 0.95, 1.0), 12.0), 'mouth': ((0.92, 0.96, 1.0), 16.0), 'blue': ((0.10, 0.42, 1.0), 14.0),
    'red': ((1.0, 0.07, 0.03), 5.0), 'window': ((0.75, 0.88, 1.0), 2.5),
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
where = lambda name, thin: GLOWS if name in GLOW else THIN if thin else ROOM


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


{'landing-bay': landing_bay, 'tie-bay': tie_bay, 'ceremony-hall': ceremony_hall}[WHICH]()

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


for mesh, part in ((room_mesh, ROOM), (thin_mesh, THIN), (floor_mesh, DECK)):
    mesh.update()
    coloured(mesh, part.paint)
for mesh in (room_mesh, floor_mesh):
    projected(mesh)
    mesh.uv_layers.new(name='light')
    mesh.uv_layers.active = mesh.uv_layers['light']

bounce = look('bounce', lambda tree, shader: tree.links.new(
    (lambda n: (setattr(n, 'layer_name', 'paint'), n)[1])(tree.nodes.new('ShaderNodeVertexColor')).outputs['Color'], shader.inputs['Base Color']))
next(n for n in bounce.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = 1
for mesh in (room_mesh, thin_mesh, floor_mesh):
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
for thing in (room, floor):
    thing.select_set(True)
bpy.context.view_layer.objects.active = room
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=1.2 / SIZE, margin_method='ADD', area_weight=0, correct_aspect=False, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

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
for mesh in (room_mesh, floor_mesh):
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
