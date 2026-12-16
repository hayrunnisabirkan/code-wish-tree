// Instagram hikâyesi resmi (1080×1920): kişinin kendi post-it'i + "Sen de dileğini as".
//
// Resim tamamen tarayıcıda, <canvas> üzerine çizilir; hiçbir sunucuya gönderilmez.
// Ek kütüphane yok: çam dalı ve süsler sitenin kendi SVG'leri (web/img).

import { DEFAULT_COLOR, NOTE_COLORS } from './palette.js';

export const STORY_SIZE = Object.freeze({ width: 1080, height: 1920 });

// Metni en fazla `maxLines` satıra böler. `measure(metin)` piksel genişliği döner.
// (Ölçme fonksiyonu dışarıdan gelir: tarayıcısız test edilebilsin diye.)
export function wrapLines(text, maxWidth, measure, maxLines = 4) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1]}…`;
  return kept;
}

// Rastgele ama her seferinde aynı kar taneleri (resim her üretilişinde aynı görünsün)
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`resim yüklenemedi: ${src}`));
    img.src = src;
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const HAND = '"Caveat", "Segoe Print", cursive';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, Menlo, Consolas, "Liberation Mono", monospace';

export async function drawStory(canvas, wish, siteUrl) {
  const { width: W, height: H } = STORY_SIZE;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const palette = NOTE_COLORS[wish.color] ?? NOTE_COLORS[DEFAULT_COLOR];
  const text = wish.text ?? '';

  // El yazısı fontu yüklenmeden çizersek yedek fonta düşer; önce bekliyoruz
  await Promise.all([
    document.fonts?.load(`600 92px Caveat`, text),
    document.fonts?.load(`600 56px Caveat`, 'Anonim ğüşıöç'),
  ]).catch(() => {});
  const [tinsel, wreath, ball, gold, stocking] = await Promise.all(
    ['tinsel', 'wreath', 'ball', 'ball-gold', 'stocking'].map((n) => loadImage(`img/${n}.svg`)),
  );

  // Arka plan: sitedeki gece gökyüzü
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#05070d');
  sky.addColorStop(1, '#0c1b2e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, W * 0.75);
  glow.addColorStop(0, 'rgba(46, 204, 113, 0.18)');
  glow.addColorStop(1, 'rgba(46, 204, 113, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Kar
  const rand = seededRandom(2027);
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = 0.2 + rand() * 0.5;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, 2 + rand() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Süsler: ip + resim (çam dalından önce, ip dalın arkasından çıksın)
  const hang = (img, x, len, w) => {
    const h = (img.height / img.width) * w;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, 30 + len);
    ctx.stroke();
    ctx.drawImage(img, x - w / 2, 30 + len, w, h);
  };
  hang(wreath, 90, 10, 96);
  hang(ball, 220, 80, 60);
  hang(gold, W - 220, 64, 60);
  hang(stocking, W - 90, 14, 80);

  // Çam dalı: üst kenar boyunca tekrar eden desen (2 kat büyütülmüş)
  for (let x = 0; x < W; x += tinsel.width * 2) ctx.drawImage(tinsel, x, -12, tinsel.width * 2, tinsel.height * 2);

  // Başlık
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2ecc71';
  ctx.font = `36px ${MONO}`;
  ctx.fillText('// wishes_2027.c', W / 2, 400);
  const title = ctx.createLinearGradient(W / 2 - 320, 0, W / 2 + 320, 0);
  title.addColorStop(0, '#ffd166');
  title.addColorStop(0.5, '#fff5d6');
  title.addColorStop(1, '#ffd166');
  ctx.fillStyle = title;
  ctx.font = `800 104px ${SANS}`;
  ctx.fillText('2027 dileğim', W / 2, 520);

  // Post-it (hafif eğik), gölgesi, bandı
  const nx = 140;
  const ny = 640;
  const nw = W - 2 * nx;
  const nh = 700;
  ctx.save();
  ctx.translate(W / 2, ny + nh / 2);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.translate(-W / 2, -(ny + nh / 2));
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 30;
  ctx.fillStyle = palette.note;
  ctx.beginPath();
  ctx.moveTo(nx, ny);
  ctx.lineTo(nx + nw, ny);
  ctx.lineTo(nx + nw, ny + nh - 70);
  ctx.quadraticCurveTo(nx + nw, ny + nh, nx + nw - 70, ny + nh); // kıvrık köşe
  ctx.lineTo(nx, ny + nh);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.save();
  ctx.translate(W / 2, ny);
  ctx.rotate((2 * Math.PI) / 180);
  ctx.fillRect(-120, -30, 240, 62);
  ctx.restore();

  // Dilek metni: sığmazsa yazı boyutu küçülür
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  const pad = 80;
  let size = 104;
  let lines;
  do {
    ctx.font = `600 ${size}px ${HAND}`;
    lines = wrapLines(text, nw - 2 * pad, (t) => ctx.measureText(t).width, 4);
    size -= 6;
  } while (lines.length > 3 && size > 70);
  const lineHeight = size * 1.2;
  lines.forEach((line, i) => ctx.fillText(line, nx + pad, ny + 190 + i * lineHeight));

  ctx.globalAlpha = 0.8;
  ctx.font = `600 60px ${HAND}`;
  ctx.fillText(`— ${wish.name || 'Anonim'}`, nx + pad, ny + nh - 80);
  ctx.globalAlpha = 1;
  ctx.restore();

  // Çağrı: "Sen de dileğini as" + adres. Instagram alttaki ~250 pikselin üstüne
  // "mesaj gönder" çubuğu koyuyor; o yüzden adres o bölgenin üstünde duruyor.
  ctx.textAlign = 'center';
  ctx.font = `700 50px ${SANS}`;
  const cta = 'Sen de dileğini as 🎄';
  const cw = ctx.measureText(cta).width + 110;
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, (W - cw) / 2, 1430, cw, 120, 30);
  ctx.fill();
  ctx.fillStyle = '#1a1400';
  ctx.fillText(cta, W / 2, 1508);
  ctx.fillStyle = '#9fb0c8';
  ctx.font = `34px ${MONO}`;
  ctx.fillText(siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, 1620);
}

export async function storyBlob(wish, siteUrl) {
  const canvas = document.createElement('canvas');
  await drawStory(canvas, wish, siteUrl);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('resim oluşturulamadı'))), 'image/png'),
  );
}
