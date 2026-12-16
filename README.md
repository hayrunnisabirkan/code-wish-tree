# 🎄 Code Wish Tree

[![CI](https://github.com/hayrunnisabirkan/code-wish-tree/actions/workflows/ci.yml/badge.svg)](https://github.com/hayrunnisabirkan/code-wish-tree/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)
![C11](https://img.shields.io/badge/C-C11-blue)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-f7df1e)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-3ecf8e)

**▶ Live demo:** [hayrunnisabirkan.github.io/code-wish-tree](https://hayrunnisabirkan.github.io/code-wish-tree/): scan the QR, hang a wish, and it appears on everyone's tree.

A Christmas tree **written in code**, in three parts:

1. **`codetree`**: a C program that animates a tree in the terminal. Its leaves are made from the characters of a C snippet, the lights twinkle, and snow falls.
2. **Wish Tree (web)**: the same tree, drawn on a `<canvas>` and served on a page that opens when someone scans a QR code. Visitors write their 2027 wish on a live sticky note, pick its colour and a nickname, and it is hung on the tree as a glowing ornament and pinned to a shared **wish wall**. A wish can also be kept **private**: it is never shown and its text is not stored publicly. After hanging a public wish, visitors can share a 1080×1920 **story image** of their note, drawn on a `<canvas>` in their own browser (nothing is uploaded).
3. **Time capsule**: optionally, the wish is emailed back to its author on a date they choose (up to 31 Dec 2027): *"Did it come true?"* The address is stored privately and deleted right after sending.

> 🇹🇷 Türkçe dokümantasyon: [Kurulum](docs/KURULUM.md) · [Mimari ve nasıl çalışır](docs/MIMARI.md)

| Terminal (C) | Web (scan the QR) | Time-capsule email |
|---|---|---|
| <img src="assets/terminal.png" width="300" alt="Terminal tree"> | <img src="assets/web.png" width="240" alt="Web wish tree"> | <img src="assets/email.png" width="240" alt="Time capsule email"> |

## How it works

```
 Phone camera ──scan QR──▶ GitHub Pages (static: HTML/CSS/JS)
                                  │  fetch() over HTTPS
                                  ▼
                           Supabase REST API (PostgREST)
                                  │  GET wishes · POST rpc/hang_wish
                                  ▼
                       PostgreSQL
                       ├─ wishes  (public, read-only via RLS)
                       ├─ letters (private: email + date, no policies)
                       ├─ hang_wish(): the only write path, one transaction
                       └─ trigger: normalisation, word filter, flood guard

 GitHub Actions (daily 09:17 TRT) ──▶ tools/send_letters.py
        due_letters() ─▶ Brevo / Resend API ─▶ mark_letter() (deletes the address)
```

- **No backend server to maintain.** The site is static; the database enforces every rule.
- **Deterministic placement.** Each wish's position is derived from a hash of its id, so it is in the same spot on every device.
- **Same geometry in C and JS.** Foliage row *r* is `2r + 1` cells wide in both `src/tree.c` and `web/js/tree.js`.
- **Demo mode.** Without Supabase credentials the site stores wishes in `localStorage`, so you can try it right away.
- **Privacy by design.** Emails live in a separate table no client can read, are only reachable by a `service_role`-only function, and are erased after delivery. The handwriting font is self-hosted, so no third-party requests are made.

## Engineering highlights

| Problem | Decision |
|---|---|
| A public API key must not let anyone delete or read data | Row Level Security, column grants and a single `SECURITY DEFINER` write function (`hang_wish`) instead of table write access |
| A wish and its email must never be saved half-way | Both are inserted in one function call, so one transaction: all or nothing |
| 100+ people may scan the QR at the same moment | Load-tested locally: 100 simultaneous visitors, 100/100 wishes saved; a global circuit breaker (300 wishes / 10 s) plus client retry with random backoff (jitter) |
| A profanity filter that also blocks innocent Turkish words | Normalisation (Turkish letters, leetspeak, `s i k t i r`-style spacing) tested against 5,000 random wishes with zero false positives |
| Smooth animation on low-end phones | Static layer pre-rendered once, glow sprites instead of `shadowBlur`, 30 FPS cap, `prefers-reduced-motion` support |
| Email addresses are personal data (KVKK/GDPR) | Separate table with no policies, only reachable by `service_role`, address erased after delivery, privacy notice and explicit consent |

## Testing

| Part | Tool | Tests |
|---|---|---|
| C model and renderer | custom `CHECK` runner, `gcc` and `clang` with `-Werror` | 291 checks |
| Web logic (validation, layout, data layer, error mapping, story image) | `node:test`, no dependencies | 15 tests |
| Time-capsule mailer | Python `unittest`, mock HTTP sender + local fake API | 11 tests |
| Database rules | manual SQL against PostgreSQL 16 as `anon` and `service_role` | documented in [docs/MIMARI.md](docs/MIMARI.md) |

All automated tests run on every push via GitHub Actions.

## Quick start

### Terminal tree (C11)

```bash
make            # builds build/codetree
make run        # animates until Ctrl+C
make test       # unit tests
./build/codetree --height 20 --fps 12 --message "Happy 2027!"
```

Without `make` (e.g. on Windows with MinGW):

```bash
gcc -std=c11 -O2 -Wall -Wextra -o codetree src/main.c src/term.c src/tree.c src/render.c
```

### Web tree

```bash
python3 -m http.server 8000 -d web    # then open http://localhost:8000
npm test                              # logic tests (Node 20+, no dependencies)
```

To go live with shared wishes, follow [docs/KURULUM.md](docs/KURULUM.md): create a Supabase project, run `supabase/schema.sql`, put the URL and publishable key in `web/js/config.js`, and push. GitHub Actions deploys `web/` to Pages.

### Time-capsule mailer

```bash
python -m unittest discover -s tests/mailer          # tests, no dependencies
EMAIL_PROVIDER=dry-run SUPABASE_URL=… SUPABASE_SECRET_KEY=… python tools/send_letters.py
```

In production it runs from `.github/workflows/send-letters.yml` with secrets stored in GitHub. See [docs/KURULUM.md §9](docs/KURULUM.md).

### QR poster

```bash
pip install "qrcode[pil]"
python tools/make_qr.py https://<user>.github.io/code-wish-tree/
```

## Project structure

```
src/                 C program
  tree.c/.h          model: geometry, lights, snow (no I/O, unit tested)
  render.c/.h        cell grid -> ANSI text, single buffer per frame
  term.c/.h          platform layer (Windows VT mode, POSIX nanosleep)
  main.c             CLI parsing and the animation loop
tests/
  test_tree.c        C unit tests (no framework)
  web/logic.test.js  JS unit tests (node:test)
  mailer/            Python unit tests for the mailer (unittest)
web/                 static site deployed to GitHub Pages
  js/tree.js         canvas renderer (pre-rendered layers and glow sprites)
  js/store.js        data layer: SupabaseStore | LocalStore
  js/validate.js     input, email and date validation (Turkey time)
  js/palette.js      sticky-note colours shared by the wall and the tree
  js/app.js          UI wiring: live note, colour picker, capsule, wall, polling
  gizlilik.html      privacy notice (KVKK)
  fonts/             self-hosted Caveat handwriting font (OFL)
supabase/schema.sql  tables, RLS, grants, hang_wish(), mailer functions, trigger
tools/make_qr.py     QR poster generator
tools/send_letters.py  time-capsule mailer (stdlib only)
```

## Security notes

- The publishable key in `config.js` is public by design. Access is controlled by **RLS policies and column-level grants**, not by hiding the key.
- Anonymous users can only `SELECT` visible wishes and call `hang_wish()`. They cannot write tables directly, update, delete, read the `letters` table or the word list, or call the mailer functions.
- Addresses are lower-cased, validated, capped at 3 pending letters per address, never returned by the API, and deleted after delivery or after 5 failed attempts.
- **Private wishes:** the text of a private wish is never written to the public `wishes` table. With a time capsule it waits in the locked `letters` table and is erased after delivery; without one it is not stored at all.
- User text is rendered with `textContent` only, never `innerHTML`, to prevent XSS. A strict Content Security Policy only allows scripts from the site itself.
- Moderation: `update wishes set hidden = true where id = …` removes a wish from the tree. A kill switch (`update app_settings set accepting_wishes = false`) stops new wishes during a spam attack while the tree stays readable.
- Flood guard: more than 300 wishes in 10 seconds returns `too_busy`; the client retries with random backoff.
- Known limits: the word filter is basic, and the flood guard is global rather than per user. Per-IP rate limiting would need an Edge Function or a CAPTCHA. Addresses are not verified with double opt-in, so someone could enter another person's address. That person would get at most one filtered wish email per letter, with a note to ignore it.

## License

[MIT](LICENSE) © 2026 Hayrun Nisa Birkan · Caveat font © The Caveat Project Authors, [SIL OFL 1.1](web/fonts/OFL.txt)
