"""Gera os ícones PNG do PWA a partir da marca provisória (barras de onda)."""
from PIL import Image, ImageDraw
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)
PETROLEO = (20, 61, 50, 255)
LIMAO = (196, 252, 141, 255)
BARS = [(11, 20, 8), (18, 14, 20), (25, 10, 28), (32, 17, 14)]  # x, y, altura em grade 48


def draw(size: int, rounded: bool, safe: float) -> Image.Image:
    scale = 4
    S = size * scale
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if rounded:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 14 / 48), fill=PETROLEO)
    else:
        d.rectangle([0, 0, S, S], fill=PETROLEO)
    inner = S * safe
    off = (S - inner) / 2
    u = inner / 48
    for x, y, h in BARS:
        d.rounded_rectangle([off + x * u, off + y * u, off + (x + 4) * u, off + (y + h) * u], radius=2 * u, fill=LIMAO)
    return img.resize((size, size), Image.LANCZOS)


draw(192, True, 1).save(OUT / "icon-192.png")
draw(512, True, 1).save(OUT / "icon-512.png")
draw(512, False, 0.7).save(OUT / "icon-maskable-512.png")
draw(180, False, 0.85).convert("RGB").save(OUT / "apple-touch-icon.png")
draw(48, True, 1).save(OUT.parent / "favicon-48.png")
print("ícones gerados em", OUT)
