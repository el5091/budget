/* Made-up entries for someone who is only looking around. */
import { logRepeating } from '../app/repeating.ts';
import { subcategoryGuesser } from '../app/sortWords.ts';
import { addMonths, dayOf, monthOf } from '../lib/dates.ts';
import { $button } from '../lib/dom.ts';
import { newId } from '../lib/numbers.ts';
import { withSubcategory } from '../model/subcategories.ts';
import type { Account, AccountType, Category, Collection, RecordOf } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { saveRecords } from '../state/records.ts';
import type { Entry } from '../state/records.ts';
import { SETUP_ID, setupProgress } from '../state/setupProgress.ts';
import { entryCount } from '../app/recoveryDue.ts';
import { toast } from './toast.ts';

const ACCOUNTS = {
  everyday: ['Everyday checking', 'checking', 2400],
  bills: ['Bills checking', 'checking', 2200],
  savings: ['High-yield savings', 'savings', 8200],
  brokerage: ['Brokerage', 'invest', 14500],
  roth: ['Roth IRA', 'invest', 6100],
  card: ['Rewards card', 'credit', 0],
  car: ['Car loan', 'loan', 9800],
} satisfies Record<string, [name: string, type: AccountType, open: number]>;
type AccountKey = keyof typeof ACCOUNTS;

type SampleExpense = [
  desc: string,
  amt: number,
  cat: Category,
  day: number,
  from: AccountKey,
  to?: AccountKey,
];
const EXPENSES: SampleExpense[] = [
  ['Rent', 1350, 'needs', 1, 'bills'],
  ['Groceries', 164.2, 'needs', 4, 'card'],
  ['Electric bill', 96.4, 'needs', 6, 'bills'],
  ['Phone bill', 65, 'needs', 8, 'bills'],
  ['Car loan payment', 310, 'needs', 10, 'bills', 'car'],
  ['Gas', 48, 'needs', 12, 'card'],
  ['Dinner out', 72.8, 'wants', 7, 'card'],
  ['Concert tickets', 120, 'wants', 9, 'card'],
  ['Coffee', 23.5, 'wants', 11, 'everyday'],
  ['Credit card payment', 380, 'xfer', 14, 'everyday', 'card'],
  ['Transfer to HYSA', 400, 'savings', 2, 'everyday', 'savings'],
  ['Roth IRA contribution', 300, 'invest', 2, 'everyday', 'roth'],
  ['Brokerage auto-invest', 200, 'invest', 16, 'everyday', 'brokerage'],
];
/** The ones that come back next month. */
const BILLS = ['Rent', 'Electric bill', 'Phone bill', 'Car loan payment'];

function buildSample() {
  const entries: { collection: Collection; record: RecordOf<Collection> }[] = [];
  const add = <C extends Collection>(collection: C, fields: Omit<RecordOf<C>, 'id'>) => {
    const record = { ...fields, id: newId() } as RecordOf<C>;
    entries.push({ collection, record });
    return record;
  };
  const current = monthOf(clock.today);
  const last = addMonths(current, -1);
  const lastDay = dayOf(clock.today);
  /** A day of a month, but never in the future. */
  const on = (month: string, day: number) =>
    `${month}-${String(Math.min(day, month === current ? lastDay : 28)).padStart(2, '0')}`;

  const ids = Object.fromEntries(
    Object.entries(ACCOUNTS).map(([key, [name, type, open]]) => {
      const fields: Omit<Account, 'id'> = { name, type, open };
      return [key, add('acct', fields).id];
    }),
  ) as Record<AccountKey, string>;

  const guess = subcategoryGuesser();
  for (const month of [last, current]) {
    for (const [day, to] of [
      [1, ids.everyday],
      [15, ids.bills],
    ] as const) {
      if (month === last || day <= lastDay) {
        add('pay', {
          date: on(month, day),
          src: 'Employer payroll',
          gross: 3100,
          tax: 522.6,
          ded: 220,
          net: 2357.4,
          to,
        });
      }
    }
    for (const [desc, amt, cat, day, from, to] of EXPENSES) {
      add('exp', {
        date: on(month, day),
        desc,
        amt,
        cat,
        ...withSubcategory(guess(desc, cat)),
        from: ids[from],
        to: to ? ids[to] : '',
      });
    }
  }
  add('rec', {
    kind: 'exp',
    freq: 'monthly',
    start: on(last, 3),
    day: 3,
    active: true,
    t: { desc: 'Netflix', amt: 15.49, cat: 'wants', sub: 'Subscriptions', from: ids.card, to: '' },
  });
  const next = addMonths(current, 1);
  for (const [desc, amt, cat, day, from, to] of EXPENSES.filter(([name]) => BILLS.includes(name))) {
    add('rec', {
      kind: 'exp',
      freq: 'monthly',
      start: `${next}-${String(day).padStart(2, '0')}`,
      day,
      active: true,
      t: { desc, amt, cat, ...withSubcategory(guess(desc, cat)), from: ids[from], to: to ? ids[to] : '' },
    });
  }
  add('goal', { name: 'Emergency fund', amt: 10000, acct: ids.savings, rank: 1 });
  add('goal', { name: 'Summer trip', amt: 1800, acct: ids.savings, rank: 2 });
  add('owed', { who: 'Marcus', amt: 60, date: on(current, 5), note: 'Concert ticket', paid: false });
  add('owed', { who: 'Jess', amt: 35, date: on(last, 20), note: 'Dinner split', paid: false });
  add('owed', {
    who: 'Sam',
    amt: 200,
    date: on(last, 2),
    note: 'Moving truck',
    paid: true,
    paidDate: on(last, 18),
    to: ids.everyday,
  });
  return entries;
}

/** Notes how many entries are made up: those are nothing to lose. */
const asSample = (sample: number): Entry => ({
  collection: 'cfg',
  record: { ...setupProgress(), sample, id: SETUP_ID },
});
export function initSampleData() {
  const button = $button('#sample');
  button.addEventListener('click', async () => {
    button.disabled = true;
    const entries = buildSample();
    const { since } = setupProgress();
    await saveRecords(since ? [...entries, asSample(entries.length)] : entries);
    await logRepeating();
    if (since) {
      await saveRecords([asSample(entryCount())]);
    }
    button.disabled = false;
    toast('Sample data loaded — clear it any time in My account');
  });
}
