/* Categories inside a bucket, such as Groceries in Needs. On screen they are "categories"; in the code they are
   subcategories, because Category already means the bucket. An entry keeps the name it was saved with, and the list
   remembers old names. So renaming changes one small record: rewriting every past expense could undo what another
   device did to them meanwhile. */
import { addMonths, monthOf } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import type { Expense, IsoMonth, Subcategories, Subcategory } from './types.ts';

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
const everyOne = (bucket: string): Subcategory[] =>
  isSplitBucket(bucket) ? (saved()?.[bucket] ?? STARTING[bucket]) : [];
/** The categories to choose from. */
export const subcategoriesOf = (bucket: string) => everyOne(bucket).filter((s) => !s.gone);

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The one called this now, or else the one that used to be. */
const findNamed = (list: Subcategory[], name: string) =>
  list.find((s) => isSame(s.name, name)) ?? list.find((s) => s.was?.some((old) => isSame(old, name)));
/** What an entry's category is called today; empty when it has none. */
export const subcategoryName = ({ cat, sub }: { cat: string; sub?: string }) =>
  sub ? (findNamed(everyOne(cat), sub)?.name ?? sub) : '';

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
    subcategoryName,
  )
    .map(([name, list]) => ({
      name,
      amount: totalOf(list),
      usual: name && months ? totalOf(before.filter((e) => subcategoryName(e) === name)) / months : null,
    }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || b.amount - a.amount);
}

/** A changed list to save and what was done, or why not; empty when there is nothing to do. */
export interface ListChange {
  list?: Subcategories;
  done?: string;
  problem?: string;
}
const withList = (bucket: SplitBucket, list: Subcategory[]): Subcategories => ({
  id: SUBCATEGORIES_ID,
  cats: { ...Object.fromEntries(SPLIT_BUCKETS.map((b) => [b, everyOne(b)])), [bucket]: list },
});
/** An old name still belongs to entries of the renamed one, so it cannot be given to another. */
const takenBy = (owner: Subcategory, name: string): ListChange => ({
  problem: `${owner.was!.find((old) => isSame(old, name))} is now called ${owner.name}`,
});

export function addCategory(bucket: SplitBucket, name: string): ListChange {
  const list = everyOne(bucket);
  const owner = findNamed(list, name);
  if (!owner) {
    return { list: withList(bucket, [...list, { name }]), done: `${name} added` };
  }
  if (!isSame(owner.name, name)) {
    return takenBy(owner, name);
  }
  if (!owner.gone) {
    return { problem: `You already have ${owner.name}` };
  }
  const { gone: _gone, ...back } = owner;
  return { list: withList(bucket, [...list.filter((s) => s !== owner), back]), done: `${owner.name} added` };
}
export function removeCategory(bucket: SplitBucket, name: string): ListChange {
  const list = everyOne(bucket).map((s): Subcategory => (s.name === name ? { ...s, gone: true } : s));
  return { list: withList(bucket, list), done: `${name} removed. Past expenses keep it` };
}
/** Taking the name of another one merges the two. */
export function renameCategory(bucket: SplitBucket, from: string, to: string): ListChange {
  const list = everyOne(bucket);
  const old = list.find((s) => s.name === from);
  if (!old || !to || to === from) {
    return {};
  }
  const owner = findNamed(list, to);
  if (owner && owner !== old && !isSame(owner.name, to)) {
    return takenBy(owner, to);
  }
  const twin = owner === old ? undefined : owner;
  const isMerge = !!twin && !twin.gone;
  const kept = isMerge ? twin : old;
  const name = isMerge ? twin.name : to;
  const was = [...new Set([...(twin?.was ?? []), ...(old.was ?? []), old.name])].filter((n) => n !== name);
  const next = list
    .filter((s) => s === kept || (s !== old && s !== twin))
    .map((s) => (s === kept ? { ...s, name, was } : s));
  return {
    list: withList(bucket, next),
    done: isMerge ? `${from} merged into ${name}` : `Renamed to ${name}`,
  };
}
