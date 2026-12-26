// Unit tests for money in on a bank statement: what it is, where it came from, and whether it is logged already.
import { entryFor, guessSource, incomeKind, isSameButAmount } from '../src/model/bankIncome.ts';
import { findLogged, loggedFor } from '../src/model/bankMatch.ts';
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const row = (desc, amount = -10, date = '2026-12-10', type = '') => ({ date, desc, kind: '', type, amount });
const kinds = (list, isOwed = false) => list.map((d) => incomeKind(row(d), isOwed));
const all = (kind, n) => Array(n).fill(kind);
eq('interest', kinds(['INTEREST PAYMENT', 'DIVIDEND EARNED', 'INT PAID 0.42%', 'Monthly Interest Paid', 'ORDINARY DIV VTI']), all('interest', 5));
eq('pay', kinds(['ACME PAYROLL', 'DIRECT DEPOSIT ACME', 'ACME DIR DEP', 'GLOBEX SALARY']), all('pay', 4));
eq('moves', kinds(['Online Transfer from SAV ...1234', 'ACCT XFER', 'FUNDS TRANSFER']), all('move', 3));
eq('the type column says it moved', incomeKind(row('FROM 1234', -5, '2026-12-10', 'ACCT_XFER'), false), 'move');
eq('people and the tax office', kinds(['ZELLE TRANSFER FROM SAM', 'VENMO CASHOUT', 'IRS TREAS 310 TAX REF', 'MOBILE CHECK DEPOSIT']), all('other', 4));
eq('into a card is a payment', kinds(['PAYMENT THANK YOU', 'DIRECT PAYMENT'], true), all('move', 2));

const acct = (id, type, name = id) => ({ id, name, type, open: 0 });
const chk = acct('chk', 'checking', 'Chase Checking');
const sav = acct('sav', 'savings', 'Ally');
const visa = acct('visa', 'credit', 'Visa');
const three = [chk, sav, visa];
eq('by its name', guessSource('TRANSFER FROM ALLY BANK', chk, three), 'sav');
eq('by its kind', [guessSource('Transfer from SAV ...12', chk, three), guessSource('Transfer from CHK ...12', sav, three)], ['sav', 'chk']);
eq('a card is paid from checking', guessSource('PAYMENT THANK YOU', visa, three), 'chk');
eq('not if there are two', guessSource('PAYMENT THANK YOU', visa, [...three, acct('b', 'checking', 'Other')]), '');
eq('no guess without a sign', guessSource('TRANSFER', chk, three), '');

const line = { id: 'n', date: '2026-12-10', desc: 'X', amt: -50, cat: 'wants', from: 'sav', to: '' };
const save = (as, more = {}) => entryFor({ ...line, ...more }, { as, source: 'chk' }, three);
eq('money in', save('kept'), { collection: 'pay', record: { src: 'X', gross: 50, tax: 0, net: 50, to: 'sav', extra: 'kept', id: 'n', date: '2026-12-10' } });
eq('a paycheck', [save('pay').record.net, 'extra' in save('pay').record], [50, false]);
eq('from checking into savings is saving', [save('move').record.cat, save('move').record.from, save('move').record.to, save('move').record.amt], ['savings', 'chk', 'sav', 50]);
eq('a card payment is a transfer', save('move', { from: 'visa' }).record.cat, 'xfer');
eq('a refund stays one', save('refund').record, line);
const rule = { id: 'job', kind: 'pay', freq: 'weekly', start: '2026-12-10', day: 10, active: true, vary: true, t: { src: 'Job', gross: 100, tax: 0, net: 100, to: 'sav', plan: { needs: 50, wants: 50, savings: 0, invest: 0 } } };
const answer = entryFor(line, { as: 'pay', source: '', answers: { rule, id: 'rjob_20261210' } }, three).record;
eq('answers a repeating one, with its plan', [answer.id, answer.rec, answer.plan.needs], ['rjob_20261210', 'job', 25]);

// never twice
const pay = (id, date, net, to, more = {}) => ({ id, date, src: 'Dividend', gross: net, tax: 0, net, to, extra: 'kept', ...more });
const none = { exp: [], pay: [], owed: [] };
const alike = (r, e) => isSameButAmount(r, incomeKind(r, false), e);
const found = (rows, records, id = 'sav') => {
  const map = findLogged(rows, loggedFor(id, { ...none, ...records }), alike);
  return rows.map((r) => map.get(r)?.id ?? 0);
};
eq('money in logged before', found([row('DIVIDEND', -5)], { pay: [pay('a', '2026-12-09', 5, 'sav')] }), ['a']);
eq('not in another account', found([row('DIVIDEND', -5)], { pay: [pay('a', '2026-12-09', 5, 'chk')] }), [0]);
eq('its part of a split paycheck', found([row('ACME PAYROLL', -200)], { pay: [pay('a', '2026-12-10', 1000, 'chk', { extra: undefined, split: [{ to: 'sav', amt: 200 }] })] }), ['a']);
eq('a transfer, from the other side', found([row('TRANSFER FROM CHK', -50)], { exp: [{ ...line, id: 'm', amt: 50, from: 'chk', to: 'sav' }] }), ['m']);
eq('a dividend logged as a refund', found([row('DIVIDEND', -50)], { exp: [line] }), ['n']);
eq('an IOU that was paid back', found([row('ZELLE FROM SAM', -20)], { owed: [{ id: 'o', who: 'Sam', amt: 20, date: '', note: '', paid: true, paidDate: '2026-12-08', to: 'sav' }] }), ['o']);
eq('a repeating dividend of another size', found([row('DIVIDEND EARNED', -5.13)], { pay: [pay('a', '2026-12-10', 5, 'sav')] }), ['a']);
eq('the same size goes first', found([row('DIVIDEND', -5.13), row('DIVIDEND', -5)], { pay: [pay('a', '2026-12-10', 5, 'sav')] }), [0, 'a']);
eq('last week’s is another one', found([row('DIVIDEND', -5.13)], { pay: [pay('a', '2026-12-03', 5, 'sav')] }), [0]);
eq('a gift of another size is another gift', found([row('ZELLE FROM SAM', -25)], { pay: [pay('a', '2026-12-10', 20, 'sav', { src: 'Zelle from Sam' })] }), [0]);
eq('spending never matches money in', found([row('SHOP', 5)], { pay: [pay('a', '2026-12-10', 5, 'sav')] }), [0]);

console.log(`${count - failed}/${count} bank income checks passed`);
process.exit(failed ? 1 : 0);
