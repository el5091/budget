// Sums typed into number boxes.
import { calculate, isSum } from '../src/lib/arithmetic.ts';
let fail = 0;
let n = 0;
const eq = (got, want, name) => {
  n++;
  if (got !== want && !(typeof want === 'number' && Math.abs(got - want) < 1e-9)) {
    fail++;
    console.log('FAIL', name, 'got', got, 'want', want);
  }
};
const cases = {
  123: 123, '=123+12312312': 12312435, '123+4': 127, '=1+2*3': 7, '(1+2)*3': 9, '10-4-3': 3, '100/4/5': 5,
  '3×4': 12, '3x4': 12, '12÷5': 2.4, '9−2': 7, '-50': -50, '-50+20': -30, '2*-3': -6, '--4': 4, '1,234.50+0.5': 1235,
  '$1,000 - $200': 800, '.5+.25': 0.75, '5.': 5, ' = 7 ': 7, '0': 0, '0.1+0.2': 0.3,
  '=(12321*123123)/23123 + 12312': (12321 * 123123) / 23123 + 12312, '((2+3)*(4-1))/5': 3,
  '100+': 100, '5*(2+3': 25, '5+(': 5, // still typing
  '': null, '=': null, '+': null, '5/0': null, '0/0': null, '1 2': null, '1..2': null, '12,5': null, '(1+2)3': null,
  '1+2)': null, '()': null, '=f1+g2': null, 'abc': null, '1e5': null, 'alert(1)': null, '2**3': null,
};
for (const [text, want] of Object.entries(cases)) {
  eq(calculate(text), want, JSON.stringify(text));
}
eq(calculate(`${'('.repeat(50)}1`), 1, 'many brackets');
for (const text of ['1+2', '=5', '5-2', '3×4']) eq(isSum(text), true, `${text} is a sum`);
for (const text of ['5', '-5', '1,200.50', '']) eq(isSum(text), false, `${text} is a number`);
console.log(`${n - fail}/${n} arithmetic checks passed`);
process.exit(fail ? 1 : 0);
