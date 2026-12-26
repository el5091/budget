// Bank files: columns, signs, dates, and rows that are already logged. The layouts are made up after common banks.
import { parseCsv } from '../src/lib/csv.ts';
import { isSpendingPositive, parseAmount, readBankFile } from '../src/model/bankFile.ts';
import { findLogged, loggedFor, pastExpense, refundChance, shopKey, tidyDescription } from '../src/model/bankMatch.ts';
let fail = 0;
let n = 0;
const eq = (got, want, name) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
eq(parseCsv('\uFEFFa,"b, c","say ""hi"""\r\n\r\n 1 ,2" sub,\n'), [['a', 'b, c', 'say "hi"'], ['1', '2" sub', '']], 'csv');
eq(parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']], 'semicolons');
eq(parseCsv('a,"two\nlines"'), [['a', 'two\nlines']], 'line break in quotes');
for (const [text, want] of Object.entries({
  '1,234.56': 1234.56, '$5': 5, '-$5.10': -5.1, '$-5.10': -5.1, '(12.00)': -12, '−3': -3, '12.00-': -12, '7.00 DR': -7,
  '7.00 CR': 7, '+4': 4, '.50': 0.5, abc: null, '': null, '12/03/2026': null, '2026-12-03': null, 'A 5': null,
})) eq(parseAmount(text), want, `amount ${text}`);

/** Out is negative, whatever the file did. */
const spent = (text, isCard = false) => {
  const file = readBankFile(text);
  const flip = isSpendingPositive(file, isCard) ? -1 : 1;
  return file.rows.map((r) => [r.date, r.desc, r.amount * flip]);
};
const want = [['2026-12-03', 'WEGMANS #12', -45.1], ['2026-12-02', 'PAYROLL ACME', 1000]];
const checking = `Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #
DEBIT,12/03/2026,"WEGMANS #12",-45.10,DEBIT_CARD,1954.90,,
CREDIT,12/02/2026,"PAYROLL ACME",1000.00,ACH_CREDIT,2000.00,,`;
eq(spent(checking), want, 'checking with signs');
eq(readBankFile(checking).balance, { amount: 1954.9, date: '2026-12-03' }, 'balance after the newest row');
eq(readBankFile(checking.split('\n').toSpliced(1, 2, ...checking.split('\n').slice(1).reverse()).join('\n')).balance.amount, 1954.9, 'oldest first too');
eq(spent('Date, Time, Amount, Type, Description\n2026-12-03, 01:00:00, -45.1, Withdrawal, WEGMANS #12\n2026-12-02, 01:00, 1000, Deposit, PAYROLL ACME'), want, 'iso dates');
eq(spent('Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-12-03,2026-12-04,1234,WEGMANS #12,Groceries,45.10,\n2026-12-02,2026-12-03,1234,PAYROLL ACME,,,1000'), want, 'debit and credit columns');
eq(spent('Status,Date,Description,Debit,Credit\nPending,12/04/2026,HOLD,1.00,\nCleared,12/03/2026,WEGMANS #12,45.10,\nCleared,12/02/2026,PAYROLL ACME,,-1000.00', true), want, 'pending rows wait, credit written negative');
eq(spent('Description,,Summary Amt.\nBeginning balance as of 12/01/2026,,"1,000.00"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance as of 12/01/2026,,"1,000.00"\n12/03/2026,"WEGMANS #12","-45.10","954.90"\n12/02/2026,PAYROLL ACME,"1,000.00","2,000.00"'), want, 'summary above the table');
eq(spent('"12/03/2026","-45.10","*","","WEGMANS #12"\n"12/02/2026","1000.00","*","","PAYROLL ACME"'), want, 'no column names');
eq(spent('Transaction Date,Transaction Description,Transaction Type,Amount\n12/03/26,WEGMANS #12,Debit,45.10\n12/02/26,PAYROLL ACME,Credit,1000'), want, 'direction in words');
eq(spent('Date,Description,Amount\n"Dec 3, 2026",WEGMANS #12,-45.10\n"Dec 2, 2026",PAYROLL ACME,1000'), want, 'months as words');
eq(spent('Date;Description;Amount\n13/12/2026;A;-1\n03/12/2026;B;-2').map((r) => r[0]), ['2026-12-13', '2026-12-03'], 'day first');
const card = [['2026-12-03', 'CAFE', -5], ['2026-12-02', 'SHOP', -20], ['2026-12-01', 'PAYMENT - THANK YOU', 300]];
eq(spent('Trans. Date,Post Date,Description,Amount,Category\n12/03/2026,12/04/2026,CAFE,5.00,Restaurants\n12/02/2026,12/03/2026,SHOP,20,Merchandise\n12/01/2026,12/01/2026,PAYMENT - THANK YOU,-300,Payments', true), card, 'card with positive purchases');
eq(spent('Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n12/03/2026,12/04/2026,CAFE,Food & Drink,Sale,-5.00,\n12/02/2026,12/03/2026,SHOP,Shopping,Sale,-20,\n12/01/2026,12/01/2026,PAYMENT - THANK YOU,,Payment,300,', true), card, 'card with negative purchases');
eq(spent('Date,Description,Amount\n12/03/2026,CAFE,5\n12/01/2026,AUTOPAY PAYMENT,-300', true).map((r) => r[2]), [-5, 300], 'one purchase, one payment');
eq(readBankFile('Date,Description,Amount\n12/03/2026,CAFE,5\nTotal,,5\n12/45/2026,X,5\n12/03/2026,X,five').unreadable, 3, 'unreadable lines are counted');
for (const bad of ['', 'hello', '{"app":"x"}', 'Date,Description,Amount', '%PDF-1.4\n1 0 obj', 'Name,Age\nAnn,5']) eq(readBankFile(bad), null, `not a bank file: ${bad.slice(0, 12)}`);

eq(shopKey('SQ *BLUE BOTTLE #123  ROCHESTER NY'), 'blue bottle rochester ny', 'shop');
eq(shopKey('POS DEBIT 12/03 WEGMANS 0045 ROCHESTER NY'), 'wegmans rochester ny', 'shop behind bank words');
eq(shopKey('12345'), '', 'only numbers');
eq(tidyDescription("POS PURCHASE JOE'S CAFE #12  000123456"), "Joe's Cafe #12", 'readable');
eq(tidyDescription('NETFLIX.COM LOS GATOS CA'), 'Netflix.com Los Gatos CA', 'web address and state');
eq(tidyDescription('Spotify USA'), 'Spotify USA', 'left alone');
eq(tidyDescription('CHECK 123456'), 'Check', 'numbers go'); eq(tidyDescription('0001234567'), '0001234567', 'never empty');
const e = (id, date, desc, amt, from = 'c') => ({ id, date, desc, amt, from, to: '', cat: 'needs' });
eq(pastExpense('WEGMANS #12 ROCHESTER NY', [e(1, '2026-11-01', 'Wegmans', 5)])?.name, 'Wegmans', 'your own name for it');
eq(pastExpense('STARBUCKS 456', [e(1, '2026-11-01', 'Starbucks 123', 5)])?.name, 'Starbucks 456', 'same shop, other store');
eq(pastExpense('GASTRO PUB', [e(1, '2026-11-01', 'Gas', 5)]), null, 'only whole words');
const row = (date, desc, size) => ({ date, desc, kind: '', amount: size });
const logged = (rows, list, acct = 'c') => { const m = findLogged(rows, loggedFor(acct, { exp: list, pay: [], owed: [] })); return rows.map((r) => m.get(r)?.id ?? 0); };
eq(logged([row('2026-12-03', 'CAFE', 5), row('2026-12-03', 'CAFE', 5)], [e(1, '2026-12-03', 'Cafe', 5)]), [1, 0], 'two coffees, one logged');
eq(logged([row('2026-12-05', 'RENT CO', 900)], [e(1, '2026-12-01', 'Rent', 900)]), [1], 'posted days later');
eq(logged([row('2026-12-06', 'RENT CO', 900)], [e(1, '2026-12-01', 'Rent', 900)]), [0], 'too far apart');
eq(logged([row('2026-12-03', 'CAFE', 5)], [e(1, '2026-12-03', 'Cafe', 5, 'other')]), [0], 'other account');
eq(logged([row('2026-12-03', 'CAFE', 5)], [e(1, '2026-12-03', 'Cafe', 5, '')]), [1], 'no account given');
eq(logged([1, 2, 3, 4, 5].map((d) => row(`2026-12-0${d}`, 'SUBWAY', 2.9)), [1, 2, 3].map((d) => e(d, `2026-12-0${d}`, 'Subway', 2.9))), [1, 2, 3, 0, 0], 'daily fares');
eq(logged([row('2026-12-03', 'BOOKS', 5), row('2026-12-03', 'CAFE', 5)], [e(1, '2026-12-03', 'Cafe', 5)]), [0, 1], 'the right shop first');
eq(logged([row('2026-12-03', 'CAFE', -5), row('2026-12-03', 'CAFE', 5)], [e(1, '2026-12-03', 'Cafe', 5)]), [0, 1], 'a refund is not a copy of the purchase');
eq(logged([row('2026-12-03', 'CAFE', -5)], [e(1, '2026-12-03', 'Cafe', -5)]), [1], 'a refund logged before');
const back = (desc, card, known = false, kind = '', type = '') => refundChance({ date: '2026-12-03', desc, kind, type, amount: -5 }, card, known);
eq(['AMAZON REFUND', 'Merchandise return', 'POS REVERSAL 12/03', 'CASH BACK REWARD'].map((d) => back(d, false)), ['sure', 'sure', 'sure', 'sure'], 'says so');
eq(['ONLINE PAYMENT THANK YOU', 'AUTOPAY 1234', 'RETURNED PAYMENT', 'INTEREST CREDIT'].map((d) => back(d, true, true)), ['none', 'none', 'none', 'none'], 'payments to a card are not refunds');
const few = readBankFile('Date,Description,Type,Amount\n12/20/2026,SHOP,Return,25.00\n12/18/2026,CAFE,Sale,-60.00\n12/17/2026,BANK,Payment,300.00');
eq(isSpendingPositive(few, true), false, 'the type column gives the direction');
eq([back('TARGET 0042', true, true), back('ZEBRA 12', true)], ['sure', 'maybe'], 'a shop crediting a card');
eq([back('TARGET 0042', true, false, '', 'Return'), back('ACME', true, true, '', 'ACH_CREDIT'), back('ACME', true, true, '', 'Payment')], ['sure', 'none', 'none'], 'the type column says so');
eq(['ONLINE PMT WEB', 'CAPITAL ONE MOBILE PMT', 'CHASE EPAY', 'BILLPAY 1234', 'BILL PAY 1234', 'ACH CREDIT BANK OF EXAMPLE', 'CHECK RECEIVED', 'LOAN PRINCIPAL CREDIT'].map((d) => back(d, true, true)), Array(8).fill('none'), 'other ways to pay a card');
 eq(back('TARGET 0042', true, false, 'Payment'), 'none', 'the bank calls it a payment');
eq(['ACME PAYROLL', 'IRS TREAS 310 TAX REFUND', 'ZELLE FROM SAM', 'Transfer from savings'].map((d) => back(d, false)), ['none', 'none', 'none', 'none'], 'income is not a refund');
eq(back('TARGET 0042', false, true), 'maybe', 'a shop you know'); eq(back('SAM', false, true, 'ACCT_XFER'), 'none', 'a transfer');
console.log(`${n - fail}/${n} bank file checks passed`);
process.exit(fail ? 1 : 0);
