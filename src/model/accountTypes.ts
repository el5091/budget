export const ACCOUNT_TYPES = {
  checking: ['Checking', 'var(--ink)'],
  savings: ['Savings', 'var(--g)'],
  invest: ['Investment', 'var(--v)'],
  cash: ['Cash', 'var(--vt)'],
  credit: ['Credit card', 'var(--v)'],
  loan: ['Loan', 'var(--v)'],
  other: ['Other', 'var(--mute)'],
};

export const LIABILITY_TYPES = new Set(['credit', 'loan']);

export const isLiability = (a) => !!a && LIABILITY_TYPES.has(a.type);

export const accountSwatch = (t) =>
  LIABILITY_TYPES.has(t)
    ? '<i style="background:none;box-shadow:inset 0 0 0 2px var(--v)"></i>'
    : `<i style="background:${(ACCOUNT_TYPES[t] || ACCOUNT_TYPES.other)[1]}"></i>`;

export const ACCOUNT_ORDER = { checking: 0, savings: 1, invest: 2, cash: 3, other: 4, credit: 5, loan: 6 };
