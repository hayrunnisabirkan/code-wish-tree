"""Zaman kapsülü postacısı: zamanı gelen dilekleri e-postayla sahiplerine gönderir.

GitHub Actions bu betiği her sabah çalıştırır (.github/workflows/send-letters.yml).
Sadece Python standart kütüphanesini kullanır; `pip install` gerekmez.

Akış:
    1. Supabase'deki due_letters() fonksiyonu "bugün veya önce teslim günü gelmiş,
       henüz gönderilmemiş" mektupları verir.
    2. Her biri için e-posta hazırlanır ve sağlayıcıya (Brevo / Resend) gönderilir.
    3. mark_letter() ile sonuç veritabanına yazılır. Başarılıysa e-posta adresi silinir.

Ortam değişkenleri (environment variables):
    SUPABASE_URL          https://xxxx.supabase.co
    SUPABASE_SECRET_KEY   sb_secret_... (veya eski service_role anahtarı). ASLA koda yazma!
    EMAIL_PROVIDER        brevo | resend | dry-run   (varsayılan: dry-run)
    EMAIL_API_KEY         sağlayıcının API anahtarı
    EMAIL_FROM            gönderen adres, ör. kodagaci@ornek.com
    EMAIL_FROM_NAME       gönderen adı (varsayılan: Kod Ağacı)
    SITE_URL              e-postadaki "yeni dilek as" bağlantısı
    MAX_PER_RUN           bir çalıştırmada en fazla kaç e-posta (varsayılan: 250)

Yerelde deneme (hiçbir şey göndermez, sadece yazdırır):
    EMAIL_PROVIDER=dry-run SUPABASE_URL=... SUPABASE_SECRET_KEY=... python tools/send_letters.py
"""

from __future__ import annotations

import datetime as dt
import html
import json
import os
import sys
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable, Protocol

USER_AGENT = "code-wish-tree-mailer/1.0"
BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"
BREVO_ACCOUNT_URL = "https://api.brevo.com/v3/account"
RESEND_API_URL = "https://api.resend.com/emails"

# web/js/palette.js ile aynı renkler (post-it kâğıdı, yazı)
NOTE_COLORS = {
    "yellow": ("#ffe680", "#3d3200"),
    "pink": ("#ffb8d6", "#4a1028"),
    "blue": ("#a9ddff", "#0d2d4a"),
    "green": ("#bdf4cc", "#0f3a1d"),
    "purple": ("#d8c8ff", "#2a1656"),
    "orange": ("#ffcb9e", "#4a2400"),
}

MONTHS_TR = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
]
ISTANBUL = dt.timezone(dt.timedelta(hours=3))  # Türkiye 2016'dan beri sabit UTC+3


@dataclass(frozen=True)
class Letter:
    letter_id: int
    email: str
    deliver_on: str
    wish_text: str
    wish_name: str | None
    wish_color: str | None
    wished_at: str


@dataclass(frozen=True)
class Email:
    to: str
    subject: str
    html: str
    text: str


# --- E-posta içeriği ------------------------------------------------------------


def format_date_tr(value: str) -> str:
    """'2026-12-15T19:02:38+00:00' veya '2026-12-15' -> '15 Aralık 2026' (Türkiye saatiyle)."""
    if "T" in value:
        moment = dt.datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(ISTANBUL)
        day = moment.date()
    else:
        day = dt.date.fromisoformat(value)
    return f"{day.day} {MONTHS_TR[day.month - 1]} {day.year}"


def render_email(letter: Letter, site_url: str) -> Email:
    """Mektubu HTML + düz metin e-postaya çevirir. Kullanıcı metni her yerde kaçışlanır (escape)."""
    note, ink = NOTE_COLORS.get(letter.wish_color or "", NOTE_COLORS["yellow"])
    wished_on = format_date_tr(letter.wished_at)
    nickname = letter.wish_name or ""
    hello = f"Merhaba {nickname}!" if nickname else "Merhaba!"

    e = html.escape  # kısaltma: HTML enjeksiyonuna karşı
    subject = f"🎄 {wished_on} tarihinde astığın dilek sana geri döndü"

    text = "\n".join([
        hello,
        "",
        f"{wished_on} tarihinde Kod Ağacı'na bir dilek asmış ve bugün sana geri",
        "gönderilmesini istemiştin. İşte o dilek:",
        "",
        f"    “{letter.wish_text}”",
        f"        — {nickname or 'sen'}, {wished_on}",
        "",
        "Gerçekleşti mi? Gerçekleştiyse tebrikler, kutlamayı hak ettin! 🎉",
        "Henüz değilse yol bitmedi; belki yeni bir dilek asmanın zamanı gelmiştir:",
        site_url,
        "",
        "— Kod Ağacı 🎄",
        "",
        "Bu e-postayı, bu adres Kod Ağacı'nda zaman kapsülü için yazıldığı için aldın.",
        "Adresin bu gönderimden sonra sistemimizden silindi; sana başka e-posta gelmeyecek.",
        "Bu dileği sen asmadıysan bu e-postayı görmezden gelebilirsin.",
    ])

    body = f"""<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{e(subject)}</title></head>
<body style="margin:0;padding:0;background:#05070d;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#05070d;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;font-family:Arial,Helvetica,sans-serif;color:#eef3ff;">
  <tr><td style="font-family:'Courier New',monospace;font-size:13px;color:#2ecc71;">// wishes_2027.c</td></tr>
  <tr><td style="padding:4px 0 18px;font-size:26px;font-weight:bold;color:#ffd166;">Kod Ağacı 🎄</td></tr>
  <tr><td style="font-size:16px;line-height:1.6;color:#d6deea;">
    <p style="margin:0 0 12px;">{e(hello)}</p>
    <p style="margin:0 0 22px;"><strong>{e(wished_on)}</strong> tarihinde Kod Ağacı'na bir dilek asmış
    ve bugün sana geri gönderilmesini istemiştin. İşte o dilek:</p>
  </td></tr>
  <tr><td style="padding:0 8px 26px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"
           style="background:{note};border-radius:2px 2px 16px 2px;">
      <tr><td style="padding:26px 22px 18px;color:{ink};">
        <div style="font-family:'Segoe Print','Bradley Hand','Comic Sans MS',cursive;font-size:24px;line-height:1.3;">
          “{e(letter.wish_text)}”</div>
        <div style="margin-top:14px;font-size:13px;opacity:.8;">— {e(nickname or 'sen')}, {e(wished_on)}</div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="font-size:16px;line-height:1.6;color:#d6deea;">
    <p style="margin:0 0 10px;"><strong>Gerçekleşti mi?</strong> Gerçekleştiyse tebrikler, kutlamayı hak ettin! 🎉</p>
    <p style="margin:0 0 22px;">Henüz değilse yol bitmedi. Belki yeni bir dilek asmanın zamanı gelmiştir.</p>
  </td></tr>
  <tr><td align="center" style="padding-bottom:30px;">
    <a href="{e(site_url, quote=True)}" style="display:inline-block;padding:14px 26px;border-radius:12px;
       background:#ffd166;color:#1a1300;font-weight:bold;text-decoration:none;">Yeni dilek as ✨</a>
  </td></tr>
  <tr><td style="border-top:1px solid #1f2a3d;padding-top:16px;font-size:12px;line-height:1.5;color:#7d8ba3;">
    Bu e-postayı, bu adres Kod Ağacı'nda zaman kapsülü için yazıldığı için aldın.
    Adresin bu gönderimden sonra sistemimizden silindi; sana başka e-posta gelmeyecek.
    Bu dileği sen asmadıysan bu e-postayı görmezden gelebilirsin.
  </td></tr>
</table></td></tr></table>
</body></html>"""

    return Email(to=letter.email, subject=subject, html=body, text=text)


# --- HTTP ---------------------------------------------------------------------------


class HttpError(RuntimeError):
    pass


def post_json(url: str, payload: object, headers: dict[str, str], timeout: float = 20) -> object:
    return request_json(url, headers, payload, timeout)


def get_json(url: str, headers: dict[str, str], timeout: float = 20) -> object:
    return request_json(url, headers, None, timeout)


def request_json(url: str, headers: dict[str, str], payload: object = None,
                 timeout: float = 20) -> object:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="GET" if payload is None else "POST",
        headers={"Content-Type": "application/json", "Accept": "application/json",
                 "User-Agent": USER_AGENT, **headers},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:300]
        raise HttpError(f"HTTP {error.code}: {detail}") from error
    except urllib.error.URLError as error:
        raise HttpError(f"bağlantı hatası: {error.reason}") from error
    return json.loads(raw) if raw.strip() else None


class Supabase:
    def __init__(self, url: str, key: str):
        self.base = url.rstrip("/") + "/rest/v1/rpc/"
        self.headers = {"apikey": key}
        if key.startswith("eyJ"):  # eski JWT tipi anahtar
            self.headers["Authorization"] = f"Bearer {key}"

    def due_letters(self, limit: int) -> list[Letter]:
        rows = post_json(self.base + "due_letters", {"p_limit": limit}, self.headers) or []
        return [Letter(**row) for row in rows]

    def mark(self, letter_id: int, ok: bool, error: str | None = None) -> None:
        post_json(self.base + "mark_letter", {"p_id": letter_id, "p_ok": ok, "p_error": error}, self.headers)


# --- E-posta sağlayıcıları ----------------------------------------------------------


class Sender(Protocol):
    def send(self, email: Email) -> None: ...


class BrevoSender:
    """Brevo: ücretsiz katmanda günde 300 e-posta, alan adı (domain) olmadan da başlanabilir."""

    def __init__(self, api_key: str, from_email: str, from_name: str,
                 api_url: str = BREVO_API_URL, account_url: str = BREVO_ACCOUNT_URL):
        self.api_key, self.from_email, self.from_name, self.api_url = api_key, from_email, from_name, api_url
        self.account_url = account_url

    def check(self) -> None:
        """Anahtar çalışıyor mu? Hiç mail göndermez, sadece hesap bilgisini okur.

        İki işe yarar: (1) Brevo anahtarları 90 gün kullanılmazsa kapanır; her sabahki bu
        okuma anahtarı "kullanılıyor" tutmayı amaçlar. (2) Anahtar bozulduysa mektuplara
        dokunmadan dururuz; yoksa 5 başarısız denemeden sonra mektuplar kalıcı olarak düşerdi.
        """
        get_json(self.account_url, {"api-key": self.api_key})

    def send(self, email: Email) -> None:
        post_json(self.api_url, {
            "sender": {"name": self.from_name, "email": self.from_email},
            "to": [{"email": email.to}],
            "subject": email.subject,
            "htmlContent": email.html,
            "textContent": email.text,
        }, {"api-key": self.api_key})


class ResendSender:
    """Resend: ücretsiz katmanda günde 100 e-posta, doğrulanmış bir alan adı gerekir."""

    def __init__(self, api_key: str, from_email: str, from_name: str,
                 api_url: str = RESEND_API_URL):
        self.api_key, self.from_email, self.from_name, self.api_url = api_key, from_email, from_name, api_url

    def send(self, email: Email) -> None:
        post_json(self.api_url, {
            "from": f"{self.from_name} <{self.from_email}>",
            "to": [email.to],
            "subject": email.subject,
            "html": email.html,
            "text": email.text,
        }, {"Authorization": f"Bearer {self.api_key}"})


class DryRunSender:
    """Hiçbir şey göndermez; ne gönderileceğini (adresi maskeleyerek) yazdırır."""

    def __init__(self) -> None:
        self.sent: list[Email] = []

    def send(self, email: Email) -> None:
        self.sent.append(email)
        print(f"  [dry-run] {mask(email.to)} <- {email.subject}")


def mask(address: str) -> str:
    """Loglarda adres açık görünmesin: ayse@mail.com -> a***@mail.com"""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else "***"


# --- Ana akış -----------------------------------------------------------------------


@dataclass
class Report:
    sent: int = 0
    failed: int = 0


def run(db: Supabase, sender: Sender, site_url: str, limit: int, mark: bool = True,
        log: Callable[[str], None] = print) -> Report:
    report = Report()
    letters = db.due_letters(limit)
    log(f"Zamanı gelen mektup: {len(letters)}")

    for letter in letters:
        try:
            sender.send(render_email(letter, site_url))
        except Exception as error:  # bir mektup başarısız olsa da diğerleri gitsin
            report.failed += 1
            log(f"  HATA #{letter.letter_id} ({mask(letter.email)}): {error}")
            if mark:
                db.mark(letter.letter_id, False, str(error))
            continue
        report.sent += 1
        if mark:
            db.mark(letter.letter_id, True)
    log(f"Gönderilen: {report.sent} · Başarısız: {report.failed}")
    return report


def build_sender(provider: str) -> Sender:
    if provider == "dry-run":
        return DryRunSender()
    api_key = os.environ.get("EMAIL_API_KEY", "")
    from_email = os.environ.get("EMAIL_FROM", "")
    from_name = os.environ.get("EMAIL_FROM_NAME") or "Kod Ağacı"
    if not api_key or not from_email:
        sys.exit("EMAIL_API_KEY ve EMAIL_FROM ayarlanmalı (GitHub Secrets).")
    api_url = os.environ.get("EMAIL_API_URL")  # sadece testlerde sahte sunucu için
    if provider == "brevo":
        account_url = os.environ.get("EMAIL_ACCOUNT_URL")  # sadece testlerde
        return BrevoSender(api_key, from_email, from_name, api_url or BREVO_API_URL,
                           account_url or BREVO_ACCOUNT_URL)
    if provider == "resend":
        return ResendSender(api_key, from_email, from_name, api_url or RESEND_API_URL)
    sys.exit(f"Bilinmeyen EMAIL_PROVIDER: {provider!r} (brevo | resend | dry-run)")


def main() -> int:
    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_SECRET_KEY", "")
    if not url or not key:
        # Kurulum bitmeden günlük iş her gün kırmızı yanmasın
        print("SUPABASE_URL / SUPABASE_SECRET_KEY ayarlı değil; zaman kapsülü kapalı, atlanıyor.")
        return 0

    provider = (os.environ.get("EMAIL_PROVIDER") or "dry-run").strip().lower()
    site_url = os.environ.get("SITE_URL") or "https://hayrunnisabirkan.github.io/code-wish-tree/"
    limit = int(os.environ.get("MAX_PER_RUN") or 250)

    print(f"Sağlayıcı: {provider} · en fazla {limit} e-posta")
    sender = build_sender(provider)
    check = getattr(sender, "check", None)
    if check is not None:
        try:
            check()
        except HttpError as error:
            # Kırmızı biter, GitHub sana e-posta atar; mektuplar bekler, hiçbiri kaybolmaz.
            print(f"E-posta anahtarı çalışmıyor (süresi dolmuş veya yetkisi eksik olabilir): {error}")
            print("Mektuplara dokunulmadı. Yeni anahtarı GitHub Secrets'ta EMAIL_API_KEY olarak güncelle.")
            return 1
        print("E-posta anahtarı çalışıyor.")
    report = run(Supabase(url, key), sender, site_url, limit,
                 mark=provider != "dry-run")  # deneme modunda mektupları "gönderildi" işaretleme
    return 1 if report.failed else 0  # hata varsa GitHub sana e-posta ile haber verir


if __name__ == "__main__":
    raise SystemExit(main())
