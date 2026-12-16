// Veri katmanı (data layer).
//
// Uygulamanın geri kalanı verinin nereden geldiğini bilmez; sadece şu
// arayüzü (interface) kullanır:
//   latest(limit)    -> { wishes, total }   en son dilekler + toplam sayı
//   since(lastId)    -> wishes              lastId'den sonra gelen yeni dilekler
//   older(beforeId)  -> wishes              beforeId'den eski dilekler (duvarda "daha fazla")
//   add(wish)        -> wish                dilek asar (+ isterse zaman kapsülü, gizli dilek)
//   lettersPending() -> number              geleceğe yolda olan mektup sayısı
//
// İki uygulaması var: SupabaseStore (gerçek) ve LocalStore (demo).

const COLUMNS = 'id,text,name,color,created_at';

export class StoreError extends Error {
  constructor(kind, message) {
    super(message ?? kind);
    // 'blocked' | 'duplicate' | 'busy' | 'paused' | 'invalid' | 'email'
    // | 'consent' | 'date' | 'letters'
    // | 'network' (sunucuya hiç ulaşılamadı) | 'server' (ulaşıldı ama beklenmeyen bir hata döndü)
    this.kind = kind;
  }
}

export function createStore(config) {
  if (config.SUPABASE_URL && config.SUPABASE_KEY) {
    return new SupabaseStore(config.SUPABASE_URL, config.SUPABASE_KEY);
  }
  return new LocalStore();
}

// --- Supabase: PostgREST HTTP API'sini doğrudan fetch ile kullanıyoruz -------
// (Ek kütüphane yok: her isteğin ne yaptığını açıkça görebilmek için.)
export class SupabaseStore {
  mode = 'supabase';

  constructor(url, key) {
    this.base = `${url.replace(/\/+$/, '')}/rest/v1`;
    this.headers = { apikey: key };
    // Eski tip "anon" anahtarlar JWT'dir (eyJ... ile başlar) ve Authorization da ister.
    if (key.startsWith('eyJ')) this.headers.Authorization = `Bearer ${key}`;
  }

  async latest(limit) {
    const url = `${this.base}/wishes?select=${COLUMNS}&order=id.desc&limit=${limit}`;
    const res = await this.#request(url, { headers: { Prefer: 'count=exact' } });
    const rows = await res.json();
    // Content-Range: "0-149/1234" -> toplam 1234
    const total = Number(res.headers.get('content-range')?.split('/')[1]);
    return { wishes: rows.reverse(), total: Number.isFinite(total) ? total : rows.length };
  }

  async since(lastId) {
    const url = `${this.base}/wishes?select=${COLUMNS}&id=gt.${Number(lastId) || 0}&order=id.asc&limit=100`;
    const res = await this.#request(url);
    return res.json();
  }

  async older(beforeId, limit) {
    const url = `${this.base}/wishes?select=${COLUMNS}&id=lt.${Number(beforeId) || 0}&order=id.desc&limit=${limit}`;
    const res = await this.#request(url);
    return res.json();
  }

  // Tek kapı: veritabanındaki hang_wish() fonksiyonu (RPC = Remote Procedure Call)
  async add({ text, name, color, email, deliverOn, consent, isPrivate }) {
    const res = await this.#request(`${this.base}/rpc/hang_wish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_text: text,
        p_name: name,
        p_color: color,
        p_email: email,
        p_deliver_on: email ? deliverOn : null,
        p_consent: Boolean(email && consent),
        p_private: Boolean(isPrivate),
      }),
    });
    return res.json();
  }

  async lettersPending() {
    const res = await this.#request(`${this.base}/rpc/letters_pending_count`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return Number(await res.json()) || 0;
  }

  async #request(url, options = {}) {
    let res;
    try {
      res = await fetch(url, { ...options, headers: { ...this.headers, ...options.headers } });
    } catch {
      throw new StoreError('network');
    }
    if (!res.ok) throw await toStoreError(res);
    return res;
  }
}

// Veritabanının "raise exception 'xxx'" mesajlarını arayüzün anlayacağı türlere çevirir.
const ERROR_KINDS = {
  blocked_content: 'blocked',
  duplicate_wish: 'duplicate',
  too_busy: 'busy',
  paused: 'paused',
  bad_email: 'email',
  consent_required: 'consent',
  bad_date: 'date',
  too_many_letters: 'letters',
  bad_text: 'invalid',
};

async function toStoreError(res) {
  let body = {};
  try {
    body = await res.json();
  } catch {
    /* gövde JSON değilse varsayılan hata */
  }
  const message = String(body.message ?? '');
  const key = Object.keys(ERROR_KINDS).find((k) => message.includes(k));
  if (key) return new StoreError(ERROR_KINDS[key], message);
  if (body.code === '23514') return new StoreError('invalid', message); // check constraint
  // Tanımadığımız bir hata: internet sorunu değil, sunucu tarafı. Ayrıntı konsola (hata ayıklamak için).
  console.warn('Kod Ağacı sunucu hatası:', res.status, body);
  return new StoreError('server', message || `HTTP ${res.status}`);
}

// --- Demo: Supabase kurulmadan önce siteyi denemek için ---------------------
const DEMO_KEY = 'codetree.demo.wishes';
const DEMO_LETTERS_KEY = 'codetree.demo.letters';
// Demo modundaki örnek dilekler UYDURMADIR ve sadece tarayıcıda görünür;
// gerçek kurulumda (Supabase bağlıyken) hiçbiri gösterilmez.
const DEMO_SEED = [
  ['Ailemle sağlıklı, huzurlu bir yıl', null, 'green'],
  ['İlk hackathonumu kazanmak 🏆', 'Ece', 'yellow'],
  ['Hayalimdeki staja kabul almak', null, 'blue'],
  ['Bol bol kitap okumak 📚', 'Mert', 'orange'],
  ['Kendi uygulamamı yayınlamak', 'Zeynep', 'purple'],
  ['Daha az ekran, daha çok deniz 🌊', null, 'blue'],
  ['Yeni bir dil öğrenmek', 'Can', 'green'],
  ['Her sabah koşuya çıkmak', 'Deniz', 'pink'],
  ['Ehliyetimi almak 🚗', null, 'yellow'],
  ['Yurt dışına ilk seyahatim ✈️', 'Ada', 'pink'],
];

export class LocalStore {
  mode = 'demo';

  #load() {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
      if (Array.isArray(saved)) return saved;
    } catch {
      /* bozuk veri: sıfırdan başla */
    }
    const now = Date.now();
    const seeded = DEMO_SEED.map(([text, name, color], i) => ({
      id: i + 1,
      text,
      name,
      color,
      created_at: new Date(now - (DEMO_SEED.length - i) * 3_600_000).toISOString(),
    }));
    this.#save(seeded);
    return seeded;
  }

  #save(wishes) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(wishes));
  }

  async latest(limit) {
    const all = this.#load();
    return { wishes: all.slice(-limit), total: all.length };
  }

  async since(lastId) {
    return this.#load().filter((w) => w.id > lastId);
  }

  async older(beforeId, limit) {
    return this.#load()
      .filter((w) => w.id < beforeId)
      .reverse()
      .slice(0, limit);
  }

  async add({ text, name, color, email, isPrivate }) {
    // Gizli dilek: demo modunda da hiçbir yere kaydedilmez
    if (isPrivate) {
      if (email) localStorage.setItem(DEMO_LETTERS_KEY, String((await this.lettersPending()) + 1));
      return { id: null, text: null, name: null, color, created_at: new Date().toISOString(), letter: Boolean(email), private: true };
    }
    const all = this.#load();
    if (all.some((w) => w.text.toLowerCase() === text.toLowerCase())) throw new StoreError('duplicate');
    const wish = {
      id: (all.length ? all[all.length - 1].id : 0) + 1,
      text,
      name,
      color,
      created_at: new Date().toISOString(),
      letter: Boolean(email),
    };
    all.push({ ...wish, letter: undefined });
    this.#save(all);
    // Demo modunda e-posta adresi SAKLANMAZ, sadece sayaç artar.
    if (email) localStorage.setItem(DEMO_LETTERS_KEY, String((await this.lettersPending()) + 1));
    return wish;
  }

  async lettersPending() {
    return Number(localStorage.getItem(DEMO_LETTERS_KEY)) || 0;
  }
}
