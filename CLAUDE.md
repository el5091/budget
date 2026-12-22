# Budget tracker — project notes for Claude Code

Edwin's personal budget tracker, built in a claude.ai chat (Dec 2026) and moved here to become a standalone installable app. Read this before changing anything.

## Status and next steps

- [x] App complete and tested (185 checks, see Testing)
- [x] Public repo `el5091/budget` created and pushed; GitHub Pages serves `main` root at https://el5091.github.io/budget/ (Dec 12, 2026)
- [x] Supabase project `cpuojrqilhcbiqeergga` created, `supabase-setup.sql` run, URL + **publishable** key in `config.js` (Dec 12, 2026). Never accept or commit an `sb_secret_` key.
- [ ] Turn off **Confirm email** (was still on when checked via `/auth/v1/settings`: `mailer_autoconfirm: false`)
- [ ] First run, install on iPhone and PC, then move data from the old Claude artifact version via Backup & restore (README step 8)
- [ ] After that, all development happens here

An older copy still runs as a claude.ai artifact with its own encrypted data. It shares this code except for storage (Claude's built-in database instead of Supabase). Don't try to keep the two in sync. This repo is the future.

## What it is

A single-page, no-build web app (PWA): plain HTML, CSS and JS in `index.html`, installable on iPhone (Safari → Add to Home Screen) and desktop (Chrome/Edge install). Offline-first, end-to-end encrypted, synced through Edwin's own Supabase project. Hosted on GitHub Pages.

| File | Role |
|---|---|
| `index.html` | Entire app: styles per section, then markup, then one script block wrapped in `{ }` |
| `config.js` | `window.BT_CONFIG = {supabaseUrl, supabaseKey}`. Public values. Placeholders contain `YOUR-` and show a setup screen |
| `supabase.js` | Vendored `@supabase/supabase-js` 2.119.2 UMD (no CDN, so it works offline) |
| `sw.js` | Service worker: network-first for the page and config, cache-first for library, icons and fonts. Bump `VERSION` when cached assets change |
| `manifest.webmanifest`, `icons/` | Install metadata. Icon = the app's money-flow diagram, vermilion/white/grey on #0d0d0d |
| `supabase-setup.sql` | Table `public.records`, RLS (owner-only), `updated_at` trigger (server clock), realtime publication. Idempotent; verified on Postgres 16 |
| `tests/` | See Testing |

## Features (all tested)

- **Monthly flow (Sankey):** gross pay → taxes and take-home → Needs, Wants, Savings, Investments, plus Unassigned, or "From balances" when overspent. Ghost placeholder when the month is empty.
- **KPIs:** net worth (assets − debts), take-home, spent, left to assign, saved+invested %.
- **Log it** (dark panel, tabs):
  - Expense: auto-sorted by keyword rules and by past entries with the same description, which also fill in amount and account.
  - Paycheck: gross, tax and net auto-fill each other; "Same as last" button.
  - IOU, and Account.
  - Expenses and paychecks can repeat: weekly, biweekly, 1st & 15th, monthly.
- **Buckets vs targets:** donut chart plus bars. Each target is % of take-home or a flat $/month, with a toggle that converts between them.
- **Trends:** net worth line and stacked spending bars with take-home dots, over 6 or 12 months.
- **Accounts:** checking, savings, invest, cash, other, plus **credit and loan** (liabilities: balance = amount owed; spending from them raises it, transfers into them lower it). Balance = `open` + all flows, and Edit "balance right now" back-solves `open`.
- **Transfers:** bucket `xfer` moves money between accounts without counting as spending (card payments).
- **Expenses and paychecks tables:** filter, search, tap a row to edit, × to delete, Undo toast.
- **Owed to me:** outstanding total, "Mark repaid" into an account, items older than 30 days flagged.
- **Repeating entries:**
  - Logged when the app opens, with deterministic IDs `r{ruleId}_{yyyymmdd}`, so two devices never create duplicates.
  - Pause/resume: resume skips missed dates and does not backfill.
  - Editable next date; a past next date logs the missed ones.
- **Security:** passphrase lock screen; show/hide eye on every password box (hides again on lock, unlock or dialog close); strength bar and "Suggest a strong one" (six random words from the 1,063-word `WORDS` list, about 60 bits, `crypto.getRandomValues`) wherever a password or passphrase is created — advice only, the hard minimum stays 8 characters; "Stay unlocked on this device"; Lock; Change passphrase; Backup & restore (encrypted JSON file, or copy text); Erase everything from the lock screen; Sign out (wipes this device's copy).
- **Month navigation;** midnight rollover while open; light and dark themes.

## Data and crypto (do not weaken)

- **Lists in `S`:** `acct`, `pay`, `exp`, `owed`, `cfg` (doc `targets`), `rec`. Each item is one record `{coll, id, data}`.
- **Per-record encryption:** AES-256-GCM with additional data `"{coll}/{id}"`, so a sealed record can't be swapped between slots. Stored shape `{v, iv, ct}`.
- **Key setup:**
  - A random 32-byte data key (DEK) encrypts everything.
  - The passphrase derives a key-encryption key with PBKDF2-SHA256 at 600k iterations, which wraps the DEK.
  - The vault record `vault/meta` holds `{v:2, salt, it, wk, check, kid}`.
  - Changing the passphrase rewrites only `vault/meta`, so it's atomic.
  - v1 vaults (passphrase-derived key used directly) upgrade on unlock.
- **Remembered unlock:** a non-extractable `CryptoKey` in IndexedDB `bt-keys`, keyed `bt:{uid}:{kid}`.
- **Backups:** `{app:'budget-tracker-backup', v:1, vault:{...}, data: sealed(S, 'backup')}`. They open with the passphrase that was active when the backup was made.
- **The server sees:** email, record counts, list names, timestamps. Never amounts, names or passphrases.

## Sync design (in `syncStore` / `supaRemote`)

- **Local copy:** IndexedDB `bt-sync-{uid}` holds a mirror (`rec`), an outbox (`out`) and `kv.lastPull`.
- **Writes:** go local first, then to the outbox, then flush (upsert in batches of 200, `onConflict: user_id,coll,id`).
- **Pull:** `updated_at >= lastPull`, ordered, pages of 1000. Records with pending local changes are skipped. Deletes are tombstones (`deleted: true`).
- **Conflicts:** the server's clock orders writes, so the last write to reach the server wins.
- **Triggers:** realtime `postgres_changes` filtered by `user_id`; a 30s poll while visible; and the `online` and `visibilitychange` events.
- **Exposed interface:** the store has the same shape as the old Claude database (`db.doc(path).set/delete/onSnapshot`, `db.collection(path).onSnapshot`), so app code above it didn't change.
- **Remote interface:** `session`, `signIn`, `signUp`, `signOut`, `upsert`, `pull`, `subscribe`. Tests swap in `window.BT_REMOTE` from `tests/config.test.js`.
- **Offline start:** uses `localStorage['bt-last-user']` when the Supabase session can't be read.

## Design rules (keep consistent)

- **Fonts:** Sofia Sans Condensed 800 for numbers and headings; Instrument Sans for body text.
- **Colors:**
  - Base: white/black with vermilion `#ff4a1c`. Dark theme base: `#120d0b`.
  - Bucket colors: needs = ink, wants = vermilion, savings = grey, invest = light vermilion.
  - Debts show as a vermilion outline swatch.
- **Selected toggles are inverted** (ink on light, light on dark). **Vermilion is only for** main actions (Add, Save, Unlock), warnings, overspending and debts.
- **Always-dark panels** (Log it, lock screen, toast) use `--dk` set per theme with plain values. Do **not** use `light-dark()` inside an element that sets `color-scheme: dark`, or it resolves wrong in light mode.
- **Mobile first:** works at 320px; tables become two-line rows below 600px; 44px tap targets.
- **Escaping:** every user value goes through `esc()` or `textContent`. Don't rebuild a select or table if its HTML didn't change (`setOpts`, `setH`), so open pickers and choices survive redraws.

## Testing

```bash
cd tests && ./run_all.sh     # needs node, python3, playwright + chromium
```

- `schedule_test.js` (15): repeat-date math across month ends, leap years, DST and year wraps. Pulls the functions straight out of `index.html`.
- `sync_test.py` (38): two devices plus a third account against `mock-server.js`:
  - live sync, offline queue, reopening offline from the service-worker cache
  - conflicts converging, no duplicate repeats
  - backup download, passphrase change, sign-out wipe, account isolation
  - erase then restore
- `features_test.py` (132): a scripted month where every balance, KPI, bucket, target and recurring result is checked against hand-computed numbers.

The mock server stands in for Supabase. The real Supabase calls were checked separately by recording supabase-js requests: `POST /rest/v1/records?on_conflict=user_id,coll,id` with `Prefer: resolution=merge-duplicates`, and `GET ...&order=updated_at.asc&limit=1000&updated_at=gte.…`, both sending the user's JWT. **The first real run against Edwin's Supabase project is the one untested piece.**

Run the whole suite before every push. When you add a feature, add checks to `features_test.py`.

## Ideas not built yet (from Edwin's list)

Bank CSV import with auto-sorting · upcoming bills (next 7–14 days vs checking balance) · savings goals with ETA · categories inside buckets (groceries, dining…) · IOU reminder text to copy · spending alerts ("80% of Wants used, 12 days left") · Face ID unlock via passkey (WebAuthn PRF) · CSV export.

## Edwin's preferences

- Wants it to feel advanced and well designed, with real automation, not just styling.
- Expects his own look-over: check phone (390px, 360px, 320px) and desktop, in light and dark, before calling something done.
- Cares a lot about privacy: data stays encrypted end to end, and nothing goes to third parties beyond his own Supabase.
- Prefers practical recommendations with a clear pick.
