/* What each bar of the flow chart says about itself when you point at it. */
import { moneyWhole } from '../lib/format.ts';
import { groupBy, sumBy } from '../lib/numbers.ts';
import { records } from '../state/records.ts';
import { ownShare } from './sharedCosts.ts';
import { periodWord, viewedPeriod, within } from './period.ts';
import { viewedExpenses } from './balances.ts';
import type { MonthStats } from './balances.ts';
import { bucketInfo } from './buckets.ts';
import type { FlowPart } from './flowSplit.ts';
import { isExtra, nameOfPay } from './moneyIn.ts';
import { amountPaidTo } from './paychecks.ts';
import { budgetExpenses, viewedBreakdown } from './setAside.ts';
import { subcategoryName } from './subcategories.ts';
import type { SplitBucket } from './subcategories.ts';
import type { Expense } from './types.ts';

const BIGGEST = 3;
const MOST_ROWS = 5;
const SMALLEST = 0.005; // less than a cent is rounding noise

export interface FlowSubject {
  id: string;
  value: number;
  /** For a bar that is one category, or several small ones. */
  category?: { bucket: SplitBucket; part: FlowPart };
}
interface Row {
  name: string;
  amount: number;
}
export interface Explanation {
  lines: string[];
  rows: Row[];
  /** What did not fit in the rows. */
  more?: string;
  /** Where to see its expenses; `sub` is null for all of a bucket. */
  link?: { bucket: string; sub: string | null; label: string };
}

/** The accounts the month's take-home was paid into, biggest first. */
export function landedIn({ paychecks, net }: MonthStats): Row[] {
  const landed = records.acct
    .map((a) => ({ name: a.name, amount: sumBy(paychecks, (p) => amountPaidTo(p, a.id)) }))
    .filter((a) => a.amount > SMALLEST)
    .sort((a, b) => b.amount - a.amount);
  const untracked = net - sumBy(landed, (a) => a.amount);
  return landed.length && untracked > SMALLEST
    ? [...landed, { name: 'Not tracked', amount: untracked }]
    : landed;
}
export const moneyInName = ({ paychecks }: MonthStats) =>
  paychecks.some(isExtra) ? 'Money in' : 'Before taxes';

/** "25% of your take-home"; nothing when there is no whole to compare with. */
function shareLine(part: number, whole: number, name: string) {
  const percent = Math.round((part / whole) * 100);
  return whole > SMALLEST ? [`${percent < 1 ? 'Less than 1' : percent}% of your ${name}`] : [];
}
function firstRows(rows: Row[]): Pick<Explanation, 'rows' | 'more'> {
  const left = rows.length - MOST_ROWS;
  return left > 0 ? { rows: rows.slice(0, MOST_ROWS), more: `and ${left} more` } : { rows };
}

function expensesOf(bucket: string, sub: string | null): Pick<Explanation, 'rows' | 'link'> {
  const isAsked = (e: Expense) => e.cat === bucket && (sub === null || subcategoryName(e) === sub);
  const period = viewedPeriod();
  const all = budgetExpenses(period.from, period.to).filter((e) => isAsked(e) && within(period)(e.date));
  const logged = viewedExpenses().filter(isAsked).length;
  const biggest = all
    .filter((e) => ownShare(e) > 0)
    .sort((a, b) => ownShare(b) - ownShare(a))
    .slice(0, BIGGEST)
    .map((e: Expense) => ({ name: e.desc || 'No description', amount: ownShare(e) }));
  const refunded = sumBy(all, (e) => Math.min(0, e.amt));
  return {
    rows: refunded ? [...biggest, { name: 'Refunded', amount: refunded }] : biggest,
    ...(logged
      ? { link: { bucket, sub, label: logged === 1 ? 'See it in Activity' : `See all ${logged} expenses` } }
      : {}),
  };
}

function explainCategory({ bucket, part }: { bucket: SplitBucket; part: FlowPart }, month: MonthStats) {
  const share = shareLine(part.share, month.byBucket[bucket], bucketInfo(bucket)!.name);
  if (!part.others) {
    const usual = viewedBreakdown(bucket).find((s) => s.name === part.name)?.usual ?? null;
    const compared =
      usual === null
        ? []
        : [
            usual >= 0.5
              ? `Usually about ${moneyWhole(usual)} a ${periodWord()}`
              : `New this ${periodWord()}`,
          ];
    return { lines: [...share, ...compared], ...expensesOf(bucket, part.name) };
  }
  if (part.others.every((s) => !s.name)) {
    return { lines: [...share, 'These have no category yet'], ...expensesOf(bucket, '') };
  }
  const rows = part.others.map(({ name, amount }) => ({ name: name || 'No category', amount }));
  return { lines: share, ...firstRows(rows) };
}

export function explainFlow({ id, value, category }: FlowSubject, month: MonthStats): Explanation {
  if (category) {
    return explainCategory(category, month);
  }
  const ofPay = () =>
    shareLine(value, month.gross, month.paychecks.some(isExtra) ? 'money in' : 'pay before taxes');
  switch (id) {
    case 'gross': {
      const sources = groupBy(month.paychecks, nameOfPay)
        .map(([name, list]) => ({ name, amount: sumBy(list, (p) => p.gross) }))
        .sort((a, b) => b.amount - a.amount);
      return { lines: [], ...firstRows(sources) };
    }
    case 'tax':
      return { lines: ofPay(), rows: [] };
    case 'ded':
      return {
        lines: [...ofPay(), 'Taken out before you are paid, such as health insurance or retirement.'],
        rows: [],
      };
    case 'net':
      return { lines: ofPay(), ...firstRows(landedIn(month)) };
    case 'balances': {
      const did = month.byBucket.savings + month.byBucket.invest > SMALLEST ? 'spent and set aside' : 'spent';
      return {
        lines: [
          month.net > SMALLEST
            ? `You ${did} ${moneyWhole(value)} more than you took home, so it came out of money you already had.`
            : `There is no paycheck this ${periodWord()}, so it came out of money you already had.`,
        ],
        rows: [],
      };
    }
    case 'rest':
      return { lines: ['Take-home you have not spent or set aside yet.'], rows: [] };
    default:
      return { lines: shareLine(value, month.net, 'take-home'), ...expensesOf(id, null) };
  }
}
