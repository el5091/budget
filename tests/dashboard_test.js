// Unit tests for Overview's cards: repairing a saved list, moving, widths and the layouts to start from.
const { records } = await import('../src/state/records.ts');
const d = await import('../src/model/dashboard.ts');
const { readRecord } = await import('../src/model/validate.ts');
const { categoryByRef, categoryRef, subcategories } = await import('../src/model/subcategories.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want = true) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const keys = (cards) => cards.map(d.keyOf).join(' ');
const STANDARD = 'attention numbers flow upcoming buckets latest';
eq('standard', keys(d.savedCards()), STANDARD);
eq('standard is standard', [d.isStandard(d.standardCards()), d.isChanged(d.standardCards())], [true, false]);

// a saved list can be anything
eq('an empty list becomes the standard one', keys(d.repair([])), STANDARD);
eq('a card it does not know of appears in its place', keys(d.repair([{ c: 'latest' }, { c: 'flow' }, { c: 'attention' }])), 'latest flow upcoming buckets attention numbers');
eq('warnings cannot be off', d.repair([{ c: 'attention', off: true }])[0], { c: 'attention', w: 6 });
eq('hidden stays hidden', d.repair([{ c: 'latest', off: true }]).find((c) => c.c === 'latest').off);
eq('twice is once', keys(d.repair([{ c: 'goal', of: 'a' }, { c: 'goal', of: 'a' }, { c: 'goal', of: 'b' }])).match(/goal/g).length, 2);
eq('impossible widths', d.repair([{ c: 'flow', w: 1 }, { c: 'numbers', w: 99 }, { c: 'latest', w: NaN }, { c: 'buckets' }]).filter((c) => c.c !== 'attention').map((c) => [c.c, c.w]), [['flow', 3], ['upcoming', 6], ['numbers', 6], ['latest', 3], ['buckets', 3]]);
const future = [{ c: 'moon', of: 'x', shine: 3 }, ...d.standardCards()];
eq('a card from a newer version is kept but not shown', [d.repair(future)[0], keys(d.shownCards(d.repair(future)))], [{ c: 'moon', of: 'x', shine: 3 }, STANDARD]);
eq('names from Object are not kinds', [d.kindOf({ c: 'constructor' }), d.kindOf({ c: '__proto__' })], [undefined, undefined]);
eq('one of each standard card, whatever it says it is about', keys(d.repair([{ c: 'flow', of: 'x' }, { c: 'flow' }])).match(/flow\S*/g), ['flow']);
eq('numbers to show', [d.partsShown({ c: 'numbers' }).length, d.partsShown({ c: 'numbers', show: ['safe', 'x'] }), d.partsShown({ c: 'numbers', show: [] }).length], [6, ['safe'], 6]);
eq('never more than 20', d.shownCards(Array.from({ length: 50 }, (_, i) => ({ c: 'goal', of: String(i) }))).length, 20);

const many = [...Array.from({ length: 24 }, (_, i) => ({ c: 'goal', of: String(i) })), { c: 'attention' }];
eq('too many cards never push the warnings off', [d.shownCards(many).length, d.shownCards(many).at(-1).c, d.isFull(many), d.isFull(many.slice(6))], [20, 'attention', true, false]);

// reading the record
const read = (cards) => readRecord('cfg', { id: 'dash', cards })?.cards;
eq('strange cards are left out', read([null, 5, {}, { c: 7 }, { c: 'flow', w: 'x', off: 1, show: [1, 'safe'], of: 3, later: 'kept' }]), [{ later: 'kept', c: 'flow', show: ['safe'] }]);
eq('not a list', read('x') ?? 'none', 'none');
records.cfg = [readRecord('cfg', { id: 'dash', cards: 'x' })];
eq('then it is standard', keys(d.savedCards()), STANDARD);
records.cfg = [];

// moving
const all = d.standardCards();
eq('one later', keys(d.stepCard(all, 'numbers', 1)), 'attention flow numbers upcoming buckets latest');
eq('not past the ends', [d.stepCard(all, 'attention', -1) === all, d.stepCard(all, 'latest', 1) === all], [true, true]);
const some = d.changeCard(all, 'flow', (c) => ({ ...c, off: true }));
eq('hidden ones are stepped over', keys(d.stepCard(some, 'numbers', 1)), 'attention flow upcoming numbers buckets latest');
eq('before and after', [keys(d.moveCard(all, 'latest', 'attention', false)), keys(d.moveCard(all, 'attention', 'latest', true))], ['latest attention numbers flow upcoming buckets', 'numbers flow upcoming buckets latest attention']);
eq('onto itself or nothing', [d.moveCard(all, 'flow', 'flow', true) === all, d.moveCard(all, 'flow', 'gone', true) === all], [true, true]);
eq('added once', keys(d.addCard(d.addCard(all, { c: 'debts' }), { c: 'debts' })), `${STANDARD} debts`);
eq('a changed list', d.isChanged(some));

// rows
const spans = (widths, columns = 6) => d.arrange(widths, columns).map((p) => `${p.row}:${p.span}`).join(' ');
eq('standard rows', spans([6, 2, 4, 6, 3, 3]), '0:6 1:2 1:4 2:6 3:3 3:3');
eq('the last one stretches', spans([2, 3, 4]), '0:2 0:4 1:6');
eq('on a phone', spans([2, 1, 1, 1, 2], 2), '0:2 1:1 1:1 2:2 3:2');
eq('nothing', d.arrange([], 6), []);
eq('small cards share a row', [d.narrowWidth({ c: 'goal', w: 2 }), d.narrowWidth({ c: 'goal', w: 6 }), d.narrowWidth({ c: 'latest', w: 2 })], [1, 2, 2]);
for (let n = 0; n < 200; n++) {
  const widths = Array.from({ length: n % 12 }, (_, i) => [2, 3, 4, 6][(n * 7 + i * 5) % 4]);
  const rows = {};
  d.arrange(widths, 6).forEach((p) => (rows[p.row] = (rows[p.row] ?? 0) + p.span));
  if (Object.values(rows).some((sum) => sum !== 6)) eq(`rows are full: ${widths}`, rows, 6);
}

// layouts
const shown = (key) => keys(d.shownCards(d.repair(d.STARTS.find((s) => s.key === key).cards())));
Object.assign(records, { acct: [], goal: [] });
eq('without anything', ['standard', 'simple', 'saver', 'investor', 'debt'].map(shown), [STANDARD, 'attention numbers upcoming latest', 'attention numbers worth goal: buckets', 'attention invested worth watchlist:list_main numbers', 'attention debts upcoming buckets']);
const acct = (id, type, open) => ({ id, name: id, type, open });
Object.assign(records, {
  acct: [acct('sav', 'savings', 5), acct('a', 'loan', 10), acct('b', 'credit', 90), acct('c', 'loan', 50), acct('e', 'loan', 20)],
  goal: [1, 2, 3, 4].map((n) => ({ id: `g${n}`, name: 'g', amt: 10, acct: n === 4 ? 'gone' : 'sav', rank: 5 - n })),
});
eq('goals in their order, three at most', shown('saver'), 'attention numbers worth goal:g3 goal:g2 goal:g1 buckets');
eq('the biggest debts', shown('debt'), 'attention debts account:b account:c account:e upcoming buckets');
eq('a goal whose account is gone counts too', d.goalsInOrder().map((g) => g.id), ['g3', 'g2', 'g1', 'g4']);
eq('left out means hidden, so it does not come back', d.STARTS.every((s) => d.isStandard(s.cards()) || keys(d.repair(s.cards())) === keys(s.cards())));

// pointing at a category
records.cfg = [{ id: 'categories', list: [{ name: 'Food', key: 'groceries', was: ['Groceries'] }, { name: 'Pets', was: ['Dog'] }, { name: 'Fun', key: 'fun', gone: true }] }];
eq('there and back', subcategories().map(categoryRef), ['cat:groceries', 'own:Pets']);
eq('found by key and by an old name', [categoryByRef('cat:groceries')?.name, categoryByRef('own:Dog')?.name], ['Food', 'Pets']);
eq('removed', [categoryByRef('cat:fun'), categoryByRef('own:Nope'), categoryByRef('')], [undefined, undefined, undefined]);

console.log(`\nRESULT ${count - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
