// Unit tests for categories: your list, tying one to a bucket, guesses, the month's breakdown, renaming.
const { records } = await import('../src/state/records.ts');
const { monthPeriod } = await import('../src/model/period.ts');
const { addCategory, breakdown, categoryColor, removeCategory, renameCategory, subcategories, subcategoriesIn, subcategoryName, tieCategory, OLD_SUBCATEGORIES_ID } = await import('../src/model/subcategories.ts');
const { bucketFor, guessCategory, guessSubcategory, subcategoryGuesser } = await import('../src/app/sortWords.ts');
const { readRecord } = await import('../src/model/validate.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
let n = 0;
const exp = (date, desc, amt, cat, sub) => ({ id: `e${++n}`, date, desc, amt, cat, from: '', to: '', ...(sub ? { sub } : {}) });

// the list
eq('starts with common ones', subcategories().map((s) => s.name).includes('Groceries'), true);
eq('the same list in both', subcategoriesIn('needs'), subcategoriesIn('wants'));
eq('not for saving or transfers', [subcategoriesIn('savings'), subcategoriesIn('invest'), subcategoriesIn('xfer')], [[], [], []]);

// guesses
const guesses = [
  ['ALDI 74021', 'needs', 'Groceries'], ['Rent', 'needs', 'Housing'], ['Electric bill', 'needs', 'Utilities'],
  ['Verizon wireless', 'needs', 'Phone & internet'], ['Shell oil 5521', 'needs', 'Transport'], ['CVS/pharmacy', 'needs', 'Health'],
  ['Geico auto', 'needs', 'Insurance'], ['Car loan payment', 'needs', 'Loan payments'], ['Netflix', 'wants', 'Subscriptions'],
  ['Dinner out', 'wants', 'Dining out'], ['DoorDash', 'wants', 'Dining out'], ['Amazon', 'wants', 'Shopping'],
  ['Concert tickets', 'wants', 'Fun'], ['Airbnb', 'wants', 'Travel'], ['Birthday gift', 'wants', 'Gifts'],
  ['Zzyzx llc', 'needs', ''], ['Netflix', 'savings', ''], ['Gas', 'needs', 'Transport'], ['Gas bill', 'needs', 'Utilities'],
  ['Parental leave', 'needs', ''], ['Current account fee', 'needs', ''], ['Uber eats', 'wants', 'Dining out'], ['Uber trip', 'needs', 'Transport'],
  ['Aldi', 'wants', 'Groceries'], ['Netflix', 'needs', 'Subscriptions'], ['Gift for a movie fan at Shell', 'needs', 'Transport'], ['Gift from Shell', 'wants', 'Gifts'],
  ['Spring Garden Chinese Res', 'wants', 'Dining out'], ['Thailand', 'wants', ''],
];
for (const [desc, cat, want] of guesses) eq(`guess ${desc} in ${cat}`, guessSubcategory(desc, cat), want);
eq('the bank names it', guessSubcategory('Zzyzx llc', 'wants', 'Restaurants'), 'Dining out');
records.exp = [exp('2026-11-01', 'Zzyzx llc', 5, 'needs', 'Kids'), exp('2026-12-01', 'Netflix', 5, 'wants', 'Fun')];
records.cfg = [{ id: OLD_SUBCATEGORIES_ID, cats: { needs: [{ name: 'Food', key: 'groceries' }, { name: 'Kids' }], wants: [{ name: 'Fun', key: 'fun' }] } }];
eq('like last time', guessSubcategory('ZZYZX LLC 0042', 'needs'), 'Kids');
eq('your choice beats the keyword', guessSubcategory('Netflix', 'wants'), 'Fun');
eq('a renamed one is still found', guessSubcategory('Aldi', 'needs'), 'Food');
eq('a removed one is not used', guessSubcategory('Rent', 'needs'), '');
eq('last time, but removed since', (() => { records.exp.push(exp('2026-12-02', 'Qwerty', 1, 'needs', 'Gone')); return guessSubcategory('Qwerty', 'needs'); })(), '');
eq('one guesser for many', ((g) => [g('Aldi', 'needs'), g('Zzyzx llc', 'needs')])(subcategoryGuesser()), ['Food', 'Kids']);

// the breakdown
records.cfg = [];
records.exp = [
  exp('2026-10-05', 'a', 300, 'needs', 'Groceries'), exp('2026-11-05', 'a', 500, 'needs', 'Groceries'), exp('2026-11-06', 'b', 60, 'needs', 'Health'),
  exp('2026-12-05', 'a', 250, 'needs', 'Groceries'), exp('2026-12-06', 'a', 200.1, 'needs', 'Groceries'), exp('2026-12-07', 'c', 900, 'needs', 'Housing'),
  exp('2026-12-08', 'd', 1000, 'needs'), exp('2026-12-09', 'e', 40, 'wants', 'Fun'), exp('2026-12-09', 'f', 40, 'xfer'),
];
eq('biggest first, no category last', breakdown(records.exp, 'needs', monthPeriod('2026-12')), [
  { name: 'Housing', amount: 900, usual: 0 }, { name: 'Groceries', amount: 450.1, usual: 400 }, { name: '', amount: 1000, usual: null },
]);
eq('first month has nothing to compare with', breakdown(records.exp, 'needs', monthPeriod('2026-10')), [{ name: 'Groceries', amount: 300, usual: null }]);
eq('only the last three months count', breakdown([exp('2026-01-01', 'a', 9000, 'needs', 'Groceries'), exp('2026-12-01', 'a', 1, 'needs', 'Groceries')], 'needs', monthPeriod('2026-12'))[0].usual, 0);
eq('nothing spent', breakdown(records.exp, 'wants', monthPeriod('2026-11')), []);

// your own list: only the list changes, never the entries, so other devices' edits cannot be undone by it
const use = (change) => { if (change.list) records.cfg = [change.list]; return change.done ?? change.problem; };
const names = () => subcategories().map((c) => c.name);
const e = records.exp[0];
eq('rename', use(renameCategory('Groceries', 'Food')), 'Renamed to Food');
eq('past entries follow', [subcategoryName(e), e.sub, breakdown(records.exp, 'needs', monthPeriod('2026-12'))[1].name], ['Food', 'Groceries', 'Food']);
eq('guesses follow', [guessSubcategory('Aldi', 'needs'), guessSubcategory('a', 'needs')], ['Food', 'Food']);
eq('again', [use(renameCategory('Food', 'Eating')), subcategoryName(e), subcategoryName({ cat: 'needs', sub: 'Food' })], ['Renamed to Eating', 'Eating', 'Eating']);
eq('and back', [use(renameCategory('Eating', 'Groceries')), subcategoryName(e), subcategoryName({ cat: 'needs', sub: 'Eating' })], ['Renamed to Groceries', 'Groceries', 'Groceries']);
eq('in every bucket', subcategoryName({ cat: 'wants', sub: 'Eating' }), 'Groceries');
eq('merge', [use(renameCategory('Groceries', 'health')), subcategoryName(e), names().includes('Groceries')], ['Groceries merged into Health', 'Health', false]);
eq('an old name is not free', [use(addCategory('groceries')), use(renameCategory('Housing', 'Groceries'))], ['Groceries is now called Health', 'Groceries is now called Health']);
eq('no twins', use(addCategory('housing')), 'You already have Housing');
use(renameCategory('Housing', 'Home'));
eq('removed: not offered, past keeps its latest name', [use(removeCategory('Home')), names().includes('Home'), subcategoryName({ cat: 'needs', sub: 'Housing' })], ['Home removed. Past expenses keep it', false, 'Home']);
eq('not guessed', guessSubcategory('Rent', 'needs'), '');
eq('added back', [use(addCategory('home')), names().includes('Home'), guessSubcategory('Rent', 'needs')], ['Home added', true, 'Home']);
eq('a new one', [use(addCategory('Kids')), names().at(-1)], ['Kids added', 'Kids']);
eq('no name, no change', use(renameCategory('Kids', 'Kids')), undefined);
eq('names and removals are saved', readRecord('cfg', { cats: { needs: [{ name: 'Food', was: ['Groceries'], gone: true }] } }), { cats: { needs: [{ name: 'Food', was: ['Groceries'], gone: true }] } });

// tied to a bucket or an account
records.cfg = [];
records.exp = [];
use(tieCategory('Groceries', { only: 'wants' }));
eq('only offered there', [subcategoriesIn('needs'), subcategoriesIn('wants')].map((l) => l.some((s) => s.name === 'Groceries')), [false, true]);
eq('not guessed in the other', guessSubcategory('Aldi', 'needs'), '');
eq('unless it may move', [guessSubcategory('Aldi', 'needs', '', true), bucketFor('Groceries', 'needs')], ['Groceries', 'wants']);
eq('never out of savings', [bucketFor('Groceries', 'savings'), bucketFor('Groceries', 'xfer')], ['savings', 'xfer']);
eq('others stay', [bucketFor('Health', 'wants'), bucketFor('', 'needs'), bucketFor('Nope', 'needs')], ['wants', 'needs', 'needs']);
use(tieCategory('Groceries', { from: 'chase' }));
eq('both kept', subcategories().find((s) => s.name === 'Groceries'), { name: 'Groceries', key: 'groceries', only: 'wants', from: 'chase' });
eq('kept when renamed', [use(renameCategory('Groceries', 'Food')), bucketFor('Food', 'needs')], ['Renamed to Food', 'wants']);
use(tieCategory('Food', { only: '' }));
eq('untied', bucketFor('Food', 'needs'), 'needs');
eq('a new one can be tied', [use(addCategory('Toys', 'wants')), bucketFor('Toys', 'needs')], ['Toys added', 'wants']);
eq('your own words decide', [guessCategory('chinese food').isOwn, guessCategory('chinese food').category], [undefined, 'wants']);
const tied = { list: [{ name: 'Food', only: 'wants', from: 'c1' }] };
eq('saved', readRecord('cfg', tied), tied);
eq('an unknown bucket is ignored', readRecord('cfg', { list: [{ name: 'Food', only: 'moon' }] }), { list: [{ name: 'Food' }] });

// from the time each bucket had its own list
records.cfg = [{ id: OLD_SUBCATEGORIES_ID, cats: {
  needs: [{ name: 'Food', key: 'groceries', was: ['Groceries'] }, { name: 'Kids' }, { name: 'Fun', gone: true }, { name: 'Rent', gone: true }],
  wants: [{ name: 'kids', was: ['Toys'] }, { name: 'Fun', key: 'fun' }],
} }];
eq('joined, twins once', subcategories(), [{ name: 'Food', key: 'groceries', was: ['Groceries'] }, { name: 'Kids', was: ['Toys'] }, { name: 'Fun', key: 'fun' }]);
eq('old names still found', ['Groceries', 'Toys', 'Rent'].map((sub) => subcategoryName({ sub })), ['Food', 'Kids', 'Rent']);
records.cfg = [{ id: OLD_SUBCATEGORIES_ID, cats: { wants: [{ name: 'Fun', key: 'fun' }] } }];
eq('a bucket never changed keeps the starting ones', subcategories().map((s) => s.name).slice(-2), ['Loan payments', 'Fun']);
const old = records.cfg[0];
records.cfg = [old, addCategory('Pets').list];
eq('the new list wins', [subcategories().at(-1).name, subcategories().length], ['Pets', 10]);

eq('saved shape', readRecord('cfg', { cats: { needs: [{ name: 'Food', key: 'groceries' }] } }), { cats: { needs: [{ name: 'Food', key: 'groceries' }] } });
eq('damaged list refused', readRecord('cfg', { cats: { needs: [{ name: 4 }] } }), null);
eq('damaged category refused', readRecord('exp', { ...exp('2026-12-01', 'a', 1, 'needs'), sub: 4 }), null);
// colors
records.cfg = [];
const starting = subcategories().map((s) => s.name);
const color = categoryColor('Groceries');
eq('a color each', new Set(starting.map(categoryColor)).size, starting.length);
use(addCategory('Pets'));
use(addCategory('Hobbies'));
const [pets, hobbies] = ['Pets', 'Hobbies'].map(categoryColor);
eq('your own get one too', [pets !== hobbies, starting.map(categoryColor).includes(pets)], [true, true]);
use(renameCategory('Groceries', 'Food'));
use(renameCategory('Hobbies', 'Games'));
eq('renaming keeps the color', [categoryColor('Food'), categoryColor('Games')], [color, hobbies]);
use(removeCategory('Pets'));
use(removeCategory('Food'));
eq('so does removing', [categoryColor('Food'), categoryColor('Pets'), categoryColor('Games')], [color, pets, hobbies]);
records.cfg = [{ id: 'categories', list: [{ name: 'Odd', key: 'x)"><b>' }] }];
eq('a key from elsewhere is never put in the page', /^var\(--cat-[a-z]+\)$/.test(categoryColor('Odd')), true);
eq('one that is not in the list', /^var\(--cat-[a-z]+\)$/.test(categoryColor('Nowhere')), true);
console.log(`${count - failed}/${count} category checks passed`);
process.exit(failed ? 1 : 0);
