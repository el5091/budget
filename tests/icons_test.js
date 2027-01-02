// Unit tests for icons: what counts as one emoji, the suggestions, and keeping icons through renames and merges.
const { records } = await import('../src/state/records.ts');
const { ICON_GROUPS, readIcon, suggestedAccountIcon, suggestedCategoryIcon } = await import('../src/model/icons.ts');
const { readRecord } = await import('../src/model/validate.ts');
const s = await import('../src/model/subcategories.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want = true) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
for (const icon of ['🛒', '✈️', '👨‍👩‍👧‍👦', '👍🏽', '👩🏽‍🚀', '❤️', '🏳️‍🌈']) eq(`${icon} is one`, readIcon(icon), icon);
eq('spaces around it', readIcon(' 🛒 '), '🛒');
eq('drawn in color', readIcon('❤'), '❤️');
for (const text of ['', ' ', 'a', '7', '#', '🛒🛒', '🛒a', 'a🛒', '<b>', '🇺🇸', '1️⃣', '🛒\u0301\u0301', '🛒\u200d', '🏽', '🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', Array(9).fill('👩').join('\u200d'), null, 7, {}]) {
  eq(`refused: ${JSON.stringify(text)}`, readIcon(text) ?? null, null);
}
const offered = ICON_GROUPS.flatMap((g) => g.icons);
eq('offered ones are all fine', offered.filter((i) => readIcon(i) !== i), []);
eq('about 80, none twice', [offered.length > 75, new Set(offered).size === offered.length], [true, true]);
eq('every built-in category has one', s.subcategories().filter((c) => !readIcon(suggestedCategoryIcon(c.key))), []);
eq('not for strange keys', [suggestedCategoryIcon('constructor') ?? 0, suggestedAccountIcon('toString') ?? 0], [0, 0]);

eq('read', readRecord('acct', { id: 'a', name: 'A', type: 'cash', open: 1, icon: '💵' }).icon, '💵');
eq('a strange one is dropped, not the account', readRecord('acct', { id: 'a', name: 'A', type: 'cash', open: 1, icon: '<img>' }).icon ?? 'none', 'none');

const put = ({ list }) => (records.cfg = [list]);
put({ list: s.suggestIcons() });
eq('suggested', [s.categoryIcon('Groceries'), s.suggestIcons() ?? 'nothing left'], ['🛒', 'nothing left']);
put(s.renameCategory('Groceries', 'Food'));
eq('kept when renamed, also for entries with the old name', [s.categoryIcon('Food'), s.categoryIcon('Groceries')], ['🛒', '🛒']);
put(s.addCategory('Snacks'));
put(s.tieCategory('Snacks', { icon: '🍩' }));
put(s.addCategory('Sweets'));
put(s.renameCategory('Snacks', 'Sweets'));
eq('a merge does not lose it', s.categoryIcon('Sweets'), '🍩');
put(s.renameCategory('Sweets', 'Food'));
eq('the one merged into keeps its own', s.categoryIcon('Sweets'), '🛒');
put(s.tieCategory('Food', { icon: '' }));
eq('removed', s.categoryIcon('Food') ?? 'none', 'none');
put({ list: s.withoutIcons() });
eq('all gone', [s.hasCategoryIcons(), s.withoutIcons() ?? 'nothing left', s.categoryIcon('') ?? 'none'], [false, 'nothing left', 'none']);

console.log(`\nRESULT ${count - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
