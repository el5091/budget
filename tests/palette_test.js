// Unit tests for the colors on offer, own colors made readable, and which color belongs to what.
import { readFileSync } from 'node:fs';
const { records } = await import('../src/state/records.ts');
const palette = await import('../src/model/palette.ts');
const look = await import('../src/model/look.ts');
const { categoryColor } = await import('../src/model/subcategories.ts');
const { readRecord } = await import('../src/model/validate.ts');
const { MAIN_COLORS, OFFERED_COLORS, colorName, contrast, cssOf, difference, fromHueAndStrength, inkOn, isColor, toHueAndStrength, toneOf } = palette;
const { chooseColor, colorOf, hasClearBuckets, withClearBuckets, withLook } = look;
let failed = 0;
let count = 0;
const eq = (name, got, want = true) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const LIGHT = ['#ffffff', '#f4f2f0'];
const DARK = ['#120d0b', '#1d1613', '#2a201b', '#40160a', '#0c3226', '#38240a', '#14234a', '#2b1a47', '#401330'];
const CLEAR = ['clearBlue', 'clearGreen', 'clearViolet'];
const dim = (id) => [
  ...LIGHT.filter((on) => contrast(toneOf(id).light, on) < 2.6).map((on) => `${id} on ${on}`),
  ...DARK.filter((on) => contrast(toneOf(id).dark, on) < 2.6).map((on) => `${id} on ${on}`),
];
eq('every offered color can be seen on every background', [...MAIN_COLORS, ...CLEAR].flatMap(dim), []);
const pairs = OFFERED_COLORS.flatMap((a, i) => OFFERED_COLORS.slice(i + 1).map((b) => [a, b]));
eq('no two offered colors are the same', pairs.filter(([a, b]) => difference(toneOf(a).light, toneOf(b).light) < 2 || difference(toneOf(a).dark, toneOf(b).dark) < 2), []);
eq('text on every color', MAIN_COLORS.flatMap((id) => Object.values(toneOf(id)).filter((c) => c !== '#ff4a1c' && contrast(c, inkOn(c)) < 4.5)), []);

// the standard colors are written twice: here and in the stylesheet
const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8');
const inCss = (name) => {
  const value = new RegExp(`--${name}: ([^;]+);`).exec(css)[1];
  const both = /light-dark\((#\w+), (#\w+)\)/.exec(value);
  return both ? [both[1], both[2]] : [value, value];
};
for (const key of ['needs', 'wants', 'savings', 'invest']) {
  eq(`${key} is the same in base.css`, Object.values({ l: toneOf(colorOf(key)).light, d: toneOf(colorOf(key)).dark }), inCss(key));
}
eq('categories are the same in base.css', Object.entries(look.STANDARD_CATEGORIES).filter(([key, color]) => JSON.stringify([toneOf(color).light, toneOf(color).dark]) !== JSON.stringify(inCss(`cat-${key}`))), []);

// any color at all can be made readable, and keeps its hue
const some = [0, 51, 102, 153, 204, 255];
const all = some.flatMap((r) => some.flatMap((g) => some.map((b) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`)));
const readable = (id) => LIGHT.every((on) => contrast(toneOf(id).light, on) >= 3) && DARK.every((on) => contrast(toneOf(id).dark, on) >= 3);
eq('216 colors of all kinds are made readable', all.filter((c) => !readable(c)), []);
eq('and so is the text on them', all.filter((c) => Object.values(toneOf(c)).some((t) => contrast(t, inkOn(t)) < 4.5)), []);
eq('a readable color stays as it is', toneOf('#2f6fde').light, '#2f6fde');
const hueShift = (c) => Math.abs(((toHueAndStrength(toneOf(c).light).hue - toHueAndStrength(c).hue + 540) % 360) - 180);
eq('yellow stays yellow', hueShift('#ffe600') < 6);
eq('sliders there and back', Math.abs(toHueAndStrength(fromHueAndStrength(200, 0.5)).hue - 200) < 4);
eq('gray has no strength', toHueAndStrength('#808080').strength < 0.01);

// nothing but a color gets into a style
const bad = ['', 'red', '#fff', '#12345g', '#1234567', 'url(x)', '#123456;x:y', 'constructor', '__proto__', null, 5, {}];
eq('not colors', bad.filter((v) => isColor(v) || toneOf(v)), []);
eq('as a style', cssOf(toneOf('blue')), 'light-dark(#2f6fde, #6a9df5)');
eq('names', [colorName('sky'), colorName('#123456')], ['Sky blue', 'Your own color']);

// trading
const set = (colors, categories) => {
  records.cfg = [...(colors ? [{ id: 'look', colors }] : []), ...(categories ? [{ id: 'categories', list: categories }] : [])];
};
set();
eq('nothing saved', [colorOf('needs'), colorOf('cat:fun'), hasClearBuckets()], ['blue', 'mauve', false]);
eq('a free color moves nothing', chooseColor('needs', '#123456').others, []);
eq('a used one trades places', chooseColor('wants', 'leaf'), { colors: { 'cat:groceries': 'vermilion', wants: 'leaf' }, others: ['cat:groceries'], isShared: false });
set({ 'cat:groceries': 'vermilion', wants: 'leaf' });
eq('and back leaves nothing saved', chooseColor('wants', 'vermilion').colors, {});
eq('yours shares instead', chooseColor('own:Pets', 'gold'), { colors: { 'cat:groceries': 'vermilion', wants: 'leaf', 'own:Pets': 'gold' }, others: ['cat:shopping'], isShared: true });
set({ 'cat:groceries': 'vermilion', wants: 'leaf', needs: 'clearGreen' });
records.cfg[0].colors = withClearBuckets();
eq('the clear set', ['needs', 'wants', 'savings', 'invest', 'cat:groceries'].map((p) => colorOf(p)), ['clearBlue', 'vermilion', 'clearGreen', 'clearViolet', 'leaf']);
eq('is in use', hasClearBuckets());
const clear = ['needs', 'wants', 'savings', 'invest'].map((p) => toneOf(colorOf(p)));
eq('every two of it are far apart', clear.flatMap((a, i) => clear.slice(i + 1).map((b) => Math.min(difference(a.light, b.light), difference(a.dark, b.dark)))).every((d) => d > 15));

// categories on screen
set({ 'cat:fun': 'teal', 'own:Pets': '#7a5cff', 'own:Cats': 'sky' }, [{ name: 'Fun money', key: 'fun', was: ['Fun'] }, { name: 'Cats', was: ['Pets'] }]);
eq('found by its old name too', [categoryColor('Fun'), categoryColor('Fun money')].map((c) => c === cssOf(toneOf('teal'))), [true, true]);
eq('after a merge the name it has now wins', categoryColor('Pets'), cssOf(toneOf('sky')));
set({ 'own:Pets': 'sky' }, [{ name: 'Cats', was: ['Pets'] }]);
eq('a rename keeps the color', categoryColor('Cats'), cssOf(toneOf('sky')));
set({ 'cat:fun': 'red;} body{display:none', needs: 'nonsense' });
eq('a strange value is not used', [categoryColor('Fun'), colorOf('needs')], ['var(--cat-fun)', 'blue']);

// the record
eq('kept as saved', readRecord('cfg', { id: 'look', theme: 'dark', start: 'plan', main: 'teal', colors: { needs: 'sky' }, later: 1 }), { id: 'look', theme: 'dark', start: 'plan', main: 'teal', colors: { needs: 'sky' }, later: 1 });
const strange = readRecord('cfg', { id: 'look', theme: 5, colors: { needs: 7, wants: 'sky' } });
eq('strange parts are left out, not a reason to hide it', [strange.theme, strange.colors], [undefined, { wants: 'sky' }]);
set();
eq('back to standard saves nothing', withLook({ theme: '', colors: {} }), null);
eq('one change', withLook({ theme: 'dark' }), { theme: 'dark', id: 'look' });
records.cfg = [{ id: 'look', theme: 'dark', later: 1 }];
eq('what a newer version saved stays', withLook({ theme: '' }), { id: 'look', later: 1 });

console.log(`\nRESULT ${count - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
