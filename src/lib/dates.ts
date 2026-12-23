export const padTwo = (n) => String(n).padStart(2, '0');

export const toIsoDate = (d) => `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}`;

export const parseDate = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s, n) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toIsoDate(d);
};

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const shortDate = (d) => (d ? `${MONTHS[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}` : '');

export const longDate = (s) => {
  const d = parseDate(s);
  return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]}, ${shortDate(s)}, ${d.getFullYear()}`;
};

export const addMonths = (mo, n) => {
  let [y, m] = mo.split('-').map(Number);
  m += n;
  while (m < 1) {
    m += 12;
    y--;
  }
  while (m > 12) {
    m -= 12;
    y++;
  }
  return `${y}-${padTwo(m)}`;
};

export const monthEnd = (mo) => {
  const [y, m] = mo.split('-').map(Number);
  return toIsoDate(new Date(y, m, 0));
};
