"""
Icona di Riccy, «Cappello»: il cappello da cuoco in un solo tratto giallo con il pallino, su verde acqua.

Da qui escono tutti i file:
icone Android (classiche, rotonde, livello davanti dell'icona adattiva), schermate d'avvio e favicon.

Uso: `python scripts/make-icons.py` dalla cartella del progetto. Serve Pillow.
Il disegno si fa 8 volte più grande e poi si rimpicciolisce: bordi morbidi.
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
TEAL = (0, 104, 104, 255)
YELLOW = (245, 240, 0, 255)
SCALE = 8
# Il cappello occupa circa 67 × 48 sul quadrato di 100, con il tratto spesso 8 e il pallino di raggio 8.
HAT_SCALE = 0.78
HAT_WIDTH = 8.0
HAT_DOT = 8.0


def line(a, b, n=200):
    return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]


def cubic(p0, p1, p2, p3, n=300):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append((
            u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
            u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
        ))
    return out


def chain(*parts):
    out = []
    for part in parts:
        out.extend(part)
    return out


def scaled(path, dot, factor, center=(50, 50)):
    """Rimpicciolisce il disegno attorno al suo centro e lo rimette al centro dell'icona. Il tratto resta spesso uguale."""
    xs = [x for x, _ in path] + [dot[0]]
    ys = [y for _, y in path] + [dot[1]]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    move = lambda x, y: (center[0] + (x - cx) * factor, center[1] + (y - cy) * factor)
    return [move(x, y) for x, y in path], move(*dot)


def cappello():
    # Il cappello da cuoco: tre sbuffi in alto e una fascia alta, con aria dentro. Il tratto
    # chiude il cappello lungo il bordo della fascia e finisce con il pallino.
    path = chain(
        line((31, 58), (31, 82)),
        line((31, 82), (69, 82)),
        line((69, 82), (69, 58)),
        cubic((69, 58), (86, 55), (86, 28), (67, 32)),
        cubic((67, 32), (65, 12), (35, 12), (33, 32)),
        cubic((33, 32), (14, 28), (14, 55), (31, 58)),
        line((31, 58), (44, 58)),
    )
    return scaled(path, (52, 58), HAT_SCALE)


def draw_mark(draw, ox, oy, unit):
    """Il cappello: `unit` pixel per ogni unità del quadrato di 100, a partire da (ox, oy)."""
    path, dot = cappello()
    half = HAT_WIDTH * unit / 2
    for x, y in path:
        cx, cy = ox + x * unit, oy + y * unit
        draw.ellipse((cx - half, cy - half, cx + half, cy + half), fill=YELLOW)
    r = HAT_DOT * unit
    cx, cy = ox + dot[0] * unit, oy + dot[1] * unit
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=YELLOW)


def icon(px, shape='square'):
    """Icona intera: quadrato arrotondato (raggio 22%), cerchio, o solo il segno su fondo trasparente."""
    size = px * SCALE
    image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    if shape == 'square':
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=size * 0.22, fill=TEAL)
    elif shape == 'circle':
        draw.ellipse((0, 0, size - 1, size - 1), fill=TEAL)
    if shape == 'circle':
        # Nel cerchio il segno sta un po' più dentro, come nell'icona adattiva.
        unit, offset = size / 100 * 0.82, size * 0.09
    else:
        unit, offset = size / 100, 0
    draw_mark(draw, offset, offset, unit)
    return image.resize((px, px), Image.LANCZOS)


def adaptive_foreground(px):
    """Livello davanti dell'icona adattiva (108 dp): il segno nella zona sicura centrale."""
    size = px * SCALE
    image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw_mark(ImageDraw.Draw(image), size / 108 * 18, size / 108 * 18, size / 108 * 0.72)
    return image.resize((px, px), Image.LANCZOS)


def splash(w, h):
    """Schermata d'avvio: fondo verde acqua e il segno al centro."""
    image = Image.new('RGBA', (w, h), TEAL)
    side = round(min(w, h) * 0.42)
    image.alpha_composite(icon(side, 'none'), ((w - side) // 2, (h - side) // 2))
    return image.convert('RGB')


def main():
    res = ROOT / 'android/app/src/main/res'
    for name, base in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        folder = res / f'mipmap-{name}'
        icon(base).save(folder / 'ic_launcher.png')
        icon(base, 'circle').save(folder / 'ic_launcher_round.png')
        adaptive_foreground(round(base * 108 / 48)).save(folder / 'ic_launcher_foreground.png')
    for path in res.glob('drawable*/splash.png'):
        w, h = Image.open(path).size
        splash(w, h).save(path)
    # Il fondo dell'icona adattiva: lo stesso verde acqua.
    (res / 'values/ic_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#006868</color>\n</resources>\n',
        encoding='utf-8',
    )
    (ROOT / 'public').mkdir(exist_ok=True)
    icon(192).save(ROOT / 'public/favicon.png')
    icon(512).save(ROOT / 'icons/riccy-icon.png')
    print('fatto')


if __name__ == '__main__':
    main()
