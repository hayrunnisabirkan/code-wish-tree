"""Kod Ağacı için videoda/hikâyede kullanılacak QR görseli üretir.

Kullanım:
    pip install "qrcode[pil]"
    python tools/make_qr.py https://KULLANICI.github.io/code-wish-tree/
    python tools/make_qr.py URL --out assets/qr.png --title "QR'ı okut, dileğini as"

Neden hata düzeltme seviyesi "H"? QR kodların %30'a kadarı bozulsa bile
okunabilir. Videoda ekran parlaması, sıkıştırma veya küçük bir yazı
üstüne gelse bile telefonlar kodu okumaya devam eder.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

try:
    import qrcode
    from qrcode.constants import ERROR_CORRECT_H
    from PIL import Image, ImageDraw, ImageFont
except ImportError:  # pragma: no cover - kullanıcıya yol göstermek için
    sys.exit('Eksik kütüphane. Önce şunu çalıştır:  pip install "qrcode[pil]"')

BACKGROUND = (5, 7, 13)
GOLD = (255, 209, 102)
MUTED = (159, 176, 200)

# Türkçe karakterleri (ı, ş, ğ) destekleyen yaygın fontlar; ilk bulunan kullanılır.
FONT_CANDIDATES = [
    "DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
]


def load_font(size: int) -> ImageFont.ImageFont:
    for candidate in FONT_CANDIDATES:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default(size=size)


def make_qr(url: str, box_size: int = 20) -> Image.Image:
    # Klasik siyah-üzeri-beyaz: her telefon kamerası okur. (Ters renkli, yani
    # koyu zemin üzerine açık QR'ları bazı Android kameraları okuyamıyor; viral
    # bir videoda bu riske girmiyoruz.) border=4: standardın istediği "sessiz alan".
    qr = qrcode.QRCode(error_correction=ERROR_CORRECT_H, box_size=box_size, border=4)
    qr.add_data(url)
    qr.make(fit=True)
    return qr.make_image(fill_color="black", back_color="white").convert("RGB")


def centered_text(draw: ImageDraw.ImageDraw, y: int, text: str, font, fill, width: int) -> int:
    left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
    draw.text(((width - (right - left)) / 2, y), text, font=font, fill=fill)
    return y + (bottom - top)


def make_poster(url: str, title: str, subtitle: str) -> Image.Image:
    """1080x1920 (Instagram hikâye/Reels boyutu) dikey bir görsel üretir."""
    width, height = 1080, 1920
    poster = Image.new("RGB", (width, height), BACKGROUND)
    draw = ImageDraw.Draw(poster)

    code = make_qr(url).resize((760, 760), Image.Resampling.NEAREST)  # NEAREST: kenarlar keskin kalsın

    y = 330
    y = centered_text(draw, y, "// wishes_2027.c", load_font(40), (46, 204, 113), width) + 30
    y = centered_text(draw, y, title, load_font(70), GOLD, width) + 80
    x = (width - code.width) // 2
    # QR'ın etrafına altın bir çerçeve: göz önce buraya gitsin
    draw.rounded_rectangle((x - 14, y - 14, x + code.width + 14, y + code.height + 14), radius=36, fill=GOLD)
    poster.paste(code, (x, y))
    y += code.height + 70
    y = centered_text(draw, y, subtitle, load_font(44), MUTED, width) + 30
    centered_text(draw, y, url.removeprefix("https://"), load_font(32), MUTED, width)
    return poster


def main() -> int:
    parser = argparse.ArgumentParser(description="Kod Ağacı QR görseli üretir.")
    parser.add_argument("url", help="QR'ın açacağı adres, ör. https://kullanici.github.io/code-wish-tree/")
    parser.add_argument("--out", default="assets/qr-poster.png", help="çıktı dosyası (.png)")
    parser.add_argument("--title", default="QR'ı okut, dileğini as")
    parser.add_argument("--subtitle", default="Dileğin ağaçta bir ışık olsun ✦")
    parser.add_argument("--plain", action="store_true", help="sadece QR, poster olmadan")
    args = parser.parse_args()

    if not args.url.startswith(("https://", "http://")):
        parser.error("URL http:// veya https:// ile başlamalı")

    image = make_qr(args.url) if args.plain else make_poster(args.url, args.title, args.subtitle)
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    image.save(out)
    print(f"Kaydedildi: {out}  ({image.width}x{image.height})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
