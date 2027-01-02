# Budget tracker — project notes for Claude Code

Edwin's personal budget tracker, built in a claude.ai chat (Dec 2026) and moved here to become a standalone installable app. Read this before changing anything.

## Status and next steps

- [x] App complete and tested (4186 checks, see Testing)
- [x] Public repo `el5091/budget` created and pushed; served by GitHub Pages at https://el5091.github.io/budget/ (Dec 12, 2026)
- [x] Supabase project `cpuojrqilhcbiqeergga` created, `supabase-setup.sql` run, URL + **publishable** key in `public/config.js` (Dec 12, 2026). Never accept or commit an `sb_secret_` key.
- [x] **Confirm email** is off (it must be on before inviting anyone, README step 9), and new sign-ups are off (checked Dec 22, 2026). People join by invitation (README step 9); sign-ups stay off, and `inviteOnly` in `config.js` hides the form.
- [ ] `accountsReady` in `config.js` is off: codes, invitations, changing the email, deleting an account and the privacy links stay hidden (`data-accounts`, `linksOf` in `signIn.ts`) until README step 9 is done.
- Never turn on GitHub Pages for another project under `el5091`: every page on `el5091.github.io` shares browser storage with this app. New projects go on Cloudflare.
- [ ] First run, install on iPhone and PC, then move data from the old Claude artifact version via Backup & restore (README step 8)
- [ ] After that, all development happens here

An older copy still runs as a claude.ai artifact with its own encrypted data. It shares this code except for storage (Claude's built-in database instead of Supabase). Don't try to keep the two in sync. This repo is the future.

## What it is

A single-page web app (PWA) in TypeScript with no framework, installable on iPhone (Safari → Add to Home Screen) and desktop (Chrome/Edge install). Offline-first, end-to-end encrypted, synced through Edwin's own Supabase project. Hosted on GitHub Pages.

| Folder | Role |
|---|---|
| `src/main.ts` | Starts everything: connects each part to the page, then signs in |
| `src/model/` | What the budget is and how it adds up: types, buckets, account types, schedules, balances, holdings, targets, and `validate.ts`. No page access |
| `src/state/` | What is loaded now: `records`, `session`, `clock` |
| `src/app/` | What the app does: unlock and lock, log repeating entries, fetch prices, guess buckets |
| `src/security/`, `src/sync/` | Encryption, remembered keys, auto-lock, password rules; the offline copy and Supabase |
| `src/ui/` | One file per piece of the screen. `render.ts` redraws everything after a change |
| `src/lib/` | Small general helpers (dates, numbers, formats, page access) |
| `src/styles/` | One stylesheet per part, joined in order by `app.css` |
| `public/` | Copied as is: `index.html` (views `[data-v]`, and the CSP), `config.js` (public values), `sw.js`, `supabase.js` (vendored 2.119.2), fonts, icons, manifest |
| `scripts/build.mjs` | Builds `dist/`: one `app.js`, one `app.css`, `pdf-*.js` (the PDF reader and its worker, named after their contents), and `public/`. Fills the CSP's server address from `config.js` |
| `supabase-setup.sql`, `supabase/` | Table, owner-only rules, clock trigger, realtime (safe to rerun); the `prices` function |
| `tests/` | See Testing |

`dist/` is generated and not committed. The app has no runtime dependencies beyond `supabase.js` and Mozilla's PDF.js (`pdfjs-dist`, built into two files of its own). Everything else in `package.json` is a build tool.

### Commands

```bash
npm ci             # once
npm run build      # dist/
npm run check      # types, lint, formatting
npm test           # build, then every suite (about a minute and a half)
```

### Going live

`.github/workflows/deploy.yml` checks every push. A push to `main` is published only if every check passes. Bump `VERSION` in `public/sw.js` when `supabase.js`, icons or fonts change, or the list of cached files does.

### Where things are defined once

- A new bucket, account type or repeat rhythm: `BUCKETS`, `ACCOUNT_TYPES`, `FREQUENCIES` in `src/model/`. Menus, charts, setup and targets follow. (Setup and targets assume percentages across all buckets.)
- A field in the edit window: `FIELDS` and its editor in `src/ui/editDialog.ts`. A saved field: `types.ts` and `validate.ts`.
- Saved entries carry `_v`. If a field changes meaning, raise `SCHEMA_VERSION` in `validate.ts` and add a migration. Older apps report newer entries as unreadable instead of guessing.
- Anything holding personal data on screen registers with `onLockScreen` to empty itself.
- `src/app/sortWords.ts` is public. Personal shop names belong in My account → Shops to recognize (encrypted, `cfg/words`).
- Sample entries and tests use made-up names only.

## Layout

Six views and the page of one stock, one at a time, addressed as `#/overview`, `#/activity`, `#/plan`, `#/accounts`, `#/invest`, `#/me`. **+ Add** is last at every size. The bar is at the bottom at 760px and below, at the top above that. **+ Add** opens the `#add` dialog from anywhere (`data-add="exp|pay|in|owed|acct|hold"`). My account (`#/me`) holds all settings; don't put settings elsewhere.

- **First-time setup** (`#su`, `setup.ts`): two questions, the balance of the account people spend from and the next payday. Answers stay in memory and are saved in one write at the end, under the fixed id `first`, so two devices that were both asked end up with one account and one paycheck. Opens by itself once, only when the budget is empty and `cfg/setup.done` is unset.
  - It writes `cfg/setup.since`. **Only people who started with the two questions have it**; everything new about setting up (the extra step, the note on Plan, asking for the key) depends on it, so older accounts see no change.
- **What to set up next** (`#chk`, `checklist.ts`): one line with the first of `steps()` that is not done. It is one of the offers below. Progress lives in the encrypted record `cfg/setup`: `done`, `hide`, `backup` (last backup date), `only` (said to have no other accounts), `sample` (how many entries are made up).
  - **Recovery key** (`app/recoveryDue.ts`): new people are asked after five entries of their own or three days. That is worked out each time from what is in the budget, so nothing can lose it. It then goes before every other offer and cannot be put away until there is a key. Wait for `isRecoveryKeyKnown` before saying there is none.
- **Parts of a tab** (`.parts` buttons, `src/ui/parts.ts`): `showPart(id)` opens one on purpose, `suggestPart(id)` only if none was chosen yet, and a link opens one with `data-show-part`. Activity has Expenses, Paychecks and Repeating; Plan has This month (how it is going), Split (what you set), Goals and Trends; Invest has Your shares, Watching and More (mix, facts, news); My account has Account, Look, Your data and Help.

## Features (all tested)

- **Monthly flow (Sankey):** gross pay → taxes and take-home → Needs, Wants, Savings, Investments, plus Unassigned, or "From balances" when overspent. Needs and Wants then split into their biggest categories (`flowSplit.ts`; small ones and those without a category become "Other Needs"). Each category has a color of its own (`--cat-*` in base.css, `categoryColor`) that never depends on its size; what is "Other" is gray. Under 560px the categories take the place of their bucket. Banks stay out of it (buckets are paid from any account); when pay went to more than one, `#skb` under it says how much each got. Its card is hidden while the month is empty.
  - Pointing at a bar, tapping it or moving to it by keyboard opens a card (`#skc`, `src/ui/flowCard.ts`) and dims what is not on its path. What it says comes from `src/model/flowExplain.ts`. A click or tap keeps it open; Escape, a click elsewhere, a redraw or locking closes and clears it.
- **Safe to spend** (`#sts`, current month only; `src/model/safeToSpend.ts`): what can be spent until the day before the next payday (else the month's end). It is the lower of two numbers, and `#sf` shows both sums:
  - Payday is the first paycheck at least half as big as the biggest one on the way, so side income does not end the count.
  - Money: checking and cash, minus bills due before payday, all that is owed on credit cards, and goals kept in those accounts. A planned card payment is not counted again. If later paychecks do not cover the bills after them, that much is kept back too (`later`). Savings and investments never count.
  - Plan: what is left of Needs and Wants after bills still to come. Unknown until the month has a paycheck, unless both targets are in dollars.
  - Pay still to come counts when its size is known: what the whole budget has left after its bills is spread evenly over its days, and the part until payday is used if that is more than the pay so far leaves (`plan.share`). So rent paid from the first check is not overspending.
- **Pay still to come** (`src/model/payAhead.ts`): `wholePlan(period, stats)` is the plan with repeating paychecks that have not come yet. Plan, the bars on Overview and "Left this month" use it, with "about" on targets that are shares of pay, and alerts use the same `payAhead`. Use it, not `monthPlan`, for anything shown as a target. Pay of an unknown size is left out, and then nothing is called over a percent target.
- **Alerts** (`#al-l`, current month only; `src/model/alerts.ts`): an account that runs short within 14 days, Needs or Wants over plan (or about to be, once the month's bills are paid), and Wants nearly used up. Nothing is saved; they go away when no longer true.
  - Paychecks still to come this month count toward the plan here. When the size of one is not known, targets in percent are not judged.
- **Weekly check-in** (`#wkc` on Overview, `#wk`; `src/model/week.ts`, `src/ui/weekly.ts`): looks back at the last full week, Sunday to Saturday. It is offered until done or skipped; `cfg/checkin` keeps `done` (that week's Saturday) and `off`.
  - Everyday spending leaves out entries with a `rec`, so a week with the rent in it can be compared with others.
- **Year in review** (`#yrc` on Overview, `#yr`; `src/model/year.ts`, `src/ui/yearReview.ts`, pictures in `src/ui/yearArt.ts`): full-screen slides, offered Dec 26 to Jan 31 with 10 or more entries; My account has every year. `cfg/year` keeps `seen`. A slide with nothing to say is left out.
  - A purchase is no bill: neither a `rec` nor in a category that holds bills (`BILLS`), since imported rent has no `rec`.
  - Shares are shown since they were bought, not for the year: adding shares you already had moves their old gain into the day's snapshot.
  - Every picture is drawn from the year's numbers, never decoration posing as data. Backgrounds stay deep and about equally dark, so quick tapping does not flash; bright colors are for the pictures.
  - `moneyType` is the first rule that fits, and its slide always says why.
  - "Hide amounts" replaces every dollar amount, for showing someone the screen. New slides must use `amount()` or `about()`.
- **Overview answers first:** what it asks is one line, and what it offers comes after the numbers.
  - **Questions** (`#qst`, `ui/questions.ts`): pay and bills that vary. One line, pay first, with how many more wait; a tap opens its card (`#pdc` or `#blc`), and answering goes on to the next. **Later** moves that rule behind the others until the app is locked. The cards are drawn by nobody else. Questions and warnings share the `attention` card, so neither can be hidden.
  - **Offers** (`#ofr`, `ui/offers.ts`): one at a time. Order: what gets a budget going (an account, a paycheck, an expense), year in review, weekly check-in, budget by paycheck, then the other steps to set up. A recovery key that is due goes before all of them and stays. Once one was finished or put away, the next comes another day (`localStorage` `bt-offer:{uid}`). A new offer draws itself and goes in the list in `drawOffers`.
  - Offers stand inside the numbers card, so they follow it when it is moved. Without that card they are last.
  - **Nothing in it, not shown:** a number (`showNumber`) or a card (`isEmpty` in `dashboard.ts`) without anything behind it is hidden, except while arranging. An empty month still says so under Latest.
- **Overview as cards** (`model/dashboard.ts`, `ui/dashboard.ts`, `ui/dashCards.ts`, `ui/editDashboard.ts`; `cfg/dash`): moved, resized, hidden and added by the person, or set from one of five layouts (`STARTS`). See `docs/customize-plan.md`.
  - Nothing is saved while it is standard, so everyone else gets a better standard layout by itself. A standard card left out of a saved list comes back; hidden ones are saved with `off`.
  - Warnings (`attention`) can move but never be hidden. `#at-j` leads to them when they are further down, and a dot on the tab says so elsewhere.
  - The app's own pieces are moved as they are, never copied: their ids stay unique. Added cards are drawn by `cardBody` from the same functions as the page they come from.
  - Anything that scrolls to, points at or focuses a part of Overview must cope with its card being hidden (`showUpcoming`).
  - Edit mode works on a draft that only Done saves. Kinds and fields from a newer version are kept, not shown.
- **Look** (`model/look.ts`, `model/palette.ts`, `ui/look.ts`; `cfg/look`): light or dark, start page, main color, and a color per bucket and category.
  - One color has one meaning: picking one that is in use trades the two. Your own categories are more than there are colors, so they share.
  - Only what passes `isColor` may reach a style. Colors of your own are made lighter or darker until they read well (`toneOf`).
  - `look.js` runs in the head, so a dark page never flashes white. It reads `bt-look:{uid}` on the device: theme, main color and start page only.
- **Icons** (`model/icons.ts`, `ui/icons.ts`, `ui/iconPicker.ts`): one emoji (`readIcon`) on an account or category, off until asked for. Draw names with `accountLabel` and `categoryLabel`. They stay out of exports, search and the text of options.
- **KPIs:** net worth (assets − debts, with both shown under it when there are debts), take-home, spent, left this month, saved+invested %.
- **Add** (`addDialog.ts`): Expense, Income, Transfer, and under More: Account, Stock, Money owed to me. Income is one tab with two forms, `f-pay` and `f-in`; what they save is as different as ever.
  - **Short at first** (`moreOptions.ts`): each form shows what it needs; the rest is in its `.opts`. Closed, one line (`.smy`) says what will be saved. **Anything that can be set under the options must be named in that line** (`drawExpenseSummary`, `drawPaycheckSummary`, `drawLine`), or it would be saved unseen. Options with a sum that cannot be read do not close.
  - "More options" stays as the person left it, per form and device (`bt-more-*`, `deviceSettings.ts`). Change, or a way in that needs a box in there (`openAddDialog(tab, { repeat, withOptions })`), opens them for that one entry. Everything in `deviceSettings.ts` is removed when signing out.
  - When nothing tells the kind, the closed form asks "Is it a need or a want?" and waits for the answer.
  - "Pays down" shows only with a loan, or when the same expense had it before. Card payments are transfers.
  - On touch, a form's `.amt` box makes room for the calculator strip.
  - Expense: auto-sorted by keyword rules and by past entries with the same description, which also fill in amount and account.
  - A whole line in "What was it?" (`#e-desc`, `readDescription` in `src/model/quickEntry.ts`): "coffee 4.50 yesterday with visa". On leaving the box only the name stays in it. **An amount is taken only when it is clear:** with cents, $ or =, or a plain number after something known (`isKnown`). So "Route 66" and "7 eleven" stay names. Without an amount, only "yesterday", "3 days ago" and "refund" at one end are read. Boxes changed by hand are left alone, and what they say is then not looked for.
  - Refund: an expense with a **negative** `amt` (`isRefund`), so every total follows by itself. Boxes always show it as a plain amount with the refund tick. It has no `to` and never repeats. A bucket can go below zero: bars and charts must cope.
- **Money in** (`moneyIn.ts`, `addMoneyIn.ts`): interest, dividends, gifts. Saved in `pay` with `extra` and no taxes, so balances, repeats and trends count it by themselves.
  - `extra: 'plan'` joins take-home and the month's plan; `'kept'` only raises its account. Savings and investment accounts start as `kept`.
  - It is never payday, never "the first paycheck", and never the only income a plan goes by.
  - "Make it money in" in a refund's edit window converts what was logged as a refund before this existed. Refunds in Savings or Investments show `notARefund`.
- **Order of lists** (`order.ts`): newest day first, then added last first, from the time in the id. Use `newestFirst`, never a sort by date alone.
  - Paycheck: gross, taxes, deductions and take-home fill each other (`fillPaycheck`); "Fill in from my last paycheck". `ded` is optional: older entries have deductions inside `tax`.
  - Every number box also takes a sum (`=12.50+8`, `(2+3)*4`). They are text boxes marked `data-num="<decimals>"`: build them with `numberBox()`, read them with `numberOf`/`toNumber`, and call `settleAll(form)` before saving so nonsense is refused, not read as 0. `src/lib/arithmetic.ts` parses by hand; never use `eval`. On touch, `#calc` offers the operators the number pad lacks.
  - Money owed to me, and Account.
  - Expenses and paychecks can repeat: weekly, biweekly, 1st & 15th, monthly.
- **Paychecks that vary or split:**
  - `pay.split = [{to, amt}]` lists what goes elsewhere; `pay.to` gets the rest (`amountPaidTo`). `SplitEditor` draws both; an account picked twice trades places. A repeating rule's `t.split` may use `pct` instead of `amt`, turned into dollars by `splitAmounts` when logged.
  - A rule with `vary` is never logged by itself. The payday card (`#pdc`) on Overview asks for the amount, oldest first. Its record id is the usual `r{ruleId}_{yyyymmdd}`, so two devices can't both add it.
  - `adj` on a rule: paid the business day before a weekend or US bank holiday (`paydayFor`, `isBankClosed`). Ids and `last` keep the nominal date; the record's `date` is the real one.
- **Bills that vary:** `vary` on a repeating expense works like on a paycheck: never logged alone, asked for on Overview (`#blc`, `src/ui/billCard.ts`), oldest first.
  - Until answered it counts as leaving today in Coming up and safe to spend (`Coming.due` is its real date; a waiting paycheck has one too, which safe to spend leaves out), at the highest of its last three amounts.
  - If the same shop was logged by hand or imported within 10 days, it stops waiting in the sums and the card offers that entry (`alreadyLogged`). Accepting saves it again under the bill's own id, so another device's answer replaces it instead of adding a second.
  - These rules are saved as `_v: 2`, so an app from before them reports them as unreadable instead of logging a made-up amount.
- **This month** on Plan: a bar per bucket; a full bar is the target, and past it a tick marks the target.
- **How you split your pay** (the usual plan: `cfg/targets`, `src/ui/plan.ts`): each target is % of take-home or a flat $/month, with one % / $ switch for all four (`convertTargets`). `targets.was` remembers both sides, so switching there and back changes nothing.
- **Categories** (`src/model/subcategories.ts`): one list (Groceries, Dining out and so on) for both Needs and Wants. Savings, investments and transfers have none. Called *subcategory* in the code (`sub`), because `Category` there means the bucket.
  - An entry keeps the name it was saved with, and the list remembers old names (`was`) and removed ones (`gone`). So a rename saves one record. Never rewrite past entries for it: that could undo another device's edits.
  - Always show `subcategoryName(entry)`, never `entry.sub`.
  - A category can be tied to a bucket (`only`) and a usual account (`from`). Every dropdown still lists all of them: choosing a tied one moves the expense to its bucket (`bucketFor`), and the add form also fills in the account. Your own sorting words win over `only`. Ties never change past entries.
  - Every list ends in "+ New category" (`newCategory.ts`). It catches the change before the forms do, so they never see it as a value.
  - In a bank file a refund can only be in Needs or Wants, and follows its shop.
  - The list is `cfg/categories`, saved only once changed. Before Dec 26, 2026 each bucket had its own in `cfg/cats`, which is still read (`joinOld`) but never written. `key` ties a built-in one to its keywords, so guesses survive renaming.
  - `subcategoryGuesser`: your last choice for the same shop, then keywords, then the bank's own label. Make one per batch.
  - Plan shows where each bucket went (`breakdown`) against the average of up to three earlier months, in the same category colors as the flow chart.
- **Budget periods** (`src/model/period.ts`, `src/ui/period.ts`, `cfg/period`): one budget is a calendar month, or the days from one payday to the next. Only the grouping changes, never an entry. Pay logged one by one has no schedule: `every` says how often it comes. With one check and no answer, never guess the next budget (`isNextKnown`).
- **Setting aside** (`model/setAside.ts`, `ui/setAside.ts`, `spread` on a repeating expense): with budgets by payday, a bill counts in equal parts in each budget that starts in the time before it is due. Derived only: entries, balances and calendar months (`monthStats`) keep the bill where it was paid. What a budget counts as spent comes from `budgetExpenses()`, never straight from `records.exp`.
  - Ask `viewedPeriod()`, `currentPeriod()` or `periodOf(date)`, and `within(period)` for what is inside. Don't group by `monthOf` for anything about the plan, buckets or the flow chart. Trends, Year in review and exports stay by month on purpose.
  - Every day is in exactly one period. A scheduled payday moves to the day its check really came (by the rule's record id, or one logged by hand within 3 days). Without a schedule, each logged check starts one, and the last stays open (`isOpen`).
  - Which paycheck: the chosen repeating one, else the one that brings in most. Nothing saved means months, and Overview offers the switch once (`#prc`), after two paychecks.
  - Dollar targets are saved for a month. Use `periodTargets()` for what one budget gets, and `getTargets()` only to edit them.
  - Say `this ${periodWord()}` in text, and `<span data-tp>` in the page.
- **Savings goals** (`src/model/goals.ts`): a goal counts real money in one account, never a debt; it is not a pot of its own.
  - Goals in the same account fill in `rank` order, so no dollar counts twice.
  - Money there for other things is `keep` on the account, not on a goal, so changing one goal never moves another.
  - The pace is the account's logged flows over up to 90 days; no estimate before 14 days of history.
- **Paycheck plans** (`src/model/plans.ts`, `src/ui/paycheckPlans.ts`): any paycheck can have its own `plan`, in dollars per bucket. Without one it follows the usual plan, and nothing is saved on it.
  - The month's targets are its paychecks' plans added up (`monthPlan`). Use that, not `targetAmount`, for anything shown as a month's target.
  - Flat $ targets are for the whole month: checks without a plan share what the planned ones leave over.
  - Saved plans are `cfg/plan_*` records holding shares, so they fit any check. A check keeps dollars, not a link: changing or deleting a saved plan leaves it alone, and its name is found by comparing amounts (`matchingPlan`).
  - They can be picked when logging and on the payday card. A repeating rule keeps its plan in `t.plan`.
- **Trends:** net worth line and stacked spending bars with take-home dots, over 6 or 12 months.
- **Accounts:** checking, savings, invest, cash, other, plus **credit and loan** (liabilities: balance = amount owed; spending from them raises it, transfers into them lower it). Balance = `open` + all flows, and Edit "balance right now" back-solves `open`.
- **Investments** (`#/invest`):
  - `hold` = a stock owned (`sh`, `cost` total paid, `acct`) or watched (`watch`). Balance = entries + (shares × price − `off`), see `marketChange` in `src/model/holdings.ts`. Never write market moves into `open`.
  - `mkt/last` holds the newest prices; `mkt/d{yyyymmdd}` one record per day (`v` value, `g` gain, `a` per-account effect), used for the line and for past months in Trends.
  - Selling is part of the edit window (`editHolding`). A new share count is a typing fix on the day it was added, and real (dividends, split) after that.
  - Prices: `remote.prices()` → Supabase function `prices` → Finnhub. At most every 15 minutes, only while unlocked and visible. A typed price works when there is none.
  - Finding a stock (`stockSearch.ts`, `model/stockNames.ts`): `remote.findStocks()` asks the same function with `{search}`, after a pause in typing. `BRANDS` covers names a company search misses (Google is Alphabet). Without an answer there are just no suggestions; a ticker can always be typed. A deployed function from before this answers 400.
  - `hold.name` is the company's name, saved when picked from the list; `findMissingNames` (`src/app/stockNames.ts`) looks up the rest by ticker after a price refresh.
  - The add form fetches the price once a stock is chosen (`preview` in `addStock.ts`) and reuses it when saving.
  - Totals: `gainSinceBought` counts only stocks whose price paid is known, and the page names the others. Above 760px the rows are columns with headings; below, each amount carries its own label (`.hl`).
  - `hold.lots` = purchases with a known day (`model/lots.ts`); what they do not cover has none. Sales use the oldest first. Editable on the stock's page.
  - **Import from broker** (`importBroker.ts`, `model/brokerFile.ts`): Robinhood, Schwab and Fidelity files, read on the device. Each line is kept as a `trade` with a `key`, so importing twice adds nothing. Dividends come from there.
  - **Watchlists** (`model/watchlists.ts`): `cfg/list_…` holds a name; a watched `hold` points at it with `list`. Without one it is on the first list, which is only saved once renamed.
  - **Stock page** (`#/stock`, `stockPage.ts`): which stock is in `openStock`, not in the address.
  - **Past prices** (`app/market.ts`, `model/priceHistory.ts`): Twelve Data, 8 questions a minute, so `fillHistories` goes slowly and says how far it is. Days are saved packed in `hist` (weekly beyond two years), fetched again after 3 days, left out of backups. Within a day or week they stay in memory. Until they arrive, or without `TWELVEDATA_KEY`, the line uses the daily `mkt` records.
  - The line shows today's shares, each from the day it was bought; shares without a day count all along. Money added in between is not a gain (`boughtBetween`).
  - **Crypto** is written `BTC-USD` and priced by Coinbase without a key; `shownSymbol` drops the ending.
  - `acct.plan` marks a 401(k), Roth, IRA, HSA or crypto wallet; the type stays `invest`. In selects it is `invest/roth`. **Add each year's IRS limits to `model/limits.ts`**; a year without them shows nothing.
  - Facts (`model/stockFacts.ts`) say what is, never what to do. Headlines are never called the reason for a move. News text is untrusted: `esc`, https links only, `noreferrer`.
- **Import from bank** (`#im`, `src/ui/importBank.ts`): reads a CSV on the device, shows every line for review, saves only what is ticked.
  - `readBankFile` finds the columns by name (or by their contents) and works out which sign means spending; "Swap them" is the way out if that is wrong. Refunds (`refundChance`): what says so, or a shop you know crediting a card, starts ticked; other card credits and shops you know start unticked.
  - Other money in (`bankIncome.ts`): a paycheck, money in, or a move from another account, each changeable in its row. A move without a known source starts unticked. A payment on a card's own file is a move from checking.
  - `findLogged` spots lines already logged: same amount, same or no account, up to 4 days apart, each entry used once. Those start unticked.
  - **Never twice:** `loggedFor` lists everything a statement of the account could show: expenses, both sides of transfers, its part of split paychecks, money in, repaid IOUs. Pay and interest near the date match with another amount too, and the note says so. Pay that Overview is asking for is saved under that answer's id, so it stops asking; a split one starts unticked instead.
  - Buckets: past entries at the same shop (`shopKey`), own sort words, `BANK_TRANSFER`, shop names, then the bank's category. Card payments must be transfers, or they count twice.
  - **PDF statements:** `src/app/pdfFile.ts` loads the reader only when a PDF is picked; `src/pdf/worker.ts` takes the file apart. The page's CSP does not reach a worker, so `sw.js` gives these files a CSP of their own, and `noNetwork.ts` removes network and storage as a second lock (the only one before the service worker is in charge); `statementLines.ts` puts loose text back into lines, and `statement.ts` finds the transactions. It goes by columns, headings and signs, not by bank.
  - A statement is checked against its own start and end balance (`difference`). An unclear year or direction and several accounts are said too, never guessed in silence. Never say it adds up unless it does: lines that cannot be read are counted and shown.
  - The person says whether the balance already counts the expenses; if so, `open` takes the change.
- **Transfers:** bucket `xfer` moves money between accounts without counting as spending (card payments).
  - The Transfer tab (`transfers.ts`, `addTransfer.ts`) saves an ordinary expense with both accounts. From elsewhere into a savings or investment account it goes in that bucket, so it counts as saved, unless unticked. From savings it is always `xfer`.
- **Expenses and paychecks tables:** filter, search over every month (`#xq`; 100 results at a time), tap a row to edit, × to delete, Undo toast.
- **Money owed to me** (never "IOU" on screen): what is still owed, "Mark repaid" into an account, items older than 30 days flagged.
- **Repeating entries:**
  - Logged when the app opens, with deterministic IDs `r{ruleId}_{yyyymmdd}`, so two devices never create duplicates.
  - Pause/resume: resume skips missed dates and does not backfill.
  - Editable next date; a past next date logs the missed ones.
- **Coming up** (`#up` on Overview, current month only; `src/model/upcoming.ts`, `src/ui/upcoming.ts`): what is due in the next 14 or 30 days, and whether each account can cover it.
  - Built from `rec` plus entries dated ahead; nothing extra is saved. Entries dated ahead are taken out of the balance shown there, since `balanceOf` already counts them.
  - Judged by the balance at the end of each day money leaves. Money in on the same day counts.
  - A paycheck that varies counts as the lowest of its last three, else its typical amount, else nothing. If an account relies on that guess, it says so.
  - "Bills" in the summary are Needs and Wants; transfers and saving are listed but not added up, or card payments would count twice.
- **Security:** passphrase lock screen; show/hide eye on every password box (hides again on lock, unlock or dialog close); strength bar and "Suggest a strong one" (six random words from the 1,063-word list in `src/security/wordList.ts`, about 60 bits, `crypto.getRandomValues`) wherever a password or passphrase is created; `passwordProblem` refuses anything under 12 characters, common, sequential, repeated or rated below Good; "Stay unlocked on this device"; Lock; Change passphrase; Backup & restore (encrypted JSON file, or copy text); Erase everything from the lock screen; Sign out (wipes this device's copy).
- **Month navigation;** midnight rollover while open; light and dark themes.

## App security (do not weaken)

- **Load rules (CSP)** in `public/index.html`: only own files, and only this Supabase project. The build fills in its address from `public/config.js`; a test checks they match. Never add `unsafe-inline` or `unsafe-eval` for scripts.
- **Auto-lock:** default 1 hour unused, per device (`localStorage` `bt-lock:{uid}`, `bt-seen:{uid}`). Checked on every tap and key, on return to the app, every 10s, and before a remembered key is used.
- **The lock screen's boxes are emptied** on every lock and unlock, whichever way it was opened.
- **Locking closes every dialog and empties it** (`onLockScreen` in `src/ui/lockScreen.ts`). Dialogs sit above `#lock`, so any new dialog that shows data must register there.
- **Accounts** (`src/app/account.ts`, `src/ui/signIn.ts`, `src/ui/accountSettings.ts`): the account password only signs in; it never opens the budget, and must differ from the passphrase because the server sees it.
  - Reset and invitations use a typed code, never a link: a link opens Safari, not the installed app. `detectSessionInUrl` is off, so no link can sign anyone in.
  - Where a code went (`bt-code-sent`, `bt-email-change`) is kept on the device for an hour, since phones close apps in the background.
  - Changing the password, the email or deleting the account signs in again first (`confirmPassword`). `delete_account()` in SQL takes no arguments and wants a password sign-in under 10 minutes old.
  - Tabs share one session, so `upsert` and `pull` name the budget's own user and refuse if someone else is signed in by now.
  - A session that ends (`onSession`, `endSession`) drops the remembered key and reloads to the sign-in screen, also when offline later. The encrypted copy stays, with its unsent changes. A session that merely can't be checked opens the copy.
  - A code signs someone in before their password is set: `bt-password-due` makes sure they are asked for it next time.
  - Answers can get lost on the way: `isNoAnswer` errors mean it may have happened. Steps that cannot be repeated check with `currentUser` first. "Remove it" there wipes it.
  - Storage limits are in `supabase-setup.sql`: 64 KB a record, 50,000 records and 25 MB a person. Going over shows "your online storage is full".
  - Keep `public/privacy.html` true: change it with anything that sends or stores something new.
- **Prices:** only ticker symbols, and what is typed to find a stock, leave, through `supabase/functions/prices/index.ts`, which checks for a real signed-in user itself (Supabase's own check accepts the public key). `FINNHUB_KEY` and `TWELVEDATA_KEY` live only in Supabase secrets. Never put a ticker in a record's id or in the address: ids are readable on the server, and browsers remember addresses.
- The app refuses to run inside a frame.
- `supabase-separation-test.sql` checks on the live database that accounts are kept apart, limited and deletable (17 checks, always undoes itself; success is reported as an intentional error). Rerun after any change to `supabase-setup.sql`. The earlier 11 passed on the live project Dec 22, 2026; the new ones only in a scratch Postgres so far.

## Data and crypto (do not weaken)

- **Lists in `records`:** `acct`, `pay`, `exp`, `owed`, `cfg` (settings: `targets`, `setup`, `words`), `rec`, `hold`, `mkt`, `goal`, `trade`, `hist`. Each item is one record `{coll, id, data}`.
- **Per-record encryption:** AES-256-GCM with additional data `"{coll}/{id}"`, so a sealed record can't be swapped between slots. Stored shape `{v, iv, ct}`.
- **Key setup:**
  - A random 32-byte data key (DEK) encrypts everything.
  - The passphrase derives a key-encryption key with PBKDF2-SHA256 at 600k iterations, which wraps the DEK.
  - The vault record `vault/meta` holds `{v:2, salt, it, wk, check, kid}`.
  - Changing the passphrase rewrites only `vault/meta`, so it's atomic. It also gives the vault a new `kid`, which makes every other device lock and drop its saved key. The DEK itself stays the same.
  - Records are trusted only if they open with the DEK **and** pass `readRecord` (shape check). Anything else is hidden, counted in the `#bad` notice and never re-sealed. There is no plaintext path.
  - If `vault/meta` is missing but sealed entries exist, never offer a new passphrase. The device's own copy (`bt-vault:{uid}`, still wrapped) repairs it; without one the `lost` screen explains.
  - New passwords and passphrases must pass `passwordProblem` (12+ characters, no common words, keyboard runs, sequences, repeats or email, and at least "Good"). Existing ones still unlock.
  - **Recovery key** (`src/app/recovery.ts`, `src/security/recoveryKey.ts`): 27 random characters (135 bits) and a check character. Through HKDF it wraps the DEK into `vault/recovery` `{v, salt, wk, made}`.
    - It is shown once and never stored or logged. Making a new one replaces the row, which ends the old one, except on backups made before; erasing everything removes it.
    - `made` is the date sealed with the DEK. A row that does not open with this budget's DEK counts as no key (`recoveryKeyDate`), so the app never promises a key that would not work.
    - Using it sets a new passphrase (new `kid`), so every other device locks. It also repairs a missing `vault/meta`.
    - A backup carries the row of its day, so it opens with that key too.
  - v1 vaults (passphrase-derived key used directly) upgrade on unlock.
- **Remembered unlock:** a non-extractable `CryptoKey` in IndexedDB `bt-keys`, keyed `bt:{uid}:{kid}`.
- **Device unlock** (Face ID, Touch ID, Windows Hello; `src/app/deviceUnlock.ts`, `src/security/passkey.ts`):
  - A passkey's PRF secret goes through HKDF-SHA256 (random salt, account id in `info`) to an AES key that wraps the DEK.
  - The result `{id, salt, kid, wk}` lives only in `localStorage` `bt-passkey:{uid}`. Never sync it or put it in a backup.
  - Cancelling or locking during setup must keep nothing: check right before saving, with no `await` in between.
  - It is offered only while its `kid` matches the vault's. A passphrase changed elsewhere, signing out, erasing or turning it off removes it; changing the passphrase on the same device carries it over.
  - The passkey holds a random user id (a fixed one would replace the passkey of the person's other phone) and no email.
  - Setting it up takes the passphrase, because the unlocked key cannot be read back out. The passphrase always keeps working.
- **Export** (`exportRows.ts`, `exportCsv.ts`): a CSV of a month, a year or everything. Not encrypted, and the window says so. Money in, money out and moved are separate columns, so each adds up. Text a spreadsheet would run as a formula gets a `'` in front (`writeCsv`): descriptions can come from a bank file.
- **Split expenses** (`model/sharedCosts.ts`, `ui/peopleSplit.ts`): the expense keeps the full amount, which is what the card was charged and what a bank file shows. Each person's part is an IOU with `exp` pointing at it. `ownShare(expense)` is what counts as spent: use it, not `amt`, wherever spending is added up; use `amt` for balances and matching bank lines. Deleting an IOU makes its part yours again.
- **Split repeating bills** (`share` on a repeating expense, `iousOfBill`): each bill makes its IOUs when it is logged, with ids made from the bill's own (`<entry id>_<n>`, no names), so two devices cannot double them. Save a repeating bill with its IOUs in one `saveRecords`. Budgets count `ownPartOf`; accounts and Coming up show all that leaves.
- **Dividends by hand** (`model/dividends.ts`, `ui/dividends.ts`): a `trade` with the key `hand`. `withoutAddedByHand` keeps a broker's file from adding the same one (same stock and amount, within 5 days). The cash is a separate money-in entry with the id `dv<trade id>`, deleted with it.
- **Reports and guide** (`ui/report.ts`, `public/guide.html`): the app never sends a report. It may add only the version, browser and screen, never anything from the budget. The guide names buttons as the app does; `help_test.py` checks that, so change both together.
- **IOU reminder** (`iouReminder.ts`): writes a message to copy or share. The app never sends anything.
- **Backups:** making one waits until every entry is open (`allOpened`); before that it would be empty. Entries that cannot be read are left out, and the window says so. `{app:'budget-tracker-backup', v:1, vault:{...}, data: sealed(records, 'backup')}`. They open with the passphrase that was active when the backup was made, or that day's recovery key (`recovery`, optional).
- **The server sees:** email, record counts, list names, timestamps. Never amounts, names or passphrases.

## Sync design (in `src/sync/`)

- **Local copy:** IndexedDB `bt-sync-{uid}` holds a mirror (`rec`), an outbox (`out`) and `kv.lastPull`.
- **Writes:** go local first, then to the outbox, then flush (upsert in batches of 200, `onConflict: user_id,coll,id`).
- **Pull:** `updated_at >= lastPull`, ordered, pages of 1000. Records with pending local changes are skipped. Deletes are tombstones (`deleted: true`).
- **Conflicts:** the server's clock orders writes, so the last write to reach the server wins.
- **Triggers:** realtime `postgres_changes` filtered by `user_id`; a 30s poll while visible; and the `online` and `visibilitychange` events.
- **Reading the store:** `onCollection(name, listener)` gives a whole list after every change, `onRow` a single record.
- **Remote interface:** `session`, `signIn`, `signUp`, `signOut`, `upsert`, `pull`, `subscribe`. Tests swap in `window.BT_REMOTE` from `tests/config.test.js`.
- **Offline start:** uses `localStorage['bt-last-user']` when the Supabase session can't be read.

## Design rules (keep consistent)

- **Fonts:** Sofia Sans Condensed 800 for numbers and headings; Instrument Sans for body text.
- **Colors:**
  - Base: white/black with vermilion `#ff4a1c` as `--main`, which the person can change. Dark theme base: `#120d0b`.
  - Warnings and overspending are `--bad`, debts `--debt`. Both are always vermilion. Text on `--main` is `--on-main`, never plain white.
  - Bucket colors: needs blue, wants vermilion, savings green, invest violet; take-home teal, taxes amber, deductions pink. Tokens in `base.css`, the same in every chart and account.
  - Debts show as a vermilion outline swatch.
- **One style** (`consistency_test.py` checks it). Use what is there before adding a size, color or corner:
  - Headings: 36px for a section (28 on a phone), 28 for a card or window, 22 (`h3`, `h4`) for a part of one. Text: 16, and 14 for what is beside it; 12 only in the menu and charts.
  - Amounts (`.num`): 20px in a row, 28 in a card, and one `--big` on a page. Money coming in is green with a plus (`.up`) everywhere.
  - Section: heading, its explanation under it, its button beside it in grey (`.hd`). Pages are white, cards grey (`--soft`). Only a question that needs an answer has a border.
  - Buttons: `.pri` finishes a window or card, one each; grey for the rest; `.dang` deletes; `.sg` is an underlined extra; `.rng`, `.seg` and `.sgu` switch.
  - Corners: 16 for cards and windows, 10 for controls and notes, 4 for bars, which are 8 high. Spacing: 4, 8, 12, 16, 20, 24, 40, 56.
- **Windows** (`windows.css`, `ui/windows.ts`): a `<dialog>` with a title, fields, `.err` and a `.row` of buttons. It gets its × by itself, which presses the button marked `data-cancel`, so passwords are emptied the same way. They come up from the bottom at 600px and below. Only setup and Year in review look different.
- **Words:** each thing has one name, and the code's own words stay out of the page: say Needs, Wants, Savings and Investments (or "kind" in a form), never "bucket". Add old names to `OLD_WORDS` in `consistency_test.py`.
- **Selected toggles are inverted** (ink on light, light on dark). **`--main` is only for** main actions (Add, Save, Unlock) and focus.
- **Always-dark panels** (lock screen, toast, Year in review) use `--dk` set per theme with plain values. Do **not** use `light-dark()` inside an element that sets `color-scheme: dark`, or it resolves wrong in light mode.
- **Controls:** nothing drawn by the browser. Keep using a plain `<select>` or `<input type=date>`: our list or calendar (`#dd`) opens over it, as a bottom sheet on touch. Suggestions: `data-list`, not `list`. Tooltips: `data-tip`, not `title`. Known exception: Chromium ignores styling for the highlight on the date part being typed. Money boxes have no arrows; targets use `stepper()`.
- **Mobile first:** works at 320px; tables become two-line rows below 600px; 44px tap targets.
- **Escaping:** every user value goes through `esc()` or `textContent`. Don't rebuild a select or table if its HTML didn't change (`setHtml`, `fillAccountSelect`), so open pickers and choices survive redraws.

## Testing

`npm test` runs `tests/run_all.py`, which runs the suites side by side, each with its own ports. It needs Python with `playwright` and Chromium. `tests/harness.py` serves a copy of `dist/` next to `mock-server.js`, and its `Suite` class does the counting, signing up and width checks for new browser tests. To run one suite: `npm run build && python tests/sync_test.py`.

- `model_test.js` (21): entry versions, and what is refused or tidied on load.
- `settings_test.py` (21): private sorting words, clearing data, and that one save does not reopen every entry.
- `schedule_test.js` (29): bank-holiday paydays and repeat-date math across month ends, leap years, DST and year wraps.
- `sync_test.py` (41): two devices plus a third account against `mock-server.js`:
  - live sync, offline queue, reopening offline from the service-worker cache
  - conflicts converging, no duplicate repeats
  - backup download, passphrase change, sign-out wipe, account isolation
  - erase then restore
- `features_test.py` (179): a scripted month where every balance, KPI, bucket, target and recurring result is checked against hand-computed numbers.
- `arithmetic_test.js` (52): the sum parser.
- `bank_test.js` (70): bank file layouts (made up after common banks), shop names, duplicates.
- `statement_test.js` (60): PDF statement layouts as text: columns, headings, signs, years, balances.
- `pdf_test.py` (43): real PDF files in the browser: review, warnings, files that cannot be read, lock, offline.
- `import_test.py` (43): importing by hand: review, balances, undo, lock, phone sizes, 1000 rows.
- `numbers_test.py` (48): sums in boxes by mouse, keyboard and touch, the paycheck form, deductions, emptied targets.
- `start_test.py` (106): the two questions, what comes after them, when the key is asked for and what ends it, samples, stopping halfway, two devices offline.
- `onboarding_test.py` (28): setup and checklist at phone size, including locking halfway through.
- `security_test.py` (58): forged, swapped and malformed records, missing key record, passphrase change across devices, password rules.
- `paycheck_test.py` (42): splits, varying amounts, the payday card and early paydays, on a pretend clock.
- `invest_test.py` (55): holdings, balances, buying, selling, price failures, past months, privacy and sizes.
- `transfer_test.py` (38): the Transfer tab: each direction, swapping, the saving tick, card payments, repeats, all widths.
- `upcoming_test.js` (56): which dates count as coming, guesses for pay that varies, how low an account gets.
- `upcoming_test.py` (39): the Coming up section on a pretend clock, at every width, light and dark.
- `plans_test.js` (19): month targets from paycheck plans, sharing what is left, saved plans on other amounts.
- `plans_test.py` (49): plan cards, saving and applying by name, logging and payday, every width, light and dark.
- `subcategories_test.js` (83): guesses, colors, your own list, the breakdown, renaming, merging, removing.
- `flow_split_test.js` (9) / `flow_test.py` (28): the flow chart's categories and their colors, and that no labels collide at any width.
- `flow_explain_test.js` (19) / `flow_card_test.py` (32): what the card of each bar says; opening it by mouse, tap and keyboard, fitting on every screen.
- `new_category_test.py` (71): making a category where you pick one, tying one to a bucket and an account, refunds in a bank file.
- `categories_test.py` (58): choosing, sorting the past, the breakdown, your list, bank import, repeating entries.
- `goals_test.js` (32): filling in order, money kept for other things, pace and dates.
- `share_test.js` (18) / `split_expense_test.py` (55): parts to the cent and what counts as spent; splitting while logging and afterwards, editing, undo, lock, sizes.
- `period_test.js` (53) / `period_test.py` (69): every pay schedule without gaps or overlaps, early and late checks, two jobs, no schedule; the offer, switching, moving around and undo.
- `set_aside_test.js` (36) / `set_aside_test.py` (28): parts for every pay and bill rhythm add up to what was paid; the list on Plan, undo, sizes.
- `split_bills_test.py` (31): IOUs from repeating bills, those that vary, matching, editing, undo, lock.
- `dividends_test.py` (38): adding, deleting, the cash, and the same one in a broker's file.
- `help_test.py` (26): the report, what it must not hold, and the guide.
- `export_test.js` (19) / `export_test.py` (46): the rows and safe cells; saving the file, the warning, locking, and IOU reminders.
- `goals_test.py` (44): adding, order, dates, correcting, a deleted account.
- `device_unlock_test.py` (45): Face ID with Chromium's pretend authenticator: setup, unlocking, tampering, and everything that must end it.
- `bills_test.py` (60): bills that vary: adding, asking, matching one already logged, undo, every width.
- `alerts_test.js` (23): when an account or bucket is worth a warning.
- `week_test.js` (20) / `weekly_test.py` (67): the week, the usual one, higher bills; the check-in and alerts on screen.
- `year_test.js` (33) / `year_review_test.py` (66): a year added up by hand; every slide, hiding amounts, a year with huge amounts and long names, every size.
- `backup_test.py` (22): a budget with every kind of entry and field, backed up and restored into a new account: entries and screens the same, on another device too; damaged and cut-short files; unreadable entries; 6,000 entries; a backup asked for while entries are still opening. **A new kind of entry or field goes in its `EVERYTHING`.**
- `recovery_test.js` (14) / `recovery_test.py` (72): the key's shape and typing mistakes; making, using, replacing and removing it across devices, a missing key record, backups.
- `bank_income_test.js` (28) / `import_income_test.py` (40): what money in on a statement is, and that nothing counts twice across a savings, a checking and a card file.
- `money_in_test.js` (20): what other money in raises and leaves alone; `money_in_test.py` (84): logged, repeating, varying, edited, made from an old refund, and transfers.
- `order_test.js` (6): newest day first, then what was added last.
- `refunds_test.py` (34): by hand, edited, imported, and what they do to every total.
- `fair_plan_test.py` (39): with one of two paychecks in and rent paid, Plan, Overview and safe to spend count the second; really over is still over.
- `safe_test.js` (51) / `safe_test.py` (37): what counts and until when; the number, its explanation, hiding and locking.
- `quick_test.js` (42) / `quick_test.py` (32): reading a line; filling in the form.
- `search_test.py` (45): every month, long results, the parts of Plan.
- `accounts_test.py` (109): codes, invitations, password and email changes, deleting, storage limits, the privacy page.
- `sessions_test.py` (20): two people in one browser, a device signed out from elsewhere, lost answers, interrupted steps, entries that are too long.
- `supabase_test.py` (11): what the real library sends to Supabase for all of that.
- `prices_test.js` (56): the Supabase function (prices, search, past prices, news, facts, crypto), run in Node with stand-ins.
- `broker_test.js` (35) / `broker_import_test.py` (47): brokers' files and purchase days; importing, importing again, sorting, sizes.
- `history_test.js` (32): past prices, gains, the index fund comparison, limits, the mix and the facts, by hand.
- `market_queue_test.js` (9): twenty stocks against a service that answers 8 questions a minute, on a pretend clock.
- `market_test.py` (79): the stock page, charts, news, facts, crypto and retirement accounts; missing keys, hostile headlines, lock, sizes.
- `tidy_pages_test.py` (180): the tabs of Plan and Invest, which one opens when, links into them, and that they fit.
- `watchlists_test.py` (37): making, renaming, filling and deleting lists.
- `stock_names_test.js` (19) / `stock_search_test.py` (15): brand names and merging; suggestions by keyboard and mouse, failures, lock, sizes.
- `invest_page_test.py` (35): the page's totals, names and columns, the price in the form, the chart's scale, sizes in light and dark.
- `palette_test.js` (34) / `look_test.py` (62): readable colors, trading; theme, start page and colors across devices, locking, signing out.
- `short_add_test.py` (128): the Add window with its options closed: the line, whole lines and numbers in names, need or want, everything set out of sight is named, Income, every way in, the calculator strip on a phone, signing out. The other suites run with the options open (`keep_options_open`).
- `answer_first_test.py` (119): one question at a time, Later, answering in a row, double taps, lock; offers in order, one a day, and where they stand; numbers and cards with nothing in them.
- `dashboard_test.js` (37) / `dashboard_test.py` (73): repairing a saved list, rows, layouts; moving by mouse, finger, buttons and keyboard, two devices, warnings that cannot get lost.
- `cards_test.py` (80): each added card says what its own page says; deleted things, hostile names, 20 cards, locking, sizes.
- `icons_test.js` (40) / `icons_test.py` (76): what counts as one emoji; choosing, suggestions, where they show and where not.
- `consistency_test.py` (53): one name for each thing, and one set of sizes, corners and windows, on every page.
- `layout_test.py` (28): Owed to me, account bars and small-phone forms do not overlap or get crushed.

The mock server stands in for Supabase. The real Supabase calls were checked separately by recording supabase-js requests: `POST /rest/v1/records?on_conflict=user_id,coll,id` with `Prefer: resolution=merge-duplicates`, and `GET ...&order=updated_at.asc&limit=1000&updated_at=gte.…`, both sending the user's JWT. **The first real run against Edwin's Supabase project is the one untested piece.**

Run the whole suite before every push. When you add a feature, add checks to the suite that covers it.

## Plan agreed Dec 24, 2026

Each phase, and each release, waits for Edwin's go-ahead.

1. **Better every day** (live since Dec 24, 2026): recovery key, refunds, safe to spend, quick add, search over every month.
2. **Bills that vary, alerts and a weekly check-in** (live since Dec 24, 2026). Later: phone reminders that name no amounts.
3. Before other people, invite-only:
   1. Accounts: codes, invitations, changing and deleting, limits, privacy page (built, and hidden by `accountsReady` until part 2, since codes need the email service).
   2. Own web address on Cloudflare, and the email service. The old address shows "we've moved" once Edwin's devices have synced.
   3. Paid Supabase with backups, a separate test project, one practised restore, a security review.
   4. A month with about five people, starting with one. Other currencies only if someone needs them.
4. Decide on sharing with a partner and an opt-in bank connection.

## Ideas not built yet

"Report a problem" button and a short guide for testers.

## Edwin's preferences

- Wants it to feel advanced and well designed, with real automation, not just styling.
- Expects his own look-over: check phone (390px, 360px, 320px) and desktop, in light and dark, before calling something done.
- Cares a lot about privacy: data stays encrypted end to end, and nothing goes to third parties beyond his own Supabase.
- Prefers practical recommendations with a clear pick.
