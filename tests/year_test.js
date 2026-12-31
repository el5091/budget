// The year in review: every number against a small year added up by hand.
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { records } = await import('../src/state/records.ts');
const { clock } = await import('../src/state/clock.ts');
const { moneyType, reviewYear, reviewableYears, yearToOffer } = await import('../src/model/year.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
let id = 0;
const exp = (date, desc, amt, cat = 'wants', more = {}) => ({ id: `e${id++}`, date, desc, amt, cat, from: 'a', ...more });
const pay = (date, net, tax = 0, more = {}) => ({ id: `p${id++}`, date, src: 'Job', gross: net + tax, tax, net, to: 'a', ...more });

records.acct = [
  { id: 'a', name: 'Checking', type: 'checking', open: 1000 },
  { id: 's', name: 'Savings', type: 'savings', open: 0 },
  { id: 'c', name: 'Card', type: 'credit', open: 100 },
];
records.pay = [
  pay('2025-12-31', 999),
  pay('2026-10-02', 2000, 500),
  pay('2026-11-02', 2000, 500),
  pay('2026-11-20', 100, 0, { src: 'Gift', extra: 'kept' }),
  pay('2027-01-02', 777),
];
records.exp = [
  exp('2025-12-30', 'Old', 50),
  exp('2026-10-01', 'Rent', 800, 'needs', { sub: 'Housing', rec: 'r1' }),
  exp('2026-11-01', 'Rent', 800, 'needs', { sub: 'Housing', rec: 'r1' }),
  exp('2026-10-03', 'Blue Cafe #12', 5, 'wants', { sub: 'Dining out' }),
  exp('2026-10-10', 'BLUE CAFE #40', 7, 'wants', { sub: 'Dining out' }),
  exp('2026-10-17', 'Blue Cafe', 6, 'wants', { sub: 'Dining out' }),
  exp('2026-11-05', 'Laptop', 900, 'wants', { sub: 'Shopping' }),
  exp('2026-11-06', 'Laptop bag', -20, 'wants', { sub: 'Shopping' }),
  exp('2026-11-07', 'Odd thing', 10),
  exp('2026-11-10', 'To savings', 300, 'savings', { to: 's' }),
  exp('2026-11-11', 'Pay card', 100, 'xfer', { to: 'c' }),
  exp('2026-12-30', 'Not yet', 5000),
];
clock.today = '2026-11-30';
const year = reviewYear('2026');
eq('only that year, up to today', [year.since, year.to, year.entries, year.isOver], ['2026-10-01', '2026-11-30', 13, false]);
eq('earned', year.earned, {
  total: 4100,
  paychecks: 2,
  other: 100,
  tax: 1000,
  months: [
    { month: '2026-10', amount: 2000 },
    { month: '2026-11', amount: 2100 },
  ],
});
eq('spent on living, refunds taken off', year.spent.total, 2508);
eq('a day', year.spent.perDay, 41.11);
eq('months', year.spent.months, [
  { month: '2026-10', amount: 818 },
  { month: '2026-11', amount: 1690 },
]);
eq('biggest month', year.spent.top, { month: '2026-11', amount: 1690 });
eq('categories', year.categories, [
  { name: 'Housing', amount: 1600 },
  { name: 'Shopping', amount: 880 },
  { name: 'Dining out', amount: 18 },
  { name: 'Wants', amount: 10 },
]);
eq('the same shop however the bank writes it', year.shop, {
  name: 'Blue Cafe',
  visits: 3,
  amount: 18,
  latest: [
    { date: '2026-10-17', amount: 6 },
    { date: '2026-10-10', amount: 7 },
    { date: '2026-10-03', amount: 5 },
  ],
});
eq('biggest purchase is no bill', year.biggest, { name: 'Laptop', amount: 900, date: '2026-11-05', percent: 97 });
eq('days without spending', year.quiet, {
  days: 56,
  of: 61,
  longest: 23,
  run: { from: '2026-11-08', to: '2026-11-30' },
  weekday: 6,
  busy: ['2026-10-03', '2026-10-10', '2026-10-17', '2026-11-05', '2026-11-07'],
});
eq('set aside', year.saved, 300);
eq('net worth', [year.netWorth.start, year.netWorth.end], [1849, 1849 + 4100 - 2508]);
eq('net worth by month', year.netWorth.points, [1849, 1849 + 2000 - 818, 1849 + 4100 - 2508]);
eq('no stocks', year.stocks, null);
eq('everything in order, by what it was for', [year.log.length, year.log[0], year.log[1], year.log.at(-1)], [
  13,
  { kind: 'needs', amount: 800 },
  { kind: 'income', amount: 2000 },
  { kind: 'income', amount: 100 },
]);

// the money type: the first that fits
const type = (change) => moneyType({ ...year, saved: 0, shop: null, quiet: null, biggest: null, ...change });
eq('a saver', type({ saved: 820 }), 'saver');
eq('not quite a saver', type({ saved: 700 }), 'allRounder');
eq('a regular', type({ shop: { ...year.shop, visits: 10 } }), 'regular');
eq('few purchases', type({ quiet: { ...year.quiet, days: 40 } }), 'quiet');
eq('one big purchase', type({ biggest: { ...year.biggest, percent: 30 } }), 'bigBuy');

const hold = (sym, sh, cost, more = {}) => ({ id: sym, sym, acct: 'x', sh, base: 0, off: 0, ...(cost ? { cost } : {}), ...more });
records.hold = [hold('AAA', 1, 100), hold('BBB', 1, 50), hold('CCC', 1), hold('DDD', 0, 5), hold('EEE', 1, 1, { watch: true })];
records.mkt = [{ id: 'last', q: { AAA: { p: 110 }, BBB: { p: 80 }, CCC: { p: 999 }, EEE: { p: 999 } } }];
eq('stocks since they were bought, and the best one', reviewYear('2026').stocks, {
  gain: 40,
  paid: 150,
  list: [
    { symbol: 'BBB', gain: 30, paid: 50 },
    { symbol: 'AAA', gain: 10, paid: 100 },
  ],
});
clock.today = '2027-03-01';
eq('no stocks once that year is long over', reviewYear('2026').stocks, null);
records.hold = [];
clock.today = '2026-11-30';

eq('years to look at', reviewableYears(), ['2026', '2025']);
eq('not offered in November', yearToOffer(), null);
clock.today = '2026-12-28';
eq('offered at the end of December', yearToOffer(), '2026');
clock.today = '2027-01-31';
eq('and in January', yearToOffer(), '2026');
clock.today = '2027-02-01';
eq('then no more', yearToOffer(), null);
clock.today = '2028-01-05';
eq('not for a year with next to nothing', yearToOffer(), null);
clock.today = '2027-06-01';
eq('a full year ends in December', [reviewYear('2026').to, reviewYear('2026').isOver], ['2026-12-31', true]);
eq('an empty year', reviewYear('2024'), null);

records.exp = [exp('2026-05-01', 'Coffee', 4), exp('2026-05-02', 'Return', -10)];
records.pay = [];
const small = reviewYear('2026');
eq('little to say', [small.earned.total, small.shop, small.quiet !== null, small.categories, small.saved], [0, null, true, [], 0]);
clock.today = '2026-05-03';
eq('too early for days without spending', reviewYear('2026').quiet, null);

records.exp = [
  exp('2026-04-01', 'Rent', 900, 'needs', { sub: 'Housing' }),
  exp('2026-04-02', 'Lamp', 40, 'wants', { sub: 'Shopping' }),
];
eq('a bill that is not set to repeat is no purchase either', reviewYear('2026').biggest.name, 'Lamp');

console.log(`${count - failed}/${count} year in review checks passed`);
process.exit(failed ? 1 : 0);
