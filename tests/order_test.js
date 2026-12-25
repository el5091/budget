// Unit tests for the order of lists: newest day first, then what was added last.
const { newestFirst } = await import('../src/model/order.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const id = (time, end) => (1766000000000 + time).toString(36) + end;
const entry = (name, date, added) => ({ name, date, id: id(added, 'zzz') });
const names = (list) => newestFirst(list).map((e) => e.name).join('');
const TODAY = '2026-12-24';
eq('by day', names([entry('a', '2026-12-01', 9), entry('b', '2026-12-03', 1), entry('c', '2026-12-02', 5)]), 'bca');
eq('same day: added last comes first', names([entry('a', TODAY, 1), entry('b', TODAY, 2), entry('c', TODAY, 3)]), 'cba');
eq('however they arrive', names([entry('c', TODAY, 3), entry('a', TODAY, 1), entry('b', TODAY, 2)]), 'cba');
eq('same instant: later in the list first', names([entry('a', TODAY, 1), entry('b', TODAY, 1)]), 'ba');
const logged = { name: 'r', date: TODAY, id: `r${id(2, 'zzz')}_20261224` };
eq('a repeating one goes by when it was set up', names([entry('a', TODAY, 1), logged, entry('c', TODAY, 3)]), 'cra');
const list = [entry('a', TODAY, 1), entry('b', TODAY, 2)];
newestFirst(list);
eq('leaves the list alone', list.map((e) => e.name).join(''), 'ab');
console.log(`${count - failed}/${count} order checks passed`);
process.exit(failed ? 1 : 0);
