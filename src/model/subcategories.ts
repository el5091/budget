/* Categories inside a bucket, such as Groceries in Needs. On screen they are "categories"; in the code they are
   subcategories, because Category already means the bucket. An expense keeps the name, so removing one from the
   list changes nothing already logged. */
import { addMonths, monthOf } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import type {
  Collection,
  Expense,
  IsoMonth,
  RecordOf,
  Records,
  Subcategories,
  Subcategory,
} from './types.ts';

export const SUBCATEGORIES_ID = 'cats';
export const SPLIT_BUCKETS = ['needs', 'wants'] as const;
export type SplitBucket = (typeof SPLIT_BUCKETS)[number];
export const isSplitBucket = (key: string): key is SplitBucket => SPLIT_BUCKETS.some((b) => b === key);

/** Where everyone starts. The key ties a guess to it, and survives renaming. */
const STARTING: Record<SplitBucket, Subcategory[]> = {
  needs: [
    { name: 'Housing', key: 'housing' },
    { name: 'Groceries', key: 'groceries' },
    { name: 'Utilities', key: 'utilities' },
    { name: 'Phone & internet', key: 'phone' },
    { name: 'Transport', key: 'transport' },
    { name: 'Health', key: 'health' },
    { name: 'Insurance', key: 'insurance' },
    { name: 'Loan payments', key: 'loans' },
  ],
  wants: [
    { name: 'Dining out', key: 'dining' },
    { name: 'Shopping', key: 'shopping' },
    { name: 'Fun', key: 'fun' },
    { name: 'Subscriptions', key: 'subscriptions' },
    { name: 'Travel', key: 'travel' },
    { name: 'Gifts', key: 'gifts' },
  ],
};
const saved = () => (records.cfg.find((c) => c.id === SUBCATEGORIES_ID) as Subcategories | undefined)?.cats;
export const subcategoriesOf = (bucket: string): Subcategory[] =>
  isSplitBucket(bucket) ? (saved()?.[bucket] ?? STARTING[bucket]) : [];
export const allSubcategories = (): Subcategories => ({
  id: SUBCATEGORIES_ID,
  cats: Object.fromEntries(SPLIT_BUCKETS.map((b) => [b, subcategoriesOf(b)])),
});

/** A category to spread into an expense, left out when there is none. */
export const withSubcategory = (sub: string) => (sub ? { sub } : {});

const USUAL_MONTHS = 3;
export interface Slice {
  /** Empty for expenses without a category. */
  name: string;
  amount: number;
  /** Average of up to three months before; null when there is nothing to compare with. */
  usual: number | null;
}
/** What a bucket was spent on in a month, biggest first; expenses without a category come last. */
export function breakdown(expenses: Expense[], bucket: SplitBucket, month: IsoMonth): Slice[] {
  const inBucket = expenses.filter((e) => e.cat === bucket);
  const first = expenses.reduce((least, e) => (monthOf(e.date) < least ? monthOf(e.date) : least), month);
  const from = [addMonths(month, -USUAL_MONTHS), first].sort()[1]!;
  const before = inBucket.filter((e) => monthOf(e.date) >= from && monthOf(e.date) < month);
  let months = 0;
  for (let m = from; m < month; m = addMonths(m, 1)) {
    months++;
  }
  const totalOf = (list: Expense[]) => roundCents(sumBy(list, (e) => e.amt));
  return groupBy(
    inBucket.filter((e) => monthOf(e.date) === month),
    (e) => e.sub ?? '',
  )
    .map(([name, list]) => ({
      name,
      amount: totalOf(list),
      usual: name && months ? totalOf(before.filter((e) => e.sub === name)) / months : null,
    }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || b.amount - a.amount);
}

type Entry = { collection: Collection; record: RecordOf<Collection> };
/** The expenses and repeating entries to save so that a new name reaches the past too. */
export function renameIn(
  { exp, rec }: Pick<Records, 'exp' | 'rec'>,
  bucket: SplitBucket,
  from: string,
  to: string,
): Entry[] {
  const isNamed = (e: { cat: string; sub?: string }) => e.cat === bucket && e.sub === from;
  return [
    ...exp.filter(isNamed).map((e): Entry => ({ collection: 'exp', record: { ...e, sub: to } })),
    ...rec.flatMap((r): Entry[] =>
      r.kind === 'exp' && isNamed(r.t)
        ? [{ collection: 'rec', record: { ...r, t: { ...r.t, sub: to } } }]
        : [],
    ),
  ];
}
