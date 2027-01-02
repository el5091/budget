import { shortDate } from './dates.ts';

/** The one place that decides currency and number style. */
const LOCALE = 'en-US';
const currency = (options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', signDisplay: 'negative', ...options });
const exact = currency();
const whole = currency({ maximumFractionDigits: 0 });
const compact = currency({ notation: 'compact', maximumFractionDigits: 1 });

const MINUS = '−';

const write = (format: Intl.NumberFormat, n: number) => format.format(n || 0).replace('-', MINUS);
export const money = (n: number) => write(exact, n);
export const moneyWhole = (n: number) => write(whole, Math.sign(n || 0) * Math.round(Math.abs(n || 0)));
export const moneyCompact = (n: number) => write(compact, n);
/** Amounts for a scale: short, unless that would write two of them the same. */
export function moneyScale(values: number[]) {
  const short = values.map(moneyCompact);
  return new Set(short).size === short.length ? short : values.map(moneyWhole);
}
export const signedMoney = (n: number) => (n < 0 ? MINUS : '+') + money(Math.abs(n));
export const formatShares = (n: number) =>
  n > 0 && n < 0.01 ? n.toFixed(8).replace(/0+$/, '') : String(Number(n.toFixed(6)));
const small = currency({ maximumSignificantDigits: 4, minimumFractionDigits: 2 });
/** The price of one share: below a dollar the cents are not enough. */
export const priceMoney = (n: number) => (n > 0 && n < 1 ? write(small, n) : money(n));
/** What an expense cost, or with a plus what a refund gave back. */
export const spentMoney = (n: number) => (n < 0 ? signedMoney(-n) : money(n));

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** "+$12.00 (+1.5%)", coloured by direction. */
export function changeHtml(change: number, from: number) {
  const direction = change < 0 ? 'neg' : change > 0 ? 'up' : '';
  const percent =
    from > 0 ? ` (${change < 0 ? MINUS : '+'}${Math.abs((change / from) * 100).toFixed(1)}%)` : '';
  return `<span class="${direction}">${signedMoney(change)}${percent}</span>`;
}

export const nextDateNote = (date: string | null) => (date ? ` — next ${shortDate(date)}` : '');

export const startsUpper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
