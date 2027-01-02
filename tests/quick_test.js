// Unit tests for quick add: what a line like "coffee 4.50 yesterday" turns into.
process.env.TZ = 'America/New_York';
const { readDescription, readQuickEntry } = await import('../src/model/quickEntry.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const TODAY = '2026-12-24'; // a Thursday
const ACCOUNTS = ['Everyday checking', 'Bills checking', 'Visa', 'Rewards card', 'Cash'].map((name) => ({ id: name, name, type: 'checking', open: 0 }));
const read = (text, today = TODAY) => {
  const { desc, amount, date, from, isRefund } = readQuickEntry(text, today, ACCOUNTS);
  return [desc, amount, date?.slice(5) ?? '', from ?? '', ...(isRefund ? ['refund'] : [])];
};
const day = (text, today) => readQuickEntry(text, today ?? TODAY, ACCOUNTS).date;

// amounts
eq('the example', read('coffee 4.50 yesterday'), ['Coffee', 4.5, '12-23', '']);
eq('amount first', read('12 lunch'), ['Lunch', 12, '', '']);
eq('dollar sign and thousands', read('Rent $1,350'), ['Rent', 1350, '', '']);
eq('a sum', read('groceries 12.50+8'), ['Groceries', 20.5, '', '']);
eq('for and at', [read('4.50 for coffee'), read('$20 at the zoo')], [['Coffee', 4.5, '', ''], ['The zoo', 20, '', '']]);
eq('a number in the name', read('7 eleven 3.25'), ['7 eleven', 3.25, '', '']);
eq('the last of two plain ones', read('route 66 diner 14'), ['Route 66 diner', 14, '', '']);
eq('dollars beat a plain number', read('$8 pier 39'), ['Pier 39', 8, '', '']);
eq('no amount yet', read('coffee'), ['Coffee', null, '', '']);
eq('only an amount', read('12'), ['', 12, '', '']);
eq('nothing', read('   '), ['', null, '', '']);
eq('stuck to a word is not an amount', read('mp3 player'), ['Mp3 player', null, '', '']);
eq('zero is not an amount', read('coffee 0'), ['Coffee 0', null, '', '']);

// dates
eq('days', ['today', 'yesterday', '3 days ago', 'friday', 'thursday', 'last thursday', 'on mon', 'wed'].map((d) => day(`tea 2 ${d}`)?.slice(5)), ['12-24', '12-23', '12-21', '12-18', '12-24', '12-17', '12-21', '12-23']);
eq('day and month', ['dec 3', 'Dec 3rd', '3 december', '12/3', 'on 12/3', 'sept 9', 'jan 5'].map((d) => day(`tea 2 ${d}`)), ['2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03', '2026-12-03', '2026-09-09', '2027-01-05']);
eq('last year, early in the year', day('tea 2 dec 30', '2027-01-04'), '2026-12-30');
eq('not dates', [read('tea 2 2/30'), read('sun hat 20'), read('sat nav 80'), read('may contain nuts 5')], [['Tea 2/30', 2, '', ''], ['Sun hat', 20, '', ''], ['Sat nav', 80, '', ''], ['May contain nuts', 5, '', '']]);
eq('date in the middle', read('coffee dec 3 4.50'), ['Coffee', 4.5, '12-03', '']);
eq('date first', read('yesterday pizza 20'), ['Pizza', 20, '12-23', '']);
eq('short day before the amount', read('coffee sat 4'), ['Coffee', 4, '12-19', '']);

eq('shops are not months', ['farmers market 20', 'marshalls 25', 'decathlon 30', 'juniper 12', 'novel 15', 'mayo 4'].map((l) => read(l)), [['Farmers market', 20, '', ''], ['Marshalls', 25, '', ''], ['Decathlon', 30, '', ''], ['Juniper', 12, '', ''], ['Novel', 15, '', ''], ['Mayo', 4, '', '']]);
eq('with a year', ['dentist 90 on Dec 20 2026', 'dentist 90 20 december, 2026', 'dentist 90 2026-12-20', 'dentist 90 12/20/2026', '12/20/26 dentist 90'].map((l) => read(l)), Array(5).fill(['Dentist', 90, '12-20', '']));
eq('last year on purpose', day('tea 2 dec 20 2025'), '2025-12-20');
eq('a price that looks like a year', read('rent dec 1 2026'), ['Rent', 2026, '12-01', '']);
eq('a date that does not exist is no price', read('pizza 15 2026-13-40'), ['Pizza 2026-13-40', 15, '', '']);

// accounts
eq('by name', read('shoes 60 with visa'), ['Shoes', 60, '', 'Visa']);
eq('several words, then a date', read('shoes 60 on rewards card yesterday'), ['Shoes', 60, '12-23', 'Rewards card']);
eq('part of one name', read('shoes 60 from everyday'), ['Shoes', 60, '', 'Everyday checking']);
eq('two could be meant', read('shoes 60 from checking'), ['Shoes from checking', 60, '', '']);
eq('not an account', read('gift from mom 20'), ['Gift from mom', 20, '', '']);
eq('no account word, no account', read('visa fee 20'), ['Visa fee', 20, '', '']);

// refunds
eq('refund', [read('refund shoes 30'), read('shoes refund $30 visa'), read('30 refund')], [['Shoes', 30, '', '', 'refund'], ['Shoes visa', 30, '', '', 'refund'], ['Refund', 30, '', '', 'refund']]);

// The box "What was it?": only what is clear is taken out of it, the rest stays in the name.
const KNOWN = ['coffee', 'lunch', 'rent', '7 eleven', 'sbarro'];
const box = (text, given = {}, today = TODAY) => {
  const { desc, amount, date, from, isRefund } = readDescription(text, today, ACCOUNTS, { isKnown: (name) => KNOWN.includes(name.toLowerCase()), given });
  return [desc, amount, date?.slice(5) ?? '', from ?? '', ...(isRefund ? ['refund'] : [])];
};
const asTyped = (text) => [text, null, '', ''];
eq('names with a number', ['7 eleven', 'Route 66', 'Forever 21', 'pier 39', 'Motel 6', '3 doors down', '1+1 pizza', '24/7 gym', 'mp3 player', 'Boeing 737-800', 'Studio 54 yes'].map((l) => box(l)), ['7 eleven', 'Route 66', 'Forever 21', 'pier 39', 'Motel 6', '3 doors down', '1+1 pizza', '24/7 gym', 'mp3 player', 'Boeing 737-800', 'Studio 54 yes'].map(asTyped));
eq('cents, $ or = are an amount', ['coffee 4.50', 'route 66 14.00', '7 eleven 3.25', 'zoo $20', 'paint =12+8', 'paint 12.50+8'].map((l) => box(l)), [['Coffee', 4.5, '', ''], ['Route 66', 14, '', ''], ['7 eleven', 3.25, '', ''], ['Zoo', 20, '', ''], ['Paint', 20, '', ''], ['Paint', 20.5, '', '']]);
eq('a plain number after something known', ['coffee 4', '12 lunch', 'rent 1350', 'rent 1,350', '7 eleven 3', 'Sbarro 11 yesterday'].map((l) => box(l)), [['Coffee', 4, '', ''], ['Lunch', 12, '', ''], ['Rent', 1350, '', ''], ['Rent', 1350, '', ''], ['7 eleven', 3, '', ''], ['Sbarro', 11, '12-23', '']]);
eq('a whole line', box('shoes 60.00 on rewards card dec 3'), ['Shoes', 60, '12-03', 'Rewards card']);
eq('without an amount, names keep their words', ['Black Friday', 'Sunday roast', 'June rent', 'USA Today', 'Dinner with Cash', 'May 4 party', 'Cinema on 12/3'].map((l) => box(l)), ['Black Friday', 'Sunday roast', 'June rent', 'USA Today', 'Dinner with Cash', 'May 4 party', 'Cinema on 12/3'].map(asTyped));
eq('yesterday is clear by itself', ['coffee yesterday', 'yesterday route 66', 'pizza 3 days ago'].map((l) => box(l)), [['Coffee', null, '12-23', ''], ['Route 66', null, '12-23', ''], ['Pizza', null, '12-21', '']]);
eq('and so is refund', ['refund shoes', 'shoes refund', 'refund for 7 eleven', 'Refundable ticket'].map((l) => box(l)), [['Shoes', null, '', '', 'refund'], ['Shoes', null, '', '', 'refund'], ['7 eleven', null, '', '', 'refund'], asTyped('Refundable ticket')]);
eq('what was filled in by hand stays in the name', [box('coffee 4.50', { amount: true }), box('coffee 4.50 yesterday', { date: true }), box('coffee 4.50 with visa', { from: true }), box('refund coffee 4.50', { isRefund: true })], [asTyped('coffee 4.50'), ['Coffee yesterday', 4.5, '', ''], ['Coffee with visa', 4.5, '', ''], ['Refund coffee', 4.5, '', '']]);
eq('nothing typed', box('  '), ['', null, '', '']);
eq('everything at once', read('Refund for shoes $30.25 on 12/20 with visa'), ['Shoes', 30.25, '12-20', 'Visa', 'refund']);
console.log(`${count - failed}/${count} quick add checks passed`);
process.exit(failed ? 1 : 0);
