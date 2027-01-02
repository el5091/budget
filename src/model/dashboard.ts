/* Overview's cards: which there are, in what order, how wide, and which are hidden. Nothing is saved until someone
   changes something, so everyone else gets later improvements of the standard layout. */
import { records } from '../state/records.ts';
import { goalsOf } from './goals.ts';
import { isLiability } from './accountTypes.ts';
import { balanceOf } from './balances.ts';
import type { DashCard, DashSettings } from './types.ts';
import { MAIN_LIST } from './watchlists.ts';

export const DASH_ID = 'dash';
export const COLUMNS = { wide: 6, narrow: 2 };
export const WIDTHS: Record<number, string> = { 2: 'A third', 3: 'Half', 4: 'Two thirds', 6: 'Full' };
/** More than this is slow to read and to draw. */
export const MAX_CARDS = 20;

export interface Kind {
  name: string;
  widths: number[];
  /** The width it starts with. */
  w: number;
  /** One number and a line or two: on a phone two fit side by side. */
  isSmall?: boolean;
  /** Always on the dashboard, shown or hidden. The others are added, and removed for good. */
  isStandard?: boolean;
  /** Holds warnings, so it can move but never be hidden. */
  staysShown?: boolean;
}
const ANY = [2, 3, 4, 6];
export const KINDS: Record<string, Kind> = {
  attention: { name: 'Needs your attention', widths: [3, 4, 6], w: 6, isStandard: true, staysShown: true },
  numbers: { name: 'Your numbers', widths: ANY, w: 2, isStandard: true },
  flow: { name: 'Where money went', widths: [3, 4, 6], w: 4, isStandard: true },
  upcoming: { name: 'Coming up', widths: ANY, w: 6, isStandard: true },
  buckets: { name: 'Buckets', widths: ANY, w: 3, isStandard: true },
  latest: { name: 'Latest', widths: ANY, w: 3, isStandard: true },
  number: { name: 'One number', widths: ANY, w: 2, isSmall: true },
  goal: { name: 'Goal', widths: ANY, w: 2, isSmall: true },
  account: { name: 'Account', widths: ANY, w: 2, isSmall: true },
  category: { name: 'Category', widths: ANY, w: 2, isSmall: true },
  invested: { name: 'Investments in all', widths: ANY, w: 2, isSmall: true },
  debts: { name: 'Debts in all', widths: ANY, w: 2, isSmall: true },
  watchlist: { name: 'Watchlist', widths: ANY, w: 3 },
  worth: { name: 'Net worth over time', widths: [3, 4, 6], w: 3 },
};
export const kindOf = (card: DashCard) => (Object.hasOwn(KINDS, card.c) ? KINDS[card.c] : undefined);
const STANDARD_KINDS = Object.keys(KINDS).filter((c) => KINDS[c]!.isStandard);
export const standardCards = (): DashCard[] => STANDARD_KINDS.map((c) => ({ c, w: KINDS[c]!.w }));

/** What tells two cards apart: the same thing is never there twice. */
export const keyOf = ({ c, of }: DashCard) => (of === undefined ? c : `${c}:${of}`);

/** The lines of "Your numbers"; each can be left out, but not all of them. */
export const NUMBER_PARTS: Record<string, string> = {
  safe: 'Safe to spend',
  worth: 'Net worth',
  net: 'Take-home',
  spent: 'Spent and allocated',
  left: 'Left to assign',
  rate: 'Saved + invested',
};
const ALL_PARTS = Object.keys(NUMBER_PARTS);
export function partsShown({ show }: DashCard) {
  const known = show?.filter((part) => ALL_PARTS.includes(part)) ?? [];
  return known.length ? known : ALL_PARTS;
}

const nearest = (width: unknown, { widths, w }: Kind) =>
  typeof width === 'number' && Number.isFinite(width)
    ? widths.reduce((best, one) => (Math.abs(one - width) < Math.abs(best - width) ? one : best))
    : w;

/** A saved list as it can be shown. Cards of a newer version stay in it, so that saving here does not lose them;
    a standard card it does not know of yet appears where the standard layout has it. */
export function repair(saved: DashCard[]): DashCard[] {
  const seen = new Set<string>();
  const cards = saved
    .map((card) => {
      const { of: _, ...plain } = card;
      return kindOf(card)?.isStandard ? plain : card; // there is only one of each
    })
    .filter((card) => !seen.has(keyOf(card)) && seen.add(keyOf(card)))
    .map((card): DashCard => {
      const kind = kindOf(card);
      if (!kind) {
        return card;
      }
      const { off, ...rest } = card;
      return { ...rest, w: nearest(card.w, kind), ...(off && !kind.staysShown ? { off } : {}) };
    });
  STANDARD_KINDS.forEach((c, i) => {
    if (!seen.has(c)) {
      const before = STANDARD_KINDS.slice(0, i).reverse();
      const after = before.map((b) => cards.findIndex((card) => card.c === b)).find((at) => at >= 0) ?? -1;
      cards.splice(after + 1, 0, { c, w: KINDS[c]!.w });
    }
  });
  return cards;
}
export const savedDash = () => records.cfg.find((c) => c.id === DASH_ID) as DashSettings | undefined;
export const savedCards = () => {
  const cards = savedDash()?.cards;
  return cards ? repair(cards) : standardCards();
};
export const isOnDash = (card: DashCard) => !!kindOf(card) && !card.off;
/** The cards to show, in order. When there are too many, warnings are not what gives way. */
export function shownCards(cards: DashCard[]) {
  const shown = cards.filter(isOnDash);
  const canGo = shown.filter((card) => !kindOf(card)!.staysShown);
  const spare = new Set(canGo.slice(MAX_CARDS - (shown.length - canGo.length)));
  return shown.filter((card) => !spare.has(card));
}
export const isFull = (cards: DashCard[]) => cards.filter(isOnDash).length >= MAX_CARDS;

const isSameList = (a: DashCard[], b: DashCard[]) => {
  const plain = ({ c, of, w, off, show }: DashCard) => [c, of, w, !!off, show && [...show].sort()];
  return JSON.stringify(a.map(plain)) === JSON.stringify(b.map(plain));
};
export const isStandard = (cards: DashCard[]) => isSameList(cards, standardCards());
export const isChanged = (cards: DashCard[], from = savedCards()) => !isSameList(cards, from);

/* Changing a list. Each gives a new one. */

/** Puts a card right before or after another. */
export function moveCard(cards: DashCard[], key: string, beside: string, isAfter: boolean) {
  const card = cards.find((c) => keyOf(c) === key);
  const rest = cards.filter((c) => c !== card);
  const at = rest.findIndex((c) => keyOf(c) === beside);
  return card && at >= 0 ? rest.toSpliced(at + Number(isAfter), 0, card) : cards;
}
/** One place earlier (−1) or later (1) among the cards that show. */
export function stepCard(cards: DashCard[], key: string, step: -1 | 1) {
  const keys = shownCards(cards).map(keyOf);
  const next = keys[keys.indexOf(key) + step];
  return next === undefined ? cards : moveCard(cards, key, next, step > 0);
}
export const changeCard = (cards: DashCard[], key: string, change: (card: DashCard) => DashCard) =>
  cards.map((card) => (keyOf(card) === key ? change(card) : card));
export const removeCard = (cards: DashCard[], key: string) => cards.filter((card) => keyOf(card) !== key);
export const addCard = (cards: DashCard[], card: DashCard) =>
  cards.some((c) => keyOf(c) === keyOf(card)) ? cards : [...cards, { w: kindOf(card)!.w, ...card }];

/** Fills rows in order and never pulls a later card forward, so what is seen, read and tabbed through stay in one
    order. The last card of a row stretches to its end. */
export function arrange(widths: number[], columns: number) {
  const placed: { span: number; row: number }[] = [];
  let row = 0;
  let used = 0;
  for (const width of widths) {
    const span = Math.min(width, columns);
    if (used + span > columns) {
      placed.at(-1)!.span += columns - used;
      row++;
      used = 0;
    }
    placed.push({ span, row });
    used += span;
  }
  const last = placed.at(-1);
  if (last) {
    last.span += columns - used;
  }
  return placed;
}
/** How many of two columns it takes on a phone. */
export const narrowWidth = (card: DashCard) => (kindOf(card)?.isSmall && (card.w ?? 0) <= 3 ? 1 : 2);

/* Layouts to start from */

/** In the order Plan shows them. */
export const goalsInOrder = () => {
  const accounts = [...new Set([...records.acct.map((a) => a.id), ...records.goal.map((g) => g.acct)])];
  return accounts.flatMap(goalsOf);
};
const MOST_OF_A_KIND = 3;
const goalCards = (): DashCard[] => {
  const goals = goalsInOrder().slice(0, MOST_OF_A_KIND);
  // without one, the card invites to add it
  return goals.length ? goals.map(({ id }) => ({ c: 'goal', of: id, w: 2 })) : [{ c: 'goal', of: '', w: 2 }];
};
const debtCards = (): DashCard[] =>
  records.acct
    .filter(isLiability)
    .sort((a, b) => balanceOf(b) - balanceOf(a))
    .slice(0, MOST_OF_A_KIND)
    .map(({ id }) => ({ c: 'account', of: id, w: 2 }));

export interface Start {
  key: string;
  name: string;
  text: string;
  cards: () => DashCard[];
}
/** Everything standard that a layout leaves out is hidden, not missing: missing would bring it back. */
const withHidden = (cards: DashCard[]) => [
  ...cards,
  ...standardCards()
    .filter(({ c }) => !cards.some((card) => card.c === c))
    .map((card) => ({ ...card, off: true })),
];
export const STARTS: Start[] = [
  {
    key: 'standard',
    name: 'Standard',
    text: 'A bit of everything, as the app comes.',
    cards: standardCards,
  },
  {
    key: 'simple',
    name: 'Simple',
    text: 'What you can spend, what is due, and the latest entries.',
    cards: () =>
      withHidden([
        { c: 'attention', w: 6 },
        { c: 'numbers', w: 2, show: ['safe'] },
        { c: 'upcoming', w: 4 },
        { c: 'latest', w: 6 },
      ]),
  },
  {
    key: 'saver',
    name: 'Saver',
    text: 'Your goals, and how your net worth grows.',
    cards: () =>
      withHidden([
        { c: 'attention', w: 6 },
        { c: 'numbers', w: 2 },
        { c: 'worth', w: 4 },
        ...goalCards(),
        { c: 'buckets', w: 6 },
      ]),
  },
  {
    key: 'investor',
    name: 'Investor',
    text: 'Your shares, your net worth and the stocks you watch.',
    cards: () =>
      withHidden([
        { c: 'attention', w: 6 },
        { c: 'invested', w: 2 },
        { c: 'worth', w: 4 },
        { c: 'watchlist', of: MAIN_LIST, w: 3 },
        { c: 'numbers', w: 3 },
      ]),
  },
  {
    key: 'debt',
    name: 'Paying off debt',
    text: 'What you owe, each card and loan, and what is due next.',
    cards: () =>
      withHidden([
        { c: 'attention', w: 6 },
        { c: 'debts', w: 6 },
        ...debtCards(),
        { c: 'upcoming', w: 3 },
        { c: 'buckets', w: 3 },
      ]),
  },
];
