import { esc, optionHtml } from '../lib/dom.ts';
import type { Bucket, Category } from './types.ts';

interface CategoryInfo {
  key: Category;
  name: string;
  color: string;
  /** Longer name for the dropdown. */
  choice?: string;
}
export interface BucketInfo extends CategoryInfo {
  key: Bucket;
  /** Share of take-home suggested to someone new. */
  startPercent: number;
  /** Money set aside: going over target is good, and it moves into an account of `accountType`. */
  accountType?: 'savings' | 'invest';
}

/** Every bucket, in display order. A new one goes here and in the Bucket type. */
export const BUCKETS: BucketInfo[] = [
  { key: 'needs', name: 'Needs', color: 'var(--needs)', startPercent: 50 },
  { key: 'wants', name: 'Wants', color: 'var(--wants)', startPercent: 30 },
  { key: 'savings', name: 'Savings', color: 'var(--savings)', startPercent: 10, accountType: 'savings' },
  { key: 'invest', name: 'Investments', color: 'var(--invest)', startPercent: 10, accountType: 'invest' },
];
const TRANSFER: CategoryInfo = {
  key: 'xfer',
  name: 'Transfer',
  color: 'transparent',
  choice: 'Transfer / card payment',
};
export const CATEGORIES: CategoryInfo[] = [...BUCKETS, TRANSFER];

/** One value per bucket. */
export const perBucket = <T>(value: (bucket: BucketInfo) => T) =>
  Object.fromEntries(BUCKETS.map((b) => [b.key, value(b)])) as Record<Bucket, T>;

export const isBucket = (key: string): key is Bucket => BUCKETS.some((b) => b.key === key);
export const bucketInfo = (key: string) => BUCKETS.find((b) => b.key === key);
export const categoryInfo = (key: string): CategoryInfo =>
  CATEGORIES.find((c) => c.key === key) ?? BUCKETS[0]!;

export const categoryOptions = (selected?: string, among = CATEGORIES) =>
  among.map((c) => optionHtml(c.key, c.choice ?? c.name, c.key === selected)).join('');

export const chip = (color: string, name: string) =>
  `<span class="chip"><i style="background:${color}"></i>${esc(name)}</span>`;
export function categoryChip(key: string) {
  const { color, name } = categoryInfo(key);
  return key === 'xfer'
    ? `<span class="chip"><i style="background:none;box-shadow:inset 0 0 0 2px var(--mute)"></i>${name}</span>`
    : chip(color, name);
}

/** How full a bucket's bar is; without a target, full once anything was spent. */
export const barPercent = (spent: number, target: number | null) =>
  spent <= 0 ? 0 : target ? Math.min(100, (spent / target) * 100) : 100;

/** Shown where someone logs a refund in Savings or Investments, which would make what they saved negative. */
export const notARefund = (instead: string) =>
  `Got interest or a dividend? Use Money in instead. Moved money to another account? That is not a refund: ${instead}.`;
