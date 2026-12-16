// Uygulamanın giriş noktası: arayüzü (UI), veri katmanını ve ağacı birbirine bağlar.

import { CONFIG } from './config.js';
import { COLOR_KEYS, DEFAULT_COLOR, NOTE_COLORS } from './palette.js';
import { createStore } from './store.js';
import { storyBlob } from './story.js';
import { TreeRenderer, hash32 } from './tree.js';
import {
  LIMITS,
  addMonths,
  charLength,
  formatDateTR,
  normalizeWish,
  todayInTurkey,
  validateLetter,
  validateWish,
} from './validate.js';

const OWN_KEY = 'codetree.own';
const COOLDOWN_KEY = 'codetree.cooldownUntil';

const ERROR_MESSAGES = {
  blocked: 'Bu dilek ağaca asılamadı. Biraz daha güzel bir dilek? 🎄',
  duplicate: 'Bu dilek az önce asıldı. Kendi dileğini yaz ✨',
  busy: 'Ağaç şu an çok kalabalık! Birkaç saniye sonra tekrar dene.',
  paused: 'Ağaç kısa bir mola verdi 🎄 Birazdan tekrar dene.',
  invalid: `Dilek ${LIMITS.textMin}–${LIMITS.textMax} karakter arasında olmalı.`,
  email: 'E-posta adresini kontrol eder misin? ✉️',
  consent: 'E-postanı saklayabilmemiz için onay kutusunu işaretlemelisin.',
  date: `Tarih yarından ${formatDateTR(LIMITS.lastLetterDate)} tarihine kadar olabilir.`,
  letters: 'Bu adrese zaten 3 dilek yolda 📬 Onlar ulaşınca yenisini asabilirsin.',
  network: 'Bağlantı sorunu oldu. İnternetini kontrol edip tekrar dene.',
  server: 'Dileğin şu an asılamadı 😕 Sorun bizde, senin internetinde değil. Birkaç dakika sonra tekrar dene.',
};

const $ = (id) => document.getElementById(id);
const el = {
  count: $('count'),
  lettersPill: $('letters-pill'),
  lettersCount: $('letters-count'),
  canvas: $('tree'),
  form: $('wish-form'),
  noteEditor: $('note-editor'),
  text: $('wish-text'),
  noteSign: $('note-sign'),
  charCount: $('char-count'),
  swatches: $('swatches'),
  name: $('wish-name'),
  privateToggle: $('private-toggle'),
  privateNudge: $('private-nudge'),
  letterToggle: $('letter-toggle'),
  capsuleFields: $('capsule-fields'),
  email: $('letter-email'),
  dateChips: $('date-chips'),
  dateInput: $('letter-date'),
  consent: $('letter-consent'),
  submit: $('submit'),
  status: $('status'),
  card: $('wish-card'),
  cardText: $('wish-card-text'),
  cardMeta: $('wish-card-meta'),
  cardClose: $('wish-card-close'),
  wall: $('wall'),
  wallMore: $('wall-more'),
  share: $('share'),
  shareAfter: $('share-after'),
  storyButton: $('story-button'),
  storyDialog: $('story-dialog'),
  storyImage: $('story-image'),
  storyDownload: $('story-download'),
  storyShare: $('story-share'),
  storyClose: $('story-close'),
  badge: $('mode-badge'),
};

const store = createStore(CONFIG);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const renderer = new TreeRenderer(el.canvas, { reducedMotion });

const state = {
  wishes: new Map(), // id -> wish: ağaçtaki en yeni dilekler (en fazla MAX_ORNAMENTS)
  older: [], // duvarda "daha fazla" ile sunucudan yüklenen eski dilekler
  total: 0,
  lettersPending: 0,
  lastSeenId: 0, // sunucudan en son gördüğümüz id (polling için)
  own: loadOwnIds(), // bu cihazdan asılan dileklerin id'leri
  color: DEFAULT_COLOR,
  wallLimit: CONFIG.WALL_PAGE_SIZE,
  dateOption: 'newyear',
};

// --- Yardımcılar ---------------------------------------------------------------

function loadOwnIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(OWN_KEY)) ?? []);
  } catch {
    return new Set();
  }
}

function saveOwnIds() {
  localStorage.setItem(OWN_KEY, JSON.stringify([...state.own].slice(-50)));
}

function setStatus(message, kind = 'info') {
  el.status.textContent = message;
  el.status.dataset.kind = kind;
}

function setTotal(total) {
  state.total = total;
  el.count.textContent = total.toLocaleString('tr-TR');
  updateWallMore();
}

function setLettersPending(count) {
  state.lettersPending = count;
  el.lettersCount.textContent = count.toLocaleString('tr-TR');
  el.lettersPill.hidden = count === 0;
}

const relativeTime = new Intl.RelativeTimeFormat('tr', { numeric: 'auto' });
function timeAgo(iso) {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  for (const [unit, size] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]) {
    if (Math.abs(seconds) >= size) return relativeTime.format(Math.round(seconds / size), unit);
  }
  return 'az önce';
}

// Rengi seçilmemiş eski dilekler için id'den sabit bir renk
const colorOf = (wish) => (NOTE_COLORS[wish.color] ? wish.color : COLOR_KEYS[hash32(`note:${wish.id}`) % COLOR_KEYS.length]);

// --- Post-it renk seçici ------------------------------------------------------------

function renderSwatches() {
  el.swatches.replaceChildren(
    ...COLOR_KEYS.map((key) => {
      const label = document.createElement('label');
      label.className = 'swatch';
      label.style.setProperty('--note', NOTE_COLORS[key].note);
      label.title = NOTE_COLORS[key].label;

      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'color';
      input.value = key;
      input.checked = key === state.color;
      input.addEventListener('change', () => setColor(key));

      const name = document.createElement('span');
      name.className = 'visually-hidden';
      name.textContent = NOTE_COLORS[key].label;

      label.append(input, name);
      return label;
    }),
  );
}

function setColor(key) {
  state.color = key;
  el.noteEditor.dataset.color = key;
  el.noteEditor.style.setProperty('--note', NOTE_COLORS[key].note);
  el.noteEditor.style.setProperty('--ink', NOTE_COLORS[key].ink);
}

function updateNotePreview() {
  el.charCount.textContent = `${charLength(el.text.value)}/${LIMITS.textMax}`;
  const lock = el.privateToggle.checked ? ' · 🔒 gizli' : '';
  el.noteSign.textContent = `— ${el.name.value.trim() || 'sen'}${lock}`;
}

function updateSubmitLabel() {
  const capsule = el.letterToggle.checked;
  const secret = el.privateToggle.checked;
  el.submit.textContent =
    secret && capsule ? 'Gizlice Kapsüle Koy 🔒📬'
      : secret ? 'Gizlice As 🔒'
        : capsule ? 'Dileğimi As ve Kapsüle Koy 📬'
          : 'Dileğimi As ✨';
}

// --- Zaman kapsülü: tarih seçenekleri --------------------------------------------

function dateOptions() {
  const today = todayInTurkey();
  const clamp = (iso) => (iso > LIMITS.lastLetterDate ? LIMITS.lastLetterDate : iso);
  return [
    { id: 'newyear', emoji: '🎆', title: 'Yılbaşı gecesi', date: LIMITS.lastLetterDate },
    { id: 'six', emoji: '☀️', title: '6 ay sonra', date: clamp(addMonths(today, 6)) },
    { id: 'three', emoji: '🌱', title: '3 ay sonra', date: clamp(addMonths(today, 3)) },
    { id: 'custom', emoji: '📅', title: 'Kendim seçeyim', date: null },
  ];
}

function renderDateChips() {
  el.dateChips.replaceChildren(
    ...dateOptions().map((option) => {
      const label = document.createElement('label');
      label.className = 'chip';

      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'deliver';
      input.value = option.id;
      input.checked = option.id === state.dateOption;
      input.addEventListener('change', () => {
        state.dateOption = option.id;
        el.dateInput.hidden = option.id !== 'custom';
        if (option.id === 'custom') el.dateInput.focus();
      });

      const title = document.createElement('span');
      title.className = 'chip-title';
      title.textContent = `${option.emoji} ${option.title}`;
      const date = document.createElement('span');
      date.className = 'chip-date';
      date.textContent = option.date ? formatDateTR(option.date) : 'takvimden seç';

      label.append(input, title, date);
      return label;
    }),
  );

  const tomorrow = new Date(`${todayInTurkey()}T12:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  el.dateInput.min = tomorrow.toISOString().slice(0, 10);
  el.dateInput.max = LIMITS.lastLetterDate;
}

function selectedDeliverDate() {
  if (state.dateOption === 'custom') return el.dateInput.value || null;
  return dateOptions().find((o) => o.id === state.dateOption)?.date ?? null;
}

// --- Veriyi ekrana yansıtma ------------------------------------------------------

// Yeni dilekleri ekler; tekrar gelenleri (aynı id) atlar. Kaç yeni dilek eklendiğini döner.
function mergeWishes(rows, { fresh = false } = {}) {
  let added = 0;
  for (const wish of rows) {
    if (state.wishes.has(wish.id)) continue;
    state.wishes.set(wish.id, wish);
    added++;
  }

  if (state.wishes.size > CONFIG.MAX_ORNAMENTS) {
    const oldest = [...state.wishes.keys()].sort((a, b) => a - b);
    for (const id of oldest.slice(0, oldest.length - CONFIG.MAX_ORNAMENTS)) state.wishes.delete(id);
  }

  renderer.setWishes([...state.wishes.values()], state.own, fresh ? rows.map((w) => w.id) : []);
  renderWall(fresh ? new Set(rows.map((w) => w.id)) : new Set());
  return added;
}

// Dilek duvarı: her dilek eğik duran bir post-it.
// Duvarda gösterilecek bütün dilekler: ağaçtakiler + sonradan yüklenen eskiler (tekrarsız)
function wallWishes() {
  const byId = new Map(state.older.map((w) => [w.id, w]));
  for (const wish of state.wishes.values()) byId.set(wish.id, wish);
  return [...byId.values()].sort((a, b) => b.id - a.id);
}

function renderWall(freshIds = new Set()) {
  const sorted = wallWishes();
  const visible = sorted.slice(0, state.wallLimit);

  el.wall.replaceChildren(
    ...visible.map((wish) => {
      const palette = NOTE_COLORS[colorOf(wish)];
      const tilt = ((hash32(`tilt:${wish.id}`) % 7) - 3) * 0.9; // -2.7° ... +2.7°

      const li = document.createElement('li');
      li.className = 'note wall-note';
      li.style.setProperty('--note', palette.note);
      li.style.setProperty('--ink', palette.ink);
      li.style.setProperty('--tilt', `${tilt}deg`);
      if (freshIds.has(wish.id) && !reducedMotion) li.classList.add('is-fresh');

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'note-button';
      button.setAttribute('aria-label', `Dileği ağaçta göster: ${wish.text}`);
      button.addEventListener('click', () => {
        renderer.focusOn(wish.id);
        el.canvas.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
        showCard(wish);
      });

      const tape = document.createElement('span');
      tape.className = 'tape';
      tape.setAttribute('aria-hidden', 'true');

      // textContent: kullanıcı metni asla HTML olarak yorumlanmaz (XSS koruması)
      const text = document.createElement('p');
      text.className = 'note-text';
      text.textContent = wish.text;

      const meta = document.createElement('p');
      meta.className = 'note-meta';
      meta.textContent = `— ${wish.name ?? 'Anonim'} · ${timeAgo(wish.created_at)}`;

      button.append(tape, text, meta);
      if (state.own.has(wish.id)) {
        const mine = document.createElement('span');
        mine.className = 'mine';
        mine.textContent = 'senin ✨';
        button.append(mine);
      }
      li.append(button);
      return li;
    }),
  );
  updateWallMore();
}

// Sunucuda duvarda gösterdiğimizden fazla dilek varsa "daha fazla" butonu görünsün
function updateWallMore() {
  const loaded = wallWishes().length;
  const shown = Math.min(state.wallLimit, loaded);
  el.wallMore.hidden = shown >= Math.max(loaded, state.total);
}

async function showMoreOnWall() {
  state.wallLimit += CONFIG.WALL_PAGE_SIZE;
  const loaded = wallWishes();
  const missing = state.wallLimit - loaded.length;
  if (missing > 0 && loaded.length < state.total) {
    el.wallMore.disabled = true;
    try {
      const oldestId = loaded.length ? loaded[loaded.length - 1].id : Number.MAX_SAFE_INTEGER;
      state.older.push(...(await store.older(oldestId, missing)));
    } catch {
      setStatus('Eski dilekler yüklenemedi, tekrar dene.', 'error');
    } finally {
      el.wallMore.disabled = false;
    }
  }
  renderWall();
}

function showCard(wish) {
  el.cardText.textContent = `“${wish.text}”`;
  el.cardMeta.textContent = `${wish.name ?? 'Anonim'} · ${timeAgo(wish.created_at)}`;
  el.card.hidden = false;
  renderer.focusOn(wish.id, 4000);
}

// --- Sunucuyla konuşma --------------------------------------------------------------

async function loadInitial() {
  try {
    const { wishes, total } = await store.latest(CONFIG.MAX_ORNAMENTS);
    state.lastSeenId = wishes.reduce((max, w) => Math.max(max, w.id), 0);
    mergeWishes(wishes);
    setTotal(total);
  } catch {
    setStatus('Dilekler yüklenemedi. Sayfayı yenilemeyi dene.', 'error');
  }
  refreshLettersCount();
}

async function refreshLettersCount() {
  try {
    setLettersPending(await store.lettersPending());
  } catch {
    /* sayaç olmadan da site çalışır */
  }
}

// Yoğun anlarda dilekler veritabanına sırasız "commit" olabilir: id'si 101 olan,
// id'si 102 olandan sonra görünür hâle gelebilir. Sadece "102'den büyükleri ver"
// dersek 101'i sonsuza dek kaçırırız. Bu yüzden biraz geriden başlayıp
// (POLL_OVERLAP) zaten bildiklerimizi mergeWishes içinde ayıklıyoruz.
const POLL_OVERLAP = 25;

async function pollNew() {
  if (document.hidden) return; // sekme arka plandaysa boşuna istek atma
  try {
    const rows = await store.since(Math.max(0, state.lastSeenId - POLL_OVERLAP));
    if (rows.length === 0) return;
    state.lastSeenId = rows.reduce((max, w) => Math.max(max, w.id), state.lastSeenId);
    setTotal(state.total + mergeWishes(rows, { fresh: true }));
    refreshLettersCount();
  } catch {
    /* geçici ağ hatası: bir sonraki turda tekrar denenir */
  }
}

function cooldownLeft() {
  return Math.max(0, Number(localStorage.getItem(COOLDOWN_KEY) ?? 0) - Date.now());
}

async function onSubmit(event) {
  event.preventDefault();
  const wantsLetter = el.letterToggle.checked;
  const wish = normalizeWish({
    text: el.text.value,
    name: el.name.value,
    color: state.color,
    email: wantsLetter ? el.email.value : '',
    deliverOn: wantsLetter ? selectedDeliverDate() : null,
    consent: wantsLetter && el.consent.checked,
    isPrivate: el.privateToggle.checked,
  });

  const problem = validateWish(wish) ?? (wantsLetter ? validateLetter(wish) : null);
  if (problem) {
    setStatus(problem, 'error');
    return;
  }
  const wait = cooldownLeft();
  if (wait > 0) {
    setStatus(`Yeni dilek için ${Math.ceil(wait / 1000)} saniye bekle ⏳`, 'error');
    return;
  }

  el.submit.disabled = true;
  el.shareAfter.hidden = true;
  el.storyButton.hidden = true;
  setStatus(
    wish.isPrivate ? 'Gizli dileğin gönderiliyor…'
      : wantsLetter ? 'Dileğin ağaca ve zaman kapsülüne konuyor…'
        : 'Dileğin ağaca asılıyor…',
  );
  try {
    const saved = await addWithRetry(wish);
    localStorage.setItem(COOLDOWN_KEY, String(Date.now() + CONFIG.COOLDOWN_MS));

    // Gizli dilek ekranda hiçbir yerde gösterilmez (sunucu da onu kimseye vermez)
    if (saved.private) {
      el.text.value = '';
      updateNotePreview();
      if (saved.letter) setLettersPending(state.lettersPending + 1);
      const when = saved.letter ? formatDateTR(wish.deliverOn) : '';
      setStatus(
        saved.letter
          ? `Gizli dileğin zaman kapsülünde 🔒📬 ${when} günü sadece sana gelecek.`
          : 'Gizli dileğin evrene gönderildi 🔒✨ Hiçbir yere kaydedilmedi, sadece sen biliyorsun.',
        'success',
      );
      el.shareAfter.hidden = false;
      return;
    }

    state.own.add(saved.id);
    saveOwnIds();

    setTotal(state.total + mergeWishes([saved], { fresh: true }));
    renderer.focusOn(saved.id);
    el.text.value = '';
    updateNotePreview();

    if (saved.letter) {
      setLettersPending(state.lettersPending + 1);
      const when = formatDateTR(wish.deliverOn);
      setStatus(
        store.mode === 'demo'
          ? `Demo: gerçek kurulumda ${when} tarihinde e-postana gelirdi 📬`
          : `Dileğin ağaçta ve zaman kapsülünde! 📬 ${when} günü e-postana geri gelecek.`,
        'success',
      );
    } else {
      setStatus('Dileğin ağaçta! ✨ Beyaz halkalı ışık senin.', 'success');
    }
    el.shareAfter.hidden = false;
    // Hikâye resmini hemen arka planda hazırla: düğmeye basınca beklemeden paylaşılsın
    // (iOS Safari, dokunuştan uzun süre sonra açılan paylaşım menüsünü engelliyor).
    state.story = storyBlob(saved, siteUrl());
    state.story.catch(() => {});
    el.storyButton.hidden = false;
    el.canvas.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
  } catch (error) {
    setStatus(ERROR_MESSAGES[error.kind] ?? ERROR_MESSAGES.server, 'error');
  } finally {
    el.submit.disabled = false;
  }
}

// Çok kalabalık anlarda veritabanı "busy" der; kullanıcıyı uğraştırmadan
// rastgele kısa aralıklarla (hep aynı anda tekrar denemesinler diye) 3 kez daha deneriz.
async function addWithRetry(wish, attempts = 3) {
  for (let i = 0; ; i++) {
    try {
      return await store.add(wish);
    } catch (error) {
      if (error.kind !== 'busy' || i >= attempts) throw error;
      setStatus('Ağaç çok kalabalık, sıraya girdin… ⏳');
      await new Promise((resolve) => setTimeout(resolve, 1500 + Math.random() * 2500 * (i + 1)));
    }
  }
}

// afterWish: kişi az önce dilek astıysa paylaşım metni "ben astım, sen de as" olur.
// Dileğin kendisi paylaşılmaz (gizli olabilir, kişisel olabilir).
const siteUrl = () => `${location.origin}${location.pathname}`;

// Dileğin hikâye resmi: büyük önizleme açılır. Instagram, sitelerin hikâyeye doğrudan
// resim koymasına izin vermiyor (paylaşım menüsü sadece DM / gönderi sunuyor). En sağlam
// yol: resmi telefona kaydetmek (basılı tut / İndir), sonra Instagram'da galeriden seçmek.
let storyUrl = null;

async function onStory() {
  let blob;
  try {
    blob = await state.story;
  } catch {
    setStatus('Resim hazırlanamadı 😕 Sayfayı yenileyip tekrar dene.', 'error');
    return;
  }
  if (storyUrl) URL.revokeObjectURL(storyUrl);
  storyUrl = URL.createObjectURL(blob);
  el.storyImage.src = storyUrl;
  el.storyDownload.href = storyUrl;

  const file = new File([blob], 'kod-agaci-2027.png', { type: 'image/png' });
  const canShareFile = Boolean(navigator.canShare?.({ files: [file] }));
  el.storyShare.hidden = !canShareFile;
  el.storyShare.onclick = async () => {
    try {
      await navigator.share({ files: [file], title: 'Kod Ağacı 2027 🎄' });
    } catch {
      /* kullanıcı paylaşımı iptal etti */
    }
  };
  el.storyDialog.showModal();
}

async function onShare(afterWish = false) {
  const url = siteUrl();
  const text = afterWish
    ? '2027 dileğimi kodla yazılmış bir ağaca astım 🎄 Sen de dileğini as ✨'
    : '2027 dileğini as, ağaçta bir ışık olsun ✨';
  const data = { title: 'Kod Ağacı 2027 🎄', text, url };
  if (navigator.share) {
    try {
      await navigator.share(data);
    } catch {
      /* kullanıcı paylaşımı iptal etti */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    setStatus('Link kopyalandı 📋 Arkadaşına gönder!', 'success');
    el.shareAfter.hidden = true;
  } catch {
    setStatus(url);
  }
}

// --- Başlat ------------------------------------------------------------------------

function init() {
  if (store.mode === 'demo') el.badge.hidden = false;

  renderSwatches();
  setColor(state.color);
  renderDateChips();
  updateNotePreview();

  el.form.addEventListener('submit', onSubmit);
  el.text.addEventListener('input', updateNotePreview);
  el.name.addEventListener('input', updateNotePreview);
  el.letterToggle.addEventListener('change', () => {
    el.capsuleFields.hidden = !el.letterToggle.checked;
    updateSubmitLabel();
    if (el.letterToggle.checked) el.email.focus();
  });
  el.privateToggle.addEventListener('change', () => {
    el.privateNudge.hidden = !el.privateToggle.checked;
    el.noteEditor.classList.toggle('is-private', el.privateToggle.checked);
    updateNotePreview();
    updateSubmitLabel();
  });
  el.wallMore.addEventListener('click', showMoreOnWall);
  el.share.addEventListener('click', () => onShare(false));
  el.shareAfter.addEventListener('click', () => onShare(true));
  el.storyButton.addEventListener('click', onStory);
  el.storyClose.addEventListener('click', () => el.storyDialog.close());
  // Pencerenin dışına (arka plana) dokununca kapansın
  el.storyDialog.addEventListener('click', (event) => {
    if (event.target === el.storyDialog) el.storyDialog.close();
  });
  el.cardClose.addEventListener('click', () => {
    el.card.hidden = true;
  });
  el.canvas.addEventListener('click', (event) => {
    const wish = renderer.hitTest(event.clientX, event.clientY);
    if (wish) showCard(wish);
    else el.card.hidden = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) pollNew();
  });

  renderer.start();
  loadInitial();
  setInterval(pollNew, CONFIG.POLL_MS);
}

init();
