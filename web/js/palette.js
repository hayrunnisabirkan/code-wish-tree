// Post-it renkleri. Anahtarlar (yellow, pink...) veritabanındaki `color`
// sütununun kabul ettiği değerlerle birebir aynı olmalı (schema.sql).
//   note: post-it kâğıdının rengi
//   ink:  üstündeki yazının rengi (okunabilirlik için koyu)
//   glow: ağaçtaki ışığın rengi (koyu arka planda parlasın diye canlı)

export const NOTE_COLORS = Object.freeze({
  yellow: { label: 'Sarı', note: '#ffe680', ink: '#3d3200', glow: '#ffd166' },
  pink: { label: 'Pembe', note: '#ffb8d6', ink: '#4a1028', glow: '#ff5fa2' },
  blue: { label: 'Mavi', note: '#a9ddff', ink: '#0d2d4a', glow: '#4cc9f0' },
  green: { label: 'Yeşil', note: '#bdf4cc', ink: '#0f3a1d', glow: '#3ef08f' },
  purple: { label: 'Mor', note: '#d8c8ff', ink: '#2a1656', glow: '#a685ff' },
  orange: { label: 'Turuncu', note: '#ffcb9e', ink: '#4a2400', glow: '#ff9f1c' },
});

export const DEFAULT_COLOR = 'yellow';
export const COLOR_KEYS = Object.freeze(Object.keys(NOTE_COLORS));

// (Object.hasOwn yerine bu yazım: iOS 15.4 öncesi Safari'de de çalışsın diye)
export const isColorKey = (key) => Object.prototype.hasOwnProperty.call(NOTE_COLORS, key);
