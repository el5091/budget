/* Everything logged as rows for a spreadsheet, one line for each entry. */
import { categoryInfo, isBucket } from './buckets.ts';
import { nameOfPay } from './moneyIn.ts';
import { amountPaidTo, paidAccountIds } from './paychecks.ts';
import { subcategoryName } from './subcategories.ts';
import type { Expense, Iou, IsoDate, Paycheck, Records } from './types.ts';

const HEADER = [
  'Date',
  'Type',
  'Description',
  'Bucket',
  'Category',
  'Money in',
  'Money out',
  'Moved',
  'From',
  'To',
  'Gross pay',
  'Taxes',
  'Deductions',
];
type Cell = string | number | null;
interface Line {
  date: IsoDate;
  type: string;
  desc: string;
  bucket?: string;
  category?: string;
  received?: number;
  spent?: number;
  moved?: number;
  from?: string;
  to?: string;
  pay?: Paycheck;
}
const toRow = (line: Line): Cell[] => [
  line.date,
  line.type,
  line.desc,
  line.bucket ?? '',
  line.category ?? '',
  line.received ?? null,
  line.spent ?? null,
  line.moved ?? null,
  line.from ?? '',
  line.to ?? '',
  line.pay?.gross ?? null,
  line.pay?.tax ?? null,
  line.pay ? (line.pay.ded ?? 0) : null,
];

/** Saving is money moved, not spent: it is still yours. */
function expenseLine(e: Expense, nameOf: (id: string) => string): Line {
  const { date, desc } = e;
  const from = nameOf(e.from);
  if (e.amt < 0) {
    const bucket = categoryInfo(e.cat).name;
    // a refund goes back to the account it was paid from
    return { date, type: 'Refund', desc, bucket, category: subcategoryName(e), received: -e.amt, to: from };
  }
  const shared = { date, desc, from, to: nameOf(e.to) };
  if (e.cat === 'needs' || e.cat === 'wants') {
    const bucket = categoryInfo(e.cat).name;
    return { ...shared, type: 'Expense', bucket, category: subcategoryName(e), spent: e.amt };
  }
  const saved = isBucket(e.cat) ? { type: 'Saving', bucket: categoryInfo(e.cat).name } : { type: 'Transfer' };
  return { ...shared, ...saved, moved: e.amt };
}
function payLine(p: Paycheck, nameOf: (id: string) => string): Line {
  const ids = [...new Set(paidAccountIds(p))].filter((id) => nameOf(id));
  const to =
    ids.length > 1
      ? ids.map((id) => `${nameOf(id)} ${amountPaidTo(p, id).toFixed(2)}`).join(' + ')
      : nameOf(ids[0] ?? '');
  const shared = { date: p.date, desc: nameOfPay(p), received: p.net, to };
  return p.extra ? { ...shared, type: 'Money in' } : { ...shared, type: 'Paycheck', pay: p };
}
const iouLine = (o: Iou, nameOf: (id: string) => string): Line => ({
  date: o.paidDate!,
  type: 'IOU paid back',
  desc: o.note ? `${o.who}: ${o.note}` : o.who,
  received: o.amt,
  to: nameOf(o.to ?? ''),
});

type Exported = Pick<Records, 'acct' | 'exp' | 'pay' | 'owed'>;
function linesOf({ acct, exp, pay, owed }: Exported): Line[] {
  const names = new Map(acct.map((a) => [a.id, a.name]));
  const nameOf = (id: string) => names.get(id) ?? '';
  return [
    ...exp.map((e) => expenseLine(e, nameOf)),
    ...pay.map((p) => payLine(p, nameOf)),
    ...owed.filter((o) => o.paid && o.paidDate).map((o) => iouLine(o, nameOf)),
  ];
}
/** Oldest first. `period` is how the dates start: a year, a month, or '' for everything. */
export function exportRows(all: Exported, period: string): Cell[][] {
  const lines = linesOf(all).filter((line) => line.date.startsWith(period));
  return [HEADER, ...lines.sort((a, b) => a.date.localeCompare(b.date)).map(toRow)];
}
/** The years something was logged in, newest first. */
export const exportYears = (all: Exported) =>
  [...new Set(linesOf(all).map((line) => line.date.slice(0, 4)))].sort().reverse();
