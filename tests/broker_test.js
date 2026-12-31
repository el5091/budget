// Purchase days, brokers' files, and what they add up to.
import { readBrokerFile } from '../src/model/brokerFile.ts';
import { editHolding } from '../src/model/holdings.ts';
import { longTermFrom, setLotDay, takeOldest, undatedShares } from '../src/model/lots.ts';
import { changeBetween, fitPosition, positionFrom, positionOf } from '../src/model/positions.ts';

let count = 0;
let failed = 0;
function eq(name, got, want) {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
}

// purchase days
const lots = [{ d: '2024-01-05', sh: 4, c: 400 }, { d: '2025-03-01', sh: 6, c: 900 }];
eq('a sale takes the oldest first', takeOldest(lots, 5), [{ d: '2025-03-01', sh: 5, c: 750 }]);
eq('selling all leaves none', takeOldest(lots, 10), []);
const h = { id: 'h', sym: 'AAPL', sh: 12, cost: 1500, base: 1500, off: 0, since: '2025-05-05', lots };
eq('shares without a day', undatedShares(h), 2);
eq('giving them one', setLotDay(h, -1, '2023-07-07').lots[0], { d: '2023-07-07', sh: 2, c: 200 });
eq('moving a purchase', setLotDay(h, 0, '2026-01-01').lots.map((l) => l.d), ['2025-03-01', '2026-01-01']);
eq('taking a day away', undatedShares(setLotDay(h, 0, '')), 6);
eq('no lots, no field', 'lots' in setLotDay({ ...h, lots: [lots[0]] }, 0, ''), false);
eq('a year and a day', [longTermFrom('2025-03-01'), longTermFrom('2024-02-29')], ['2026-03-02', '2025-03-02']);
const sell = editHolding(h, { shares: 12, costPerShare: 125, sellShares: 3, sellPrice: 200 }).holding;
eq('selling: undated first, then the oldest', [sell.sh, sell.lots.map((l) => l.sh)], [9, [3, 6]]);
const split = editHolding(h, { shares: 24, costPerShare: 125, sellShares: 0, sellPrice: 0 }).holding;
eq('a split doubles every purchase', split.lots.map((l) => [l.sh, l.c]), [[8, 400], [12, 900]]);
const more = editHolding(h, { shares: 12.5, costPerShare: 125, sellShares: 0, sellPrice: 0 }).holding;
eq('a few more have no day', undatedShares(more), 2.5);
const one = editHolding({ ...h, sh: 4, cost: 400, lots: [lots[0]] }, { shares: 4, costPerShare: 110, sellShares: 0, sellPrice: 0 }).holding;
eq('one purchase follows the price paid', one.lots, [{ d: '2024-01-05', sh: 4, c: 440 }]);

// Robinhood's activity: newest first, a description over two lines, options, splits
const ROBINHOOD = `"Activity Date","Process Date","Settle Date","Instrument","Description","Trans Code","Quantity","Price","Amount"
"12/20/2025","12/20/2025","12/20/2025","AAPL","Cash Div: R/D 2025-12-10 P/D 2025-12-20 - 8 shares at 0.26","CDIV","","","$2.08"
"11/03/2025","11/03/2025","11/05/2025","AAPL","Apple
CUSIP: 037833100","Sell","2","$250.00","$500.00"
"10/01/2025","10/01/2025","10/02/2025","TSLA","TSLA 10/17/2025 Call $300.00","BTO","1","$5.00","($500.04)"
"09/15/2025","09/15/2025","09/15/2025","","ACH Deposit","ACH","","","$1,000.00"
"08/01/2025","08/01/2025","08/01/2025","NVDA","NVIDIA
CUSIP: 67066G104","SPL","9","",""
"06/02/2025","06/02/2025","06/03/2025","NVDA","NVIDIA
CUSIP: 67066G104","Buy","1","$1,000.00","($1,000.00)"
"03/03/2025","03/03/2025","03/05/2025","AAPL","Apple
CUSIP: 037833100","Buy","5","$200.00","($1,000.00)"
"03/03/2025","03/03/2025","03/05/2025","AAPL","Apple
CUSIP: 037833100","Buy","5","$200.00","($1,000.00)"
"01/02/2025","01/02/2025","01/02/2025","GPRO","GoPro
CUSIP: 38268T103","REC","1","",""
"The data provided is for informational purposes only."
`;
const file = readBrokerFile(ROBINHOOD);
eq('lines read', [file.trades.length, file.options, file.others], [7, 1, 1]);
eq('oldest first', file.trades.map((t) => `${t.d} ${t.k} ${t.sym} ${t.sh}`), [
  '2025-01-02 in GPRO 1', '2025-03-03 buy AAPL 5', '2025-03-03 buy AAPL 5', '2025-06-02 buy NVDA 1',
  '2025-08-01 split NVDA 9', '2025-11-03 sell AAPL 2', '2025-12-20 div AAPL 0',
]);
eq('two equal purchases stay two', new Set(file.trades.map((t) => t.key)).size, 7);
eq('names without the rest', file.trades[1].name, 'Apple');
const of = (sym, from = file) => positionFrom(from.trades.filter((t) => t.sym === sym));
eq('AAPL', of('AAPL'), { sh: 8, cost: 1600, lots: [{ d: '2025-03-03', sh: 3, c: 600 }, { d: '2025-03-03', sh: 5, c: 1000 }], rg: 100, isIncomplete: false });
eq('the split', of('NVDA'), { sh: 10, cost: 1000, lots: [{ d: '2025-06-02', sh: 10, c: 1000 }], rg: 0, isIncomplete: false });
eq('a free share cost nothing', of('GPRO').cost, 0);
eq('a file that starts too late', positionFrom([{ sym: 'A', d: '2025-01-01', k: 'sell', sh: 1, amt: 5 }]).isIncomplete, true);
eq('a reverse split in two lines', positionFrom([
  { d: '2024-01-01', k: 'buy', sh: 100, amt: 100 },
  { d: '2025-01-01', k: 'split', sh: -100 },
  { d: '2025-01-01', k: 'split', sh: 10 },
]).lots, [{ d: '2024-01-01', sh: 10, c: 100 }]);
eq('moved here: price unknown', 'cost' in positionFrom([{ d: '2024-01-01', k: 'in', sh: 3 }]), false);
eq('taken away with an S', readBrokerFile(ROBINHOOD.replace('"SPL","9"', '"SPR","9S"')).trades[4].sh, -9);

// other brokers
const schwab = readBrokerFile(`"Date","Action","Symbol","Description","Quantity","Price","Fees & Comm","Amount"
"03/12/2025","Reinvest Shares","VTI","VANGUARD TOTAL STOCK MARKET ETF","0.5","$280.00","","-$140.00"
"03/12/2025","Reinvest Dividend","VTI","VANGUARD TOTAL STOCK MARKET ETF","","","","$140.00"
"01/10/2025","Buy","BRK/B","BERKSHIRE HATHAWAY","2","$450.00","","-$900.00"
"01/09/2025","MoneyLink Transfer","","Tfr BANK","","","","$2,000.00"`);
eq('Schwab', [schwab.trades.map((t) => `${t.k} ${t.sym} ${t.amt}`), schwab.others], [['buy BRK.B 900', 'div VTI 140', 'buy VTI 140'], 1]);
const fidelity = readBrokerFile(`

Run Date,Action,Symbol,Description,Type,Quantity,Price ($),Commission ($),Fees ($),Accrued Interest ($),Amount ($),Settlement Date
 02/03/2025,"YOU BOUGHT VANGUARD INDEX FDS S&P 500 ETF SHS (VOO) (Cash)", VOO,"VANGUARD INDEX FDS S&P 500 ETF",Cash,1.5,550,,,,-825,02/04/2025
 01/31/2025,"DIVIDEND RECEIVED FIDELITY GOVERNMENT MONEY MARKET (SPAXX) (Cash)", SPAXX,"FIDELITY GOVERNMENT MONEY MARKET",Cash,0,,,,,3.21,`);
eq('Fidelity', fidelity.trades.map((t) => `${t.d} ${t.k} ${t.sym} ${t.sh} ${t.amt}`), ['2025-01-31 div SPAXX 0 3.21', '2025-02-03 buy VOO 1.5 825']);
const held = readBrokerFile(`Account Number,Account Name,Symbol,Description,Quantity,Last Price,Current Value,Cost Basis Total,Average Cost Basis,Type
X1,Individual,SPAXX**,HELD IN MONEY MARKET,,,$50.00,,,Cash
X1,Individual,AAPL,APPLE INC,10,$200,$2000,$1500.50,$150.05,Cash
X2,Roth,AAPL,APPLE INC,2,$200,$400,$300,$150,Cash
X1,Individual,VOO,VANGUARD S&P 500,1.25,$550,$687.50,n/a,,Cash`);
eq('a list of what is held', [held.trades.length, held.positions], [0, [{ sym: 'AAPL', sh: 12, name: 'APPLE INC', cost: 1800.5 }, { sym: 'VOO', sh: 1.25, name: 'VANGUARD S&P 500' }]]);
eq('something else', [readBrokerFile('a,b\n1,2'), readBrokerFile('')], [null, null]);

// what it changes here
const fit = { id: 'n', sym: 'AAPL', acct: 'x', price: 0, today: '2026-01-01', isCovered: true, cash: 5000 };
const typed = { id: 'h', sym: 'AAPL', acct: 'x', sh: 8, base: 1700, off: 1500 };
eq('only the details', changeBetween(typed, of('AAPL')), 'details');
const fitted = fitPosition(typed, of('AAPL'), fit);
eq('typed by hand: gains days and cost, the balance stays', [fitted.used, fitted.holding.id, fitted.holding.off, fitted.holding.cost, fitted.holding.lots.length], [0, 'h', 1500, 1600, 2]);
eq('the same after that', changeBetween(fitted.holding, of('AAPL')), 'same');
eq('others', ['new', 'count', 'sold'].map((_, i) => changeBetween([undefined, { ...typed, sh: 5 }, typed][i], i === 2 ? { ...of('AAPL'), sh: 0 } : of('AAPL'))), ['new', 'count', 'sold']);
eq('a new one inside the balance', fitPosition(undefined, of('AAPL'), { ...fit, price: 250 }).used, 2000);
eq('no more than the cash there', fitPosition(undefined, of('AAPL'), { ...fit, price: 250, cash: 300 }).used, 300);
eq('on top of the balance', fitPosition(undefined, of('AAPL'), { ...fit, price: 250, isCovered: false }).used, 0);
eq('a list keeps the days', positionOf({ sym: 'AAPL', sh: 6 }, h).lots.map((l) => l.sh), [6]);

console.log(`${count - failed}/${count} broker file checks passed`);
process.exit(failed ? 1 : 0);
