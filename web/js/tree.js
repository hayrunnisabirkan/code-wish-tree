// Ağacı <canvas> üzerine çizen modül.
//
// Geometri, terminal sürümüyle (src/tree.c) aynı: yaprak satırı r, 2r+1
// karakter genişliğindedir ve yapraklar bir C kodunun karakterlerinden oluşur.
// Her dilek, ağaçta id'sinden hesaplanan sabit bir yerde parlayan bir süs
// (ornament) olur: aynı dilek her cihazda aynı yerde görünür. Işığın rengi,
// kişinin seçtiği post-it rengidir (seçmediyse id'den hesaplanır).

import { NOTE_COLORS } from './palette.js';

export const LEAF_CODE =
  'for(i=0;i<2027;i++){wish[i]=hope;}' +
  'while(alive){learn();build();share();}' +
  'printf("MutluYillar!");return(0);';

export const TREE_HEIGHT = 22;
export const COLORS = ['#ff4d6d', '#ffd166', '#4cc9f0', '#f72585', '#80ffdb', '#ff9f1c'];

const LIGHT_PERCENT = 14;
const FONT = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const FRAME_MS = 33; // ~30 fps: telefon pilini gereksiz yere tüketmemek için

// FNV-1a karma fonksiyonu (hash): aynı girdi -> her zaman aynı 32 bit sayı.
export function hash32(input) {
  const text = String(input);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

export function treeLayout(height = TREE_HEIGHT) {
  const foliageTop = 2;
  const trunkHeight = Math.max(2, Math.floor(height / 6));
  const trunkTop = foliageTop + height;
  const groundRow = trunkTop + trunkHeight;
  return {
    height,
    cols: 2 * height - 1,
    rows: groundRow + 1,
    center: height - 1,
    starRow: 1,
    foliageTop,
    trunkTop,
    trunkWidth: Math.max(3, Math.floor(height / 4) | 1),
    trunkHeight,
    groundRow,
  };
}

// Dileğin ağaçtaki yeri. sqrt() kullanmamızın sebebi: üçgenin alt satırları
// daha geniş olduğu için, dilekler alana eşit dağılsın diye alt satırlara
// daha fazla olasılık vermek gerekir.
export function ornamentCell(id, height = TREE_HEIGHT) {
  const h1 = hash32(`row:${id}`);
  const h2 = hash32(`col:${id}`);
  const u = (h1 % 100000) / 100000;
  const row = Math.min(height - 1, Math.max(2, Math.floor(Math.sqrt(u) * height)));
  const offset = (h2 % (2 * row - 1)) - (row - 1); // kenarlardan bir hücre içeride
  return { row, offset, color: COLORS[(h1 >>> 8) % COLORS.length] };
}

const rgba = (hex, alpha) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

const easeOutBack = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

export class TreeRenderer {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reducedMotion = reducedMotion;
    this.layout = treeLayout();
    this.ornaments = new Map(); // id -> { wish, row, offset, color, bornAt, own }
    this.lights = [];
    this.flakes = [];
    this.sprites = new Map();
    this.focus = { id: null, until: 0 };
    this.raf = 0;
    this.lastFrame = 0;

    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  // --- Boyutlandırma ve önceden hazırlanan katmanlar ------------------------

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const { cols, rows } = this.layout;

    this.dpr = dpr;
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);

    this.fontSize = Math.min(22, (width * 0.96) / (cols * 0.6), height / (rows * 1.12));
    this.lineHeight = this.fontSize * 1.12;
    this.ctx.font = `${this.fontSize}px ${FONT}`;
    this.cellWidth = this.ctx.measureText('M').width;
    this.originX = (width - cols * this.cellWidth) / 2;
    this.originY = (height - rows * this.lineHeight) / 2;

    this.#buildStaticLayer();
    this.#buildSprites();
    this.#buildFlakes();
    this.draw(performance.now());
  }

  #cellCenter(col, row) {
    return {
      x: this.originX + (col + 0.5) * this.cellWidth,
      y: this.originY + (row + 0.5) * this.lineHeight,
    };
  }

  // Hiç değişmeyen kısımları (yapraklar, gövde, zemin) bir kez çizip saklıyoruz.
  // Her karede yüzlerce harfi yeniden çizmek yerine tek bir resim kopyalamak çok daha hızlı.
  #buildStaticLayer() {
    const { height, center, foliageTop, trunkTop, trunkWidth, trunkHeight, groundRow, cols } = this.layout;
    const layer = document.createElement('canvas');
    layer.width = this.canvas.width;
    layer.height = this.canvas.height;
    const ctx = layer.getContext('2d');
    ctx.scale(this.dpr, this.dpr);
    ctx.font = `${this.fontSize}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    this.lights = [];
    let leafIndex = 0;
    for (let row = 0; row < height; row++) {
      for (let col = center - row; col <= center + row; col++) {
        const leaf = LEAF_CODE[leafIndex++ % LEAF_CODE.length];
        const h = hash32(`${col},${row}`);
        const { x, y } = this.#cellCenter(col, foliageTop + row);
        if (h % 100 < LIGHT_PERCENT) {
          this.lights.push({ x, y, h, leaf });
          continue; // ışıklar her karede ayrıca çizilir
        }
        ctx.fillStyle = h & 1 ? '#2ecc71' : '#1e9e55';
        ctx.fillText(leaf, x, y);
      }
    }

    ctx.fillStyle = '#a0643c';
    for (let row = trunkTop; row < trunkTop + trunkHeight; row++) {
      for (let dx = -(trunkWidth >> 1); dx <= trunkWidth >> 1; dx++) {
        const { x, y } = this.#cellCenter(center + dx, row);
        ctx.fillText('#', x, y);
      }
    }

    ctx.fillStyle = 'rgba(230, 240, 255, 0.55)';
    for (let col = 0; col < cols; col++) {
      const { x, y } = this.#cellCenter(col, groundRow);
      ctx.fillText(col % 2 ? '~' : '_', x, y);
    }
    this.staticLayer = layer;
  }

  // Parıltı (glow) efekti için her renge bir kez radyal gradyan çiziyoruz.
  // canvas'ın shadowBlur özelliği her çizimde çok pahalıdır; hazır resim hızlıdır.
  #buildSprites() {
    const size = Math.ceil(64 * this.dpr);
    this.sprites.clear();
    const glows = Object.values(NOTE_COLORS).map((c) => c.glow);
    for (const color of new Set([...COLORS, ...glows, '#ffffff', '#ffe08a'])) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = size;
      const ctx = sprite.getContext('2d');
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, rgba(color, 0.9));
      g.addColorStop(0.3, rgba(color, 0.35));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      this.sprites.set(color, sprite);
    }
  }

  #buildFlakes() {
    const count = this.reducedMotion ? 0 : Math.min(90, Math.round((this.width * this.height) / 7000));
    this.flakes = Array.from({ length: count }, () => this.#newFlake(Math.random() * this.height));
  }

  #newFlake(y) {
    return {
      x: Math.random() * this.width,
      y,
      r: 0.6 + Math.random() * 1.6,
      speed: 12 + Math.random() * 28, // px / saniye
      phase: Math.random() * Math.PI * 2,
    };
  }

  // --- Veri -------------------------------------------------------------------

  setWishes(wishes, ownIds = new Set(), freshIds = []) {
    const now = performance.now();
    const fresh = new Set(freshIds);
    const next = new Map();
    for (const wish of wishes) {
      const old = this.ornaments.get(wish.id);
      const cell = old ?? ornamentCell(wish.id, this.layout.height);
      next.set(wish.id, {
        ...cell,
        color: NOTE_COLORS[wish.color]?.glow ?? cell.color,
        wish,
        own: ownIds.has(wish.id),
        bornAt: old ? old.bornAt : fresh.has(wish.id) ? now : 0,
      });
    }
    this.ornaments = next;
  }

  focusOn(id, ms = 6000) {
    this.focus = { id, until: performance.now() + ms };
  }

  // Dokunulan noktaya en yakın süsü bul (hit testing).
  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const reach = Math.max(this.lineHeight * 0.9, 18);
    let best = null;
    let bestDist = reach;
    for (const o of this.ornaments.values()) {
      const { x, y } = this.#ornamentPosition(o);
      const dist = Math.hypot(px - x, py - y);
      if (dist < bestDist) {
        best = o.wish;
        bestDist = dist;
      }
    }
    return best;
  }

  #ornamentPosition(o) {
    return this.#cellCenter(this.layout.center + o.offset, this.layout.foliageTop + o.row);
  }

  // --- Animasyon döngüsü -------------------------------------------------------

  start() {
    if (this.raf) return;
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop);
      if (t - this.lastFrame < FRAME_MS) return;
      const dt = Math.min(100, t - this.lastFrame) / 1000;
      this.lastFrame = t;
      this.#updateSnow(dt, t);
      this.draw(t);
    };
    this.raf = requestAnimationFrame(loop);
  }

  #updateSnow(dt, t) {
    for (const f of this.flakes) {
      f.y += f.speed * dt;
      f.x += Math.sin(t / 1000 + f.phase) * 8 * dt;
      if (f.y > this.height) Object.assign(f, this.#newFlake(-5));
    }
  }

  draw(t) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    for (const f of this.flakes) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.drawImage(this.staticLayer, 0, 0, this.width, this.height);
    this.#drawLights(t);
    this.#drawStar(t);
    this.#drawOrnaments(t);
  }

  #drawLights(t) {
    const ctx = this.ctx;
    const tick = this.reducedMotion ? 0 : Math.floor(t / 450);
    const glow = this.lineHeight * 1.1;
    ctx.font = `${this.fontSize}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Işık = kod harfinin kendisi parlar. Harfi 'o' ile değiştirmiyoruz ki kod okunabilir kalsın.
    for (const light of this.lights) {
      const on = ((light.h >>> 8) + tick) % 4 !== 0;
      if (!on) {
        ctx.fillStyle = '#2ecc71';
        ctx.fillText(light.leaf, light.x, light.y);
        continue;
      }
      const color = COLORS[((light.h >>> 16) + (tick >> 1)) % COLORS.length];
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.sprites.get(color), light.x - glow / 2, light.y - glow / 2, glow, glow);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.fillText(light.leaf, light.x, light.y);
    }
  }

  #drawStar(t) {
    const ctx = this.ctx;
    const center = this.#cellCenter(this.layout.center, this.layout.starRow);
    const x = center.x;
    const y = center.y - this.lineHeight * 0.2; // ilk yaprağın üstüne binmesin
    const pulse = this.reducedMotion ? 1 : 1 + 0.08 * Math.sin(t / 300);
    const outer = this.lineHeight * 0.75 * pulse;
    const inner = outer * 0.45;
    const glow = outer * 5;

    ctx.drawImage(this.sprites.get('#ffe08a'), x - glow / 2, y - glow / 2, glow, glow);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
  }

  #drawOrnaments(t) {
    const ctx = this.ctx;
    const base = Math.max(this.lineHeight * 0.36, 3.5);

    for (const o of this.ornaments.values()) {
      const { x, y } = this.#ornamentPosition(o);
      const age = o.bornAt ? t - o.bornAt : Infinity;
      const grow = age < 900 ? Math.max(0, easeOutBack(age / 900)) : 1;
      const r = base * grow;
      const glow = r * 4.2;

      // Yeni asılan dilek: dışa doğru yayılan halka
      if (age < 2400) {
        const k = age / 2400;
        ctx.strokeStyle = rgba(o.color, 1 - k);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, base + k * base * 7, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.drawImage(this.sprites.get(o.color), x - glow / 2, y - glow / 2, glow, glow);
      ctx.fillStyle = o.color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'; // küçük parlama noktası
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2);
      ctx.fill();

      const focused = this.focus.id === o.wish.id && t < this.focus.until;
      if (o.own || focused) {
        const wobble = focused && !this.reducedMotion ? Math.sin(t / 180) * 1.5 : 0;
        ctx.strokeStyle = focused ? '#ffffff' : 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = focused ? 2 : 1.2;
        ctx.beginPath();
        ctx.arc(x, y, r + 3 + wobble, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}
