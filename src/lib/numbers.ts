export const sumBy = (a, k) => a.reduce((s, x) => s + (+x[k] || 0), 0);

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* whole percentages that always add up to 100 */
export function wholePercents(v) {
  const t = v.reduce((s, x) => s + x, 0);
  if (!(t > 0)) return v.map(() => 0);
  const ex = v.map((x) => (x / t) * 100),
    out = ex.map(Math.floor);
  let left = 100 - out.reduce((s, x) => s + x, 0);
  for (const i of ex.map((x, i) => i).sort((a, b) => ex[b] - out[b] - (ex[a] - out[a]))) {
    if (left-- <= 0) break;
    out[i]++;
  }
  return out;
}

export const roundPrice = (n) => +(+n).toFixed(4);

export const roundCents = (n) => Math.round(n * 100) / 100;
