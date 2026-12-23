export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const usdWhole = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export const usdCompact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export const money = (n) => usd.format(n || 0);

export const moneyWhole = (n) => usdWhole.format(Math.round(n || 0));

export const moneyCompact = (n) => usdCompact.format(n || 0);

export const signedMoney = (n) => (n < 0 ? '−' : '+') + money(Math.abs(n));

export const changeHtml = (d, from) =>
  `<span class="${d < 0 ? 'neg' : d > 0 ? 'up' : ''}">${signedMoney(d)}${from > 0 ? ` (${d < 0 ? '−' : '+'}${Math.abs((d / from) * 100).toFixed(1)}%)` : ''}</span>`;

export const formatShares = (n) => String(+(+n).toFixed(6));
