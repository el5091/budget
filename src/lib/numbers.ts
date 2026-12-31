import { calculate } from './arithmetic.ts';

/** Adds up one number from each item. */
export const sumBy = <T>(items: readonly T[], pick: (item: T) => number) =>
  items.reduce((total, item) => total + pick(item), 0);

/** Items by key, in the order the keys first appear. */
export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups];
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const roundTo = (n: number, digits: number) => Number(n.toFixed(digits));
export const roundCents = (n: number) => Math.round(n * 100) / 100;
/** Some crypto costs a tiny part of a cent. */
export const roundPrice = (n: number) => roundTo(n, n < 1 ? 10 : 4);
/** Crypto is counted to eight digits. */
export const roundShares = (n: number) => roundTo(n, 8);

/** What was typed in a box, as a number or a sum; 0 when empty. */
export const toNumber = (text: string | null | undefined) => calculate(text ?? '') ?? 0;

export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/** Whole percentages of a list of amounts that always add up to 100. */
export function wholePercents(amounts: number[]): number[] {
  const total = sumBy(amounts, (x) => x);
  if (!(total > 0)) {
    return amounts.map(() => 0);
  }
  return roundToTotal(
    amounts.map((x) => (x / total) * 100),
    100,
  );
}

/** Rounds each number so that together they still add up to `total` (largest remainder first). */
export function roundToTotal(exact: number[], total: number): number[] {
  const rounded = exact.map(Math.floor);
  const byRemainder = exact.map((x, i) => ({ i, rest: x - Math.floor(x) })).sort((a, b) => b.rest - a.rest);
  let left = Math.round(total - sumBy(rounded, (x) => x));
  for (const { i } of byRemainder) {
    if (left-- <= 0) {
      break;
    }
    rounded[i]!++;
  }
  return rounded;
}
