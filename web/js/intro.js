// Açılış animasyonu: "ışıkları yak" (karanlık -> $ ./kod_agaci -> ışıklar yanar -> aydınlık).
//
// Neden ayrı ve "module" olmayan bir dosya? <head> içinde senkron çalışıp sayfa ilk kez
// çizilmeden ÖNCE karar vermesi gerekiyor: oynatılacaksa karartma perdesi baştan görünür,
// oynatılmayacaksa hiç görünmez (göz kırpması / flash olmaz). CSP satır içi script'e izin
// vermediği için kod burada duruyor.
//
// Kurallar: sadece ilk ziyarette, en fazla ~2,5 sn, dokununca / tuşa basınca geçer,
// "hareketi azalt" açık olanlara hiç gösterilmez. Adresin sonuna ?intro eklenirse yeniden oynar.
(function () {
  var KEY = 'codetree.intro.seen';
  var DURATION = 2500;
  var root = document.documentElement;

  var forced = /[?&]intro\b/.test(location.search);
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var seen = false;
  try { seen = localStorage.getItem(KEY) === '1'; } catch (e) { /* gizli sekme vb. */ }

  if (reduced || (seen && !forced)) return;

  root.classList.add('intro');
  try { localStorage.setItem(KEY, '1'); } catch (e) { /* olmasa da olur */ }

  var done = false;
  function finish() {
    if (done) return;
    done = true;
    root.classList.remove('intro');
    root.classList.add('intro-done');
    window.removeEventListener('pointerdown', finish);
    window.removeEventListener('keydown', finish);
  }

  window.addEventListener('pointerdown', finish);
  window.addEventListener('keydown', finish);
  setTimeout(finish, DURATION);
})();
