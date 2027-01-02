// Unit tests for what each bar of the flow chart says about itself.
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { monthStats } = await import('../src/model/balances.ts');
const { explainFlow } = await import('../src/model/flowExplain.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
clock.viewed = '2026-12-01';
let id = 0;
const exp = (date, desc, amt, cat, sub) => ({ id: `e${id++}`, date, desc, amt, cat, from: 'a', ...(sub ? { sub } : {}) });
const pay = (src, gross, tax, ded, more) => ({ id: `p${id++}`, date: '2026-12-04', src, gross, tax, ded, net: gross - tax - ded, to: 'a', ...more });
records.acct = [{ id: 'a', name: 'Chase', type: 'checking', open: 0 }, { id: 'b', name: 'TD', type: 'checking', open: 0 }];
records.pay = [pay('Job', 1000, 200, 5, { split: [{ to: 'b', amt: 300 }] }), pay('Job', 1000, 200, 5), pay('Grandma', 100, 0, 0, { extra: 'plan' })];
records.exp = [
  exp('2026-11-02', 'Train', 90, 'wants', 'Travel'),
  exp('2026-12-01', 'Flight', 500, 'wants', 'Travel'), exp('2026-12-02', 'Hotel', 200, 'wants', 'Travel'),
  exp('2026-12-03', 'Taxi', 30, 'wants', 'Travel'), exp('2026-12-04', '', 20, 'wants', 'Travel'), exp('2026-12-05', 'Hotel', -50, 'wants', 'Travel'),
  exp('2026-12-06', 'Noodles', 300, 'wants', 'Dining out'), exp('2026-12-07', 'Rent', 600, 'needs', 'Housing'),
  exp('2026-12-08', 'Card', 999, 'xfer'),
];
const about = (node) => explainFlow(node, monthStats('2026-12'));
const rows = (e) => e.rows.map((r) => [r.name, r.amount]);
const part = (name, share, more) => ({ id: 'wants-0', value: share, category: { bucket: 'wants', part: { name, amount: share, share, ...more } } });

const travel = about(part('Travel', 700));
eq('part of its bucket, and what is usual', travel.lines, ['70% of your Wants', 'Usually about $90 a month']);
eq('the biggest three, and refunds', rows(travel), [['Flight', 500], ['Hotel', 200], ['Taxi', 30], ['Refunded', -50]]);
eq('where to see them all', travel.link, { bucket: 'wants', sub: 'Travel', label: 'See all 5 expenses' });
const dining = about(part('Dining out', 300));
eq('new', dining.lines, ['30% of your Wants', 'New this month']);
eq('just one', dining.link.label, 'See it in Activity');
const slice = (name, amount) => ({ name, amount, usual: null });
const other = about(part('Other Wants', 15, { others: [slice('Fun', 9), slice('Gifts', 4), slice('', 2)] }));
eq('what other is made of', rows(other), [['Fun', 9], ['Gifts', 4], ['No category', 2]]);
eq('nowhere to go for several', other.link, undefined);
records.exp.push({ id: 'none', date: '2026-12-09', desc: 'Thing', amt: 15, cat: 'wants', from: '', to: '' });
const none = about(part('Other Wants', 15, { others: [slice('', 15)] }));
eq('only those without a category', [none.lines, none.link?.sub], [['1% of your Wants', 'These have no category yet'], '']);
records.exp.pop();
const many = about(part('Other Wants', 21, { others: [1, 2, 3, 4, 5, 6].map((n) => slice(`C${n}`, n)) }));
eq('many small ones', [many.rows.length, many.more], [5, 'and 1 more']);

const wants = about({ id: 'wants', value: 1000 });
eq('a bucket', [wants.lines, rows(wants), wants.link], [['59% of your take-home'], [['Flight', 500], ['Noodles', 300], ['Hotel', 200], ['Refunded', -50]], { bucket: 'wants', sub: null, label: 'See all 6 expenses' }]);
eq('all pay by where it is from', rows(about({ id: 'gross', value: 2100 })), [['Job', 2000], ['Grandma', 100]]);
eq('taxes', about({ id: 'tax', value: 400 }).lines, ['19% of your money in']);
eq('deductions are explained', about({ id: 'ded', value: 10 }).lines[0], 'Less than 1% of your money in');
eq('take-home by account', rows(about({ id: 'net', value: 1690 })), [['Chase', 1390], ['TD', 300]]);
eq('from balances', about({ id: 'balances', value: 120 }).lines, ['You spent $120 more than you took home, so it came out of money you already had.']);
records.exp.push(exp('2026-12-09', 'Rainy day', 100, 'savings'));
eq('with money set aside', about({ id: 'balances', value: 120 }).lines, ['You spent and set aside $120 more than you took home, so it came out of money you already had.']);
eq('unassigned', about({ id: 'rest', value: 50 }).lines, ['Take-home you have not spent or set aside yet.']);
records.pay = [pay('Job', 1000, 200, 0)];
eq('without other money in', about({ id: 'tax', value: 200 }).lines, ['20% of your pay before taxes']);
records.pay = [];
eq('no pay to compare with', about({ id: 'needs', value: 600 }).lines, []);
console.log(`${count - failed}/${count} flow explanation checks passed`);
process.exit(failed ? 1 : 0);
