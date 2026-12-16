// Web tarafındaki saf (DOM'a dokunmayan) fonksiyonların testleri.
// Çalıştırmak için: npm test   (Node.js 20+ yerleşik test aracı, ek kütüphane yok)
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LIMITS,
  addMonths,
  charLength,
  formatDateTR,
  normalizeWish,
  todayInTurkey,
  validateLetter,
  validateWish,
} from '../../web/js/validate.js';
import { COLOR_KEYS, NOTE_COLORS } from '../../web/js/palette.js';
import { COLORS, TREE_HEIGHT, hash32, ornamentCell, treeLayout } from '../../web/js/tree.js';

test('normalizeWish boşlukları temizler, boş ismi null yapar, adresi küçültür', () => {
  const w = normalizeWish({ text: '  Erasmus   kabulü \n ', name: '   ', color: 'pink', email: ' Ayse@Mail.COM ', deliverOn: '2027-12-31', consent: 1 });
  assert.deepEqual(w, { text: 'Erasmus kabulü', name: null, color: 'pink', email: 'ayse@mail.com', deliverOn: '2027-12-31', consent: true, isPrivate: false });
  assert.equal(normalizeWish({ text: 'Gizli', isPrivate: 'evet' }).isPrivate, true);
});

test('normalizeWish geçersiz rengi atar, e-posta yoksa tarihi de atar', () => {
  const w = normalizeWish({ text: 'Staj', name: ' Nisa ', color: 'black', email: '  ', deliverOn: '2027-12-31' });
  assert.equal(w.color, null);
  assert.equal(w.email, null);
  assert.equal(w.deliverOn, null);
  assert.equal(w.name, 'Nisa');
});

test('validateWish uzunluk sınırlarını uygular', () => {
  assert.equal(validateWish({ text: 'Staj', name: null }), null);
  assert.match(validateWish({ text: 'a', name: null }), /kısa/);
  assert.match(validateWish({ text: 'a'.repeat(81), name: null }), /80/);
  assert.match(validateWish({ text: 'Staj', name: 'x'.repeat(21) }), /20/);
});

test('charLength emojiyi tek karakter sayar (veritabanı gibi)', () => {
  assert.equal(charLength('🎄'), 1);
  assert.equal(charLength('Yıl 🎄'), 5);
  assert.equal(validateWish({ text: '🎄'.repeat(80), name: null }), null);
});

test('hash32 deterministik ve 32 bit işaretsiz', () => {
  assert.equal(hash32('abc'), hash32('abc'));
  assert.notEqual(hash32('abc'), hash32('abd'));
  for (const input of ['', 'x', 42, 'Mutlu Yıllar']) {
    const h = hash32(input);
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  }
});

test('treeLayout terminal sürümüyle (src/tree.c) aynı oranları kullanır', () => {
  const l = treeLayout(10);
  assert.equal(l.cols, 19);
  assert.equal(l.trunkWidth % 2, 1);
  assert.equal(l.trunkTop, l.foliageTop + l.height);
  assert.equal(l.rows, l.groundRow + 1);
});

test('her dilek ağacın içinde, sabit bir yere asılır', () => {
  for (let id = 1; id <= 2000; id++) {
    const { row, offset, color } = ornamentCell(id);
    assert.ok(row >= 2 && row < TREE_HEIGHT, `satır dışarıda: ${row}`);
    assert.ok(Math.abs(offset) <= row - 1, `sütun dışarıda: ${offset} (satır ${row})`);
    assert.ok(COLORS.includes(color));
  }
  assert.deepEqual(ornamentCell(7), ornamentCell(7));
});

test('dilekler ağaca dengeli dağılır (alt yarı daha kalabalık)', () => {
  let lower = 0;
  for (let id = 1; id <= 4000; id++) if (ornamentCell(id).row >= TREE_HEIGHT / 2) lower++;
  assert.ok(lower > 2400, `alt yarıda ${lower}/4000`);
});

test('validateLetter: adres, tarih aralığı ve onay', () => {
  const today = '2026-12-15';
  const ok = { email: 'a@b.co', deliverOn: '2027-06-15', consent: true };
  assert.equal(validateLetter(ok, today), null);
  assert.match(validateLetter({ ...ok, email: 'bozuk@adres' }, today), /E-posta/);
  assert.match(validateLetter({ ...ok, email: null }, today), /E-posta/);
  assert.match(validateLetter({ ...ok, deliverOn: today }, today), /yarın/);
  assert.match(validateLetter({ ...ok, deliverOn: '2028-01-01' }, today), /En geç/);
  assert.match(validateLetter({ ...ok, deliverOn: null }, today), /tarih/);
  assert.match(validateLetter({ ...ok, consent: false }, today), /onay/);
  assert.equal(validateLetter({ ...ok, deliverOn: LIMITS.lastLetterDate }, today), null);
});

test('addMonths ay sonlarını doğru taşır', () => {
  assert.equal(addMonths('2026-12-15', 6), '2027-06-15');
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(addMonths('2027-11-30', 3), '2028-02-29');
});

test('tarih biçimleri', () => {
  assert.equal(formatDateTR('2027-12-31'), '31 Aralık 2027');
  assert.match(todayInTurkey(new Date('2026-12-31T22:30:00Z')), /^2027-01-01$/); // Türkiye UTC+3
});

test('palet: her rengin kâğıt, yazı ve ışık tonu var', () => {
  assert.deepEqual(COLOR_KEYS, ['yellow', 'pink', 'blue', 'green', 'purple', 'orange']);
  for (const key of COLOR_KEYS) {
    for (const part of ['note', 'ink', 'glow']) assert.match(NOTE_COLORS[key][part], /^#[0-9a-f]{6}$/);
  }
});

test('LocalStore (demo): latest, since, older ve tekrar engeli', async () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const { LocalStore } = await import('../../web/js/store.js');
  const store = new LocalStore();
  const { wishes, total } = await store.latest(3);
  assert.equal(wishes.length, 3);
  assert.ok(total >= 3);
  const firstShown = wishes[0].id;
  const older = await store.older(firstShown, 2);
  assert.equal(older.length, 2);
  assert.ok(older[0].id > older[1].id, 'eskiler yeniden eskiye sıralı');
  assert.ok(older.every((w) => w.id < firstShown));
  const added = await store.add({ text: 'Test dileği', name: null, color: 'blue', email: 'a@b.co' });
  assert.equal(added.letter, true);
  assert.deepEqual((await store.since(added.id - 1)).map((w) => w.id), [added.id]);
  assert.ok(!mem.get([...mem.keys()].find((k) => !k.includes('letter'))).includes('a@b.co'), 'demo e-posta saklamaz');
  await assert.rejects(store.add({ text: 'TEST dileği', name: null, color: 'blue' }), { kind: 'duplicate' });

  // Gizli dilek: hiçbir yere kaydedilmez, ağaçta görünmez, sadece mektup sayacı artar
  const before = (await store.latest(1000)).total;
  const lettersBefore = await store.lettersPending();
  const secret = await store.add({ text: 'Kimse bilmesin', name: 'X', color: 'green', email: 'a@b.co', isPrivate: true });
  assert.equal(secret.private, true);
  assert.equal(secret.text, null);
  assert.equal((await store.latest(1000)).total, before);
  assert.equal(await store.lettersPending(), lettersBefore + 1);
  assert.ok(![...mem.values()].some((v) => v.includes('Kimse bilmesin')), 'gizli metin saklanmaz');
});

test('SupabaseStore: sunucu hatası "server", ulaşılamama "network" olarak ayrılır', async () => {
  const { SupabaseStore: Store } = await import('../../web/js/store.js');
  const store = new Store('https://ornek.supabase.co', 'sb_publishable_test');
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  console.warn = () => {};
  const wish = { text: 'Test dileği', name: '', color: 'blue' };
  try {
    // Bugün yaşadığımız durum: fonksiyon bulunamadı (404) -> internet sorunu DEĞİL
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ code: 'PGRST202', message: 'Could not find the function' }), { status: 404 });
    await assert.rejects(store.add(wish), (e) => e.kind === 'server');

    // Bilinen hata hâlâ kendi türüne çevrilir
    globalThis.fetch = async () => new Response(JSON.stringify({ message: 'blocked_content' }), { status: 400 });
    await assert.rejects(store.add(wish), (e) => e.kind === 'blocked');

    // Sunucuya hiç ulaşılamadı -> gerçekten bağlantı sorunu
    globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
    await assert.rejects(store.add(wish), (e) => e.kind === 'network');
  } finally {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
  }
});


test('hikâye resmi: metin satırlara bölünür, sığmayan kısım "…" ile kesilir', async () => {
  const { wrapLines } = await import('../../web/js/story.js');
  const measure = (t) => t.length * 10; // her harf 10 piksel varsayalım
  assert.deepEqual(wrapLines('bir iki üç dört', 70, measure), ['bir iki', 'üç dört']);
  assert.deepEqual(wrapLines('kısa', 500, measure), ['kısa']);
  // tek kelime genişlikten uzunsa yine de kendi satırında kalır (kaybolmaz)
  assert.deepEqual(wrapLines('çokuzunbirkelime', 50, measure), ['çokuzunbirkelime']);
  assert.deepEqual(wrapLines('a b c d e f', 10, measure, 3), ['a', 'b', 'c…']);
});
