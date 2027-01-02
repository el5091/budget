# Next: plainer words, tidier Plan and Invest, and "What you use"

Written Jan 2, 2027, from the live version (`9a08a89`). It takes over sections 4, 6 and 7 of `simplify-plan.md`. **The words are live (section 1) and the tabs are built (section 2). Section 3 is not approved yet.** Sketches: `simplify/next-sketch.png`.

## Order

1. **Plainer words** (small). The other two then use the new words from the start.
2. **Tidier Plan and Invest** (medium). What gets cut or moved here needs no switch later.
3. **What you use** (large). It touches every page, so it comes last.

Each goes live by itself, after its own full test run, pictures and the owner's OK.

## 1. Plainer words

Most were changed with the styling work. These are left:

| Now | Suggested | Where |
|---|---|---|
| Gross | Pay before taxes ("Before taxes" in the chart and the list) | Add, edit, payday question, Activity |
| Deductions | Other amounts taken out ("taken out" in lists) | same; the line under it says "health insurance, 401(k)" |
| IOU, Add IOU, Edit IOU | Money owed to me; Add money owed; Edit money owed | Accounts, Add → More |
| Outstanding | Still owed to you | Accounts |
| Pays down | Pays off; in sentences "a payment on", since a payment rarely pays all of it | expense and repeating forms |
| Target, over target, Target hit | Plan, over plan, Plan met | Plan, Overview, steps |
| Targets plan $X of $Y take-home | All $X of your take-home is planned / $X of $Y planned | Plan |
| Unassigned (flow chart) | Not spent yet (it is what is left of take-home, planned or not) | Overview |
| Account password | Sign-in password | sign-in, My account |
| Messages that name `TWELVEDATA_KEY`, Supabase or the README | "Charts of past prices are not set up yet." | Invest |

**Stay as they are:** Take-home, Net worth, Passphrase, Recovery key, Dividends, Transfer. They are the usual words, or there is no clearer one.

Only what people read changes: names in the code, saved records and the columns of the CSV export stay, so old backups and spreadsheets keep working. The app still reads "IOU" in search. The old words go into `OLD_WORDS` in `consistency_test.py`, so they cannot come back. The guide changes along. Longer words must fit at 320 px.

## 2. Tidier Plan and Invest

**Plan: a fourth tab.** *This month · Split · Goals · Trends.*
- *This month* only says how you are doing: the four bars, big bills, where it went. About 3.0 phone screens become about 1.7.
- *Split* holds what you set: percentages, how long each budget runs, each paycheck's own split, saved plans.
- "Change your split" under the bars goes there, as do all links that open those settings today (steps, alerts, offers).

**Invest: three tabs,** instead of one page of about three screens. *Your shares · Watching · More.*
- *Your shares:* worth, chart, list. The sort menu and its direction share one line.
- *Watching:* watchlists. Opens by itself for someone who follows stocks but owns none.
- *More:* your mix, good to know, news.
- **Cut:** "Did you know?" (not about your money) and "Moving the most" (the list, sorted by today, says the same).

Nothing saved changes. Risk: links and tests that expect everything on one page.

## 3. What you use

On/Off for five things, under **My account → Look**:

| Switch | Off hides |
|---|---|
| Investments | the Invest tab, stock in Add, its cards and alerts |
| Savings goals | Goals in Plan, goal cards |
| Money owed to me | its block on Accounts, its form, "Split it" on an expense |
| A plan for each paycheck | the paycheck cards and saved plans under Split |
| Weekly check-in | its offer on Sundays (replaces today's Turn off button) |

Rules:
- **Off hides, never deletes, and no total changes.** Shares still count in their account and keep following the market. "Investments" as one of the four kinds of spending stays.
- **Everyone here today keeps everything on.** New people start with Investments, Money owed to me and A plan for each paycheck off.
- **It comes back when used:** importing from a broker, restoring a backup with stocks, or choosing it under Add → More, which always lists everything.
- **Turning off something with entries says so first:** "2 people still owe you $95. That stays saved."
- **Overview cards** of something off are hidden and keep their place.
- **No switch for** payday budgets (already a choice under Split), security, backup, import, export, transfers and repeating entries.

Saved as one encrypted record, `cfg/parts`; no record means all on. One function, `isUsed(part)`, decides everywhere. To settle while building: a second device on an older version, the start page being a hidden tab, and someone who turns something off while its window is open.

## Choices for the owner

1. The words in the table: fine, or other ones?
2. Are saved plans (a split saved under a name, to reuse on a paycheck) in use? If not, they go.
3. May "Did you know?" and "Moving the most" go?
