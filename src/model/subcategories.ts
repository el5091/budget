/* What an expense was for, such as Groceries. One list for Needs and Wants; each can be tied to one of them. On screen they are "categories"; in the code they are
   subcategories, because Category already means the bucket. An entry keeps the name it was saved with, and the list
   remembers old names. So renaming changes one small record: rewriting every past expense could undo what another
   device did to them meanwhile. */
import { addDays } from '../lib/dates.ts';
import { groupBy, roundCents, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { suggestedCategoryIcon } from './icons.ts';
import { chosenColor } from './look.ts';
import { cssOf, toneOf } from './palette.ts';
import { periodOf, periodsPerMonth, within } from './period.ts';
import type { Period } from './period.ts';
import { ownShare } from './sharedCosts.ts';
import type { Expense, OldSubcategories, Subcategories, Subcategory } from './types.ts';

export const SUBCATEGORIES_ID = 'categories';
export const OLD_SUBCATEGORIES_ID = 'cats';
export const MAX_NAME_LENGTH = 30;
/** The buckets whose expenses have a category. */
export const SPLIT_BUCKETS = ['needs', 'wants'] as const;
export type SplitBucket = (typeof SPLIT_BUCKETS)[number];
export const isSplitBucket = (key: string): key is SplitBucket => SPLIT_BUCKETS.some((b) => b === key);

/** Where everyone starts. The key ties a guess to it, and survives renaming. `home` is only where it is guessed first. */
const STARTING: { name: string; key: string; home: SplitBucket }[] = [
  { name: 'Housing', key: 'housing', home: 'needs' },
  { name: 'Groceries', key: 'groceries', home: 'needs' },
  { name: 'Utilities', key: 'utilities', home: 'needs' },
  { name: 'Phone & internet', key: 'phone', home: 'needs' },
  { name: 'Transport', key: 'transport', home: 'needs' },
  { name: 'Health', key: 'health', home: 'needs' },
  { name: 'Insurance', key: 'insurance', home: 'needs' },
  { name: 'Loan payments', key: 'loans', home: 'needs' },
  { name: 'Dining out', key: 'dining', home: 'wants' },
  { name: 'Shopping', key: 'shopping', home: 'wants' },
  { name: 'Fun', key: 'fun', home: 'wants' },
  { name: 'Subscriptions', key: 'subscriptions', home: 'wants' },
  { name: 'Travel', key: 'travel', home: 'wants' },
  { name: 'Gifts', key: 'gifts', home: 'wants' },
];
export const isBuiltInCategory = ({ key }: Subcategory) => STARTING.some((s) => s.key === key);
/** What a built-in one is called now, whether or not it is still in your list. */
export const builtInCategory = (key: string) => everyOne().find((s) => s.key === key);
export const homeOf = (key: string) => STARTING.find((s) => s.key === key)?.home;
const startingIn = (bucket: SplitBucket): Subcategory[] =>
  STARTING.filter((s) => s.home === bucket).map(({ name, key }) => ({ name, key }));

/** One list from the time each bucket had its own. A name that was in both becomes one category. */
function joinOld({ cats }: OldSubcategories): Subcategory[] {
  const joined: Subcategory[] = [];
  for (const one of SPLIT_BUCKETS.flatMap((bucket) => cats[bucket] ?? startingIn(bucket))) {
    const index = joined.findIndex((s) => isSame(s.name, one.name));
    const twin = joined[index];
    if (!twin) {
      joined.push(one);
      continue;
    }
    const { gone: _gone, ...both } = { ...one, ...twin };
    const was = [...new Set([...(twin.was ?? []), ...(one.was ?? [])])];
    joined[index] = {
      ...both,
      ...(was.length ? { was } : {}),
      ...(twin.gone && one.gone ? { gone: true } : {}),
    };
  }
  return joined;
}
function everyOne(): Subcategory[] {
  const saved = records.cfg.find((c) => c.id === SUBCATEGORIES_ID) as Subcategories | undefined;
  const old = records.cfg.find((c) => c.id === OLD_SUBCATEGORIES_ID) as OldSubcategories | undefined;
  return saved?.list ?? (old?.cats ? joinOld(old) : SPLIT_BUCKETS.flatMap(startingIn));
}
/** Your categories: one list, whatever the bucket. */
export const subcategories = () => everyOne().filter((s) => !s.gone);
/** Those that may be used in a bucket: not the ones that always count in the other. */
export const subcategoriesIn = (bucket: string) =>
  isSplitBucket(bucket) ? subcategories().filter((s) => !s.only || s.only === bucket) : [];
/** Its settings, while it is in your list. */
export const findSubcategory = (name: string) => subcategories().find((s) => s.name === name);

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** The one called this now, or else the one that used to be. */
const findNamed = (list: Subcategory[], name: string) =>
  list.find((s) => isSame(s.name, name)) ?? list.find((s) => s.was?.some((old) => isSame(old, name)));
/** What an entry's category is called today; empty when it has none. */
export const subcategoryName = ({ sub }: { sub?: string }) =>
  sub ? (findNamed(everyOne(), sub)?.name ?? sub) : '';
export const categoryIcon = (name: string) => (name ? findNamed(everyOne(), name)?.icon : undefined);

/** How settings point at a category: the app's own by their key, yours by name. */
export const categoryRef = (category: Subcategory): `cat:${string}` | `own:${string}` =>
  isBuiltInCategory(category) ? `cat:${category.key!}` : `own:${category.name}`;
/** The category meant, whatever it is called by now; nothing once it is removed. */
export function categoryByRef(ref: string) {
  const name = ref.slice(4);
  return ref.startsWith('cat:')
    ? subcategories().find((s) => s.key === name && isBuiltInCategory(s))
    : findNamed(
        subcategories().filter((s) => !isBuiltInCategory(s)),
        name,
      );
}

/** Which built-in colors your own categories take, starting with the ones least often in a chart. */
const COLORS_TO_SHARE = [
  ...['gifts', 'fun', 'insurance', 'transport', 'health', 'loans', 'phone', 'subscriptions'],
  ...['utilities', 'travel', 'housing', 'shopping', 'dining', 'groceries'],
];
/** Its color in a chart: by its place in the list and not by size, so that it is the same every month. */
export function categoryColor(name: string) {
  const list = everyOne();
  const found = findNamed(list, name);
  const own = list.filter((s) => !isBuiltInCategory(s));
  const place = found ? Math.max(0, own.indexOf(found)) : own.length;
  const isOwn = !found || !isBuiltInCategory(found);
  const key = isOwn ? COLORS_TO_SHARE[place % COLORS_TO_SHARE.length]! : found.key!;
  const names = found && isOwn ? [found.name, ...(found.was ?? [])] : [];
  const chosen =
    names.map((own) => chosenColor(`own:${own}`)).find((color) => color !== undefined) ??
    chosenColor(`cat:${key}`);
  const tone = toneOf(chosen);
  return tone ? cssOf(tone) : `var(--cat-${key})`;
}

/** A category to spread into an expense, left out when there is none. */
export const withSubcategory = (sub: string) => (sub ? { sub } : {});

/** What is usual is told from this many months, or as many budgets as they make. */
const USUAL_MONTHS = 3;
export interface Slice {
  /** Empty for expenses without a category. */
  name: string;
  amount: number;
  /** Average of the budgets before, up to three months of them; null when there is nothing to compare with. */
  usual: number | null;
}
/** What a bucket was spent on in one budget, biggest first; expenses without a category come last. */
export function breakdown(expenses: Expense[], bucket: SplitBucket, period: Period): Slice[] {
  const inBucket = expenses.filter((e) => e.cat === bucket);
  const first = expenses.reduce((least, e) => (e.date < least ? e.date : least), period.from);
  const most = Math.round(USUAL_MONTHS * periodsPerMonth());
  let { from } = period;
  let earlier = 0;
  while (earlier < most && from > first) {
    from = periodOf(addDays(from, -1)).from;
    earlier++;
  }
  const before = inBucket.filter((e) => e.date >= from && e.date < period.from);
  const totalOf = (list: Expense[]) => roundCents(sumBy(list, ownShare));
  return groupBy(
    inBucket.filter((e) => within(period)(e.date)),
    subcategoryName,
  )
    .map(([name, list]) => ({
      name,
      amount: totalOf(list),
      usual: name && earlier ? totalOf(before.filter((e) => subcategoryName(e) === name)) / earlier : null,
    }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || b.amount - a.amount);
}

/** A changed list to save and what was done, or why not; empty when there is nothing to do. */
export interface ListChange {
  list?: Subcategories;
  done?: string;
  problem?: string;
}
const withList = (list: Subcategory[]): Subcategories => ({ id: SUBCATEGORIES_ID, list });
/** An old name still belongs to entries of the renamed one, so it cannot be given to another. */
const takenBy = (owner: Subcategory, name: string): ListChange => ({
  problem: `${owner.was!.find((old) => isSame(old, name))} is now called ${owner.name}`,
});

export function addCategory(name: string, only?: SplitBucket): ListChange {
  const list = everyOne();
  const owner = findNamed(list, name);
  if (!owner) {
    return { list: withList([...list, { name, ...(only ? { only } : {}) }]), done: `${name} added` };
  }
  if (!isSame(owner.name, name)) {
    return takenBy(owner, name);
  }
  if (!owner.gone) {
    return { problem: `You already have ${owner.name}` };
  }
  const { gone: _gone, ...back } = owner;
  return { list: withList([...list.filter((s) => s !== owner), back]), done: `${owner.name} added` };
}
export function removeCategory(name: string): ListChange {
  const list = everyOne().map((s): Subcategory => (s.name === name ? { ...s, gone: true } : s));
  return { list: withList(list), done: `${name} removed. Past expenses keep it` };
}
/** Ties a category to a bucket or an account or gives it an icon, or with '' undoes that. Past expenses stay as they are. */
export function tieCategory(
  name: string,
  tie: { only: SplitBucket | '' } | { from: string } | { icon: string },
): ListChange {
  const change = Object.fromEntries(Object.entries(tie).map(([key, value]) => [key, value || undefined]));
  return { list: withList(everyOne().map((s) => (s.name === name ? { ...s, ...change } : s))) };
}
/** Taking the name of another one merges the two. */
export function renameCategory(from: string, to: string): ListChange {
  const list = everyOne();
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
  const icon = kept.icon ?? old.icon;
  const was = [...new Set([...(twin?.was ?? []), ...(old.was ?? []), old.name])].filter((n) => n !== name);
  const next = list
    .filter((s) => s === kept || (s !== old && s !== twin))
    .map((s) => (s === kept ? { ...s, name, was, ...(icon ? { icon } : {}) } : s));
  return {
    list: withList(next),
    done: isMerge ? `${from} merged into ${name}` : `Renamed to ${name}`,
  };
}

export const hasCategoryIcons = () => subcategories().some((s) => s.icon);
/** Gives the app's own categories their icon where they have none; nothing when all have one. */
export function suggestIcons(): Subcategories | undefined {
  const open = (s: Subcategory) => (s.icon || s.gone ? undefined : suggestedCategoryIcon(s.key));
  return everyOne().some(open)
    ? withList(
        everyOne().map((s) => {
          const icon = open(s);
          return icon ? { ...s, icon } : s;
        }),
      )
    : undefined;
}
export function withoutIcons(): Subcategories | undefined {
  return everyOne().some((s) => s.icon) ? withList(everyOne().map(({ icon: _icon, ...s }) => s)) : undefined;
}
