export const BUCKETS = [
  { k: 'needs', n: 'Needs', c: 'var(--ink)' },
  { k: 'wants', n: 'Wants', c: 'var(--v)' },
  { k: 'savings', n: 'Savings', c: 'var(--g)' },
  { k: 'invest', n: 'Investments', c: 'var(--vt)' },
];

export const BUCKET_BY_KEY = Object.fromEntries(BUCKETS.map((c) => [c.k, c]));

export const CATEGORY_BY_KEY = { ...BUCKET_BY_KEY, xfer: { k: 'xfer', n: 'Transfer', c: 'transparent' } };

export const categoryChip = (k) => {
  const c = CATEGORY_BY_KEY[k] || BUCKETS[0];
  return `<span class="chip">${k === 'xfer' ? '<i style="background:none;box-shadow:inset 0 0 0 2px var(--mute)"></i>' : `<i style="background:${c.c}"></i>`}${c.n}</span>`;
};

export const SORT_RULES = [
  [
    /rent|mortgage|electric|rg&e|util|water|heat|insur|grocer|wegmans|aldi|tops|phone|internet|wifi|car pay|medical|doctor|pharm|gas\b|fuel|toll|childcare|vet\b/i,
    'needs',
  ],
  [
    /netflix|spotify|hulu|disney|hbo|steam|game|restaur|dinner|lunch|bar\b|coffee|starbucks|doordash|uber eats|amazon|movie|concert|cloth|shoe|tcg|pokemon|gift|trip|hobby/i,
    'wants',
  ],
  [/sav|emergency|hysa|rainy/i, 'savings'],
  [/invest|401|ira|roth|brokerage|fidelity|vanguard|schwab|robinhood|crypto|etf|stock|index/i, 'invest'],
  [/card payment|credit card|pay off|payoff|transfer|loan payment/i, 'xfer'],
];
