"""Disegna i pulsanti dei README in `.github/buttons/` (inglese e italiano).

Le scritte diventano tracciati, così i pulsanti sono uguali su ogni computer e non caricano caratteri.
`obtainium.png` è il banner ufficiale (repository ImranR98/Obtainium), solo rifilato: non si disegna qui.
Serve `npm ci` (il carattere è quello di @fontsource). Uso: python scripts/make-buttons.py
"""
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'node_modules/@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff'
OUT = ROOT / '.github/buttons'
HEIGHT, RADIUS, PAD, GAP, ICON, SIZE = 44, 12, 16, 9, 20, 16.5

# Icone: (disegno, 'fill' o 'stroke'), tutte su 24 × 24.
ICONS = {
    'download': ('M12 4v11 M7 10l5 5 5-5 M5 20h14', 'stroke'),
    'sponsors': ('M12 20.5C5 15.5 2.5 12 2.5 8.4A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 9.5 1.8c0 3.6-2.5 7.1-9.5 12.1z', 'fill'),
}
# Sfondo, bordo, scritta: si leggono sia sul GitHub chiaro sia su quello scuro.
COLORS = {
    'download': ('#f5f000', '#a39e12', '#141414'),
    'sponsors': ('#24292f', '#8c959f', '#ffffff'),
}
LABELS = {
    'en': {'download': 'Download APK', 'sponsors': 'Sponsor'},
    'it': {'download': "Scarica l'APK", 'sponsors': 'Sponsor'},
}


class Font:
    """Lettore minimo di un WOFF con contorni TrueType: solo lettere semplici e composte per spostamento."""

    def __init__(self, path):
        data = path.read_bytes()
        self.t = {}
        for i in range(struct.unpack('>H', data[12:14])[0]):
            tag, off, comp, orig, _ = struct.unpack('>4sIIII', data[44 + i * 20:64 + i * 20])
            raw = data[off:off + comp]
            self.t[tag.decode()] = zlib.decompress(raw) if comp < orig else raw
        self.upm = struct.unpack('>H', self.t['head'][18:20])[0]
        long = struct.unpack('>h', self.t['head'][50:52])[0]
        n = struct.unpack('>H', self.t['maxp'][4:6])[0]
        loca = self.t['loca']
        self.loca = struct.unpack(f'>{n + 1}I', loca[:4 * n + 4]) if long else [v * 2 for v in struct.unpack(f'>{n + 1}H', loca[:2 * n + 2])]
        self.hm = struct.unpack('>H', self.t['hhea'][34:36])[0]
        self.cap = struct.unpack('>h', self.t['OS/2'][88:90])[0]
        cmap = self.t['cmap']
        for i in range(struct.unpack('>H', cmap[2:4])[0]):
            off = struct.unpack('>I', cmap[8 + i * 8:12 + i * 8])[0]
            if struct.unpack('>H', cmap[off:off + 2])[0] == 4:
                self.sub = cmap[off:]
                break

    def gid(self, char):
        s, c = self.sub, ord(char)
        n = struct.unpack('>H', s[6:8])[0]
        for i in range(0, n, 2):
            if c > struct.unpack('>H', s[14 + i:16 + i])[0]:
                continue
            start = struct.unpack('>H', s[16 + n + i:18 + n + i])[0]
            delta = struct.unpack('>H', s[16 + 2 * n + i:18 + 2 * n + i])[0]
            pos = 16 + 3 * n + i
            rng = struct.unpack('>H', s[pos:pos + 2])[0]
            if c < start:
                break
            if rng == 0:
                return (c + delta) & 0xFFFF
            at = pos + rng + 2 * (c - start)
            return (struct.unpack('>H', s[at:at + 2])[0] + delta) & 0xFFFF
        raise ValueError(f'lettera mancante: {char}')

    def advance(self, gid):
        i = min(gid, self.hm - 1) * 4
        return struct.unpack('>H', self.t['hmtx'][i:i + 2])[0]

    def contours(self, gid):
        g = self.t['glyf'][self.loca[gid]:self.loca[gid + 1]]
        if not g:
            return []
        count, p = struct.unpack('>h', g[:2])[0], 10
        if count < 0:
            out = []
            while True:
                flags, sub = struct.unpack('>HH', g[p:p + 4])
                p += 4
                if not flags & 2 or flags & 0xC8:
                    raise ValueError('lettera composta non gestita')
                dx, dy = struct.unpack('>hh' if flags & 1 else '>bb', g[p:p + (4 if flags & 1 else 2)])
                p += 4 if flags & 1 else 2
                out += [[(x + dx, y + dy, on) for x, y, on in c] for c in self.contours(sub)]
                if not flags & 0x20:
                    return out
        ends = struct.unpack(f'>{count}H', g[p:p + 2 * count])
        p += 2 * count
        p += 2 + struct.unpack('>H', g[p:p + 2])[0]
        flags = []
        while len(flags) <= ends[-1]:
            f = g[p]
            p += 1
            flags.append(f)
            if f & 8:
                flags += [f] * g[p]
                p += 1
        axes = []
        for short, same in ((2, 16), (4, 32)):
            v, vals = 0, []
            for f in flags:
                if f & short:
                    v += g[p] if f & same else -g[p]
                    p += 1
                elif not f & same:
                    v += struct.unpack('>h', g[p:p + 2])[0]
                    p += 2
                vals.append(v)
            axes.append(vals)
        points = [(x, y, f & 1) for x, y, f in zip(*axes, flags)]
        return [points[a:b + 1] for a, b in zip([0] + [e + 1 for e in ends], ends)]

    def text(self, label, x, baseline, size):
        k, d = size / self.upm, []
        for char in label:
            gid = self.gid(char)
            for pts in self.contours(gid):
                full = []
                for a, b in zip(pts, pts[1:] + pts[:1]):
                    full.append(a)
                    if not a[2] and not b[2]:
                        full.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1))
                first = next(i for i, q in enumerate(full) if q[2])
                full = full[first:] + full[:first + 1]
                at = [f'{x + q[0] * k:.2f} {baseline - q[1] * k:.2f}' for q in full]
                d.append('M' + at[0])
                i = 1
                while i < len(full):
                    if full[i][2]:
                        d.append('L' + at[i])
                        i += 1
                    else:
                        d.append(f'Q{at[i]} {at[i + 1]}')
                        i += 2
                d.append('Z')
            x += self.advance(gid) * k
        return ''.join(d), x


def main():
    font = Font(FONT)
    baseline = HEIGHT / 2 + font.cap / font.upm * SIZE / 2
    for lang, labels in LABELS.items():
        (OUT / lang).mkdir(parents=True, exist_ok=True)
        for name, label in labels.items():
            fill, border, ink = COLORS[name]
            path, end = font.text(label, PAD + ICON + GAP, baseline, SIZE)
            width = round(end + PAD)
            icon, kind = ICONS[name]
            paint = f'fill="{ink}"' if kind == 'fill' else f'fill="none" stroke="{ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'
            svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{HEIGHT}" viewBox="0 0 {width} {HEIGHT}" role="img" aria-label="{label}">'
                   f'<rect x=".75" y=".75" width="{width - 1.5}" height="{HEIGHT - 1.5}" rx="{RADIUS}" fill="{fill}" stroke="{border}" stroke-width="1.5"/>'
                   f'<path transform="translate({PAD} {(HEIGHT - ICON) / 2:g}) scale({ICON / 24:.4f})" d="{icon}" {paint}/>'
                   f'<path d="{path}" fill="{ink}"/></svg>\n')
            (OUT / lang / f'{name}.svg').write_text(svg, encoding='utf-8', newline='\n')
            print(lang, name, width, len(svg))


main()
