// Unit tests for splitting a bucket into the few categories a chart has room for.
import { splitForFlow } from '../src/model/flowSplit.ts';
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const slices = (...list) => list.map(([name, amount]) => ({ name, amount, usual: null }));
const split = (list, more) =>
  splitForFlow(list, { most: 3, smallest: 5, other: 'Other', ...more }).map((p) => [p.name, p.amount, p.share]);
eq('as they are', split(slices(['A', 50], ['B', 20])), [['A', 50, 50], ['B', 20, 20]]);
eq('nothing has a category', split(slices(['', 50])), []);
eq('nothing at all', split([]), []);
eq('no category is other', split(slices(['A', 50], ['', 20])), [['A', 50, 50], ['Other', 20, 20]]);
eq('too many', split(slices(['A', 50], ['B', 40], ['C', 30], ['D', 20], ['E', 10])), [['A', 50, 50], ['B', 40, 40], ['C', 30, 30], ['Other', 30, 30]]);
eq('small ones together', split(slices(['A', 50], ['B', 2], ['C', 1])), [['A', 50, 50], ['Other', 3, 3]]);
eq('one small one keeps its name', split(slices(['A', 50], ['B', 2])), [['A', 50, 50], ['B', 2, 2]]);
eq('more refunded than spent', split(slices(['A', 60], ['B', 40], ['C', -20])), [['A', 60, 48], ['B', 40, 32]]);
eq('refunds take all of it', split(slices(['A', 10], ['B', -20])), [['A', 10, 0]]);
console.log(`${count - failed}/${count} flow split checks passed`);
process.exit(failed ? 1 : 0);
