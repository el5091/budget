/* My account → Look: theme, start page, and the colors of the app, the buckets and the categories. */
import { applyQuickLook, keepLookCopy, setColor } from '../app/look.ts';
import type { QuickLook } from '../app/look.ts';
import { $, $$, $dialog, $input, $select, closest, esc, optionHtml, pressOnly, setHtml } from '../lib/dom.ts';
import { onSubmit, textOf } from '../lib/forms.ts';
import { BUCKETS, categoryInfo, isBucket } from '../model/buckets.ts';
import {
  LOOK_ID,
  START_PAGES,
  chooseColor,
  chosenColor,
  colorOf,
  hasClearBuckets,
  isStartPage,
  savedLook,
  usersOf,
  withClearBuckets,
  withLook,
} from '../model/look.ts';
import type { Painted } from '../model/look.ts';
import {
  KEPT_COLORS,
  MAIN_COLORS,
  OFFERED_COLORS,
  colorName,
  cssOf,
  difference,
  fromHueAndStrength,
  inkOn,
  isOwnColor,
  toHueAndStrength,
  toneOf,
} from '../model/palette.ts';
import { builtInCategory, categoryColor, isBuiltInCategory, subcategories } from '../model/subcategories.ts';
import type { LookSettings, Subcategory } from '../model/types.ts';
import { deleteRecord, isLoaded, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { startPageKnown } from './router.ts';
import { toast } from './toast.ts';

const MAIN = 'main';
const MAIN_STANDARD = 'vermilion';
type Target = Painted | typeof MAIN;

/** What the open window is choosing a color for. */
let target: Target = MAIN;

/* What is drawn */

const styleOf = (color: string) => {
  const tone = toneOf(color);
  return tone ? cssOf(tone) : 'transparent';
};
const paintedOf = (category: Subcategory): Painted =>
  isBuiltInCategory(category) ? `cat:${category.key!}` : `own:${category.name}`;
/** What it is called on screen; empty for a category that is no longer in your list. */
function nameOf(painted: Target) {
  if (painted === MAIN) {
    return 'The app';
  }
  if (isBucket(painted)) {
    return categoryInfo(painted).name;
  }
  if (painted.startsWith('cat:')) {
    const category = builtInCategory(painted.slice(4));
    return category && !category.gone ? category.name : '';
  }
  const name = painted.slice(4);
  return subcategories().some((s) => s.name === name) ? name : '';
}
const swatchButton = (painted: Target, name: string, style: string) =>
  `<button type="button" data-lo="${esc(painted)}"><i style="background:${style}"></i><span>${esc(name)}</span></button>`;

/** Applies the saved look. While locked there is none to read, and the page stays as it is. */
export function drawLook() {
  if (!session.key || !isLoaded()) {
    return;
  }
  const look = savedLook();
  const { theme = '', start, main = MAIN_STANDARD }: QuickLook = look ?? {};
  applyQuickLook(look ?? {});
  if (session.user) {
    keepLookCopy(session.user.uid, look ?? {});
  }
  for (const { key } of BUCKETS) {
    setColor(key, toneOf(chosenColor(key)));
  }
  startPageKnown(start);

  const themes = $$('#lo-th button');
  pressOnly(themes, themes.find((b) => b.dataset.th === theme) ?? themes[0]!);
  setHtml(
    $('#lo-st'),
    Object.entries(START_PAGES)
      .map(([view, name]) => optionHtml(view, name))
      .join(''),
  );
  $select('#lo-st').value = isStartPage(start) ? start : 'overview';
  setHtml(
    $('#lo-b'),
    swatchButton(MAIN, nameOf(MAIN), styleOf(toneOf(main) ? main : MAIN_STANDARD)) +
      BUCKETS.map(({ key, name }) => swatchButton(key, name, styleOf(colorOf(key)))).join(''),
  );
  setHtml(
    $('#lo-c'),
    subcategories()
      .map((s) => swatchButton(paintedOf(s), s.name, categoryColor(s.name)))
      .join(''),
  );
  $('#lo-rw').hidden = !look?.main && !look?.colors;
  $('#lo-cb').hidden = hasClearBuckets();
}

/* Saving */

/** Saves a change of the look, and offers the way back to exactly what was there. */
function change(what: Partial<LookSettings>, message: string) {
  const before = savedLook();
  const put = (look: LookSettings | null | undefined) => {
    if (look) {
      return saveRecord('cfg', look);
    }
    deleteRecord('cfg', LOOK_ID);
    return Promise.resolve();
  };
  void put(withLook(what));
  toast(message, () => put(before));
}

const listed = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}` : names.join('');
/** "Wants is now leaf green, and Groceries vermilion." */
function choose(color: string) {
  const name = nameOf(target);
  const colored = colorName(color).toLowerCase();
  if (target === MAIN) {
    change({ main: color === MAIN_STANDARD ? '' : color }, `The app is now ${colored}`);
  } else {
    const before = target.startsWith('own:') ? '' : colorName(colorOf(target)).toLowerCase();
    const { colors, others, isShared } = chooseColor(target, color);
    const names = others.map(nameOf).filter(Boolean);
    const rest = !names.length
      ? ''
      : isShared
        ? `. ${listed(names)} ${names.length > 1 ? 'have' : 'has'} it too`
        : `, and ${listed(names)} ${before}`;
    change({ colors }, `${name} is now ${colored}${rest}`);
  }
  $dialog('#lc').close();
}

/* The window */

function currentColor() {
  if (target === MAIN) {
    const main = savedLook()?.main;
    return main && toneOf(main) ? main : MAIN_STANDARD;
  }
  return colorOf(target);
}
function openColors(painted: Target) {
  target = painted;
  const current = currentColor();
  // a category of your own cannot push a bucket away, so it is not offered a bucket's color
  const taken = painted.startsWith('own:') ? BUCKETS.map(({ key }) => colorOf(key)) : [];
  const offered = (painted === MAIN ? MAIN_COLORS : OFFERED_COLORS).filter((id) => !taken.includes(id));
  $('#lc-t').textContent = painted === MAIN ? 'Color of the app' : `Color of ${nameOf(painted)}`;
  $('#lc-l').innerHTML = offered
    .map((id) => {
      const tone = toneOf(id)!;
      const users = painted === MAIN ? [] : usersOf(id).filter((one) => one !== painted);
      const names = users.map(nameOf).filter(Boolean);
      const label = names.length ? `${colorName(id)}, now ${listed(names)}` : colorName(id);
      const mark = id === current ? '✓' : '';
      const ink = cssOf({ light: inkOn(tone.light), dark: inkOn(tone.dark) });
      return `<button type="button" data-lc="${id}" aria-pressed="${id === current}" aria-label="${esc(label)}" data-tip="${esc(label)}" style="background:${cssOf(tone)};color:${ink}">${mark}</button>`;
    })
    .join('');
  $<HTMLDetailsElement>('#lc-o').open = isOwnColor(current);
  setSliders(isOwnColor(current) ? current : (toneOf(current)?.light ?? '#808080'));
  $dialog('#lc').showModal();
}

function setSliders(color: string) {
  const { hue, strength } = toHueAndStrength(color);
  $input('#lc-h').value = String(hue);
  $input('#lc-s').value = String(Math.round(strength * 100));
  $input('#lc-c').value = color;
  drawOwnColor();
}
/** The code in the box, or null if it is not one. "3a7bd5" and "#3AF" are fine too. */
function typedColor() {
  const code = textOf('#lc-c').toLowerCase().replace(/^#?/, '#');
  const full = /^#[0-9a-f]{3}$/.test(code) ? `#${[...code.slice(1)].map((c) => c + c).join('')}` : code;
  return isOwnColor(full) ? full : null;
}
/** The closest color it could be mistaken for. Only what shares a chart with it counts. */
function lookalike(color: string) {
  if (target === MAIN) {
    return '';
  }
  const tone = toneOf(color)!;
  const isAlike = (other: string) => {
    const its = toneOf(other)!;
    return difference(tone.light, its.light) < 8 || difference(tone.dark, its.dark) < 8;
  };
  const bucket = BUCKETS.find(({ key }) => key !== target && isAlike(colorOf(key)));
  const kept = { teal: 'take-home', amber: 'taxes', pink: 'deductions' } as Record<string, string>;
  return bucket?.name ?? kept[KEPT_COLORS.find(isAlike) ?? ''] ?? '';
}
function drawOwnColor() {
  const color = typedColor();
  const tone = toneOf(color);
  const [light, dark] = $$('#lc-p span') as [HTMLElement, HTMLElement];
  for (const [box, shown] of [
    [light, tone?.light],
    [dark, tone?.dark],
  ] as const) {
    box.style.background = shown ?? '';
    box.style.color = shown ? inkOn(shown) : '';
  }
  $('#lc-e').textContent = '';
  const hue = $input('#lc-h').value;
  $('#lc-s').style.setProperty('--full', fromHueAndStrength(Number(hue), 1));
  const alike = color ? lookalike(color) : '';
  $('#lc-n').textContent = !color
    ? ''
    : alike
      ? `Close to the color of ${alike}. They may be hard to tell apart.`
      : tone!.light === color && tone!.dark === color
        ? ''
        : 'Made a little lighter or darker where needed, so it stays readable.';
}

export function initLook() {
  $('#lo-th').addEventListener('click', (event) => {
    const theme = closest(event, '[data-th]')?.dataset.th;
    if (theme !== undefined && theme !== (savedLook()?.theme ?? '')) {
      change({ theme }, theme ? `Always ${theme}` : 'Light or dark follows your device');
    }
  });
  $('#lo-st').addEventListener('change', () => {
    const start = $select('#lo-st').value;
    const name = isStartPage(start) ? START_PAGES[start] : '';
    change({ start: start === 'overview' ? '' : start }, `The app opens on ${name}`);
  });
  $('#me').addEventListener('click', (event) => {
    const button = closest(event, '[data-lo]');
    if (button) {
      openColors(button.dataset.lo as Target);
    }
  });
  $('#lo-cb').addEventListener('click', () =>
    change({ colors: withClearBuckets() }, 'The buckets are easier to tell apart now'),
  );
  $('#lo-r').addEventListener('click', () => change({ main: '', colors: {} }, 'Standard colors are back'));

  $('#lc-l').addEventListener('click', (event) => {
    const color = closest(event, '[data-lc]')?.dataset.lc;
    if (color === currentColor()) {
      $dialog('#lc').close();
    } else if (color) {
      choose(color);
    }
  });
  for (const slider of ['#lc-h', '#lc-s']) {
    $(slider).addEventListener('input', () => {
      const strength = Number($input('#lc-s').value) / 100;
      $input('#lc-c').value = fromHueAndStrength(Number($input('#lc-h').value), strength);
      drawOwnColor();
    });
  }
  $('#lc-c').addEventListener('input', () => {
    const color = typedColor();
    if (color) {
      const { hue, strength } = toHueAndStrength(color);
      $input('#lc-h').value = String(hue);
      $input('#lc-s').value = String(Math.round(strength * 100));
    }
    drawOwnColor();
  });
  onSubmit('#lc-f', () => {
    const color = typedColor();
    if (color) {
      choose(color);
    } else {
      $('#lc-e').textContent = 'That is not a color code. It looks like #3a7bd5.';
    }
  });
  $('#lc-x').addEventListener('click', () => $dialog('#lc').close());
  onLockScreen(() => {
    $('#lc-t').textContent = $('#lc-l').innerHTML = $('#lc-n').textContent = '';
    setHtml($('#lo-c'), '');
    target = MAIN;
  });
}
