# Plan: make the app your own

Planned Jan 1, 2027, from `main` at ac678ad. Nothing here is built. Mockups: [customize-mockups.html](customize-mockups.html) (open it in a browser; all numbers are made up).

## In short

Build it in six releases. Each one is useful alone, and the app looks exactly as it does today until someone changes something.

| Order | Release | Parts | Size | Needs |
|---|---|---|---|---|
| 1 | Light or dark, and the start page | 2, 4 | S | – |
| 2 | Colors | 1 | L | 1 |
| 3 | Edit my dashboard: order, hide, width | 5 | L | – |
| 4 | Add cards from other pages | 6 | L | 3 |
| 5 | Starting layouts | 7 | S | 4 |
| 6 | Icons for categories and accounts | 3 | M | – (can go anywhere) |
| later | Build-your-own cards | 8 | XL | 4 |

Size compares the parts with each other: S is a few files and one test suite, M touches several screens, L changes something many screens rely on, XL is a project of its own.

Release 1 goes first because it is small and sets up how a look is saved and shown before the budget opens. Release 2 depends on that. Release 3 does not, so the two can swap.

## What the code says today

These findings shape the plan.

1. **One color does four jobs.** `--v` (vermilion) is the app's main color, the color of Wants, the warning color and the color of debts. It is used 40 times in 18 files. Changing "the main color" today would also repaint Wants and turn warnings teal. It has to become four names first.
2. **Nothing sets `data-theme`.** The rules in `base.css` exist and look complete, but the app always follows the device.
3. **The color system is ready for this.** Every color is a `light-dark()` variable, resolved where it is used. Setting one variable on `<html>` changes light, dark and the always-dark panels together. Setting it from script is allowed by the Content-Security-Policy as it is; nothing needs loosening.
4. **Needs and Investments look alike to people with red-green color blindness.** The difference between today's blue and violet is 1.3 in light and 1.9 in dark, where 8 is the usual minimum. Labels always say which is which, so nothing is unreadable. Part 1 offers a set that fixes it.
5. **Overview is three fixed bands** (`#flow`, `#up`, `#ov`). The first mixes warnings, questions, offers, the checklist, the numbers and the flow chart. They must become separate cards before anything can move.
6. **Some names are traps in settings records.** All `cfg` records share one reader. A `cfg` record with `list`, `needs`, `wants`, `savings`, `invest`, `name`, `by`, `rule`, `backup`, `cats` or `words` at its top level, holding something else, is rejected, and every older app would say "1 entry could not be read". Checked by running `readRecord`. The fields below avoid these names.

## Shared rules

**What is saved.** Two encrypted records in `cfg`, like the other settings:

- `cfg/look`: `{ theme, start, main, colors }`
- `cfg/dash`: `{ cards: [...] }`

The server sees only that the ids `look` and `dash` exist, as it already does for `period` or `targets`. Names, colors, goals and accounts are inside the encrypted part. They are two records so that a color changed on the phone and a layout changed on the computer do not overwrite each other.

**Two devices.** The last change to reach the server wins for the whole record, as everywhere else. Undo puts the previous record back.

**An older app version** ignores both records and shows the standard look. It does not report them, change them or delete them. A new kind of card or color name that a version does not know is skipped on screen and kept in the record.

**Backup and restore** already cover `cfg`. Restoring brings back the look of that day; an older backup without these records leaves the current look alone. Both records, filled completely, go into `EVERYTHING` in `backup_test.py`. "Clear all data" keeps settings, so it keeps the look too; cards about deleted things disappear.

**Before unlocking** the saved look cannot be read, because it is encrypted. A small copy stays on the device (`bt-look:{uid}` in `localStorage`): only the theme, the main color and the start page. No names, no amounts, not the layout. Signing out, erasing, and a session that ends remove it.

**Where it lives.** A new "Look" group in My account, since all settings belong there. Editing the layout happens on Overview itself, with a link from Look.

---

## Part 1: Colors

**What the person sees.** In Look: a main color, one color for each of the four buckets, and one for each category. Tapping one opens a row of checked colors. The change shows everywhere at once, and a toast offers Undo.

- **Checked set.** About 12 to 16 colors, starting from the ones already in `base.css`, each with a light and a dark version.
- **One color, one meaning.** Choosing a color that something else uses trades the two, and says so: "Wants is now green. Groceries is now vermilion." Taxes, deductions and take-home keep their colors, which are not offered to buckets or categories.
- **My own color.** A hue slider, a strength slider and a box for a code. The browser's own color window is not used (design rule: nothing drawn by the browser). The app keeps the hue and moves only the lightness until it reads well in both themes, and shows both results: "Made a little darker so it stays readable." I tried 5,832 colors spread over the whole range; every one could be made readable this way.
- **Too similar.** If two buckets would be hard to tell apart, it says so and suggests the nearest clear color. It does not refuse.
- **Easier to tell apart.** One tap for a bucket set checked for color blindness. A candidate that passes: light `#1649ae #ff4a1c #109d7b #bf64e4`, dark `#1570d1 #ff4a1c #45e77a #ceb5fe` (Needs, Wants, Savings, Investments; smallest difference 13.0 and 14.8).
- **Standard colors** resets everything.

**What never changes.** The warning color and the color of debts stay vermilion. Warnings also always have words, so they never rely on color.

**What gets saved.** `main: 'teal'` and `colors: { needs: 'sky', 'cat:groceries': 'vermilion', 'own:Pets': '#7a5cff' }` in `cfg/look`.

- Names instead of codes, so a color can be fine-tuned later for everyone. A free color is saved as it was asked for and adjusted when shown.
- Category colors are here and not in the category list, so that a trade is one save and cannot arrive half-done.
- Built-in categories are saved by their key. Your own are found through `findNamed`, which knows old names, so a rename keeps its color. If a merge leaves two colors for one category, the current name wins.
- Two categories of your own can already share a color once there are more than 14. That stays as it is.

**Files.**

- `base.css`: split `--v` into `--main` (buttons, focus, selection, caret), `--wants`, `--bad` (warnings, overspending, errors) and `--debt`, plus `--on-main` for text on the main color. Each of the 40 uses is decided by hand.
- `buckets.ts`, `accountTypes.ts`, `chart.ts`, `valueChart.ts`, `yearArt.ts`: use the right new name. `owed.css` has fixed tints made for vermilion; they must follow `--main`.
- New `src/model/palette.ts` (the set, contrast, adjusting, similarity; no page access), `src/model/look.ts` (reading the record, trading), `src/ui/look.ts` (applying and the settings).
- `subcategories.ts`: `categoryColor` looks in the choices first.
- `types.ts`, `validate.ts`: `main` optional text, `colors` a map of text. A color that is neither a known name nor `#rrggbb` is ignored when read. **Never put a saved value into a style without this check.**

**What could go wrong.**

- A missed `--v`, such as a warning that turns teal. So the split is its own commit, with screenshots before and after that must be identical.
- White text on a light main color. `--on-main` picks white or black, whichever reads better; at least one always reaches 4.5. Today's white on vermilion is 3.4, below the usual 4.5. I would leave that as it is for the standard look and hold new colors to 4.5.
- Year in review draws buckets on its own six dark backgrounds. The dark version of every color must be checked against those too. Free colors use the same check.
- Today's light amber (2.7), groceries green (2.9) and gifts green (2.9) are just under 3 against the soft gray background. They are fine on white. Colors on offer must pass both, so those need slightly darker versions.
- Hatched, dashed and gray parts of the charts must stay as they are.

**How to test.** `palette_test.js`: every offered color against every background, all pairs of the standard and "easier" sets, text on main, free colors including yellow, white and black. `look_test.py`: one change seen in the flow chart, Plan, Trends, Accounts and Year in review; trading; undo; rename and merge; a second device; lock; a hostile value in the record; every width, light and dark.

**Depends on** part 2 for the record and the copy on the device.

## Part 2: Light, dark or automatic

**What the person sees.** Three buttons in Look: Automatic (the start), Light, Dark. It changes at once.

**What gets saved.** `theme: 'light' | 'dark'` in `cfg/look`; absent means automatic. Plus the copy on the device.

**How it shows without a flash.** A tiny new file, `look.js`, loaded in the page's head before the stylesheet, reads the copy and sets `data-theme` and the main color. It is a file of our own, so the CSP stays as it is. It must be added to `SHELL` and to the "newest when online" list in `public/sw.js`, with a new `VERSION`.

**Files.** New `src/look.ts` (built as `look.js` by `scripts/build.mjs`), `public/index.html`, `public/sw.js`, `src/ui/look.ts`, `src/app/account.ts` (removing the copy), `types.ts`, `validate.ts`.

**What could go wrong.**

- Something that asks the device instead of the page. Only `base.css` does this today, and it already handles both themes.
- The lock screen and the Add window are always dark on purpose; they stay so.
- Two people on one device: the copy is per account, and `look.js` uses the last one signed in. The sign-in screen stays standard.
- `privacy.html` shares the stylesheet and will keep following the device.

**How to test.** In `look_test.py`: each choice against each device setting, after a reload before unlocking, offline, on a second device, after signing out. The existing `fits` helper switches the device setting; it needs a way to run with a fixed theme too.

**Depends on** nothing.

## Part 3: Icons for categories and accounts

**What the person sees.** A small icon in front of a category or account name in lists, cards, charts and dropdowns. Tap it in Categories, or in an account's edit window, to choose from about 80 emoji in groups, type one of your own, or have none. Built-in categories suggest one (🛒 for Groceries), but nobody gets icons until they turn them on.

**Emoji, not drawn icons.** Emoji need no download, work offline and are on every device. They look a little different on each. A drawn set would match the app better, but it is a set to make or license, and nobody could use their own.

**What gets saved.** `icon` on the account (`acct`) and on the category (`cfg/categories`). An older app keeps the field when it edits either one (checked in the code: both readers and editors keep fields they do not know).

**Files.** `types.ts`, `validate.ts`, new `src/ui/iconPicker.ts`, `subcategorySettings.ts`, `newCategory.ts`, `editDialog.ts` (a new field), `accounts.ts`, `activity.ts`, `breakdown.ts`, `moneyFlow.ts`, `upcoming.ts`, `picker.ts` (drawing the icon beside the option's text, so typing a name still finds it).

**What could go wrong.**

- Text pretending to be an icon. Keep exactly one emoji (`Intl.Segmenter`), refuse anything else, and escape it like all user text.
- Some emoji are several characters long; never cut by length.
- Flags do not show on Windows, so leave them out of the groups.
- Labels in the flow chart are tight at 320px. There the icon goes first and the name is shortened, or the icon is left out.
- Screen readers would read "shopping cart Groceries", so icons are hidden from them.
- Exports and bank matching use names only and must not change.

**How to test.** `icons_test.py`: choosing, removing, typing nonsense, a family emoji, rename and merge, every dropdown by keyboard, chart labels at every width, export unchanged, backup.

**Depends on** nothing.

## Part 4: Start page

**What the person sees.** "Open the app on": Overview, Activity, Plan, Accounts or Invest.

Warnings and questions live on Overview. Someone who starts elsewhere could miss them, so the Overview tab gets a small dot while something there needs an answer, with "1 thing needs you" for screen readers.

**What gets saved.** `start: 'plan'` in `cfg/look`, and the copy on the device, so the right page is chosen before unlocking.

**How it behaves.**

- Only when the app opens without a page in the address. A reload stays where you were, and so does locking and unlocking.
- An unknown page falls back to Overview. My account and a stock's page are not offered.
- First-time setup, and the tour, still go to Overview.
- On a new device the setting arrives after unlocking. Go there once, and only if the person has not tapped anything yet.

**Files.** `router.ts`, `src/ui/look.ts`, `header.css`, `alerts.ts` (the dot).

**What could go wrong.** Back leading to an empty address and then jumping again: replace the address instead of adding one.

**How to test.** In `look_test.py`: opening fresh, reloading, Back, locking, a second device, the dot appearing and going away.

**Depends on** part 2 for the record and the copy. Small enough to go out with it.

## Part 5: Edit my dashboard

**What the person sees.** "Edit my dashboard" at the end of Overview and in Look. It opens an edit mode in place: the heading becomes Edit, with Cancel and Done, Add a card (from part 6 on) and Start over.

- **On a phone** every card shrinks to one row with its name, a handle, ↑, ↓ and ⋯ (width, hide, what to show). Whole cards are too tall to drag on a phone.
- **On a computer** the cards stay in the real grid, dimmed, with the same controls on top.
- **Three ways to move a card:** drag its handle; tap ↑ or ↓; or focus the handle, press Enter, move with the arrow keys, and press Enter to drop or Escape to put it back. Each move is announced ("Coming up, place 3 of 6").
- **Width** snaps to a third, half, two thirds or full. Height follows the content, so nothing is ever cut off. Each card has a smallest width; the flow chart needs at least half.
- **Hidden** cards wait in a list below with a Show button.
- **Done** saves once, with Undo. Cancel drops the changes. **Reset to standard** is always there, also in Look, in case a layout makes Overview hard to use.

**The cards.**

| Card | Holds today | Can be hidden |
|---|---|---|
| Needs your attention | payday question, bill question, alerts | no |
| Your numbers | safe to spend, net worth, the four figures; each can be switched off | yes |
| Where money went | flow chart | yes |
| Coming up | bills and whether accounts can cover them | yes |
| Buckets | the four bars | yes |
| Latest | the last six entries | yes |

**Your numbers stays one card.** In today's layout these numbers stack beside the tall flow chart. A grid that keeps reading order cannot do that with separate cards, and guessing rules would make cards jump in ways nobody could predict. Switching its lines on and off gives the same freedom. Part 6 adds single-number cards for those who want them apart.

**What does not move:** the notice about unreadable entries, the starter checklist and the offers (weekly check-in, year in review, budget by paycheck). They come and go by themselves and can already be dismissed. They stay at the top. (Since Jan 2027 they stand under the numbers, one at a time: see `simplify-plan.md`, release 1.)

**Warnings cannot get lost.** The attention card takes no space when there is nothing to say. It has no Hide button, and a saved layout that lacks it gets it back at the top. If it sits below the first screen and has something to say, a thin line at the top says "1 thing needs you" and jumps to it.

**The grid.** Six columns from 900px wide, two columns from 360px, one below that. On two columns a third or half takes one and the rest take both. Cards fill rows in order and are never pulled forward to fill gaps, so what is read, what is tabbed and what is seen stay in the same order. The last card of a row stretches to its end.

**What gets saved.** `cfg/dash`: `{ cards: [{ c: 'attention', w: 6 }, { c: 'numbers', w: 2, show: ['safe', 'worth'] }, { c: 'latest', w: 3, off: true }] }`. Nothing is saved until the first change, and Reset deletes the record, so those people get later improvements to the standard layout.

- **A card added in a later version** is missing from the saved list, so it shows up once at its standard place. Hidden cards are remembered as hidden, so they do not come back.
- **A card an older version does not know** is skipped and kept in the record when that version saves.
- **Two devices:** if a layout arrives while editing, the draft stays. Done overwrites it, and Undo brings the other one back.
- **One layout for phone and computer.** Two would mean arranging everything twice.

**Files.**

- `public/index.html`: the three bands become cards inside one `#dash`. All ids stay, so drawing code and tests keep working.
- New `src/model/dashboard.ts` (the list of cards, the standard layout, reading and repairing a saved one, rows; no page access), `src/ui/dashboard.ts` (placing the cards), `src/ui/editDashboard.ts` (edit mode), `src/styles/dashboard.css`.
- `render.ts`, `hero.css`, `overview.css`, `upcoming.css`, `weekly.css`, `types.ts`, `validate.ts`.
- Places that assume something is on screen: the alert that scrolls to `#up` (`alerts.ts`), the bill card that gives the focus back to `#sts` (`billCard.ts`), and the tour's first step, which points at `#k-nw` (`tour.ts`). Each needs an answer for when that card is hidden. The alert about a short account should open Coming up in a window then.

**What could go wrong.**

- Dragging on a phone scrolls the page or the other way round. Use pointer events on the handle only (`touch-action: none` there), scroll by itself near the edges, and do not use the browser's own drag and drop, which is unreliable on touch.
- Moving a card loses the cursor or a half-typed amount. Move the real element, only when the order changed, and never while someone types in the payday or bill card.
- Cards change size by the width of the screen today. In a grid they must go by their own width: container queries, and charts redrawn through the existing `ResizeObserver`.
- Large numbers in a narrow card. Test with the long names and huge amounts from the Year in review suite.
- Locking halfway: the draft is dropped and edit mode closes (`onLockScreen`).
- The standard layout changing by accident. Compare screenshots before and after at 320, 360, 390, 768 and 1280.

**How to test.** `dashboard_test.js`: reading, repairing, unknown and missing cards, rows at each width, a broken or huge record. `dashboard_test.py`: moving by mouse, touch and keyboard with the same result; hiding, width, Cancel, Undo, Reset; a warning with its card last; each place above with its card hidden; a second device during editing; lock; offline; every width, light and dark.

**Depends on** nothing, but it rewrites the same part of `index.html` that any new Overview card touches. If setting money aside for big bills is being built, finish that first and add it as a card here.

## Part 6: Cards from other pages

**What the person sees.** "Add a card" opens a list: a savings goal, an account, a watchlist, a category, the net worth chart, investments in all, debts in all, or one number (safe to spend, net worth, left to assign, saved and invested). Then, if needed, which one. It lands at the end, ready to move. Tapping a card later opens the page it came from.

**What gets saved.** One more entry in `cfg/dash`, such as `{ c: 'goal', of: '<its id>', w: 3 }`. Only the id, inside the encrypted part, so the card always shows the current name and amount. A category is saved by key or name, as with colors. The same thing cannot be added twice, and 20 cards is the limit.

**If it is deleted,** the card is not shown. Edit mode says "This goal was deleted" with Remove. Undoing the deletion brings the card back, because the layout was never touched.

**Files.** New `src/ui/cards/`, one small file per kind. `goals.ts` and `accounts.ts` already build their cards as text and can share them. `trends.ts`, `chart.ts` and `valueChart.ts` are tied to fixed ids and must accept any chart. `watchlists.ts` and `investments.ts` need their rows taken out into something both can use.

**What could go wrong.**

- The same id twice on one page, which would break taps and labels. New cards use no fixed ids.
- Two places working out the same number differently. Cards only call the existing functions in `src/model/`.
- Prices: a watchlist card must not ask for prices more often. It uses what is there.
- Past months: most of these are about now. They say so, or hide, as Coming up does.
- New cards hold names and amounts, so each is emptied on lock. One test locks the app and looks for any leftover text in `#dash`.
- Slow redraws with many cards: draw only what is on the dashboard, and only while Overview is open.

**How to test.** `cards_test.py`: each kind matches its own page to the cent; deleting and undoing; renaming; two devices; lock; 20 cards; sizes. The dashboard record in `EVERYTHING` gets one card of each kind.

**Depends on** part 5.

## Part 7: Starting layouts

**What the person sees.** "Start over from…" in edit mode: Standard, Simple, Saver, Investor, Paying off debt. Each shows a small sketch and one sentence. Choosing one fills the draft; nothing is saved until Done.

| Layout | Cards, in order |
|---|---|
| Simple | attention, safe to spend, coming up, latest |
| Saver | attention, your numbers, goals, buckets, net worth chart |
| Investor | attention, investments in all, net worth chart, first watchlist, your numbers |
| Paying off debt | attention, debts in all, each loan and card (up to three), coming up, buckets |

If something is missing (no goal yet), the card becomes an invitation: "Add a goal". First-time setup does not ask about layouts; three steps are enough, and the standard must be good by itself. The checklist can mention it later.

**What gets saved.** The resulting cards, not the layout's name, so changing a layout later never moves anyone's cards.

**Files.** `src/model/dashboard.ts`, `src/ui/editDashboard.ts`.

**What could go wrong.** Losing a layout someone made: it goes through the draft, with Cancel and Undo.

**How to test.** In `dashboard_test.js` and `.py`: each layout with an empty budget, a full one, and no goals, debts or stocks.

**Depends on** part 6.

## Part 8: Build-your-own cards (much later)

A card would be a question with four choices: what to count (spending, income, a balance), which entries (bucket, category, account, words), over what time, and how to show it (number, bars, line). It would take a small, safe question format, which is never code and never a typed formula that runs; one function that answers it from the records; an editor with a live preview; and clear words for what is counted, since refunds, transfers and shared costs make "spent" easy to get wrong. Saved inside `cfg/dash` like other cards. Parts 5 and 6 leave room for it: it would be one more kind of card. Worth starting only when people ask for cards part 6 cannot give.

---

## Build order, and why

1. **Light or dark, and the start page.** Small, wanted, and it proves the record, the copy on the device and `look.js`.
2. **Colors.** First the split of `--v`, with no visible change, then the settings. Main color and buckets can go live before categories if that helps.
3. **Edit my dashboard.** First the standard layout as cards, with no visible change, then edit mode.
4. **Add cards.** Goals, accounts and single numbers first; charts and watchlists after.
5. **Starting layouts.**
6. **Icons.** Independent, so this can fill any gap.

Each release gets its checks in the full test suite, a look at 320, 360, 390 and 1280 in light and dark, and its rules in `CLAUDE.md`. The design rules there change too: "Vermilion is only for…" becomes "the main color is only for…" and "warnings are always vermilion".

## Decisions for the owner

1. **Same look on every device, or light/dark per device?** Suggested: the same everywhere. Automatic already follows each device.
2. **Any color, or only the checked set?** Suggested: both, with your own color adjusted until it is readable.
3. **Can warnings be switched off?** Suggested: no. They can move, and take no space when there is nothing to say.
4. **One layout, or one for the phone and one for the computer?** Suggested: one.
5. **Emoji, or icons drawn for the app?** Suggested: emoji.
6. **Needs and Investments for color-blind people:** offer the clearer set as a choice, or make it the standard for everyone? Suggested: a choice, so nobody's charts change by themselves.
7. **Is the order right?** Suggested: as above. The dashboard could come before colors.

## How the numbers were checked

Contrast is the WCAG ratio, at least 3 for charts and 4.5 for text on buttons, against the plain and soft backgrounds of both themes. Differences between colors are in OKLab, times 100, also as seen with red-blind and green-blind vision; 8 is the minimum aimed for. The bucket sets were checked with a separate tool as well. The handling of unknown fields was checked by running today's `readRecord`. Not checked: real phones, and how the mockups feel to use.
