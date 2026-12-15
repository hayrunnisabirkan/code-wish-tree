# Mimari: Bu proje nasıl çalışıyor?

Bu belge projeyi **savunabilmen** için yazıldı. Bir jüri, mülakatçı ya da Instagram yorumunda biri "Bu nasıl çalışıyor?" diye sorduğunda cevabın burada.

---

## 1. Büyük resim: QR'ı okutunca ne oluyor?

```
 ┌──────────────┐   1. QR'ı okutur       ┌───────────────────────────┐
 │  İzleyicinin │ ─────────────────────▶ │  GitHub Pages             │
 │  telefonu    │   2. HTML/CSS/JS iner  │  (statik dosya sunucusu)  │
 │              │ ◀───────────────────── │  web/ klasörü             │
 │              │                        └───────────────────────────┘
 │  Tarayıcıda  │
 │  ağaç çizilir│   3. "son 150 dileği ver"       ┌──────────────────────┐
 │              │ ──────────── GET ─────────────▶ │  Supabase            │
 │              │ ◀──────────── JSON ──────────── │  REST API            │
 │              │                                 │  (PostgREST)         │
 │  Dilek yazar │   4. "bu dileği ekle"           │          │           │
 │  ve gönderir │ ──────────── POST ────────────▶ │          ▼           │
 │              │ ◀──── kaydedilen dilek ──────── │  PostgreSQL          │
 │              │                                 │  wishes tablosu      │
 │  15 sn'de bir│   5. "id > X olan yeni dilek?"  │  + güvenlik kuralları│
 │  yenilenir   │ ──────────── GET ─────────────▶ │                      │
 └──────────────┘                                 └──────────────────────┘
```

1. **QR kod** sadece bir web adresi (URL) içerir: `https://hayrunnisabirkan.github.io/code-wish-tree/`. Telefon kamerası bunu okuyunca tarayıcıda o adresi açar. QR'ın kendisinde başka bir "sihir" yok.
2. **GitHub Pages** bu adreste `web/` klasöründeki dosyaları sunar. Ücretsizdir ve viral trafikte bile çökmez, çünkü sadece hazır dosya gönderir.
3. Sayfa açılınca JavaScript, **Supabase**'e "son 150 dileği ver" diye bir HTTP isteği (request) atar. Gelen JSON verisiyle her dilek ağaca bir ışık olarak asılır.
4. İzleyici dileğini yazıp **"Dileğimi As"** butonuna basınca veritabanındaki `hang_wish()` fonksiyonuna bir `POST` isteği gider. Bu çağrıya **RPC** (Remote Procedure Call) denir. Fonksiyon kuralları kontrol eder, uygunsa kaydeder ve kaydı geri döner. Dilek o anda ağaçta büyüyerek belirir ve dilek duvarına bir post-it olarak yapışır.
5. Sayfa açık kaldığı sürece her 15 saniyede bir "benim gördüğüm son id'den sonra yeni dilek var mı?" diye sorar. Böylece başkalarının dilekleri de ağaca eklenir. Bu yönteme **polling** denir.

### Neden ayrı bir sunucu (backend) yazmadık?

| Seçenek | Artı | Eksi |
|---|---|---|
| **Statik site + Supabase (seçtiğimiz)** | Sunucu bakımı yok, ücretsiz, viral trafiğe dayanıklı, kurallar veritabanında | Supabase'e bağımlıyız, kurallar SQL ile yazılır |
| Kendi sunucumuz (Python Flask/FastAPI) | Her şey bizim kontrolümüzde | Ücretsiz sunucular uyur (ilk açılış 30–50 sn sürer), viral anda çökebilir, bakım ister |
| Firebase | Çok popüler, gerçek zamanlı | Her **okunan belge** ayrı ücretlendirilir: 10.000 kişi × 150 dilek = 1,5 milyon okuma, ücretsiz kotayı aşar |

Viral olması hedeflenen bir projede **"en kötü anda çökmeyen"** seçenek önemli. Statik site + yönetilen veritabanı bu yüzden seçildi.

---

## 2. Güvenlik: Anahtar herkese açıksa nasıl korunuyoruz?

`web/js/config.js` içindeki anahtar tarayıcıya gider. Yani isteyen herkes görebilir. Bu bir hata değil, tasarımın kendisi. Koruma **veritabanında**:

| Katman | Ne yapıyor? | Dosya |
|---|---|---|
| **Row Level Security (RLS)** (satır düzeyinde güvenlik) | Anonim kullanıcı `wishes` tablosunda sadece `hidden = false` satırları **okuyabilir**. `letters` (e-postalar) tablosunda hiçbir politika yok, yani **kimse okuyamaz**. | `schema.sql` §7 |
| **Tek yazma kapısı: `hang_wish()`** | Tablolara doğrudan yazma yetkisi yok. Yazmanın tek yolu bu fonksiyon: neyin, hangi sütuna, hangi kontrolle yazılacağına o karar verir. `created_at`'i geçmişe çekmek ya da `hidden` yazmak mümkün değil. | `schema.sql` §5, §8 |
| **Fonksiyon yetkileri** | `due_letters()` ve `mark_letter()` (e-posta adreslerini görebilen fonksiyonlar) sadece `service_role` ile çalışır. Anonim çağrı "permission denied" alır. | `schema.sql` §8 |
| **Check constraint** (kısıt) | Dilek 2–80, isim 1–20 karakter. Tarayıcı atlatılsa bile veritabanı reddeder. | `schema.sql` §1 |
| **Trigger** (tetikleyici) | Her eklemeden önce çalışır: boşlukları temizler, `S1kt!r`, `s i k t i r` gibi hileleri sadeleştirip kelime filtresinden geçirir, 10 dk içinde aynı dileği engeller. Son 10 saniyede 300'den fazla dilek gelirse (saniyede 30) `too_busy` der: bu bir sigorta (circuit breaker), site bu hatayı alınca birkaç saniye bekleyip kendisi tekrar dener. | `schema.sql` §4 |
| **Acil durdurma (kill switch)** | `app_settings.accepting_wishes = false` yapınca `hang_wish` her isteği `paused` ile reddeder; okumaya devam edilir. Spam saldırısında önce bunu yapıp sonra temizlersin. | `schema.sql` §3, §5 |
| **CSP** (Content Security Policy) | `index.html`'deki meta etiketi tarayıcıya "sadece kendi dosyalarımı ve Supabase'i yükle" der. Bir XSS açığı olsa bile dışarıdan script yüklenemez. | `index.html` |
| **textContent** | Kullanıcı metni hiçbir zaman HTML olarak yorumlanmaz. Biri `<script>` yazsa bile ekranda düz yazı olarak görünür. Bu **XSS** (Cross-Site Scripting) saldırısını önler. | `app.js` |

> **Mühendislik ilkesi: istemciye güvenme (never trust the client).** Tarayıcıdaki kontroller (`validate.js`) sadece kullanıcıya hızlı geri bildirim içindir. Gerçek kural her zaman sunucu/veritabanı tarafında olmalı, çünkü biri tarayıcıyı tamamen atlayıp doğrudan API'ye istek atabilir.

> **Bulunan ve düzeltilen hata (filtre):** İlk sürüm "s i k t i r" hilesi için metindeki *bütün* boşlukları siliyordu. Bu, kelimeler arasında sahte eşleşme üretti (iki masum kelimenin sonu ve başı birleşince yasaklı bir kelime çıkabiliyordu). Ayrıca `ı → i` sadeleştirmesi yüzünden "sık sık" ve "sıkışmak" engelleniyordu. Çözüm: sadece **tek harflik** parçalar birleştiriliyor (`s i k` → `sik`, ama `trafikte sıkışmak` olduğu gibi kalıyor) ve kısa kelimeler `word` (tam kelime) eşleşmesine alındı. 5000 rastgele dilekle 0 yanlış alarm doğrulandı. **Ders:** Filtreler hem "yakaladığı kötü şeylerle" hem "yanlışlıkla engellediği iyi şeylerle" (false positive) test edilmeli.

Bu kuralların hepsi yerel bir PostgreSQL üzerinde `anon` rolüyle tek tek denendi: normal dilek, küfür, leet yazımı, boşluklu küfür, masum kelimeler ("şikâyet", "Amerika", "mkdir", "sık sık", "sıkışmak", "Ibn Sina"), tekrar, uzunluk, yetkisiz sütun, güncelleme/silme, gizleme.

**Bilinen sınırlar (dürüstçe):** Kelime filtresi temeldir ve yaratıcı biri atlatabilir. Sel koruması kişi bazlı değil, toplamdır. Kişi bazlı sınır (IP rate limit) için bir Edge Function veya CAPTCHA gerekir. Bu yüzden moderasyon (`hidden = true`) önemli.

---

## 3. C programı: katmanlı mimari

```
main.c ──▶ tree.c   (MODEL: ağaç neye benziyor?)       ◀── test_tree.c
   │   ──▶ render.c (GÖRÜNÜM: hücreleri metne çevir)   ◀── test_tree.c
   └─────▶ term.c   (PLATFORM: Windows/Linux farkları)
```

| Dosya | Sorumluluk | Neden ayrı? |
|---|---|---|
| `tree.c` | Geometri, ışıklar, kar. Sadece bir **hücre ızgarası** (cell grid) doldurur, ekrana hiçbir şey yazmaz. | Ekran olmadan **test edilebilir**. |
| `render.c` | Izgarayı ANSI renk kodlu metne çevirir. | Renk/çıktı biçimi değişirse model etkilenmez. |
| `term.c` | İmleci gizleme, ekran temizleme, uyuma (`Sleep` / `nanosleep`). | Platforma özel `#ifdef _WIN32` kodu tek yerde toplanır. |
| `main.c` | Komut satırı argümanları ve animasyon döngüsü. | Programın akışı tek bakışta okunur. |

Bu ayrıma **separation of concerns** (sorumlulukların ayrılması) denir.

### Önemli C kavramları (bu projede nerede?)

| Kavram | Nerede | Açıklama |
|---|---|---|
| Header guard | `#ifndef CODETREE_TREE_H` | Aynı başlık dosyası iki kez dahil edilirse tanımlar çakışmasın. |
| `struct` + `typedef` | `TreeLayout`, `Scene`, `Cell` | İlişkili verileri tek tipte topluyoruz. |
| `enum` | `Color` | Renkleri sihirli sayılar yerine isimlerle kullanıyoruz. |
| Dinamik bellek | `calloc` / `free` (`scene_init`, `scene_free`) | Izgara boyutu çalışma anında belli olur. Her `calloc`'un bir `free`'si var. |
| 2B diziyi 1B saklamak | `cells[y * width + x]` | Tek blok bellek: daha hızlı ve yönetimi kolay. |
| `static` fonksiyon | `set_cell`, `update_snow` | Sadece o dosyada görünür (kapsülleme / encapsulation). |
| `const` işaretçi | `const Scene *` | "Bu fonksiyon sahneyi değiştirmez" sözü; derleyici denetler. |
| Sinyal yakalama | `signal(SIGINT, on_signal)` | Ctrl+C'de imleci geri getirip temiz çıkmak için. `volatile sig_atomic_t` sinyal güvenli tiptir. |
| Güvenli sayı okuma | `strtol` + `end` kontrolü (`parse_long`) | `atoi("12abc")` hatayı fark etmez, `strtol` eder. |
| Taşma koruması | `Writer` yapısı (`render.c`) | Tampona asla kapasitesinden fazla yazılmaz (buffer overflow önlenir). |
| PRNG | `xorshift32` | `rand()` yerine kendi üretecimiz: hızlı, her platformda aynı sonuç, test edilebilir. |
| Hash | `hash_cell` | Aynı (x, y) her zaman aynı sayıyı verir. Işıkların yeri her karede sabit kalır. |
| UTF-8 | `utf8_width` | "ı" 2 bayttır ama ekranda 1 sütundur. Devam baytlarını (`10xxxxxx`) saymıyoruz. |

### Animasyon nasıl titremeden çalışıyor?

Her kareyi önce bellekte tek bir metne yazıyoruz, sonra `fwrite` ile **tek seferde** basıyoruz. Ekranı her karede silmek yerine imleci sol üste taşıyıp (`ESC[H`) üstüne yazıyoruz. Silip yeniden yazmak, gözün yakaladığı bir "boş an" yaratır. Bu tekniğe **double buffering** fikri denir.

---

## 4. Web tarafı: dosyalar

| Dosya | Sorumluluk |
|---|---|
| `index.html` | Sayfanın iskeleti. Erişilebilirlik (accessibility) için `aria-live`, `label`, ekran okuyucu metinleri. |
| `style.css` | Mobil öncelikli (mobile-first) tasarım. iOS'un otomatik yakınlaştırmasını önlemek için 16px input. |
| `gizlilik.html` | KVKK aydınlatma metni: hangi veri, neden, ne kadar süre, kime aktarılıyor. |
| `fonts/` | El yazısı fontu (Caveat). Google Fonts'a bağlanmak yerine sitede barındırılıyor: ziyaretçinin IP'si üçüncü tarafa gitmez. `unicode-range` sayesinde tarayıcı sadece gereken dosyayı indirir (ğ, ı, ş ayrı dosyada). |
| `js/config.js` | Ayarlar: Supabase adresi/anahtarı, iletişim, limitler. |
| `js/palette.js` | Post-it renkleri: kâğıt, yazı ve ağaçtaki ışık tonu. Veritabanındaki izinli renklerle birebir aynı anahtarlar. |
| `js/store.js` | **Veri katmanı.** `SupabaseStore` ve `LocalStore` aynı arayüzü (`latest`, `since`, `older`, `add`, `lettersPending`) sunar. Uygulama hangisiyle konuştuğunu bilmez. Bu sayede Supabase olmadan demo yapabiliyoruz. Bu fikre **dependency inversion** / **adapter pattern** denir. |
| `js/validate.js` | Metni, e-postayı ve tarihi temizleme ve doğrulama. Türkiye saatine göre "bugün" hesabı. Saf fonksiyonlar (pure functions), Node ile test edilir. |
| `js/tree.js` | Canvas çizimi. Terminal ile aynı geometri. |
| `js/app.js` | Her şeyi birbirine bağlar: canlı post-it önizlemesi, renk seçici, zaman kapsülü, dilek duvarı ("Daha fazla göster" ağaçta olmayan eski dilekleri sunucudan sayfa sayfa çeker), polling, bekleme süresi, kart, paylaş. Sunucu `busy` derse rastgele bekleyip (jitter) 3 kez tekrar dener: herkes aynı anda tekrar denerse yine tıkanırdı. |

### Performans kararları (telefonlar için)

- **Statik katman (offscreen canvas):** ~480 yaprak harfi bir kez çizilip resim olarak saklanır. Her karede tek bir `drawImage` yapılır.
- **Glow sprite'ları:** `shadowBlur` her çizimde çok pahalıdır. Her renk için bir kez radyal gradyan hazırlanır, sonra kopyalanır.
- **30 FPS sınırı:** 60 FPS'e gerek yok, pil tasarrufu sağlanır.
- **Polling örtüşmesi:** Her sorguda son görülen id'den 25 geri gidilir ve tekrarlar ayıklanır. Aynı anda gelen iki dilekten küçük id'li olan geç kaydedilirse (transaction sırası) kaçırılmaz.
- **Sekme arka plandayken** polling durur. `requestAnimationFrame` da tarayıcı tarafından otomatik durdurulur.
- **`prefers-reduced-motion`:** Hareket hassasiyeti olan kullanıcılar için kar ve yanıp sönme kapanır.

### Dileğin ağaçtaki yeri nasıl belirleniyor?

```js
row    = floor( sqrt(u) * yükseklik )   // u = hash(id) → [0, 1)
offset = hash2(id) % (2*row - 1) - (row - 1)
```

- **Hash** sayesinde aynı dilek her telefonda **aynı yerde** görünür. Rastgele (`Math.random`) olsaydı herkes farklı ağaç görürdü.
- **Neden `sqrt`?** Üçgenin alt satırları daha geniş. Satırı eşit olasılıkla seçseydik dilekler tepede yığılırdı. `sqrt` dönüşümü dilekleri **alana göre eşit** dağıtır. Bu bir test ile doğrulanıyor (`logic.test.js`).

---

## 5. Zaman kapsülü: e-posta nasıl gönderiliyor?

```
 Ziyaretçi ──"bana 31.12.2027'de gelsin"──▶ hang_wish()  ──▶ wishes  (herkese açık)
                                                          └─▶ letters (GİZLİ: e-posta + tarih)

 Her sabah 09:17
 GitHub Actions ──▶ tools/send_letters.py
                       │ 1. due_letters()   → zamanı gelenleri al (secret key ile)
                       │ 2. Brevo/Resend API → e-postayı gönder
                       └ 3. mark_letter()   → "gönderildi" yaz, ADRESİ SİL
```

### Tasarım kararları

| Karar | Neden? | Alternatif |
|---|---|---|
| Dilek + mektup **tek fonksiyonda, tek işlemde** (transaction) | Dilek reddedilirse (küfür vb.) mektup da kaydedilmez. Yarım kayıt oluşmaz. | İki ayrı istek: biri başarılı biri başarısız olabilir |
| E-postalar **ayrı tabloda** | Herkese açık `wishes` tablosuna asla karışmaz. Yanlışlıkla `select *` yapılsa bile adres sızmaz. | Aynı tabloda gizli sütun: tek bir yetki hatası adresleri ifşa eder |
| **Gönderince adresi sil** | Veri minimizasyonu (KVKK/GDPR ilkesi): elinde olmayan veri sızamaz. | Adresi saklamak: pazarlama için cazip ama hem riskli hem rızanın dışında |
| Postacı **GitHub Actions + Python** | Ücretsiz, Python standart kütüphanesiyle yazıldı, testli. Gizli anahtar GitHub Secrets'ta. Her gün Supabase'e istek attığı için projeyi aktif tutmaya da yardım eder. | Supabase Edge Function + pg_cron: daha "içeride" ama Deno/TypeScript, yerelde test etmesi zor |
| Bir adrese **en fazla 3 bekleyen mektup** | Biri başkasının adresini yazıp kutusunu doldurmaya çalışırsa sınırlanır. | Çift onay (double opt-in): adrese hemen "onayla" e-postası gitmesi. En güvenlisi ama e-posta sayısını iki katına çıkarır |
| Son tarih **31.12.2027** | Bir yıldan uzun süre ücretsiz servislerin ayakta kalacağını garanti edemeyiz. Söz veremeyeceğimiz bir tarihi sunmuyoruz. | Sınırsız tarih: 5 yıl sonra gelecek bir e-posta muhtemelen hiç gelmez |
| Moderasyonla gizlenen dileğin mektubu **iptal** | Uygunsuz içerik birinin e-posta kutusuna gitmesin. | |
| Hata olursa 5 kez dene, sonra vazgeç ve adresi sil | Geçici hatalar (servis kesintisi) telafi edilir. Hiç bitmeyen deneme döngüsü olmaz. | |

### Bilinen riskler (dürüstçe)

- **Başkasının adresi:** Biri başkasının adresini yazabilir. Sonuç olarak o kişiye filtreden geçmiş tek bir dilek e-postası gider ve e-postada "sen asmadıysan görmezden gel" yazar. Tam çözüm çift onaydır (double opt-in).
- **Spam klasörü:** Ücretsiz bir Gmail adresinden toplu gönderim Spam'e düşebilir. Kendi alan adı ile çözülür.
- **Günlük limit:** Brevo ücretsiz planda günde 300 e-posta gider. Aynı güne yığılan mektuplar birkaç güne yayılır.
- **Hukuk:** `gizlilik.html` KVKK'nın temel başlıklarını kapsar, ama ben avukat değilim. Proje büyürse bir uzmana danışmak gerekir.

---

## 6. Testler ve CI

| Ne | Komut | Kaç kontrol |
|---|---|---|
| C birim testleri | `make test` | 291 kontrol: geometri, simetri, ışık oranı, UTF-8, kar sınırları, tampon taşması |
| JS birim testleri | `npm test` | 12 test: doğrulama, e-posta/tarih kuralları, ay sonu hesabı, Türkiye saati, palet, hash, dilek yerleşimi |
| Postacı birim testleri | `python -m unittest discover -s tests/mailer` | 9 test: Türkçe tarih, HTML kaçışlama (escape), adres maskeleme, başarılı/başarısız işaretleme, limit, deneme modu |
| CI (GitHub Actions) | her push'ta | gcc **ve** clang ile `-Werror` derleme, C/JS/Python testleri, duman testi (smoke test) |

Ek olarak elle yapılan uçtan uca (end-to-end) test: yerel PostgreSQL + PostgREST (Supabase'in kullandığı API katmanı) + sahte e-posta sunucusu + iki sanal telefon. Dilek asma → zaman kapsülü → postacı → e-posta → adresin silinmesi zinciri baştan sona denendi.

**CI (Continuous Integration / sürekli entegrasyon):** Her `git push`'tan sonra GitHub, kodu temiz bir makinede derleyip test eder. README'deki yeşil rozet bunu gösterir ve portföyde ciddi bir sinyaldir.

---

## 7. Mülakatta sorulabilecek sorular (kendini test et)

1. Supabase anahtarı herkese açık. Biri bu anahtarla bütün dilekleri silebilir mi? Neden?
2. `cells[y * width + x]` ifadesi neden doğru çalışıyor? `width` yerine `rows` yazsaydık ne olurdu?
3. Polling yerine WebSocket (gerçek zamanlı) kullansaydık artısı ve eksisi ne olurdu?
4. `Math.random()` ile dilek yeri seçseydik ne sorun çıkardı?
5. `render_scene`'e küçük bir tampon verilirse neden program çökmüyor?
6. Bir saldırgan saniyede 100 dilek atan bir script yazarsa ne olur? Nasıl daha iyi koruruz?
7. Dilek ve mektubu iki ayrı `POST` isteğiyle kaydetseydik ne gibi bir sorun çıkabilirdi?
8. E-posta adreslerini `wishes` tablosunda gizli bir sütunda tutmak neden kötü bir fikir?
9. Postacı aynı anda iki kez çalışırsa ne olur? Projede bunu ne engelliyor?

<details>
<summary>Cevap ipuçları</summary>

1. Hayır. RLS'de `update`/`delete` politikası yok ve tablo yetkileri `revoke` edildi.
2. Satır satır yan yana dizilmiş bellekte bir satır atlamak `width` hücre ilerlemek demek. `rows` ile hesap yanlış hücrelere, hatta dizi dışına çıkar.
3. Artı: anında güncelleme, daha az boş istek. Eksi: açık bağlantı limiti (Supabase ücretsiz katmanda 200 eş zamanlı bağlantı), daha karmaşık kod.
4. Her cihaz dilekleri farklı yerde görürdü, sayfa her yenilendiğinde yer değişirdi.
5. `Writer.put_bytes` kalan kapasiteyi kontrol edip fazlasını kesiyor.
6. Trigger saniyede ~30'dan fazlasını reddeder (sigorta), ama bu sınırın altındaki sahte dilekler yine girer. Acil durumda `accepting_wishes = false` ile asmayı durdurup temizlersin. Çözüm: Edge Function ile IP başına limit, CAPTCHA (ör. Cloudflare Turnstile) veya onaylı yayın.
7. Dilek kaydedilir ama mektup kaydı başarısız olabilir (ya da tersi). Kullanıcı "kapsüle koydum" sanır, e-posta hiç gelmez. Tek fonksiyon + transaction bunu önler: ya hepsi ya hiçbiri (atomicity).
8. Satır düzeyinde güvenlik satırları korur, sütunları değil. Tek bir yanlış `grant select` ya da `select *` bütün adresleri herkese açar. Ayrı tablo + politika yokluğu ile hata payı küçülür.
9. Aynı e-posta iki kez gidebilir. Workflow'daki `concurrency: send-letters` ayarı aynı anda tek postacı çalışmasını sağlıyor. `mark_letter` da sadece `pending` satırları güncelliyor.

</details>
