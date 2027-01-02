# Plan: make the app simpler and less intimidating

Planned Jan 1, 2027, from `main` at ac678ad, and updated the same day with the agreed order. What people see below was counted in that version, before the dashboard. The sketches are rough and every number in them is made up.

## Where this stands

The releases keep the numbers they have further down. This is the order they go in:

| Order | What | Release | State on Jan 2, 2027 |
|---|---|---|---|
| 1 | Customizable dashboard | 8 | Live |
| 2 | Consistent styling, with the plainer words | 4, and two cuts from 5 and 7 | Live (c7acf67) |
| 3 | Fair numbers before the next paycheck | 2 | Live |
| 4 | The answer first, one question at a time | 1 | Live |
| 5 | A short Add window | 3 | Live |
| – | *Two or three people try it* | | |
| 6 | A two-question start | 5 | **Built on this branch, not published** |
| 7 | What you use | 6 | Not started |
| 8 | Tidy Plan, Invest and My account | 7 | Not started |
| | Free and paid | | On hold |

**Still the owner's to answer:** whether saved plans are used, and typed share prices for testers. See "Decisions for the owner".

## In short

The features are not the problem. **The app shows all of them to everyone, from the first minute, at the same volume.** Three things hurt most:

1. The one number people open the app for is pushed down by questions and offers.
2. Early in a month, the app can say you failed when you did not.
3. The Add window shows 21 things to tap or fill in, and two are needed.

The fix is to show less until it matters, not to rebuild. I suggest eight releases. Releases 1 and 2 would help the most, also for someone who already uses everything. Almost nothing is deleted.

On free and paid: **not now.** Keep it all free, learn from about five people first, and settle only what can never be charged for.

## How I looked

I ran the built app with the stand-in server at phone size (390 × 844) as two made-up people:

- **A newcomer**: signed up, went through setup, added a first expense, and came back over the first week, including payday.
- **Someone with 8 months of entries**: 259 records, with six accounts, two stocks, goals, IOUs and repeating bills.

I counted what was on screen. "Controls" are boxes, menus, checkboxes, buttons and links. I did not watch real people, so the order below is my judgment. "How to know it worked" at the end says how to check it.

| Screen | Controls | Amounts and percents | Length in phone screens |
|---|---|---|---|
| Overview, first day | 16 | 13, mostly $0 | 2.7 |
| Overview, after 8 months | 25 | 41 | 4.6 |
| Activity | 27 | 17 | 2.1 |
| Plan, This month | 30 | 29 | 3.0 |
| Accounts | 16 | 28 | 2.7 |
| Invest | 19 | 39 | 2.7 |
| My account | 24 | 0 | 4.0 |
| Add, Expense | 21 | 0 | 1.0 |

From Activity down, the numbers are for the person with 8 months, except Add, which is the newcomer's.

## What makes it feel complicated, worst first

### 1. The answer is below the questions

![Overview today and as a sketch](simplify/overview.png)

Overview can stack a payday question, a bill question, warnings, Year in review, the weekly check-in, "Budget by paycheck?" and the checklist, all above the numbers.

- First day: "Safe to spend" starts just under the first screen. (The sketch shows a higher number because the card is not entered yet.)
- Payday in the first week: it is on the second screen.
- After 8 months: it is **two full screens down**. That was January 13, when four offers and a bill met, so it is a bad day, not every day. But nothing limits the pile.

"Budget by paycheck?" is the first thing a newcomer reads on Overview, before they have entered a single expense. It is a good feature asked about far too early.

### 2. It says "over" when you are not

The test person is paid every two weeks, and one of January's two checks had arrived. Rent was paid. On the same day, for the same budget:

- Plan: **"$779 over target"** for Needs.
- Overview: **Safe to spend $0**, with $16,609 in checking.
- Warnings: **none**, because those count the second check, due January 22.

Plan and Safe to spend only count pay that has arrived. This was a careful choice, and it is right when nothing is known about the next check. When a paycheck is scheduled, it makes a normal month look like a failure every time rent comes first. The newcomer gets a version of it too: after four small purchases and before the first check, "Left to assign" is a red −$146.

Feeling judged is a stronger reason to stop using a budget app than having too many buttons. So this ranks above the Add window.

### 3. Adding one coffee looks like a tax form

![The Add window today and as a sketch](simplify/add.png)

Seven tabs, four boxes, five menus and two checkboxes. Only the description and the amount are needed. The app already guessed Wants, Dining out, today and Checking correctly.

- "In one line" and "Description" are two ways to say the same thing, one above the other.
- "Pays down (optional)" shows for every purchase as soon as you have a credit card.
- "Paycheck" and "Money in" are separate tabs, so people must know the difference before they can start.
- The Paycheck tab opens with gross, taxes, deductions and take-home. Most people know one of these.

### 4. Eleven screens before the app

![Starting today and as a sketch](simplify/start.png)

After "Create your account" come: account, passphrase, three setup steps, recovery key, and a five-step tour. That is 17 boxes, 6 menus and 2 checkboxes, if nothing is skipped. It includes two different secrets with the same strict rules, then a request to type the second one again for a third secret.

The tour explains five places nobody needs yet. Setup asks how to split pay in percent before the person has seen what the four groups are for.

### 5. Every feature is always there

IOUs, stocks, plans for single paychecks, saved plans, payday budgets, sorting words and category ties are on screen for people who will never use them. Invest takes one of five tabs. The large orange "Owed to me" block sits under every account list, also at $0.

### 6. Its own vocabulary

A newcomer meets these in the first ten minutes: buckets, targets, left to assign, allocated, usual plan, gross, IOU, account password, passphrase, recovery key, encrypted · synced. Some things also have two names ("Log it" opens from "Add"; "Money in" contains "Paychecks").

### 7. The same thing shown twice

- Plan: a donut, and under it four bars with the same four amounts.
- Overview: four bars again, plus "Spent and allocated", plus the flow chart.
- Invest: totals, a chart, mix, facts, "Did you know?", biggest movers and news on one page.
- Plan mixes *how am I doing* with *change my settings* (percentages, budget dates, saved plans) in one scroll.

One smaller thing: without a price key, Invest tells people to set `TWELVEDATA_KEY` and read the README. That is a note for whoever runs the app, not for its users.

## What to do

Sizes as in the customize plan: **S** is a few files and one test suite, **M** touches several screens, **L** changes something many screens rely on.

| Release | | Fixes | Size | State |
|---|---|---|---|---|
| 1 | The answer first, one question at a time | 1 | M | Built, not published |
| 2 | Fair numbers before the next paycheck | 2 | M | Live |
| 3 | A short Add window | 3 | M | Built, not published |
| 4 | Plainer words | 6 | S | Live, with the styling |
| 5 | A two-question start | 4 | M | Built, not published |
| 6 | What you use | 5 | L | |
| 7 | Tidy Plan, Invest and My account | 7 | M | The donut is gone |
| 8 | Arrange your dashboard (the customize plan) | | L | Live |

The numbers are names, not the order. The order is in "Where this stands".

Each can go live alone. None changes saved entries.

### 1. The answer first, one question at a time

*Built on Jan 2, 2027. Real screens of made-up budgets, before and after:*

![Overview before and after, with questions waiting](simplify/release1.png)

| At 390 px | Safe to spend ends at | Length in phone screens | Controls |
|---|---|---|---|
| First day, one account and a paycheck on its way | 966 → 248 px | 2.8 → 1.4 | 16 → 8 |
| Three questions waiting | 2,174 → 352 px | 5.4 → 3.3 | 30 → 10 |
| Eight months of entries, one question | 1,812 → 324 px | 4.7 → 3.1 | 25 → 10 |

*What was decided while building:*

- *Questions and warnings share one card, which can be moved but never hidden. Offers follow the numbers card wherever it goes. Without it they come last.*
- *A question can be put off with Later, so one that cannot be answered yet does not block the others.*
- *Offer order: what gets a budget going (an account, a paycheck, an expense), then year, week, budget by paycheck, and last the other steps, such as the recovery key and a backup. The plan had the whole checklist first, but then someone who leaves the key for later would never see the rest.*
- *Coming up stays on the first day, since it is where bills are added. "Simple" is not the layout for new people yet.*

- **Questions shrink to one line:** "Payday: how much came in?" with a button that opens today's card. At most one shows, with "2 more" beside it. They stay above the number because the number depends on them.
- **Warnings stay as they are**, always visible. They are rare and already short.
- **Offers move below the number, one at a time**, as one line: checklist, then year, then week. Dismissing one does not bring up the next until another day.
- **"Budget by paycheck?" waits** until two paychecks have been logged.
- **The checklist becomes one "Next" line** with the next step only.
- **Empty things stay hidden:** no gray flow chart, no row of $0, no "Saved + invested —" until there is something to show.

### 2. Fair numbers before the next paycheck

*Live: `src/model/payAhead.ts`. It follows the suggestion below, including the spread over the days left.*

- Plan, Overview and Safe to spend count paychecks that are scheduled in this budget, as the warnings already do. Amounts that include one say "about", with "Counts the paycheck due Jan 22".
- When the size of a check is not known, keep today's careful way, but say "waiting for your next paycheck" instead of "over".
- Safe to spend must not hand out the whole month before the next check. Suggested: what is left of the plan, spread over the days left in the month, times the days until payday. In the example: $1,170 left, 19 days, 9 until payday, so about $554 instead of $0. The cash sum stays as it is, and the lower of the two still wins.
- Red only for what is really over, or will be.

This changes the app's most important number, so it needs its own examples worked out by hand in `safe_test.js` before any screen changes. Someone who prefers the strict count could keep it as a choice in Plan; I would not build that unless asked.

### 3. A short Add window

*Built on Jan 2, 2027. Real screens of a made-up budget, before and after:*

![The Add window before and after](simplify/release3.png)

| | Before | After |
|---|---|---|
| Things to tap or fill in, Expense | 21 | 11 |
| Income, a paycheck | 18 | 12 |
| Taps for a coffee, in two boxes | 4 | 4 |
| Taps for a coffee, as one line | 3 | 3 |
| Taps for a bill, from Coming up | 4 | 4 |
| Taps for a bill, from + Add | 6 | 7 |
| Taps for a dinner split with one person | 6 | 7 |
| Taps for a shop the app does not know | 4 | 5 |

*It does not save taps. It saves reading. With "More options" left open, a bill and a split dinner take 6 again.*

*What was decided while building:*

- *Income starts with Paycheck and has "Other money in" beside it, instead of a tick "It's my paycheck". What was typed moves along when switching. Its details are under "More options" like everywhere else, so there is one name for it.*
- *"Is it a need or a want?" has to be answered. Before, an unknown shop silently went where the last expense did.*
- *A plain number in the first box is only an amount after something known: "coffee 4" yes, "Route 66" no.*
- *"Pays down" shows once there is a loan, not only for its payment: the app cannot tell the first payment from any other expense.*

- **Two boxes, one line, one button.** What, how much, then "Wants · Dining out · Today · from Checking" with Change.
- The "what" box also understands a whole line ("coffee 4.50 yesterday"), so the separate box goes. Nothing is lost.
- **More options** holds date, account, repeat, refund and splitting. It stays open for people who leave it open, per device.
- If the app cannot guess, it asks that one thing: "Is this a need or a want?"
- "Pays down" shows only for a loan payment or when the same entry had it before. Card payments have the Transfer tab.
- **Tabs:** Expense, Income, Transfer, More (account, stock, owed to me). Income is one tab: take-home, where it went, and "It's my paycheck", with taxes and deductions under "Add details". Underneath, paychecks and other income stay different, as they must.

### 4. Plainer words

*Live, with the styling work. The words in the app now are the ones that count; the table is what was suggested.*

| Now | Suggested |
|---|---|
| Log it | Add |
| Buckets | no name at all: "Needs, Wants, Savings, Investments", or "kind" in a form |
| Buckets vs. targets | This month |
| Usual plan | How you split your pay |
| Left to assign | Left this month |
| Spent and allocated | Spent and saved |
| Net worth across accounts | What you have, minus what you owe |
| From balances (flow chart) | From money you already had |
| Gross / Deductions | Before taxes / Taken out for benefits |
| IOU | Owed to me |
| Pays down | Which card or loan does this pay? |
| Account password / Passphrase | Sign-in password / Budget passphrase |
| Encrypted · synced | Saved (the detail stays in My account) |
| Sorting words | Shops to recognise |

Only what people read changes. Names in the code and in saved records stay. The guide being written elsewhere should use the same words, so agree on this table first.

### 5. A two-question start

*Built on Jan 2, 2027. Real screens of a made-up budget, before and after:*

![Signing up before and after](simplify/release5.png)

| Until the app, with nothing skipped | Before | After |
|---|---|---|
| Screens | 6 | 4 |
| Boxes, menus and checkboxes | 25 | 9 |
| Taps, filling in only what is needed | 13 | 11 |

*What was decided while building:*

- *The account is called Checking and the paycheck varies, so the app asks on payday. Both can be changed afterwards.*
- *The steps after it: savings, cards and loans first, because a card that is missing makes "Safe to spend" too high. Then an expense, the split, a backup. Someone with one account taps ×, and only that step goes.*
- *The recovery key goes before every other offer once it is asked for, and has no ×. So the weekly check-in and the year in review are not offered until there is a key. Both stay in My account.*
- *Sample entries do not count toward the five.*
- *New people still get the Standard layout of Overview. Simple was not part of what was decided.*

1. How much is in the account you spend from?
2. When is your next payday, how often, and about how much?

Then the real Overview, with a real number on it. Savings, cards, loans and the split come later as "Next" lines. The split starts at 50 / 30 / 10 / 10, as today, and says so when it is first shown. "I have a backup to restore" stays on the first step. The tour goes (it is gone already); "Next" and the guide replace it.

**The recovery key moves, it does not get weaker.** Ask after five entries or three days, when there is something to lose. From then on it stays as the "Next" line until done, and cannot be hidden. Until then, the passphrase screen says plainly that nobody can reset it. This is a real trade: someone who forgets it in the first days starts over. The owner agreed to it.

Two secrets remain. One could do both jobs (some password managers work this way), but that redesigns sign-in, reset and the protection of the key. It belongs in the security review, not here.

### 6. What you use

A new group in My account with switches: Savings goals, Investments, Owed to me, Budget by payday, A plan for each paycheck, Check-ins. New people start with goals and check-ins on.

- **Off means hidden, never deleted**, and no total changes. Shares still count in their account. Someone who owes you still counts where it does today. Security, backup, export, import, transfers and repeating entries have no switch.
- **People who use the app today keep everything on.** No saved setting means all on. The setting is written only when a new budget is set up, or when someone flips a switch.
- **Using something turns it on.** Restoring a backup with stocks, or picking "Stock" under Add → More, shows Invest. So nothing is ever "missing": More always lists everything.
- If something off still affects a number, that number says so and links to the switch.
- Turning off payday budgets goes back to months, and says so, because that one changes how things are grouped.

**How it is saved:** one encrypted record, `cfg/parts`, as `{ use: { invest: true, owed: false } }`. I ran this through today's `readRecord`: it is accepted and kept unchanged, so an older app ignores it and shows everything. It goes into `EVERYTHING` in `backup_test.py`.

**Why L:** each feature appears in several places (tabs, Add, alerts, tour, edit windows). One function, `isUsed('invest')`, must decide for all of them.

### 7. Tidy Plan, Invest and My account

- **Plan:** first how you are doing, then "Change how you split your pay" opens the percentages, budget dates and saved plans.
- **My account (done, Jan 2):** four tabs like Plan's: Account, Look, Your data, Help. Each is at most half as long as the page was. Backup is at the top of Your data. "What you use" still has to find its place there.
- **Accounts:** "Owed to me" shows only when someone owes you, or it is switched on, and is not a full orange block. (Its style belongs to the consistency work.)

**What I would cut:**

| Cut | Why | What is lost |
|---|---|---|
| The donut on Plan (done) | The bars under it say the same, more precisely | A picture |
| The tour (done) | Explains places before they matter | Nothing |
| "Did you know?" on Invest | Not about your money | A tip |
| "Moving the most" on Invest | Repeats the list and the news | A shortcut |
| General news on Invest | Keep it on each stock's page | One list |
| Saved plans | See below | Possibly something in use |

Saved plans, as named sets to reuse for paychecks, are the one real feature I doubt. If they are in use, keep them behind "A plan for each paycheck". Only the owner knows.

Not to cut: the flow chart. It is the most distinctive thing here. It just should not be the third thing a newcomer sees.

## How this fits the plan for colors and dashboards

They answer different questions. **What you use** decides which features exist for you. **Edit my dashboard** decides where their cards sit.

- The dashboard came first, so releases 1 and 6 build on its cards.
- **A feature that is off offers no card.** Turning it on offers its card; it does not rearrange anything. What happens to a card someone already placed when they turn its feature off is still to be worked out in release 6. Suggested: hide it, keep its place.
- **Offers go below the main number** (release 1, built).
- **Its Simple layout** (attention, safe to spend, coming up, latest) **can become what new people get**, in release 5. No saved layout means Standard today, so a new budget would have to save Simple when it is set up. People already here keep what they have.
- Setting money aside for big bills is on `main` as well, so releases 1 and 3 no longer wait for it. Its question, if it has one, joins the single line.

## Free and paid: a thought, not a decision

*On hold. The note on share prices for testers below still matters before anyone is invited.*

### What must always be free

Everything that makes the data yours: every entry you made, reading and editing it, sync, backup, restore, export, deleting, encryption, recovery key, device unlock, and bank file import, which is the way in. Someone who stops paying must keep everything and be able to leave with it.

### What could be either

| | Reason |
|---|---|
| **Could be paid:** share prices, past-price charts, news | They cost money for every user, and the server can really check |
| **Could be paid, weakly:** year in review, extra colors, more than one dashboard | Nice to have, but only the honor system protects them |
| **Would rather keep free:** goals, IOUs, payday budgets, alerts, PDF import | They are why someone would choose this app |

Limits such as "three accounts" are common elsewhere. I would avoid them: they make the app feel worse, and here they are easy to bypass.

### What others charge

Read on each company's own page on Jan 1, 2027, except where noted.

| App | Price | Free plan |
|---|---|---|
| [YNAB](https://www.ynab.com/pricing) | $14.99 a month or $109 a year | No, 34-day trial |
| [Monarch](https://www.monarch.com/pricing) | Core $14.99 a month or $99.99 a year; Plus $199.99 a year | No, one-week trial |
| [Copilot](https://www.copilot.money/pricing) | $109 a year, shown as a limited offer instead of $119. The monthly price is unclear: other sites say $13 | No |
| [PocketGuard](https://www.pocketguard.com/pricing) | $12.99 a month, $74.99 a year, or $149.99 once | No, 7-day trial |
| [Goodbudget](http://goodbudget.com/signup) | $10 a month or $80 a year | Yes: 20 envelopes, 1 account, 2 devices, 1 year |
| [EveryDollar](https://www.ramseysolutions.com/money/everydollar) | $17.99 a month or $79.99 a year | Yes, without bank connection or export |
| [Lunch Money](https://lunchmoney.app/pricing) | $10 a month, or choose from $60 a year | No, 30-day trial |
| [Actual Budget](https://actualbudget.org/docs/install/pikapods) | Free, open source; hosting about $1.50 a month (as of Nov 2025) | Yes |

Most of the dearer ones include automatic bank connections, which this app does not have. Actual is the closest relative: private, works offline, and free. So a fair price here would sit well below $80. I use $40 a year for the sums below.

### What it would cost to run

| | Per month | Source |
|---|---|---|
| Supabase Pro: no pausing, daily backups kept 7 days | from $25 | [supabase.com](https://supabase.com/pricing.md) |
| Email: up to 3,000 a month, 100 a day | $0, then $20 | [resend.com](https://resend.com/pricing) |
| Web address | about $1 | my estimate |
| **Without share prices** | **about $26** | |
| Twelve Data for an app with users | $149, or $124 paid yearly | [twelvedata.com](https://twelvedata.com/pricing-business.md) |
| Possible extra for showing US share prices to others | from $2,400 a year | same page; ask whether it applies |
| Finnhub for an app with users | not published; ask | its page could not be read in full |
| **With share prices** | **about $175 to $375** | |

Twelve Data says plainly that its free plan is [not for an app other people use](https://support.twelvedata.com/en/articles/18932660-how-you-can-use-the-data). So **before the first tester joins, Invest needs typed prices for everyone but the owner, or a paid plan.** The "What you use" switch is not enough: the `prices` function itself must refuse other accounts. This is needed even if nothing is ever sold.

Crypto prices come from Coinbase; its terms for other users still need checking.

Selling through a company that acts as the seller and handles sales tax, such as [Paddle](https://www.paddle.com/pricing), costs 5% + 50¢ per sale. Of $40, $37.50 is left. That means:

- about **9 paying people** to cover $26 a month
- about **56** to cover $175, and **120** to cover $375

If 3 in 100 users paid, which is a guess, 9 payers would mean about 300 users. These sums pay nobody for their time. Avoid Lemon Squeezy, which [stops processing payments on March 31, 2027](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy).

### What it would need

- **Payments:** a checkout page on the seller's site. Income tax on what is earned is still the owner's own to report.
- **A way to check:** the seller tells Supabase "this account is paid until this date", and the app reads that one date. Supabase learns who pays, and the seller learns an email and a card. Neither learns what anyone tracks or uses. `privacy.html` must say so.
- **An honest lock:** the code is public and runs on the person's device, so any lock inside the app can be removed. Only what the server provides can really be held back: prices and sync. I would accept that and not fight it.
- **Support:** refunds, failed cards, "I lost my passphrase" from people who paid. This is the largest cost, and it is time.
- **Terms,** and a license for the code. The repository has none, so others may read the code but have no stated right to reuse it.

### Is it worth it now?

**No.** With no outside users, charging adds weeks of work and a duty to strangers, to earn back about $26 a month. It also puts a wall in front of the thing that is missing, which is people trying it. And it would make the app more complicated.

Look again when about 20 people have used it for two months and some ask for things that cost money. Then I would start with one optional yearly "supporter" price that includes share prices, and everything else free.

## Decisions for the owner

Decided:

1. **The short Add window is for everyone** (Jan 1, 2027). "More options" stays open for people who leave it open.
2. **New people are asked for the recovery key later**, after five entries or three days. Built with the two-question start (release 5). People who were here before are not asked differently.
3. Coming paychecks count in Plan and Safe to spend. No more "buckets", no donut, no tour, and an Add window that follows light or dark. Free and paid is on hold.

Still open:

1. **Do you use saved plans?** If not, they can go. Needed before release 7.
2. **Share prices for testers:** typed by hand, or pay for a plan? Suggested: by hand. Needed before the first tester.

The smaller cuts on Invest were not answered one by one. They can be looked at when their release comes up.

## How to know it worked

Ask two or three people who have never seen it, on their own phone with made-up numbers, once after release 3 and again after 5:

- How long until the first expense is in? Aim for under three minutes from opening the app. Today's time is not known.
- "How much can you still spend?" They should find it without scrolling.
- "What does this word mean?" for each word in the table.

And by machine, in the test suite: Safe to spend is inside the first screen at 390 and 360 with every card waiting at once; nobody on schedule sees "over"; the Add window shows at most ten controls; a budget without `cfg/parts` shows every feature.

## Not checked

Real phones, real newcomers, the sketches in dark mode or at 320px, and desktop. The sizes are estimates. Prices change, and were read once.
