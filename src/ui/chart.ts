import { moneyCompact } from '../lib/format.ts';

export const niceStep = (x) => {
  const e = 10 ** Math.floor(Math.log10(x)),
    f = x / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

export function chartScale(lo, hi) {
  const st = niceStep((hi - lo) / 3 || 1);
  return [Math.floor(lo / st) * st, Math.ceil(hi / st) * st, st];
}

export function chartAxis(w, h, pl, lo, hi, st) {
  const t = [];
  for (let v = lo; v <= hi + st / 1e6; v += st) {
    const y = h - 24 - ((v - lo) / (hi - lo || 1)) * (h - 44);
    t.push(
      `<line x1="${pl}" x2="${w}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${pl - 8}" y="${y + 4}" text-anchor="end" class="ax">${moneyCompact(v)}</text>`,
    );
  }
  return t.join('');
}
