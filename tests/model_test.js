// What is saved carries a version, and what comes back is checked and tidied.
import { readRecord, toStored } from '../src/model/validate.ts';
let fail = 0;
let n = 0;
const eq = (got, want, name) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, 'got', got, 'want', want);
  }
};
const expense = { date: '2026-12-01', desc: 'Rent', amt: 1200, cat: 'needs', from: 'a', to: '' };
eq(toStored({ id: 'x', ...expense }), { ...expense, _v: 1 }, 'saved without the id, with a version');
eq(readRecord('exp', { ...expense, _v: 1 }), expense, 'version 1 reads back');
eq(readRecord('exp', expense), expense, 'entries from before versions still open');
eq(readRecord('exp', { ...expense, _v: 3 }), null, 'a newer version is refused, not guessed at');
const rule = { kind: 'exp', freq: 'monthly', start: '2026-12-01', day: 1, active: true, t: { desc: 'Power', amt: 0, cat: 'needs', from: '', to: '' } };
eq([toStored({ id: 'r', ...rule })._v, toStored({ id: 'r', ...rule, vary: true })._v, toStored({ id: 'r', ...rule, kind: 'pay', vary: true })._v], [1, 2, 1], 'only a bill that varies is out of reach of older apps');
eq(readRecord('rec', { ...rule, vary: true, _v: 2 }), { ...rule, vary: true }, 'and reads back');
eq(readRecord('exp', { ...expense, _v: '1' }), null, 'a version that is not a number is refused');
eq(readRecord('exp', { ...expense, amt: '12.5' })?.amt, 12.5, 'number saved as text');
eq(readRecord('exp', { ...expense, amt: 'lots' }), null, 'amount that is no number');
eq(readRecord('exp', { ...expense, date: '2026-13-01' }), null, 'impossible month');
eq(readRecord('exp', { ...expense, later: 1 })?.later, 1, 'unknown extra field is kept');
eq(readRecord('exp', 'text'), null, 'not an entry at all');
eq(readRecord('cfg', { words: { needs: ['aldi'] } }), { words: { needs: ['aldi'] } }, 'sorting words');
eq(readRecord('cfg', { words: { needs: [1] } }), null, 'sorting words of the wrong kind');
eq(readRecord('rec', { ...expense, kind: 'exp', freq: 'yearly', start: '2026-12-01', t: expense }), null, 'unknown rhythm');
const paycheck = { date: '2026-12-11', src: 'Job', gross: 9, tax: 0, net: 9, to: 'a' };
const plan = { needs: 5, wants: 4, savings: 0, invest: 0 };
eq(readRecord('pay', { ...paycheck, plan }), { ...paycheck, plan }, 'a paycheck with its own plan');
eq(readRecord('pay', { ...paycheck, plan: { needs: '5' } })?.plan, { needs: 5, wants: 0, savings: 0, invest: 0 }, 'gaps in a plan are 0');
eq(readRecord('pay', { ...paycheck, plan: { needs: 'x' } }), null, 'a plan that is not numbers');
eq(readRecord('cfg', { name: 7, ...plan }), null, 'a saved plan needs a real name');
eq(readRecord('cfg', { done: '2027-01-04', since: 'soon', sample: 'x' }), { done: '2027-01-04' }, 'a strange start date never hides the settings');
eq(readRecord('cfg', { since: '2027-01-04', sample: 3, only: true }), { since: '2027-01-04', sample: 3, only: true }, 'how someone started');
console.log(`${n - fail}/${n} model checks passed`);
process.exit(fail ? 1 : 0);
