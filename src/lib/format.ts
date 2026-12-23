import { shortDate } from './dates.ts';

/** The one place that decides currency and number style. */
const LOCALE = 'en-US';
const currency = (options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD', ...options });
const exact = currency();
const whole = currency({ maximumFractionDigits: 0 });
const compact = currency({ notation: 'compact', maximumFractionDigits: 1 });

const MINUS = '−';

export const money = (n: number) => exact.format(n || 0);
export const moneyWhole = (n: number) => whole.format(Math.round(n || 0));
export const moneyCompact = (n: number) => compact.format(n || 0);
export const signedMoney = (n: number) => (n < 0 ? MINUS : '+') + money(Math.abs(n));
export const formatShares = (n: number) => String(Number(n.toFixed(6)));
/** Whole dollars with a proper minus sign. */
export const balanceWhole = (n: number) => (n < 0 ? MINUS : '') + moneyWhole(Math.abs(n));

export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

/** "+$12.00 (+1.5%)", coloured by direction. */
export function changeHtml(change: number, from: number) {
  const direction = change < 0 ? 'neg' : change > 0 ? 'up' : '';
  const percent =
    from > 0 ? ` (${change < 0 ? MINUS : '+'}${Math.abs((change / from) * 100).toFixed(1)}%)` : '';
  return `<span class="${direction}">${signedMoney(change)}${percent}</span>`;
}

export const nextDateNote = (date: string | null) => (date ? ` — next ${shortDate(date)}` : '');
