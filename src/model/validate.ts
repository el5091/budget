import { parseDate, toIsoDate } from '../lib/dates.ts';
import { FREQUENCIES } from './schedule.ts';

/* a record counts only if it opens with our key and has the right shape; anything else is hidden, counted and reported, never trusted */
export const isIsoDate = (s) =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && toIsoDate(parseDate(s)) === s;

export const areOptionalDates = (...v) => v.every((s) => !s || isIsoDate(s));

export const areNumbers = (...v) => v.every((x) => x == null || (typeof x !== 'object' && isFinite(x)));

export const areStrings = (...v) => v.every((x) => x == null || typeof x === 'string');

export const isSplitList = (v) =>
  v == null ||
  (Array.isArray(v) &&
    v.every((x) => !!x && typeof x === 'object' && typeof x.to === 'string' && areNumbers(x.amt, x.pct)));

export const VALIDATORS = {
  exp: (o) => isIsoDate(o.date) && areNumbers(o.amt) && areStrings(o.desc, o.cat, o.from, o.to),
  pay: (o) =>
    isIsoDate(o.date) && areNumbers(o.gross, o.tax, o.net) && areStrings(o.src, o.to) && isSplitList(o.split),
  owed: (o) => areOptionalDates(o.date, o.paidDate) && areNumbers(o.amt) && areStrings(o.who, o.note, o.to),
  acct: (o) => areNumbers(o.open) && areStrings(o.name, o.type),
  rec: (o) =>
    isIsoDate(o.start) &&
    areOptionalDates(o.last) &&
    Object.hasOwn(FREQUENCIES, o.freq) &&
    !!o.t &&
    typeof o.t === 'object' &&
    areNumbers(o.day, o.t.amt, o.t.gross, o.t.tax, o.t.net) &&
    areStrings(o.t.desc, o.t.src, o.t.cat, o.t.from, o.t.to) &&
    isSplitList(o.t.split),
  cfg: (o) => areNumbers(o.needs, o.wants, o.savings, o.invest) && areStrings(o.backup),
};

/* hold: a stock you own or watch. mkt: 'last' (newest prices) and one closing record per day, for the line and past months */
export const TICKER_PATTERN = /^[A-Z][A-Z0-9.\-]{0,11}$/;

export const isPlainObject = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

export const isValidRecord = (k, o) => !!o && typeof o === 'object' && VALIDATORS[k](o);

export function initValidate() {
  VALIDATORS.hold = (o) =>
    typeof o.sym === 'string' &&
    TICKER_PATTERN.test(o.sym) &&
    areNumbers(o.sh, o.cost, o.base, o.off, o.rg) &&
    areStrings(o.acct) &&
    areOptionalDates(o.since);
  VALIDATORS.mkt = (o) =>
    o.q
      ? isPlainObject(o.q) &&
        areNumbers(o.at) &&
        Object.values(o.q).every((x) => isPlainObject(x) && areNumbers(x.p, x.pc, x.t))
      : isIsoDate(o.d) && areNumbers(o.v, o.g) && isPlainObject(o.a) && areNumbers(...Object.values(o.a));
}
