/* Checks and tidies what comes out of storage. Whatever passes has the shape promised in types.ts, so the
   rest of the app does not check again. Whatever fails is hidden, counted and reported, never trusted. */
import { readIcon } from './icons.ts';
import { isIsoDate } from '../lib/dates.ts';
import { FREQUENCIES } from './schedule.ts';
import type { Collection, RecordOf } from './types.ts';

type Fields = Record<string, unknown>;

/** Raise this and add a migration when a saved field changes meaning. Entries without a version are 1.
    2: repeating bills may vary. Version 1 of the app would log those by itself, so only they are marked 2. */
const SCHEMA_VERSION = 2;
const versionFor = ({ kind, vary }: Fields) => (kind === 'exp' && vary === true ? 2 : 1);
/** MIGRATIONS[n] turns a version n entry into version n + 1. */
const MIGRATIONS: Record<number, (collection: Collection, fields: Fields) => Fields> = {
  1: (_collection, fields) => fields,
};

export const TICKER_PATTERN = /^[A-Z][A-Z0-9.-]{0,11}$/;

const isObject = (value: unknown): value is Fields =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isNumeric = (value: unknown) => typeof value !== 'object' && Number.isFinite(Number(value));

/* Each reader returns the tidied value, or throws if it cannot be used. */
const reject = (): never => {
  throw new Error('invalid');
};
const optionalNumber = (value: unknown) =>
  value == null ? undefined : isNumeric(value) ? Number(value) : reject();
const number = (value: unknown) => optionalNumber(value) ?? 0;
const optionalText = (value: unknown) =>
  value == null ? undefined : typeof value === 'string' ? value : reject();
const text = (value: unknown) => optionalText(value) ?? '';
const date = (value: unknown) => (isIsoDate(value) ? value : reject());
const optionalDate = (value: unknown) => (value ? date(value) : undefined);
const requiredText = (value: unknown) => (typeof value === 'string' ? value : reject());
const object = (value: unknown) => (isObject(value) ? value : reject());
const ticker = (value: unknown) =>
  typeof value === 'string' && TICKER_PATTERN.test(value) ? value : reject();
const frequency = (value: unknown) =>
  typeof value === 'string' && Object.hasOwn(FREQUENCIES, value) ? value : reject();
const listOf = (read: (value: unknown) => unknown) => (value: unknown) =>
  value == null ? undefined : Array.isArray(value) ? value.map(read) : reject();
const mapOf = (read: (value: unknown) => unknown) => (value: unknown) =>
  Object.fromEntries(Object.entries(object(value)).map(([key, item]) => [key, read(item)]));

/** For how things look, where a strange value is better left out than a reason to hide the whole entry. */
const textIfAny = (value: unknown) => (typeof value === 'string' ? value : undefined);
const textsIfAny = (value: unknown) =>
  isObject(value)
    ? Object.fromEntries(Object.entries(value).filter(([, item]) => typeof item === 'string'))
    : undefined;

/** Overview's cards. What a newer version added to one is kept as it is. */
const cardsIfAny = (value: unknown) =>
  Array.isArray(value)
    ? value.filter(isObject).flatMap((card) => {
        const { c, of, w, off, show, ...rest } = card;
        return typeof c === 'string'
          ? [
              {
                ...rest,
                c,
                ...(typeof of === 'string' ? { of } : {}),
                ...(typeof w === 'number' ? { w } : {}),
                ...(off === true ? { off } : {}),
                ...(Array.isArray(show) ? { show: show.filter((part) => typeof part === 'string') } : {}),
              },
            ]
          : [];
      })
    : undefined;

type Shape = Record<string, (value: unknown) => unknown>;
/** Reads the listed fields and keeps the others as they are, in case a newer version added them. */
function shape(fields: Shape) {
  return (value: unknown): Fields => {
    const source = object(value);
    const result: Fields = { ...source };
    for (const [name, read] of Object.entries(fields)) {
      const tidy = read(source[name]);
      if (tidy === undefined) {
        delete result[name];
      } else {
        result[name] = tidy;
      }
    }
    return result;
  };
}

const split = listOf(shape({ to: requiredText, amt: optionalNumber, pct: optionalNumber }));
const expenseFields = { desc: text, amt: number, cat: text, sub: optionalText, from: text, to: text };
const readPlan = shape({ needs: number, wants: number, savings: number, invest: number });
const paycheckFields = {
  src: text,
  gross: number,
  tax: number,
  ded: optionalNumber,
  net: number,
  to: text,
  split,
  plan: (value: unknown) => (value == null ? undefined : readPlan(value)),
  extra: (value: unknown) => (value === 'plan' || value === 'kept' ? value : undefined),
};
const repeatingFields = {
  freq: frequency,
  start: date,
  last: optionalDate,
  day: number,
  active: (value: unknown) => value !== false,
};
const readRepeatingPaycheck = shape({ ...repeatingFields, t: shape(paycheckFields) });
const readRepeatingExpense = shape({
  ...repeatingFields,
  t: shape(expenseFields),
  share: listOf(shape({ who: requiredText, amount: number })),
});
const readLatestPrices = shape({ at: number, q: mapOf(shape({ p: number, pc: number, t: number })) });
const readSubcategory = shape({
  name: requiredText,
  key: optionalText,
  was: (value) => (value == null ? undefined : listOf(requiredText)(value)),
  gone: (value) => (value === true ? true : undefined),
  only: (value) => (value === 'needs' || value === 'wants' ? value : undefined),
  from: optionalText,
  icon: readIcon,
});
const readLot = shape({ d: date, sh: number, c: optionalNumber });
const TRADE_KINDS = ['buy', 'sell', 'div', 'in', 'out', 'split'];
const readSnapshot = shape({ d: date, v: number, g: number, a: mapOf(number) });

const READERS: Record<Collection, (value: unknown) => Fields> = {
  acct: shape({
    name: text,
    type: text,
    open: number,
    keep: optionalNumber,
    plan: optionalText,
    icon: readIcon,
  }),
  pay: shape({ date, ...paycheckFields }),
  exp: shape({ date, ...expenseFields }),
  owed: shape({
    who: text,
    amt: number,
    note: text,
    date: (value) => optionalDate(value) ?? '',
    paidDate: optionalDate,
    to: optionalText,
    exp: optionalText,
  }),
  cfg: shape({
    name: optionalText,
    by: optionalText,
    rule: optionalText,
    theme: textIfAny,
    start: textIfAny,
    main: textIfAny,
    colors: textsIfAny,
    cards: cardsIfAny,
    every: (value) => (value == null ? undefined : frequency(value)),
    needs: optionalNumber,
    wants: optionalNumber,
    savings: optionalNumber,
    invest: optionalNumber,
    backup: optionalText,
    since: (value) => (isIsoDate(value) ? value : undefined),
    sample: (value) => (typeof value === 'number' ? value : undefined),
    cats: (value) => (value == null ? undefined : mapOf(listOf(readSubcategory))(value)),
    list: (value) => (value == null ? undefined : listOf(readSubcategory)(value)),
    words: (value) => (value == null ? undefined : mapOf(listOf(requiredText))(value)),
  }),
  rec: (value) => (object(value).kind === 'pay' ? readRepeatingPaycheck : readRepeatingExpense)(value),
  hold: shape({
    sym: ticker,
    name: optionalText,
    sh: number,
    cost: optionalNumber,
    base: optionalNumber,
    off: optionalNumber,
    rg: optionalNumber,
    acct: optionalText,
    since: optionalDate,
    lots: listOf(readLot),
    list: optionalText,
  }),
  goal: shape({ name: text, amt: number, acct: text, rank: number, by: optionalDate }),
  trade: shape({
    acct: text,
    sym: ticker,
    d: date,
    k: (value) => (typeof value === 'string' && TRADE_KINDS.includes(value) ? value : reject()),
    sh: number,
    amt: optionalNumber,
    key: requiredText,
  }),
  hist: shape({
    sym: ticker,
    at: date,
    s: date,
    o: (v) => listOf(number)(v ?? []),
    p: (v) => listOf(number)(v ?? []),
  }),
  mkt: (value) => (object(value).q ? readLatestPrices : readSnapshot)(value),
};
export const COLLECTIONS = Object.keys(READERS) as Collection[];

/** A saved entry, brought up to date and checked; null if it cannot be used. */
export function readRecord<C extends Collection>(
  collection: C,
  value: unknown,
): Omit<RecordOf<C>, 'id'> | null {
  if (!isObject(value)) {
    return null;
  }
  const { _v = 1, ...rest } = value;
  if (typeof _v !== 'number' || _v > SCHEMA_VERSION) {
    return null; // saved by a newer version of the app
  }
  try {
    let fields: Fields = rest;
    for (let version = _v; version < SCHEMA_VERSION; version++) {
      fields = MIGRATIONS[version]!(collection, fields);
    }
    return READERS[collection](fields) as unknown as Omit<RecordOf<C>, 'id'>;
  } catch {
    return null;
  }
}

/** What gets sealed and stored: the entry without its id, stamped with the version of its shape. */
export function toStored<C extends Collection>(record: RecordOf<C>): Fields {
  const { id: _id, ...fields } = record as unknown as Fields;
  return { ...fields, _v: versionFor(fields) };
}
