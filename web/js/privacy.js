// Aydınlatma metnindeki iletişim bilgisini config.js'ten doldurur.
// (CSP sayfa içi script'e izin vermediği için ayrı dosyada.)
import { CONFIG } from './config.js';
const contact = document.getElementById('contact');
if (CONFIG.CONTACT_EMAIL) {
  const a = document.createElement('a');
  a.href = `mailto:${CONFIG.CONTACT_EMAIL}`;
  a.textContent = CONFIG.CONTACT_EMAIL;
  contact.replaceChildren(a);
} else if (CONFIG.CONTACT_INSTAGRAM) {
  const a = document.createElement('a');
  a.href = `https://www.instagram.com/${CONFIG.CONTACT_INSTAGRAM}/`;
  a.textContent = `Instagram: @${CONFIG.CONTACT_INSTAGRAM} (DM)`;
  contact.replaceChildren(a);
}
