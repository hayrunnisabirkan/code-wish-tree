"""Zaman kapsülü postacısı (tools/send_letters.py) için birim testleri.

Çalıştırmak için:  python -m unittest discover -s tests/mailer
Gerçek e-posta göndermez: sahte (fake) veritabanı ve sahte sağlayıcı kullanır.
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))

import send_letters as sl  # noqa: E402


def make_letter(**overrides):
    data = dict(
        letter_id=1,
        email="ayse@mail.com",
        deliver_on="2027-12-31",
        wish_text="Erasmus'a kabul almak",
        wish_name="Ayşe",
        wish_color="pink",
        wished_at="2026-12-20T18:30:00+00:00",
    )
    data.update(overrides)
    return sl.Letter(**data)


class FakeDb:
    def __init__(self, letters):
        self.letters = letters
        self.marks = []

    def due_letters(self, limit):
        return self.letters[:limit]

    def mark(self, letter_id, ok, error=None):
        self.marks.append((letter_id, ok, error))


class FailingFor:
    """Belirli adreslere gönderirken hata veren sahte sağlayıcı."""

    def __init__(self, bad):
        self.bad = set(bad)
        self.sent = []

    def send(self, email):
        if email.to in self.bad:
            raise sl.HttpError("HTTP 400: invalid recipient")
        self.sent.append(email)


class DateTests(unittest.TestCase):
    def test_plain_date(self):
        self.assertEqual(sl.format_date_tr("2027-12-31"), "31 Aralık 2027")

    def test_timestamp_uses_turkey_time(self):
        # UTC 31 Aralık 22:30 = Türkiye'de 1 Ocak 01:30
        self.assertEqual(sl.format_date_tr("2026-12-31T22:30:00+00:00"), "1 Ocak 2027")
        self.assertEqual(sl.format_date_tr("2026-12-15T10:00:00Z"), "15 Aralık 2026")


class RenderTests(unittest.TestCase):
    def test_contains_wish_name_and_link(self):
        email = sl.render_email(make_letter(), "https://site.example/")
        self.assertEqual(email.to, "ayse@mail.com")
        self.assertIn("20 Aralık 2026", email.subject)
        self.assertIn("Erasmus&#x27;a kabul almak", email.html)
        self.assertIn("Merhaba Ayşe!", email.text)
        self.assertIn("https://site.example/", email.html)
        self.assertIn("#ffb8d6", email.html)  # pembe post-it

    def test_user_text_is_escaped(self):
        evil = make_letter(wish_text='<script>alert(1)</script>', wish_name='<b>x</b>')
        email = sl.render_email(evil, "https://site.example/")
        self.assertNotIn("<script>", email.html)
        self.assertNotIn("<b>x</b>", email.html)
        self.assertIn("&lt;script&gt;", email.html)

    def test_anonymous_and_unknown_color(self):
        email = sl.render_email(make_letter(wish_name=None, wish_color="black"), "https://s/")
        self.assertIn("Merhaba!", email.text)
        self.assertIn("— sen", email.text)
        self.assertIn("#ffe680", email.html)  # bilinmeyen renk -> sarı


class MaskTests(unittest.TestCase):
    def test_mask(self):
        self.assertEqual(sl.mask("ayse@mail.com"), "a***@mail.com")
        self.assertEqual(sl.mask("bozuk"), "***")


class RunTests(unittest.TestCase):
    def test_marks_success_and_failure_separately(self):
        db = FakeDb([make_letter(letter_id=1), make_letter(letter_id=2, email="bad@x.co"),
                     make_letter(letter_id=3, email="c@y.co")])
        sender = FailingFor({"bad@x.co"})
        report = sl.run(db, sender, "https://s/", limit=10, log=lambda _: None)

        self.assertEqual((report.sent, report.failed), (2, 1))
        self.assertEqual(db.marks[0], (1, True, None))
        self.assertEqual(db.marks[1][:2], (2, False))
        self.assertIn("400", db.marks[1][2])
        self.assertEqual(db.marks[2], (3, True, None))

    def test_respects_limit(self):
        db = FakeDb([make_letter(letter_id=i) for i in range(1, 6)])
        report = sl.run(db, sl.DryRunSender(), "https://s/", limit=2, mark=False, log=lambda _: None)
        self.assertEqual(report.sent, 2)

    def test_dry_run_does_not_touch_database(self):
        db = FakeDb([make_letter()])
        sl.run(db, sl.DryRunSender(), "https://s/", limit=10, mark=False, log=lambda _: None)
        self.assertEqual(db.marks, [])


if __name__ == "__main__":
    unittest.main()
