/* What a bucket went to, in as few parts as a chart has room for. */
import { sumBy } from '../lib/numbers.ts';
import type { Slice } from './subcategories.ts';

export interface FlowPart {
  name: string;
  /** What was spent on it. */
  amount: number;
  /** Its part of the bucket: smaller than `amount` when another category had more refunded than spent. */
  share: number;
  /** What it is made of, when it is not one category but several, or expenses without one. */
  others?: Slice[];
}
/** The biggest categories, and what is left under `other`. Empty when nothing in the bucket has a category. */
export function splitForFlow(
  slices: Slice[],
  { most, smallest, other }: { most: number; smallest: number; other: string },
): FlowPart[] {
  const spent = slices.filter((s) => s.amount > 0);
  const named = spent.filter((s) => s.name);
  if (!named.length) {
    return [];
  }
  const total = Math.max(
    0,
    sumBy(slices, (s) => s.amount),
  );
  const ratio = total / sumBy(spent, (s) => s.amount);
  const big = named.filter((s, i) => i < most && s.amount >= smallest);
  const rest = spent.filter((s) => !big.includes(s));
  const parts: Omit<FlowPart, 'share'>[] = big.map(({ name, amount }) => ({ name, amount }));
  if (rest.length) {
    // one that is alone keeps its name: "other" would say less in the same space
    const alone = rest.length === 1 && rest[0]!.name;
    const amount = sumBy(rest, (s) => s.amount);
    parts.push(alone ? { name: alone, amount } : { name: other, amount, others: rest });
  }
  return parts.map((part) => ({ ...part, share: part.amount * ratio }));
}
