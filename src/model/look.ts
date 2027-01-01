/* How a person wants the app to look: theme, start page, main color, and a color for each bucket and category. Saved
   as one entry, so that trading two colors arrives on other devices whole. */
import { records } from '../state/records.ts';
import { BUCKETS } from './buckets.ts';
import { isColor } from './palette.ts';
import type { Bucket, LookSettings } from './types.ts';

export const LOOK_ID = 'look';
export const START_PAGES = {
  overview: 'Overview',
  activity: 'Activity',
  plan: 'Plan',
  accounts: 'Accounts',
  invest: 'Invest',
};
export const isStartPage = (view: unknown): view is keyof typeof START_PAGES =>
  typeof view === 'string' && Object.hasOwn(START_PAGES, view);

export const savedLook = () => records.cfg.find((c) => c.id === LOOK_ID) as LookSettings | undefined;

/** Everything with a color of its own: buckets by key, the app's categories as "cat:key", yours as "own:name". */
export type Painted = Bucket | `cat:${string}` | `own:${string}`;
const STANDARD_BUCKETS: Record<Bucket, string> = {
  needs: 'blue',
  wants: 'vermilion',
  savings: 'green',
  invest: 'violet',
};
/** The categories' colors, as in base.css. */
export const STANDARD_CATEGORIES: Record<string, string> = {
  housing: 'indigo',
  groceries: 'leaf',
  utilities: 'emerald',
  phone: 'slate',
  transport: 'brown',
  health: 'berry',
  insurance: 'lavender',
  loans: 'navy',
  dining: 'plum',
  shopping: 'gold',
  fun: 'mauve',
  subscriptions: 'forest',
  travel: 'sky',
  gifts: 'sage',
};
const STANDARD: Record<string, string> = {
  ...STANDARD_BUCKETS,
  ...Object.fromEntries(Object.entries(STANDARD_CATEGORIES).map(([key, color]) => [`cat:${key}`, color])),
};
type Colors = Record<string, string>;
const savedColors = (): Colors => savedLook()?.colors ?? {};

/** The color chosen for it, if it was and this version knows it. */
export function chosenColor(painted: Painted, colors = savedColors()) {
  const color = Object.hasOwn(colors, painted) ? colors[painted] : undefined;
  return isColor(color) ? color : undefined;
}
export const colorOf = (painted: Painted, colors = savedColors()) =>
  chosenColor(painted, colors) ?? STANDARD[painted] ?? '';
/** Everything that has this color now. */
export const usersOf = (color: string, colors = savedColors()) =>
  ([...new Set([...Object.keys(STANDARD), ...Object.keys(colors)])] as Painted[]).filter(
    (painted) => colorOf(painted, colors) === color,
  );

/** One color has one meaning, so whatever had it gets the old one in return. Your own categories are more than there
    are colors: they share instead, and push nothing away. */
export function chooseColor(painted: Painted, color: string) {
  const colors = { ...savedColors() };
  const before = colorOf(painted, colors);
  const set = (one: Painted, to: string) => {
    if (STANDARD[one] === to) {
      delete colors[one];
    } else {
      colors[one] = to;
    }
  };
  const isShared = painted.startsWith('own:');
  const others = color === before ? [] : usersOf(color, colors).filter((one) => one !== painted);
  if (!isShared) {
    others.forEach((one) => set(one, before));
  }
  set(painted, color);
  return { colors, others, isShared };
}

/** The four buckets in colors that stay apart when red and green look alike. */
const CLEAR: Record<Bucket, string> = {
  needs: 'clearBlue',
  wants: 'vermilion',
  savings: 'clearGreen',
  invest: 'clearViolet',
};
export const hasClearBuckets = () => BUCKETS.every(({ key }) => colorOf(key) === CLEAR[key]);
export const withClearBuckets = () =>
  BUCKETS.reduce((colors, { key }) => {
    const before = colorOf(key, colors);
    // only vermilion can be in use elsewhere; whatever took it trades with Wants
    const others = usersOf(CLEAR[key], colors).filter((one) => one !== key);
    return {
      ...colors,
      ...Object.fromEntries(others.map((one) => [one, before])),
      [key]: CLEAR[key],
    };
  }, savedColors());

/** What is saved after a change; nothing at all when everything is back to standard. */
export function withLook(change: Partial<LookSettings>): LookSettings | null {
  const next: LookSettings = { ...savedLook(), ...change, id: LOOK_ID };
  for (const key of ['theme', 'start', 'main', 'colors'] as const) {
    const value = next[key];
    if (!value || (typeof value === 'object' && !Object.keys(value).length)) {
      delete next[key];
    }
  }
  return Object.keys(next).length > 1 ? next : null;
}
