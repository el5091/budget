// Splitting an expense: everyone's part to the cent, what is wrong with it, and that only your share is spent.
import { monthPeriod } from '../src/model/period.ts';
import { balanceOf, monthStats } from '../src/model/balances.ts';
import { iousFor, othersShare, ownShare, shareOut, shareProblem, shareText } from '../src/model/sharedCosts.ts';
import { breakdown } from '../src/model/subcategories.ts';
import { clock } from '../src/state/clock.ts';
import { records } from '../src/state/records.ts';

let count = 0;
let failed = 0;
function eq(name, got, want) {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
}
const who = (...list) => list.map(([name, amount = 0]) => ({ who: name, amount }));

eq('two people', shareOut(80, who(['Sam'])), { part: 40, parts: [40], own: 40 });
eq('the odd cent is yours', shareOut(80, who(['Sam'], ['Jess'])), { part: 26.66, parts: [26.66, 26.66], own: 26.68 });
eq('one fixed, the rest equal', shareOut(100, who(['Sam', 40], ['Jess'])), { part: 30, parts: [40, 30], own: 30 });
eq('all of it', shareOut(25, who(['Sam', 25])).own, 0);
let isOff = 0;
for (let cents = 1; cents < 5000; cents++) {
  for (const n of [1, 2, 3, 6]) {
    const { parts, own } = shareOut(cents / 100, Array.from({ length: n }, () => ({ who: 'x', amount: 0 })));
    const sum = Math.round((parts.reduce((a, b) => a + b, 0) + own) * 100);
    if (sum !== cents || own < parts[0] || own - parts[0] > n / 100 + 1e-9) isOff++;
  }
}
eq('always adds up, never more than a cent each off', isOff, 0);
eq('needs a name', [shareProblem(10, who([''])), shareProblem(10, [])], ['Say who you split it with.', 'Say who you split it with.']);
eq('too much', shareProblem(10, who(['Sam', 11])), 'Their parts add up to more than $10.00.');
eq('nothing left', shareProblem(10, who(['Sam', 10], ['Jess'])), 'Nothing is left for everyone to pay.');
eq('fine', shareProblem(10, who(['Sam', 10])), '');

clock.today = '2026-12-20';
clock.viewed = '2026-12-01';
const dinner = { id: 'e1', date: '2026-12-05', desc: 'Dinner', amt: 80, cat: 'wants', sub: 'Dining out', from: 'card', to: '' };
records.acct = [{ id: 'card', name: 'Card', type: 'credit', open: 0 }, { id: 'chk', name: 'Chk', type: 'checking', open: 100 }];
records.exp = [dinner, { ...dinner, id: 'e2', amt: 20 }, { ...dinner, id: 'e3', amt: -5 }];
let n = 0;
records.owed = iousFor(dinner, who(['Sam', 30], ['Jess', 10]), () => `o${++n}`);
eq('the IOUs', records.owed[0], { id: 'o1', who: 'Sam', amt: 30, date: '2026-12-05', note: 'Dinner', paid: false, exp: 'e1' });
eq('shares', [othersShare(dinner), ownShare(dinner), ownShare(records.exp[1]), ownShare(records.exp[2])], [40, 40, 20, -5]);
eq('words', shareText(dinner), 'Split: Sam $30.00, Jess $10.00. Your share is $40.00.');
eq('spent is your part', [monthStats('2026-12').byBucket.wants, monthStats('2026-12').spent], [55, 55]);
eq('by category too', breakdown(records.exp, 'wants', monthPeriod('2026-12'))[0].amount, 55);
eq('the card was charged all of it', balanceOf(records.acct[0]), 95);
records.owed[0] = { ...records.owed[0], paid: true, paidDate: '2026-12-10', to: 'chk' };
eq('paid back: the account rises, spending stays', [balanceOf(records.acct[1]), monthStats('2026-12').spent], [130, 55]);
records.owed = records.owed.slice(1);
eq('an IOU deleted is yours again', monthStats('2026-12').spent, 85);
records.owed = [{ id: 'z', who: 'Sam', amt: 500, date: '', note: '', paid: false, exp: 'e1' }];
eq('never below nothing', ownShare(dinner), 0);

console.log(`${count - failed}/${count} sharing checks passed`);
process.exit(failed ? 1 : 0);
