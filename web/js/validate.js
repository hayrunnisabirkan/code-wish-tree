// Dilek ve zaman kapsülü doğrulama (validation).
//
// Tarayıcıdaki kontrol kullanıcıya hızlı geri bildirim içindir; asıl kural
// supabase/schema.sql içindedir (hang_wish), çünkü tarayıcıdaki kod her zaman
// atlatılabilir. İki taraftaki sınırlar aynı tutulmalı.

import { isColorKey } from './palette.js';

export const LIMITS = Object.freeze({
  textMin: 2,
  textMax: 80,
  nameMax: 20,
  emailMax: 254,
  lastLetterDate: '2027-12-31', // schema.sql'deki tarih ile aynı olmalı
});

const clean = (value) => (value ?? '').replace(/\s+/g, ' ').trim();

// Emoji gibi karakterler JS'te 2 birim sayılır; veritabanı gibi saymak için
// karakterleri (code point) sayıyoruz.
export const charLength = (value) => Array.from(value).length;

// --- Tarih yardımcıları (hepsi "YYYY-MM-DD" metni, Türkiye saatine göre) ---

export function todayInTurkey(now = new Date()) {
  // en-CA yerel ayarı tarihi tam olarak YYYY-MM-DD biçiminde verir
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now);
}

export function addMonths(isoDate, months) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, lastDay)); // 31 Ağustos + 6 ay = 28/29 Şubat, 3 Mart değil
  return date.toISOString().slice(0, 10);
}

export function formatDateTR(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

// --- Doğrulama ---------------------------------------------------------------

export function normalizeWish({ text, name, color, email, deliverOn, consent, isPrivate } = {}) {
  const cleanEmail = clean(email).toLowerCase();
  return {
    text: clean(text),
    name: clean(name) || null,
    color: isColorKey(color) ? color : null,
    email: cleanEmail || null,
    deliverOn: cleanEmail ? deliverOn || null : null,
    consent: Boolean(consent),
    isPrivate: Boolean(isPrivate), // gizli dilek: ağaçta ve duvarda görünmez
  };
}

export function validateWish({ text, name }) {
  const length = charLength(text);
  if (length < LIMITS.textMin) return 'Dileğin biraz kısa kaldı 🙂';
  if (length > LIMITS.textMax) return `Dileğin en fazla ${LIMITS.textMax} karakter olabilir.`;
  if (name && charLength(name) > LIMITS.nameMax) return `Takma adın en fazla ${LIMITS.nameMax} karakter olabilir.`;
  return null;
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

export function validateLetter({ email, deliverOn, consent }, today = todayInTurkey()) {
  if (!email || email.length > LIMITS.emailMax || !EMAIL_PATTERN.test(email)) {
    return 'E-posta adresini kontrol eder misin? ✉️';
  }
  if (!deliverOn || !/^\d{4}-\d{2}-\d{2}$/.test(deliverOn)) return 'Dileğin ne zaman gelsin? Bir tarih seç 📅';
  if (deliverOn <= today) return 'Tarih en erken yarın olabilir.';
  if (deliverOn > LIMITS.lastLetterDate) return `En geç ${formatDateTR(LIMITS.lastLetterDate)} seçebilirsin.`;
  if (!consent) return 'E-postanı saklayabilmemiz için onay kutusunu işaretlemelisin.';
  return null;
}
