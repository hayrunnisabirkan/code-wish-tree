// Kod Ağacı - ayarlar
//
// SUPABASE_URL ve SUPABASE_KEY boş bırakılırsa site "demo modunda" çalışır:
// dilekler sadece o cihazın tarayıcısında (localStorage) saklanır ve
// e-posta adresleri hiçbir yere kaydedilmez.
// Kurulum için: docs/KURULUM.md
//
// Not: SUPABASE_KEY "publishable" (eski adıyla "anon") anahtardır ve herkese
// açık olması normaldir. Veriyi koruyan şey anahtarın gizliliği değil,
// supabase/schema.sql içindeki kurallardır. "secret" / "service_role"
// anahtarını ASLA buraya yazma; o sadece GitHub Secrets'ta durur.

export const CONFIG = Object.freeze({
  SUPABASE_URL: 'https://rkmbggwgkkedrngppeml.supabase.co',
  SUPABASE_KEY: 'sb_publishable_a1-TqTxph04mAwKa1_CDhQ_QCLyDMDs',

  // Aydınlatma metninde (gizlilik.html) görünen iletişim adresi.
  // Boş bırakılırsa Instagram hesabı gösterilir. Kişisel adresin yerine
  // bu proje için ayrı bir adres açman önerilir.
  CONTACT_EMAIL: 'kodagaci2027@gmail.com',
  CONTACT_INSTAGRAM: 'nisa.intech',

  MAX_ORNAMENTS: 150, // ağaçta aynı anda gösterilecek en fazla dilek
  WALL_PAGE_SIZE: 12, // dilek duvarında ilk açılışta görünen post-it sayısı
  POLL_MS: 15000, // yeni dilekleri kaç ms'de bir kontrol edelim
  COOLDOWN_MS: 30000, // aynı kişi iki dilek arasında kaç ms beklesin
});
