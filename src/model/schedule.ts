import { addDays, parseDate, toIsoDate } from '../lib/dates.ts';

export const FREQUENCIES = {
  weekly: 'Every week',
  biweekly: 'Every 2 weeks',
  semi: '1st & 15th',
  monthly: 'Every month',
};

/* recurring */
export function nextDateAfter(r, s) {
  const d = parseDate(s);
  if (r.freq === 'weekly' || r.freq === 'biweekly') {
    const st = parseDate(r.start),
      step = r.freq === 'weekly' ? 7 : 14;
    if (st > d) return r.start;
    const n = Math.floor(Math.round((d - st) / 864e5) / step) + 1;
    const x = new Date(st);
    x.setDate(x.getDate() + n * step);
    return toIsoDate(x);
  }
  let y = d.getFullYear(),
    m = d.getMonth();
  for (let i = 0; i < 3; i++) {
    const dim = new Date(y, m + 1, 0).getDate(),
      ds = r.freq === 'semi' ? [1, 15] : [Math.min(+r.day || 1, dim)];
    for (const dd of ds) {
      const c = new Date(y, m, Math.min(dd, dim));
      if (c > d) return toIsoDate(c);
    }
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return null;
}

export const nextDate = (r) => nextDateAfter(r, r.last || addDays(r.start, -1));

/* direct deposit skips weekends and bank holidays: the money comes on the business day before. (The Fed doesn't move a Saturday holiday; a Sunday one is observed on Monday.) */
export function isBankClosed(s) {
  const d = parseDate(s),
    m = d.getMonth() + 1,
    n = d.getDate(),
    w = d.getDay(),
    k = Math.ceil(n / 7),
    md = m * 100 + n;
  if (w === 0 || w === 6) return true;
  const fixed = (x) => x === 101 || x === 619 || x === 704 || x === 1111 || x === 1225;
  if (fixed(md)) return true;
  if (w === 1) {
    const y = parseDate(addDays(s, -1));
    if (fixed((y.getMonth() + 1) * 100 + y.getDate())) return true;
  }
  return (
    (w === 1 &&
      ((m === 1 && k === 3) ||
        (m === 2 && k === 3) ||
        (m === 5 && n > 24) ||
        (m === 9 && k === 1) ||
        (m === 10 && k === 2))) ||
    (w === 4 && m === 11 && k === 4)
  );
}

export function businessDayOnOrBefore(s) {
  while (isBankClosed(s)) s = addDays(s, -1);
  return s;
}

export const paydayFor = (r, x) => (x && r.adj ? businessDayOnOrBefore(x) : x);

export const CHECKS_PER_MONTH = { weekly: 52 / 12, biweekly: 26 / 12, semi: 2, monthly: 1 };
