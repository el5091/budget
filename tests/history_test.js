// Past prices, gains, the comparison with an index fund, limits, the mix and the facts, worked out by hand.
import assert from 'node:assert/strict';

import { mixOf, isFund, shownSymbol, amountHeld } from '../src/model/assets.ts';
import { priceMoney, formatShares } from '../src/lib/format.ts';
import { roundPrice, roundShares } from '../src/lib/numbers.ts';
import { yearlyLimits } from '../src/model/limits.ts';
import {
  boughtBetween, compareWithIndex, packHistory, priceAt, readPoints, sharesOn, thinOut, unpackHistory, valueOver,
} from '../src/model/priceHistory.ts';
import { dividendTotal as dividends } from '../src/model/dividends.ts';
import { portfolioFacts, stockFacts, bigMoves, tidbitFor } from '../src/model/stockFacts.ts';
import { clock } from '../src/state/clock.ts';
import { records } from '../src/state/records.ts';

let passed = 0;
const failed = [];
function check(name, got, want = true) {
  try {
    assert.deepEqual(got, want);
    passed++;
  } catch {
    failed.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
  }
}
clock.today = '2026-12-30';
const quotes = (q) => (records.mkt = [{ id: 'last', at: 1, q }]);

check('reads days, drops nonsense, sorts', readPoints([['2026-01-03', 5], ['2026-01-02', 4], ['x', 1], ['2026-01-04', -1], null, 7], true), [['2026-01-02', 4], ['2026-01-03', 5]]);
check('nothing from nothing', readPoints('<b>', true), []);
const days = [['2026-10-30', 10.123], ['2026-11-02', 11], ['2026-11-03', 1234.567]];
check('packs and unpacks, also over the clock change', unpackHistory({ ...packHistory(days), id: 'a', sym: 'A', at: '2026-11-03' }), [['2026-10-30', 10.12], ['2026-11-02', 11], ['2026-11-03', 1234.57]]);
const long = Array.from({ length: 3650 }, (_, i) => [new Date(Date.UTC(2017, 0, 1 + i)).toISOString().slice(0, 10), 100 + (i % 50)]);
const packed = packHistory(long);
check('ten years stay small', JSON.stringify(packed).length < 14000);
const back = unpackHistory({ ...packed, id: 'a', sym: 'A', at: '2026-12-29' });
check('ends stay', [back[0], back.at(-1)], [long[0], long.at(-1)]);
const all = new Map(long);
check('every day it kept has its own price', back.every(([d, p]) => all.get(d) === p));
check('price at', [priceAt(days, '2026-01-01'), priceAt(days, '2026-11-01'), priceAt(days, '2026-11-02'), priceAt(days, '2027-01-01')], [10.123, 10.123, 11, 1234.567]);
check('thin', [thinOut([1, 2, 3], 5), thinOut(Array.from({ length: 101 }, (_, i) => i), 5)], [[1, 2, 3], [0, 25, 50, 75, 100]]);

const h = { id: '1', sym: 'AAA', sh: 10, cost: 100, lots: [{ d: '2026-12-02', sh: 4, c: 40 }] };
check('shares on a day', [sharesOn(h, '2026-12-01'), sharesOn(h, '2026-12-02')], [6, 10]);
const prices = { AAA: [['2026-12-01', 10], ['2026-12-02', 10], ['2026-12-03', 12]], SPY: [['2026-12-01', 100], ['2026-12-02', 100], ['2026-12-03', 110]] };
const of = (s) => prices[s] ?? [];
const line = valueOver([h], of, (x, at) => sharesOn(x, at));
check('value over time', line, [{ at: '2026-12-01', value: 60 }, { at: '2026-12-02', value: 100 }, { at: '2026-12-03', value: 120 }]);
check('new money is not a gain', line.at(-1).value - line[0].value - boughtBetween([h], of, '2026-12-01', '2026-12-03'), 20);
quotes({ AAA: { p: 12, pc: 10, t: 0 } });
check('index', compareWithIndex([h], prices.SPY, 110), { paid: 40, yours: 48, index: 44, isPartial: true });
check('index: nothing known', compareWithIndex([{ id: '2', sym: 'AAA', sh: 1 }], prices.SPY, 110).paid, 0);

check('small prices', [priceMoney(0.0000085), priceMoney(0.5432), priceMoney(12.5), roundPrice(0.0000085), roundPrice(1.23456)], ['$0.0000085', '$0.5432', '$12.50', 0.0000085, 1.2346]);
check('small shares', [roundShares(0.00012345), formatShares(0.00012345), formatShares(0.5), formatShares(10)], [0.00012345, '0.00012345', '0.5', '10']);
check('crypto words', [shownSymbol('BTC-USD'), shownSymbol('BRK.B'), amountHeld('BTC-USD', 0.5), amountHeld('AAA', 1)], ['BTC', 'BRK.B', '0.5 BTC', '1 share']);
check('funds by name', [isFund({ sym: 'VOO', name: 'Vanguard S&P 500 ETF' }), isFund({ sym: 'AAPL', name: 'Apple Inc' }), isFund({ sym: 'BTC-USD', name: 'Bitcoin Fund' })], [true, false, false]);

quotes({ VOO: { p: 600, pc: 600, t: 0 }, SPY: { p: 600, pc: 600, t: 0 }, AAPL: { p: 200, pc: 190, t: 0 }, 'BTC-USD': { p: 50000, pc: 52000, t: 0 } });
const owned = [
  { id: 'a', sym: 'VOO', name: 'Vanguard S&P 500 ETF', sh: 1, cost: 500 },
  { id: 'b', sym: 'SPY', name: 'SPDR S&P 500 ETF Trust', sh: 1, cost: 600 },
  { id: 'c', sym: 'AAPL', name: 'Apple Inc', sh: 4, cost: 400, lots: [{ d: '2026-01-15', sh: 4, c: 400 }] },
  { id: 'd', sym: 'BTC-USD', sh: 0.01, cost: 600 },
];
check('mix', mixOf(owned, 100).map((p) => [p.key, p.value]), [['funds', 1200], ['stocks', 800], ['crypto', 500], ['cash', 100]]);
check('mix without cash', mixOf([owned[2]], -5).map((p) => p.key), ['stocks']);
const facts = portfolioFacts(owned);
check('largest', facts[0], 'AAPL alone is 32% of what you own here, so a 10% move in it changes the total by about 3.2%.');
check('same companies twice', facts[1], 'VOO and SPY follow the same 500 companies, so they rise and fall together.');
check('one year mark', facts[2].startsWith('4 shares of AAPL will have been yours for more than a year on Jan 16, 2027.'));
check('best and worst', facts[3], 'Since you bought, AAPL did best (up 100%) and BTC least well (down 17%).');
check('no advice words', [...facts, ...Array.from({ length: 12 }, (_, i) => tidbitFor(`2026-12-${10 + i}`))].filter((f) => /\byou should\b|\bconsider (buying|selling)\b|\bwe recommend\b/i.test(f)), []);
check('twelve different ones', new Set(Array.from({ length: 12 }, (_, i) => tidbitFor(`2026-12-${10 + i}`))).size, 12);
check('one holding: nothing to compare', portfolioFacts([owned[0]]), []);
const about = stockFacts('AAPL', [owned[2]], { high: 220, low: 120, pe: 30, beta: 1.3, yield: 0.4 });
check('range', about[0], 'Over the past year it traded between $120.00 and $220.00. It is now 80% of the way up from its lowest to its highest.');
check('more than the market', about.some((f) => f.includes('more than the whole market')));
check('no numbers, no claims', stockFacts('ZZZ', [], {}), []);
check('moves', bigMoves(owned, 5).map((m) => m.symbol), ['AAPL', 'BTC-USD']);
records.trade = [
  { id: '1', acct: 'x', sym: 'AAPL', d: '2026-03-01', k: 'div', sh: 0, amt: 5, key: 'k' },
  { id: '2', acct: 'x', sym: 'VOO', d: '2025-03-01', k: 'div', sh: 0, amt: 7, key: 'l' },
  { id: '3', acct: 'x', sym: 'VOO', d: '2026-03-01', k: 'buy', sh: 1, amt: 100, key: 'm' },
];
check('dividends', [dividends(), dividends('AAPL'), dividends(undefined, '2026-01-01')], [12, 5, 5]);

records.acct = [
  { id: 'roth', name: 'Roth', type: 'invest', open: 0, plan: 'roth' },
  { id: 'ira', name: 'IRA', type: 'invest', open: 0, plan: 'ira' },
  { id: 'w', name: 'Work', type: 'invest', open: 0, plan: '401k' },
  { id: 'chk', name: 'Chk', type: 'checking', open: 0 },
];
records.exp = [
  { id: '1', date: '2026-02-01', amt: 1000, from: 'chk', to: 'roth' },
  { id: '2', date: '2026-03-01', amt: 500, from: 'roth', to: 'ira' },
  { id: '3', date: '2025-03-01', amt: 9000, from: 'chk', to: 'ira' },
];
check('limits', yearlyLimits('2026').map((l) => [l.put, l.limit]), [[1000, 7500], [0, 24500]]);
check('2027', yearlyLimits('2027').map((l) => l.limit), [7500, 25500]);
check('a year not known yet', yearlyLimits('2031'), []);

console.log(`${passed}/${passed + failed.length} price history checks passed`);
failed.forEach((f) => console.log(' FAIL', f));
process.exit(failed.length ? 1 : 0);
