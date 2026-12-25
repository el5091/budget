// PDF statements: lines, columns, which way the money went, years and the check against the balances.
// The layouts are made up after common banks. Each letter is 6 points wide, each line 12 high.
import { amountsOn, linesOf } from '../src/model/statementLines.ts';
import { readStatement } from '../src/model/statement.ts';
let fail = 0;
let n = 0;
const eq = (got, want, name) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, '\n  got ', JSON.stringify(got), '\n  want', JSON.stringify(want));
  }
};
/** Pages are divided by a line with only "===". Text two or more spaces apart becomes a piece of its own. */
const pieces = (text) => text.split('\n===\n').flatMap((page, p) => page.split('\n').flatMap((line, i) =>
  [...line.matchAll(/\S+(?: \S+)*/g)].map((m) => ({ text: m[0], page: p, x: m.index * 6, right: (m.index + m[0].length) * 6, y: i * 12, height: 10 }))));
const read = (text) => readStatement(linesOf(pieces(text)), '2027-02-01');
const short = (s) => s && [s.rows.map((r) => [r.date.slice(2), r.desc, r.amount]), s.difference, s.unreadable];

// pieces to lines
const at = (text, x, right, y = 0) => ({ text, page: 0, x, right, y, height: 10 });
eq(linesOf([at('10', 41, 53), at('WEG', 0, 18), at('MANS', 18.5, 40, 1), at('next', 0, 20, 12)]).map((l) => l.text), ['WEGMANS10', 'next'], 'touching pieces are one word');
eq(linesOf([at('$4', 0, 11), at('5.10', 12.8, 30), at('A', 40, 46), at('B', 47.8, 54)])[0].text, '$45.10 A B', 'amounts are not cut in two');
eq(linesOf([at('Total', 0, 30), at('Total', 0.4, 30.4)])[0].text, 'Total', 'drawn twice to look bold');
const amounts = (text) => amountsOn(linesOf(pieces(text))[0]).map((m) => [m.size, m.mark]);
for (const [text, want] of Object.entries({
  '$1,234.56': [[1234.56, '']], '- $45.10': [[45.1, '-']], '−45.10': [[45.1, '-']], '45.10-': [[45.1, '-']], '(45.10)': [[45.1, '-']],
  '$ 45.10 CR': [[45.1, 'CR']], '45.10DR': [[45.1, 'DR']], '+.50': [[0.5, '+']], 'SHOP -   45.10': [[45.1, '']], 'SHOP   - 45.10': [[45.1, '-']],
  '19.99%  1.2345  12/03  1.234.56': [], '$      45.10    1,000.00': [[45.1, ''], [1000, '']],
})) eq(amounts(text), want, `amounts in ${text}`);

const five = [
  ['26-12-03', 'WEGMANS #12 ROCHESTER NY', -45.1],
  ['26-12-05', 'NETFLIX.COM', -15],
  ['26-12-15', 'ACME PAYROLL', 1000],
];
// one signed column and a running balance, no years, a description over two lines
eq(short(read(`
December 01, 2026 through December 31, 2026
CHECKING SUMMARY
Beginning Balance                              $1,000.00
Deposits and Additions                          1,000.00
ATM & Debit Card Withdrawals                      -60.10
Ending Balance                                 $1,939.90
TRANSACTION DETAIL
DATE     DESCRIPTION                             AMOUNT      BALANCE
         Beginning Balance                                 $1,000.00
12/03    Card Purchase 12/02 Wegmans #12          -45.10      954.90
         Rochester NY Card 1234
12/05    Recurring Card Purchase 12/04 NETFLIX.COM -15.00      939.90
12/15    Acme Payroll                           1,000.00    1,939.90
         Ending Balance                                    $1,939.90
Page 1 of 2`)), [[['26-12-03', 'Wegmans #12 Rochester NY', -45.1], ['26-12-05', 'NETFLIX.COM', -15], ['26-12-15', 'Acme Payroll', 1000]], 0, 0], 'signed amounts');

// headings say the direction; daily balances are not transactions
const sections = (minus) => `
Your account for December 1, 2026 to December 31, 2026
Beginning balance on December 1, 2026                 $1,000.00
Ending balance on December 31, 2026                   $1,889.90
Deposits and other additions
Date       Description                                   Amount
12/15/26   ACME PAYROLL                                1,000.00
Total deposits and other additions                    $1,000.00
Withdrawals and other subtractions
Date       Description                                   Amount
12/03/26   WEGMANS #12 ROCHESTER NY                      ${minus}45.10
12/05/26   NETFLIX.COM                                   ${minus}15.00
Total withdrawals and other subtractions                -$60.10
Checks
Date       Check #        Amount    Date     Check #     Amount
12/08/26   1234            20.00    12/09/26  1235        30.00
Daily ledger balances
Date         Balance ($)   Date        Balance ($)
12/01          1,000.00    12/15         1,889.90`;
const withChecks = [five[2], five[0], five[1], ['26-12-08', 'Check 1234', -20], ['26-12-09', 'Check 1235', -30]];
eq(short(read(sections('-'))), [withChecks, 0, 0], 'headings and signs');
eq(short(read(sections(' '))), [withChecks, 0, 0], 'headings without signs');
eq(read(sections('-')).balance, { amount: 1889.9, date: '2026-12-31' }, 'ending balance');

// money in and out in columns of their own, names over two lines
eq(short(read(`
Statement period activity summary
Beginning balance on 12/1                             $1,000.00
Ending balance on 12/31/2026                          $1,939.90
          Check                                Deposits/    Withdrawals/   Ending daily
Date     Number   Description                 Additions    Subtractions        balance
12/3              Purchase authorized on 12/02 WEGMANS #12       45.10
                  ROCHESTER NY S586336 Card 1234
12/5              NETFLIX.COM                                     15.00          939.90
12/15             ACME PAYROLL                 1,000.00                       1,939.90`)),
[[['26-12-03', 'WEGMANS #12 ROCHESTER NY S586336', -45.1], five[1], five[2]], 0, 0], 'two columns');
eq(short(read(`
Date         Description                  Credits      Debits     Balance
12/01/2026   Beginning Balance                                  $1,000.00
12/03/2026   WEGMANS #12 ROCHESTER NY       $0.00     -$45.10     $954.90
12/05/2026   NETFLIX.COM                    $0.00     -$15.00     $939.90
12/15/2026   ACME PAYROLL               $1,000.00      -$0.00   $1,939.90
12/31/2026   Ending Balance                                     $1,939.90`)), [five, 0, 0], 'zeros in the other column');

// nothing but a running balance tells the direction
const plain = `
Opening balance      1,000.00
Date       Description                      Amount     Balance
12/03/26   WEGMANS #12 ROCHESTER NY          45.10      954.90
12/05/26   NETFLIX.COM                       15.00      939.90
12/15/26   ACME PAYROLL                   1,000.00    1,939.90`;
eq(short(read(plain)), [five, null, 0], 'by the running balance');

// cards: purchases are positive, payments have a minus, and the year turns
const card = `
Opening/Closing Date   12/11/26 - 01/10/27          Credit Limit $5,000
Payment Due Date       02/07/27
Previous Balance                         $300.00
New Balance                               $47.10
Minimum Payment Due                       $25.00
ACCOUNT ACTIVITY
Date of
Transaction      Merchant Name or Transaction Description        $ Amount
PAYMENTS AND OTHER CREDITS
12/20        AUTOPAY PAYMENT - THANK YOU                          -300.00
12/22        TARGET 0042 ROCHESTER NY                              -13.00
PURCHASE
12/28        WEGMANS #12 ROCHESTER NY                               45.10
01/02        NETFLIX.COM                                            15.00
2027 Totals Year-to-Date
Total fees charged in 2027               $0.00`;
const cardRows = [['26-12-20', 'AUTOPAY PAYMENT - THANK YOU', 300], ['26-12-22', 'TARGET 0042 ROCHESTER NY', 13], ['26-12-28', 'WEGMANS #12 ROCHESTER NY', -45.1], ['27-01-02', 'NETFLIX.COM', -15]];
eq(short(read(card)), [cardRows, 0, 0], 'a card over new year');
eq(read(card).balance, { amount: 47.1, date: '2027-01-10' }, 'what is owed');

// two dates, month names, the sign apart from the amount, balances under their names, a box beside the table
eq(short(read(`
Dec 11, 2026 - Jan 10, 2027   |   31 days in Billing Cycle
Payment Due Date    Minimum Payment Due     Credit Limit
Previous Balance      New Balance
$300.00               $47.10
SAM SMITH #1234: Payments, Credits and Adjustments
Trans Date  Post Date   Description                            Amount
Dec 20      Dec 20      AUTOPAY PAYMENT - THANK YOU          - $300.00    Rewards
Dec 22      Dec 23      TARGET 0042 ROCHESTER NY              - $13.00    Balance as of 01/10
SAM SMITH #1234: Transactions
Trans Date  Post Date   Description                            Amount
Dec 28      Dec 29      WEGMANS #12 ROCHESTER NY                $45.10         $12.34
Jan 2       Jan 3       NETFLIX.COM                             $15.00`)), [cardRows, 0, 0], 'two dates and a box beside it');

// reference numbers, categories, foreign money, text and amount on different lines
const extras = read(`
Closing Date 12/31/2026    New Balance $80.10   Credit Line $900   Previous Balance $0.00
Transaction  Posting                               Reference  Account
Date         Date     Description                  Number     Number     Category       Amount
12/03        12/04    WEGMANS #12 ROCHESTER NY     1234       5678       Groceries       45.10
12/05        12/06    NETFLIX.COM                  1235       5678       Services        15.00
12/08        12/09    CAFE PARIS
                      FRANCE                       1236       5678                       20.00
12/07  EURO  18.40 X 1.0869 (EXCHG RATE)`);
eq([short(extras), extras.rows.map((r) => r.kind)], [[[five[0], five[1], ['26-12-08', 'CAFE PARIS FRANCE', -20]], 0, 0], ['Groceries', 'Services', '']], 'extra columns');

// it says so when something does not add up
eq(read(card.replace(/12\/28.*\n/, '')).difference, 45.1, 'a missing line shows');
eq(read(card.replace('$47.10', '$50.00')).difference, 2.9, 'balances that differ');
const broken = read(`${plain}\n12/20/26   SMUDGED CAFE\n12/21/26   BOOKS                             5.00      1,934.90`);
eq([broken.rows.length, broken.unreadable], [4, 1], 'a line without an amount is counted');
// more than one account
const two = read(`${sections('-')}
===
Savings
Beginning balance on December 1, 2026                 $5,000.00
Ending balance on December 31, 2026                   $5,001.00
Deposits and other additions
12/31/26   INTEREST PAID                                   1.00
12/31/26   GIFT                                            2.00`);
eq([two.isCombined, two.rows.length, two.balance], [true, 7, null], 'two accounts');
// the table goes on after a page break, with a footer and header between
eq(short(read(card.replace('PURCHASE\n', 'PURCHASE\nPage 1 of 2     Call 1-800-555-0100 for questions.\n===\nSAM SMITH   Statement Date: 01/10/27\n'))), [cardRows, 0, 0], 'over two pages');

// the year: how the period is written, offers with later dates, and none at all
const years = (top) => { const got = read(`${top}\nBeginning balance  $100.00\nEnding balance  $39.90\nDate   Description   Amount\n12/28  WEGMANS  -45.10\n01/02  NETFLIX  -15.00`); return [got.rows.map((r) => r.date), got.isYearKnown]; };
const known = [['2024-12-28', '2025-01-02'], true];
for (const top of ['Billing Period: 12/11/24-01/10/25', 'Statement Period: Dec 11 2024-Jan 10 2025', 'December 11, 2024 through January 10, 2025', 'December 11 - January 10, 2025', 'Statement closing date 01/10/2025\nOffer valid 02/01/2025 through 01/31/2026', 'Payment due 02/05/2025\nClosing date 01/10/2025', '2024-12-11 to 2025-01-10'])
  eq(years(top), known, `period: ${top}`);
eq(years('January 10, 2025   Page 1 of 4'), [known[0], false], 'only a date at the top');
eq(years('Hello')[1], false, 'no date at all');
eq(read(plain).isYearKnown, true, 'years on the lines');

// a bank statement that talks about cards, and the other way round
const union = (balances) => read(`${balances ? 'Beginning balance  $1,000.00\nEnding balance  $1,954.90' : ''}
Ask about our Visa: no minimum payment due for 60 days, no cash advance fee, new balance transfers.
Statement period 12/01/26 - 12/31/26
Date      Description                Amount
12/03     WEGMANS                   -45.10
12/15     ACME PAYROLL            1,000.00`);
eq([union(true), union(false)].map((u) => [u.rows.map((r) => r.amount), u.difference, u.isWayKnown]), [[[-45.1, 1000], 0, true], [[-45.1, 1000], null, true]], 'not a card');
eq(read('Statement period 12/01/26 - 12/31/26\nDate   Description   Amount\n12/03   WEGMANS   -45.10\n12/04   ZEBRA   20.00').isWayKnown, false, 'nothing says which way');
// a credit union calls its balances what a card does
const shares = read(`Statement period 12/01/26 - 12/31/26\nPrevious balance  $1,000.00\nNew balance  $1,954.90\nDate   Description                          Amount\n12/03   Point of Sale Withdrawal WEGMANS   -45.10\n12/15   Deposit ACME PAYROLL              1,000.00`);
eq([shares.rows.map((r) => r.amount), shares.difference, shares.isWayKnown], [[-45.1, 1000], 0, true], 'what the lines say outweighs the names');
// an idle account must not make it look right
const idle = read(`Statement period 12/01/26 - 12/31/26\nBeginning balance  $1,000.00\nEnding balance  $900.00\nDate   Description   Amount\n12/03   Transfer to savings   -100.00\nSavings\nBeginning balance  $500.00\nEnding balance  $600.00\n12/03   Transfer from checking   100.00\nClub\nBeginning balance  $25.00\nEnding balance  $25.00`);
eq([idle.isCombined, idle.difference, idle.balance], [true, null, null], 'several accounts are never said to add up');

const table = (rows, head = 'Date     Description                          Amount') => short(read(`Statement period 12/01/26 - 12/31/26\n${head}\n${rows}`))[0].map((r) => r.slice(1));
eq(table('12/03    CAFE PARIS       18.40            $20.00'), [['CAFE PARIS 18.40', -20]], 'the amount closest to its column');
eq(table('12/03  GIFT CARD 25.00 STARBUCKS   25.50', ''), [['GIFT CARD 25.00 STARBUCKS', -25.5]], 'an amount inside the text');
eq(table('12/03    CAFE PARIS       18.40            $20.00', ''), [['CAFE PARIS 18.40', -20]], 'dollars, not the foreign amount');
eq(table('12/03    WEGMANS     $45.10⧫', ''), [['WEGMANS', -45.1]], 'a sign stuck to the amount');
eq(read('12/03  WEGMANS  $45.10\n12/05  SHOP  Z15.00Z').unreadable, 1, 'an amount that cannot be read is counted');
eq(table('12/03        45.10   WEGMANS\n12/05        15.00   NETFLIX.COM', 'Date        Amount   Description'), [['WEGMANS', -45.1], ['NETFLIX.COM', -15]], 'the text after the amount');
eq(table('12/03    WEGMANS                               45.10\n         NETFLIX.COM                           15.00'), [['WEGMANS', -45.1], ['NETFLIX.COM', -15]], 'one date for two');
eq(table('12/03    WEGMANS                               45.10          Rewards\n                                                              Deposits\n12/05    NETFLIX.COM                           15.00'), [['WEGMANS', -45.1], ['NETFLIX.COM', -15]], 'headings of a box beside it');
eq(table('12/03    ZELLE                                 45.10\n         TO SAM\n         REF A\n         DEPOSIT\n12/05    NETFLIX.COM                           15.00').map((r) => r[1]), [-45.1, -15], 'long text is not a heading');
eq(table('12/03    7-11 ROCHESTER                        45.10\n12/05    MARTINS 12 ROCHESTER                  15.00'), [['7-11 ROCHESTER', -45.1], ['MARTINS 12 ROCHESTER', -15]], 'shops that look like dates');
eq(read('Statement period 12/01/26 - 12/31/26\nDate     Description                Amount\n12/03    SMUDGED\n\n12/05    BOOKS                       5.00').unreadable, 1, 'the first line without an amount');
eq(short(read(`Statement period 12/01/26 - 12/31/26
          Check                               Deposits/    Withdrawals/   Ending daily
Date     Number   Description                 Additions    Subtractions        balance
12/08    1234     Check                                          20.00          80.00
Checks
Number   Date       Amount
1234     12/08       20.00`))[0].length, 1, 'a check listed twice');

eq([read(''), read('Dear customer,\nOn December 3, 2026 we change our terms.\nThe fee is $5.00.')], [null, null], 'not a statement');
eq(read('12/03  WEGMANS  45.10\n12/05  NETFLIX  15.00').rows.map((r) => [r.date, r.amount]), [['2026-12-03', -45.1], ['2026-12-05', -15]], 'no names, years or balances');
eq(short(read('Dec 2, 2026  SHOP  $5.00\n02/30/2026  SHOP  $5.00')), [[['26-12-02', 'SHOP', -5]], null, 1], 'a day that does not exist');
console.log(`${n - fail}/${n} statement checks passed`);
process.exit(fail ? 1 : 0);
