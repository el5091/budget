// Suggestions while adding a stock: brand names, merging with the server's answer, readable names.
import { brandMatches, brandName, nameIn, mergeStocks, readableName, stillMatching } from '../src/model/stockNames.ts';

let count = 0;
let failed = 0;
function eq(name, got, want) {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
}
const symbols = (text) => brandMatches(text).map((s) => s.s);

eq('google is Alphabet', brandMatches('google'), [
  { s: 'GOOGL', n: 'Alphabet (Google), class A' },
  { s: 'GOOG', n: 'Alphabet (Google), class C' },
]);
eq('while typing, any case', symbols(' GOOg'), ['GOOGL', 'GOOG']);
eq('facebook', symbols('facebook'), ['META']);
eq('a later word', symbols('bell'), ['YUM']);
eq('an index', symbols('s&p 500').includes('VOO'), true);
eq('one letter is too little', symbols('g'), []);
eq('not in the middle of a word', symbols('oogle'), []);
eq('unknown', symbols('zzzz'), []);

const found = [
  { s: 'APLE', n: 'APPLE HOSPITALITY REIT INC' },
  { s: 'AAPL', n: 'APPLE INC' },
];
eq('the exact ticker first', mergeStocks('aple', [], [...found].reverse()).map((s) => s.s), ['APLE', 'AAPL']);
eq('each once, brands first', mergeStocks('apple', [{ s: 'AAPL', n: 'Apple (iPhone)' }], found), [
  { s: 'AAPL', n: 'Apple (iPhone)' },
  { s: 'APLE', n: 'Apple Hospitality REIT Inc' },
]);
eq('no more than eight', mergeStocks('a', [], Array.from({ length: 20 }, (_, i) => ({ s: 'A' + i, n: 'X' }))).length, 8);
eq('odd answers are dropped', mergeStocks('a', [], [{ s: '<b>', n: 'X' }, { s: 'OK', n: 5 }, null, { s: 'A' }]), []);
eq('not a list', mergeStocks('a', [], 'x'), []);
eq('kept while they still fit', stillMatching('hosp', found).map((s) => s.s), ['APLE']);
eq('name of one ticker', [nameIn(found, 'AAPL'), nameIn(found, 'AAP'), nameIn(null, 'X')], ['Apple Inc', undefined, undefined]);
eq('name of a brand', [brandName('GOOG'), brandName('ZZZZ')], ['Alphabet (Google), class C', undefined]);
eq('capitals become names', readableName('ALPHABET INC-CL A'), 'Alphabet Inc-Cl A');
eq('short ones stay', readableName('VANGUARD S&P 500 ETF'), 'Vanguard S&P 500 ETF');
eq('mixed case is left alone', readableName('iShares Core'), 'iShares Core');

console.log(`${count - failed}/${count} stock name checks passed`);
process.exit(failed ? 1 : 0);
