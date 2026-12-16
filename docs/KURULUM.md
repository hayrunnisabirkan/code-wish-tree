# Kurulum Rehberi (adım adım)

Bu rehberin sonunda telefonla QR'ı okutan herkes dileğini yazabilecek, bütün dilekler tek bir ağaçta ve dilek duvarında görünecek. İsteyenlerin dilekleri de seçtikleri gün e-postalarına geri gelecek (zaman kapsülü).

Toplam süre: ağaç + duvar için yaklaşık **45–60 dakika**, zaman kapsülü (e-posta) için **+30 dakika**. Maliyet: **0 TL** (hepsi ücretsiz katmanlar).

---

## 0. Bilgisayarında gerekenler

| Araç | Ne için? | Kontrol komutu |
|---|---|---|
| Git | Kodu GitHub'a göndermek | `git --version` |
| GCC (veya Clang) | C programını derlemek | `gcc --version` |
| Python 3 | Yerel sunucu + QR üretmek | `python --version` |
| Node.js 20+ (isteğe bağlı) | JS testlerini çalıştırmak | `node --version` |

> **Windows'ta GCC:** En kolay yol [MSYS2](https://www.msys2.org/) kurup `pacman -S mingw-w64-ucrt-x86_64-gcc make` çalıştırmak. Ya da WSL (Ubuntu) kullanabilirsin.

---

## 1. Önce yerelde dene (Supabase'siz, demo modu)

```bash
# C programı
make            # derler: build/codetree
make test       # testler: "Tüm testler geçti" görmelisin
make run        # ağaç! Çıkmak için Ctrl+C

# Web sitesi
python -m http.server 8000 -d web
```

Tarayıcıda `http://localhost:8000` adresini aç. Altta **"Demo modu"** yazısını görmelisin. Bu modda dilekler sadece senin tarayıcında saklanır. Bir dilek yaz ve ağaçta belirdiğini gör.

> ❓ **Neden sayfayı çift tıklayıp açmıyoruz?** JavaScript modülleri (`type="module"`) güvenlik nedeniyle `file://` üzerinden yüklenmez; bir HTTP sunucusu gerekir.

---

## 2. GitHub deposunu oluştur

1. GitHub'da **New repository** → isim: `code-wish-tree` → **Public** → README ekleme (bizde zaten var) → Create.
2. Proje klasöründe:

```bash
git init
git add .
git commit -m "Kod Ağacı: C terminal ağacı + web dilek ağacı"
git branch -M main
git remote add origin https://github.com/hayrunnisabirkan/code-wish-tree.git
git push -u origin main
```

3. Depoda **Actions** sekmesine bak: `CI` iş akışı yeşil ✅ olmalı (C'yi gcc ve clang ile derler, testleri çalıştırır).

---

## 3. GitHub Pages'i aç (site yayına girsin)

1. Depo → **Settings → Pages**.
2. **Source:** `GitHub Actions` seç.
3. **Actions** sekmesinden `Deploy web to GitHub Pages` → **Run workflow** (ya da `web/` içinde bir değişiklik push'la).
4. Birkaç dakika sonra site şu adreste açılır:
   **`https://hayrunnisabirkan.github.io/code-wish-tree/`**

Şu an hâlâ demo modundasın. Herkesin dileklerinin ortak görünmesi için veritabanı lazım.

---

## 4. Supabase (veritabanı) kurulumu

1. [supabase.com](https://supabase.com) → GitHub ile giriş → **New project**.
   - İsim: `code-wish-tree`
   - Database password: güçlü bir şifre üret ve **bir yere kaydet** (koda yazma!)
   - Region: **Central EU (Frankfurt)** (Türkiye'ye en yakını)
2. Proje açılınca sol menü → **SQL Editor** → **New query**.
3. `supabase/schema.sql` dosyasının **tamamını** yapıştır → **Run**. "Success" görmelisin.
4. Sol menü → **Table Editor** → `wishes`, `letters` ve `blocked_words` tablolarını görmelisin.
5. Sol menü → **Project Settings → API Keys** (veya **Connect** butonu):
   - **Project URL**: `https://xxxxxxxx.supabase.co`
   - **Publishable key**: `sb_publishable_...` (eski projelerde "anon public" key, `eyJ...` ile başlar)

> ⚠️ **"secret" veya "service_role" anahtarını ASLA koda yazma.** O anahtar bütün güvenlik kurallarını atlar. Biz sadece *publishable/anon* anahtarı kullanıyoruz. Bu anahtarın herkese açık olması normal, çünkü veriyi koruyan şey `schema.sql` içindeki kurallar.

---

## 5. Siteyi veritabanına bağla

`web/js/config.js` dosyasını aç ve doldur:

```js
SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
SUPABASE_KEY: 'sb_publishable_xxxxxxxxxxxx',
CONTACT_EMAIL: '',   // aydınlatma metnindeki iletişim adresi (boşsa Instagram gösterilir)
```

> 💡 `CONTACT_EMAIL` için kişisel adresin yerine bu projeye özel yeni bir Gmail açmanı öneririm (ör. `kodagaci2027@gmail.com`). Aynı adresi aşağıda e-posta gönderen adres olarak da kullanabilirsin.

Önce yerelde dene (`python -m http.server 8000 -d web`): "Demo modu" yazısı **kaybolmalı**. Bir dilek as, sonra Supabase → Table Editor → `wishes` tablosunda gördüğünü doğrula.

Sonra gönder:

```bash
git add web/js/config.js
git commit -m "Supabase bağlantısı"
git push
```

Pages iş akışı otomatik çalışır, 1–2 dakika içinde canlı site gerçek veritabanını kullanmaya başlar.

---

## 6. Güvenliği kendin test et (önemli!)

Canlı sitede:

| Dene | Beklenen sonuç |
|---|---|
| Normal bir dilek | "Dileğin ağaçta! ✨" |
| Tek harf | "Dileğin biraz kısa kaldı" |
| Aynı dileği tekrar | "Bu dilek az önce asıldı" (30 sn bekleme sonrası) |
| Küfürlü bir metin | "Bu dilek ağaca asılamadı" |
| Telefonda ve bilgisayarda aynı anda aç | Birinde asılan dilek ~15 sn içinde diğerinde belirir |
| Zaman kapsülü: onay kutusu boş | "onay kutusunu işaretlemelisin" |
| Zaman kapsülü: aynı adrese 4. dilek | "Bu adrese zaten 3 dilek yolda" |
| Supabase → Table Editor → `letters` | Adresi görebilen tek kişi sensin (panelde); sitede hiçbir yerde görünmemeli |

---

## 7. QR kodu üret

```bash
pip install "qrcode[pil]"
python tools/make_qr.py https://hayrunnisabirkan.github.io/code-wish-tree/
```

`assets/qr-poster.png` dosyası oluşur (1080×1920, Reels/hikâye boyutu). **Kendi telefonunla okutup** siteyi açtığını mutlaka test et.

> 💡 QR kodu URL'yi içerir. Depo adını değiştirirsen URL de değişir, QR'ı yeniden üretmen gerekir. Bu yüzden video çekmeden önce adı kesinleştir.

---

## 8. Moderasyon (video yayındayken)

Supabase → SQL Editor:

```sql
-- Son 50 dilek
select id, text, name, created_at from wishes where not private order by id desc limit 50;

-- Uygunsuz bir dileği ağaçtan kaldır (silmez, gizler)
update wishes set hidden = true where id = 123;

-- Yeni engelli kelime ekle. 'contains' = kelimenin içinde geçerse,
-- 'word' = tam kelime olarak geçerse. Kısa kelimeleri (3-4 harf) 'word' yap,
-- yoksa masum kelimeler de engellenir ("sık sık" gibi).
insert into blocked_words (word, match) values ('kelime', 'contains');
```

**Spam saldırısı olursa (biri script ile ağacı dolduruyorsa):**

```sql
update app_settings set accepting_wishes = false;   -- 1) dilek asmayı durdur (site "kısa bir ara verdik" der)
update wishes set hidden = true
 where created_at > now() - interval '15 minutes'; -- 2) son 15 dakikayı gizle
-- 3) gizlenenlerin içinden gerçek olanları tek tek geri aç: update wishes set hidden = false where id = ...;
update app_settings set accepting_wishes = true;    -- 4) tekrar aç
```

> Gizlenen bir dilek, sayfası zaten açık olan kişilerde sayfayı yenileyene kadar görünmeye devam eder. Yeni açılan sayfalarda hemen kaybolur.

Video yayınlandıktan sonraki ilk saatlerde dilekleri birkaç kez kontrol et.

---

## 9. Zaman kapsülü: e-posta gönderimini aç

Dilekler ve mektuplar zaten veritabanına kaydediliyor. Bu adımda **"postacıyı"** çalıştırıyoruz: GitHub Actions her sabah 09:17'de `tools/send_letters.py`'yi çalıştırır, zamanı gelen mektupları gönderir ve gönderilen adresleri siler.

> Bu adımı bitirmezsen site yine çalışır: mektuplar veritabanında bekler, postacı açıldığı ilk sabah gönderilir. Ama **teslim tarihi gelmeden** bu adımı bitirmiş olmalısın.

### 9.1 E-posta servisini seç

| | **Brevo** (önerilen başlangıç) | **Resend** |
|---|---|---|
| Ücretsiz limit | günde **300** e-posta | günde **100** e-posta |
| Alan adı (domain) gerekir mi? | Hayır, tek bir gönderen adresini doğrulamak yeterli | **Evet**, kendi alan adın gerekir |
| Spam'e düşme riski | Gmail gibi ücretsiz bir adresten gönderince **daha yüksek** | Kendi alan adınla en düşük |

**Brevo kurulumu:**
1. [brevo.com](https://www.brevo.com) → ücretsiz hesap aç.
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender**: projeye özel Gmail adresini ekle, gelen doğrulama e-postasındaki bağlantıya tıkla.
3. **SMTP & API → API Keys → Generate a new API key** → anahtarı kopyala (`xkeysib-...`). Bu anahtar **gizli**: koda veya sohbete yapıştırma.

> ⚠️ **Dürüst not:** Gmail adresinden üçüncü bir servisle gönderilen e-postalar alıcıda "Spam" klasörüne düşebilir, çünkü Gmail o servisi kendi adına gönderen olarak tanımıyor. Kendi alan adın varsa (yılda birkaç yüz TL) Brevo veya Resend'de alan adını doğrulamak bu sorunu büyük ölçüde çözer. Her durumda 9.4'teki gerçek testi **kendi Gmail ve Outlook/Hotmail adresine** yap ve Spam klasörünü kontrol et.

### 9.2 Supabase gizli anahtarı

Supabase → **Project Settings → API Keys → Secret keys** → `sb_secret_...` anahtarını kopyala (eski projelerde: `service_role` anahtarı).

> ⚠️ Bu anahtar bütün güvenlik kurallarını atlar. **Sadece** GitHub Secrets'a yazılır. Asla `config.js`'e, koda veya bir mesaja yazılmaz.

### 9.3 GitHub'a anahtarları ekle

Depo → **Settings → Secrets and variables → Actions**

**Secrets** sekmesi (gizli, kimse göremez, sen bile tekrar göremezsin):

| İsim | Değer |
|---|---|
| `SUPABASE_URL` | `https://xxxxxxxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` |
| `EMAIL_API_KEY` | Brevo/Resend API anahtarı |
| `EMAIL_FROM` | Doğruladığın gönderen adres |

**Variables** sekmesi (gizli değil):

| İsim | Değer |
|---|---|
| `EMAIL_PROVIDER` | `brevo` (veya `resend`). **Bunu yazmazsan postacı sadece deneme modunda çalışır, hiçbir şey göndermez.** |
| `SITE_URL` | `https://hayrunnisabirkan.github.io/code-wish-tree/` |
| `EMAIL_FROM_NAME` | (isteğe bağlı) `Kod Ağacı` |
| `MAX_PER_RUN` | (isteğe bağlı) `250` (Brevo'nun günlük 300 limitinin altında kalsın) |

### 9.4 Test et

1. **Deneme (dry run):** Actions → **Send time-capsule letters** → **Run workflow** → "Deneme" kutusu işaretli → Run. Logda `Zamanı gelen mektup: 0` gibi bir satır görmelisin.
2. **Gerçek test:** Siteden kendi e-postanla bir dilek as (tarih: 3 ay sonra). Sonra Supabase SQL Editor'da tarihini bugüne çek:
   ```sql
   update letters set deliver_on = current_date where id = (select max(id) from letters);
   ```
   Actions'tan workflow'u bu sefer **"Deneme" kutusu boş** çalıştır. Birkaç dakika içinde e-posta gelmeli (Spam klasörüne de bak!). Supabase'de o satırın `status = sent` ve `email` boş olduğunu kontrol et.

### 9.5 Bakım ve sınırlar (bunları bil)

- **Günlük limit:** Brevo ücretsiz planda günde 300 e-posta gönderir. Postacı her sabah en fazla `MAX_PER_RUN` kadar gönderir, kalanı ertesi sabaha kalır. Örneğin 1.000 kişi "Yılbaşı gecesi"ni seçerse e-postalar 31 Aralık'tan itibaren 4 güne yayılır. O dönem için bir aylık ücretli plana geçebilirsin.
- **GitHub zamanlanmış işleri durdurabilir:** Herkese açık bir depoda 60 gün boyunca hiç commit olmazsa GitHub zamanlanmış workflow'u kapatır ve sana e-posta atar. O e-posta gelince Actions sekmesinden **Enable workflow** demen yeterli. Ya da birkaç ayda bir küçük bir commit at.
- **Supabase uyku modu:** Ücretsiz projeler 7 gün boyunca düşük aktivite olursa duraklatılır (Supabase önceden e-posta ile uyarır). Postacının her gün attığı istek büyük ihtimalle bunu önler, ama Supabase "aktivite"yi tam olarak nasıl ölçtüğünü açıklamıyor, bu yüzden emin değilim. Uyarı e-postası gelirse panele girip projeyi aç (**Restore**); veriler silinmez. Ayda bir panelden projenin "Active" olduğunu kontrol et.
- **Mektup iptali:** Biri mektubunun iptalini isterse:
  ```sql
  update letters set status = 'cancelled', email = null where wish_id = 123;
  ```

---

## Sorun giderme

| Sorun | Muhtemel neden |
|---|---|
| "Kısa bir ara verdik" | `app_settings.accepting_wishes` false kalmış: `update app_settings set accepting_wishes = true;` |
| Paylaşınca önizleme resmi çıkmıyor | `index.html`'deki `og:image` adresi tam adres olmalı. Depo adın `code-wish-tree` değilse adresi değiştir |
| "Dilekler yüklenemedi" | `config.js`'teki URL/anahtar yanlış, ya da `schema.sql` çalıştırılmadı |
| Dilek eklerken "Bağlantı sorunu" | Tarayıcıda F12 → Console/Network'e bak; 401 ise anahtar yanlış, 403 ise yetki/RLS sorunu |
| Pages sitesi 404 | Settings → Pages → Source "GitHub Actions" mı? Actions'taki deploy yeşil mi? |
| Terminalde renkler yerine `[0;38;5;34m` gibi yazılar | Eski Windows konsolu: Windows Terminal kullan ya da `--no-color` ekle |
| Türkçe karakterler bozuk (Windows) | Windows Terminal kullan; program UTF-8 modunu açmaya çalışır |
| Postacı logunda `HTTP 401` (Supabase) | `SUPABASE_SECRET_KEY` yanlış ya da publishable anahtarı yazılmış |
| Postacı logunda `permission denied for function due_letters` | Secret yerine publishable anahtar kullanılıyor |
| Postacı logunda `HTTP 401/403` (Brevo/Resend) | `EMAIL_API_KEY` yanlış veya gönderen adres doğrulanmamış |
| Workflow çalıştı ama e-posta yok | `EMAIL_PROVIDER` değişkeni yazılmamış olabilir (deneme modunda kalır). Ayrıca Spam klasörüne bak |
