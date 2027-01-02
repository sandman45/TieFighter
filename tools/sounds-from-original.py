"""The original TIE Fighter's sound effects, for the game to play in place of its own,
and the lines its menus speak.

    python tools/sounds-from-original.py [--game "D:/Games/Star Wars - TIE Fighter CD (1995)"]

Reads them from the player's own copy of TIE Fighter CD (1995) and writes them as
.wav files, with a list of them (index.json), to webGL/assets/original-sounds/.
They are in the repo; run this again after adding one to the game's list
(webGL/js/utils/originalSounds.js, which says what each is for). The sounds are
LucasArts'.

The spoken lines (webGL/js/utils/originalVoices.js#VOICES) go to
webGL/assets/original-voices/, in the repo too.

Needs nothing but Python.
"""
import argparse, json, os, re, struct, wave

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.join(HERE, '..', 'webGL')
# the flight's and the menus', the flight's first: a few names are in both
ARCHIVES = ['SFXBLAST.LFD', 'TIESFX.LFD']
SPEECH = ['TIESPCH.LFD', 'TIESPCH2.LFD']

def wanted():
    """The names the game plays, from its own list."""
    source = open(os.path.join(GAME, 'js', 'utils', 'originalSounds.js'), encoding='utf8').read()
    listed = source[source.index('export const EFFECTS'):source.index('\n};')]
    return sorted({name for names in re.findall(r'\[([^\]]*)\]', listed) for name in re.findall(r"'([^']+)'", names)})

def spoken():
    source = open(os.path.join(GAME, 'js', 'utils', 'originalVoices.js'), encoding='utf8').read()
    listed = source[source.index('export const VOICES'):source.index('\n};')]
    return sorted(set(re.findall(r": '([^']+)'", listed)))

def entries(path):
    data, at = open(path, 'rb').read(), 0
    while at + 16 <= len(data):
        kind, name = data[at:at + 4], data[at + 4:at + 12].split(b'\0')[0].decode('latin1')
        size = struct.unpack_from('<I', data, at + 12)[0]
        if kind in (b'BLAS', b'VOIC'): yield name.lower(), data[at + 16:at + 16 + size]
        at += 16 + size

def read_voc(data):
    """A Creative Voice File's 8-bit samples and their rate."""
    at, rate, samples = struct.unpack_from('<H', data, 20)[0], 11000, b''
    while at < len(data) and data[at]:
        size = int.from_bytes(data[at + 1:at + 4], 'little')
        if data[at] == 1:
            rate = round(1e6 / (256 - data[at + 4]))
            samples += data[at + 6:at + 4 + size]
        elif data[at] == 2:
            samples += data[at + 4:at + 4 + size]
        at += 4 + size
    return rate, samples

def take(game, archives, names, out):
    found = {}
    for archive in archives:
        for name, data in entries(os.path.join(game, 'RESOURCE', archive)): found.setdefault(name, data)
    missing = [name for name in names if name not in found]
    if missing: raise SystemExit('not in the original: ' + ', '.join(missing))
    os.makedirs(out, exist_ok=True)
    for name in names:
        rate, samples = read_voc(found[name])
        with wave.open(os.path.join(out, name + '.wav'), 'wb') as f:
            f.setnchannels(1); f.setsampwidth(1); f.setframerate(rate)
            f.writeframes(samples)
    print('%d sounds written to %s' % (len(names), os.path.normpath(out)))

def main():
    ask = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ask.add_argument('--game', default='D:/Games/Star Wars - TIE Fighter CD (1995)')
    args = ask.parse_args()
    names, out = wanted(), os.path.join(GAME, 'assets', 'original-sounds')
    take(args.game, ARCHIVES, names, out)
    json.dump(names, open(os.path.join(out, 'index.json'), 'w'))
    take(args.game, SPEECH, spoken(), os.path.join(GAME, 'assets', 'original-voices'))

if __name__ == '__main__':
    main()
