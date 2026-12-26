// Unit tests for the spreadsheet export: the right column for everything, and cells that cannot run.
import { parseCsv, writeCsv } from '../src/lib/csv.ts';
import { exportRows, exportYears } from '../src/model/exportRows.ts';
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const acct = (id, name) => ({ id, name, type: 'checking', open: 0 });
const none = { acct: [acct('c', 'Checking'), acct('s', 'Savings')], exp: [], pay: [], owed: [] };
const exp = (more) => ({ id: 'e', date: '2026-12-05', desc: 'Thing', amt: 10, cat: 'needs', from: 'c', to: '', ...more });
const pay = (more) => ({ id: 'p', date: '2026-12-05', src: 'Job', gross: 1000, tax: 200, ded: 50, net: 750, to: 'c', ...more });
const line = (more) => {
  const [head, row] = exportRows({ ...none, ...more }, '');
  return Object.fromEntries(head.map((name, i) => [name, row[i]]).filter(([, v]) => v !== '' && v !== null));
};
const base = { Date: '2026-12-05' };
eq('expense', line({ exp: [exp({ sub: 'Groceries' })] }), { ...base, Type: 'Expense', Description: 'Thing', Bucket: 'Needs', Category: 'Groceries', 'Money out': 10, From: 'Checking' });
eq('refund', line({ exp: [exp({ amt: -4, cat: 'wants' })] }), { ...base, Type: 'Refund', Description: 'Thing', Bucket: 'Wants', 'Money in': 4, To: 'Checking' });
eq('saving is not spent', line({ exp: [exp({ cat: 'savings', to: 's' })] }), { ...base, Type: 'Saving', Description: 'Thing', Bucket: 'Savings', Moved: 10, From: 'Checking', To: 'Savings' });
eq('transfer', line({ exp: [exp({ cat: 'xfer', from: 's', to: 'c' })] }), { ...base, Type: 'Transfer', Description: 'Thing', Moved: 10, From: 'Savings', To: 'Checking' });
eq('paycheck', line({ pay: [pay()] }), { ...base, Type: 'Paycheck', Description: 'Job', 'Money in': 750, To: 'Checking', 'Gross pay': 1000, Taxes: 200, Deductions: 50 });
eq('split paycheck', line({ pay: [pay({ split: [{ to: 's', amt: 150 }] })] }).To, 'Checking 600.00 + Savings 150.00');
eq('other money in has no taxes', line({ pay: [pay({ src: 'Dividend', gross: 5, tax: 0, ded: undefined, net: 5, to: 's', extra: 'kept' })] }), { ...base, Type: 'Money in', Description: 'Dividend', 'Money in': 5, To: 'Savings' });
const iou = { id: 'o', who: 'Sam', amt: 20, date: '2026-11-01', note: 'Dinner', paid: true, paidDate: '2026-12-05', to: 'c' };
eq('IOU paid back', line({ owed: [iou] }), { ...base, Type: 'IOU paid back', Description: 'Sam: Dinner', 'Money in': 20, To: 'Checking' });
eq('one still open is not money yet', exportRows({ ...none, owed: [{ ...iou, paid: false }] }, '').length, 1);
const three = { ...none, exp: [exp({ date: '2026-12-05' }), exp({ date: '2025-01-02' }), exp({ date: '2026-02-03' })] };
const dates = (period) => exportRows(three, period).slice(1).map((r) => r[0]);
eq('everything, oldest first', dates(''), ['2025-01-02', '2026-02-03', '2026-12-05']);
eq('a year', dates('2026'), ['2026-02-03', '2026-12-05']);
eq('a month', dates('2026-02'), ['2026-02-03']);
eq('years', exportYears(three), ['2026', '2025']);

const cell = (value) => writeCsv([[value]]).slice(1, -2);
eq('formulas are only text', ['=1+1', '+1', '-1', '@SUM(A1)', ' =1', '\t=1'].map((v) => cell(v)[0]), Array(6).fill("'"));
eq('quotes, commas and lines', cell('a "b", c\nd'), '"a ""b"", c\nd"');
eq('a formula with a comma', cell('=A1,B1'), '"\'=A1,B1"');
eq('amounts are numbers', [cell(1234.5), cell(-3), cell(0), cell(null)], ['1234.50', '-3.00', '0.00', '']);
eq('starts with the mark for Excel', writeCsv([['é']]).charCodeAt(0), 0xfeff);
eq('reads back the same', parseCsv(writeCsv([['a', 'b, c'], ['say "hi"', 'é']])), [['a', 'b, c'], ['say "hi"', 'é']]);
console.log(`${count - failed}/${count} export checks passed`);
process.exit(failed ? 1 : 0);
