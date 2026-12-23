# Budget tracker — project notes for Claude Code

Edwin's personal budget tracker, built in a claude.ai chat (Dec 2026) and moved here to become a standalone installable app. Read this before changing anything.

## Status and next steps

- [x] App complete and tested (488 checks, see Testing)
- [x] Public repo `el5091/budget` created and pushed; GitHub Pages serves `main` root at https://el5091.github.io/budget/ (Dec 12, 2026)
- [x] Supabase project `cpuojrqilhcbiqeergga` created, `supabase-setup.sql` run, URL + **publishable** key in `config.js` (Dec 12, 2026). Never accept or commit an `sb_secret_` key.
- [x] **Confirm email** is off, and new sign-ups are off (checked Dec 22, 2026). To add a person, turn sign-ups on in Supabase, then off again.
- Never turn on GitHub Pages for another project under `el5091`: every page on `el5091.github.io` shares browser storage with this app. New projects go on Cloudflare.
- [ ] First run, install on iPhone and PC, then move data from the old Claude artifact version via Backup & restore (README step 8)
- [ ] After that, all development happens here

An older copy still runs as a claude.ai artifact with its own encrypted data. It shares this code except for storage (Claude's built-in database instead of Supabase). Don't try to keep the two in sync. This repo is the future.

## What it is

A single-page, no-build web app (PWA): plain HTML, CSS and JS in `index.html`, installable on iPhone (Safari → Add to Home Screen) and desktop (Chrome/Edge install). Offline-first, end-to-end encrypted, synced through Edwin's own Supabase project. Hosted on GitHub Pages.

| File | Role |
|---|---|
| `index.html` | Markup and styles, grouped into views (`[data-v]`), plus the load rules (CSP). No inline script: it is blocked |
| `app.js` | All app code, one block wrapped in `{ }` |
| `fonts/` | Bundled Instrument Sans and Sofia Sans Condensed (OFL), so nothing is requested from Google |
| `config.js` | `window.BT_CONFIG = {supabaseUrl, supabaseKey}`. Public values. Placeholders contain `YOUR-` and show a setup screen |
| `supabase.js` | Vendored `@supabase/supabase-js` 2.119.2 UMD (no CDN, so it works offline) |
| `sw.js` | Service worker: network-first for the page, `app.js` and config (bypassing the browser cache so they never mismatch), cache-first for library, icons and fonts. Bump `VERSION` when cached assets change |
| `manifest.webmanifest`, `icons/` | Install metadata. Icon = the app's money-flow diagram, vermilion/white/grey on #0d0d0d |
| `supabase-setup.sql` | Table `public.records`, RLS (owner-only), `updated_at` trigger (server clock), realtime publication. Idempotent; verified on Postgres 16 |
| `tests/` | See Testing |

## Layout

Six views, one at a time, addressed as `#/overview`, `#/activity`, `#/plan`, `#/accounts`, `#/invest`, `#/me`. **+ Add** is last at every size. The bar is at the bottom at 760px and below, at the top above that. **+ Add** opens the `#add` dialog from anywhere (`data-add="exp|pay|owed|acct|hold"`). My account (`#/me`) holds all settings; don't put settings elsewhere.

- **First-time setup** (`#su`): balances → paycheck → targets. Drafts stay in memory and save only at the end. Opens by itself once, only when the budget is empty and `cfg/setup.done` is unset.
- **Starter checklist** (`#chk`) and **tour** (`#tour`, steps in `TOUR`). Progress lives in the encrypted record `cfg/setup`: `done`, `tour`, `hide`, `backup` (last backup date).

## Features (all tested)

- **Monthly flow (Sankey):** gross pay → taxes and take-home → Needs, Wants, Savings, Investments, plus Unassigned, or "From balances" when overspent. Ghost placeholder when the month is empty.
- **KPIs:** net worth (assets − debts), take-home, spent, left to assign, saved+invested %.
- **Log it** (dark panel, tabs):
  - Expense: auto-sorted by keyword rules and by past entries with the same description, which also fill in amount and account.
  - Paycheck: gross, tax and net auto-fill each other; "Same as last" button.
  - IOU, and Account.
  - Expenses and paychecks can repeat: weekly, biweekly, 1st & 15th, monthly.
- **Paychecks that vary or split:**
  - `pay.split = [{to, amt}]` lists what goes elsewhere; `pay.to` gets the rest (`payTo`). A repeating rule's `t.split` may use `pct` instead of `amt`, turned into dollars by `splitOf` when logged.
  - A rule with `vary` is never logged by itself. The payday card (`#pdc`) on Overview asks for the amount, oldest first. Its record id is the usual `r{ruleId}_{yyyymmdd}`, so two devices can't both add it.
  - `adj` on a rule: paid the business day before a weekend or US bank holiday (`early`, `bankOff`). Ids and `last` keep the nominal date; the record's `date` is the real one.
- **Buckets vs targets:** donut chart plus bars. Each target is % of take-home or a flat $/month, with one % / $ switch for all four (`setUnits`). `targets.was` remembers both sides, so switching there and back changes nothing.
- **Trends:** net worth line and stacked spending bars with take-home dots, over 6 or 12 months.
- **Accounts:** checking, savings, invest, cash, other, plus **credit and loan** (liabilities: balance = amount owed; spending from them raises it, transfers into them lower it). Balance = `open` + all flows, and Edit "balance right now" back-solves `open`.
- **Investments** (`#/invest`):
  - `hold` = a stock owned (`sh`, `cost` total paid, `acct`) or watched (`watch`). Balance = entries + (shares × price − `off`), see the comment above `market()`. Never write market moves into `open`.
  - `mkt/last` holds the newest prices; `mkt/d{yyyymmdd}` one record per day (`v` value, `g` gain, `a` per-account effect), used for the line and for past months in Trends.
  - Selling is part of the edit window (`holdEdit`). A new share count is a typing fix on the day it was added, and real (dividends, split) after that.
  - Prices: `remote.prices()` → Supabase function `prices` → Finnhub. At most every 15 minutes, only while unlocked and visible. A typed price works when there is none.
- **Transfers:** bucket `xfer` moves money between accounts without counting as spending (card payments).
- **Expenses and paychecks tables:** filter, search, tap a row to edit, × to delete, Undo toast.
- **Owed to me:** outstanding total, "Mark repaid" into an account, items older than 30 days flagged.
- **Repeating entries:**
  - Logged when the app opens, with deterministic IDs `r{ruleId}_{yyyymmdd}`, so two devices never create duplicates.
  - Pause/resume: resume skips missed dates and does not backfill.
  - Editable next date; a past next date logs the missed ones.
- **Security:** passphrase lock screen; show/hide eye on every password box (hides again on lock, unlock or dialog close); strength bar and "Suggest a strong one" (six random words from the 1,063-word `WORDS` list, about 60 bits, `crypto.getRandomValues`) wherever a password or passphrase is created; `pwIssue` refuses anything under 12 characters, common, sequential, repeated or rated below Good; "Stay unlocked on this device"; Lock; Change passphrase; Backup & restore (encrypted JSON file, or copy text); Erase everything from the lock screen; Sign out (wipes this device's copy).
- **Month navigation;** midnight rollover while open; light and dark themes.

## App security (do not weaken)

- **Load rules (CSP)** in `index.html`: only own files, and only this Supabase project. If the project in `config.js` changes, change it there too; a test checks they match. Never add `unsafe-inline` or `unsafe-eval` for scripts.
- **Auto-lock:** default 1 hour unused, per device (`localStorage` `bt-lock:{uid}`, `bt-seen:{uid}`). Checked on every tap and key, on return to the app, every 10s, and before a remembered key is used.
- **Locking closes every dialog and empties it** (`hideAll`). Dialogs sit above `#lock`, so any new dialog that shows data must be emptied there.
- **Prices:** only ticker symbols leave, through `supabase/functions/prices/index.ts`, which checks for a real signed-in user itself (Supabase's own check accepts the public key). `FINNHUB_KEY` lives only in Supabase secrets.
- The app refuses to run inside a frame.
- `supabase-separation-test.sql` checks on the live database that accounts are kept apart (11 checks, always undoes itself; success is reported as an intentional error). Rerun after any change to `supabase-setup.sql`. Passed on the live project Dec 22, 2026.

## Data and crypto (do not weaken)

- **Lists in `S`:** `acct`, `pay`, `exp`, `owed`, `cfg` (doc `targets`), `rec`, `hold`, `mkt`. Each item is one record `{coll, id, data}`.
- **Per-record encryption:** AES-256-GCM with additional data `"{coll}/{id}"`, so a sealed record can't be swapped between slots. Stored shape `{v, iv, ct}`.
- **Key setup:**
  - A random 32-byte data key (DEK) encrypts everything.
  - The passphrase derives a key-encryption key with PBKDF2-SHA256 at 600k iterations, which wraps the DEK.
  - The vault record `vault/meta` holds `{v:2, salt, it, wk, check, kid}`.
  - Changing the passphrase rewrites only `vault/meta`, so it's atomic. It also gives the vault a new `kid`, which makes every other device lock and drop its saved key. The DEK itself stays the same.
  - Records are trusted only if they open with the DEK **and** pass `okRec` (shape check). Anything else is hidden, counted in the `#bad` notice and never re-sealed. There is no plaintext path.
  - If `vault/meta` is missing but sealed entries exist, never offer a new passphrase. The device's own copy (`bt-vault:{uid}`, still wrapped) repairs it; without one the `lost` screen explains.
  - New passwords and passphrases must pass `pwIssue` (12+ characters, no common words, keyboard runs, sequences, repeats or email, and at least "Good"). Existing ones still unlock.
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
- **Controls:** nothing drawn by the browser. Keep using a plain `<select>` or `<input type=date>`: our list or calendar (`#dd`) opens over it, as a bottom sheet on touch. Suggestions: `data-list`, not `list`. Tooltips: `data-tip`, not `title`. Known exception: Chromium ignores styling for the highlight on the date part being typed. Money boxes have no arrows; targets use `stepper()`.
- **Mobile first:** works at 320px; tables become two-line rows below 600px; 44px tap targets.
- **Escaping:** every user value goes through `esc()` or `textContent`. Don't rebuild a select or table if its HTML didn't change (`setOpts`, `setH`), so open pickers and choices survive redraws.

## Testing

```bash
cd tests && ./run_all.sh     # needs node, python3, playwright + chromium
```

- `schedule_test.js` (29): bank-holiday paydays and repeat-date math across month ends, leap years, DST and year wraps. Pulls the functions straight out of `app.js`.
- `sync_test.py` (41): two devices plus a third account against `mock-server.js`:
  - live sync, offline queue, reopening offline from the service-worker cache
  - conflicts converging, no duplicate repeats
  - backup download, passphrase change, sign-out wipe, account isolation
  - erase then restore
- `features_test.py` (179): a scripted month where every balance, KPI, bucket, target and recurring result is checked against hand-computed numbers.
- `onboarding_test.py` (45): setup, tour and checklist at phone size, including locking halfway through.
- `security_test.py` (54): forged, swapped and malformed records, missing key record, passphrase change across devices, password rules.
- `paycheck_test.py` (40): splits, varying amounts, the payday card and early paydays, on a pretend clock.
- `invest_test.py` (55): holdings, balances, buying, selling, price failures, past months, privacy and sizes.
- `prices_test.js` (23): the Supabase price function, run in Node with stand-ins.
- `layout_test.py` (22): Owed to me, account bars and small-phone forms do not overlap or get crushed.

The mock server stands in for Supabase. The real Supabase calls were checked separately by recording supabase-js requests: `POST /rest/v1/records?on_conflict=user_id,coll,id` with `Prefer: resolution=merge-duplicates`, and `GET ...&order=updated_at.asc&limit=1000&updated_at=gte.…`, both sending the user's JWT. **The first real run against Edwin's Supabase project is the one untested piece.**

Run the whole suite before every push. When you add a feature, add checks to `features_test.py`.

## Ideas not built yet (from Edwin's list)

Bank CSV import with auto-sorting · upcoming bills (next 7–14 days vs checking balance) · savings goals with ETA · categories inside buckets (groceries, dining…) · IOU reminder text to copy · spending alerts ("80% of Wants used, 12 days left") · Face ID unlock via passkey (WebAuthn PRF) · CSV export.

## Edwin's preferences

- Wants it to feel advanced and well designed, with real automation, not just styling.
- Expects his own look-over: check phone (390px, 360px, 320px) and desktop, in light and dark, before calling something done.
- Cares a lot about privacy: data stays encrypted end to end, and nothing goes to third parties beyond his own Supabase.
- Prefers practical recommendations with a clear pick.
