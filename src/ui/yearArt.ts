/* The pictures in the year in review. Each is drawn from the year's own numbers and only repeats what the text beside
   it says, so screen readers skip them. Amounts come in as text, because they may be hidden. */
import { addDays, dayOf, monthName, monthOf, parseDate, shortDate } from '../lib/dates.ts';
import { esc } from '../lib/dom.ts';
import { BUCKETS } from '../model/buckets.ts';
import type { IsoDate } from '../model/types.ts';
import type { MoneyType, MonthTotal, YearReview } from '../model/year.ts';

const svg = (name: string, width: number, height: number, content: string) =>
  `<svg class="${name}" viewBox="0 0 ${width.toFixed(1)} ${height.toFixed(1)}" aria-hidden="true">${content}</svg>`;
/** Starts later than the one before it. The number is in steps, so that long lists do not take forever. */
const later = (step: number) => `style="--i:${step.toFixed(2)}"`;

const colorOf = (kind: string) =>
  kind === 'income' ? 'var(--net)' : (BUCKETS.find((b) => b.key === kind)?.color ?? 'var(--dkm)');
/** What the colors of the dots stand for, only those that are there. */
export function dotsLegend(log: YearReview['log']) {
  const kinds = [
    ['income', 'Money in'],
    ...BUCKETS.map((b) => [b.key, b.name]),
    ['xfer', 'Transfers'],
  ] as const;
  const shown = kinds.filter(([key]) => log.some((entry) => entry.kind === key));
  return shown
    .map(([key, name]) => `<span class="ylg"><i style="background:${colorOf(key!)}"></i>${name}</span>`)
    .join('');
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MOST_DOTS = 900;
/** Every entry as a dot, from the first in the middle outward, larger for larger amounts. */
export function dotsArt(log: YearReview['log']) {
  const dots = log.slice(-MOST_DOTS);
  const most = Math.max(1, ...dots.map((d) => d.amount));
  const gap = 10;
  const reach = gap * Math.sqrt(dots.length) + gap;
  const drawn = dots.map(({ kind, amount }, i) => {
    const distance = gap * Math.sqrt(i + 0.5);
    const angle = i * GOLDEN_ANGLE;
    const [x, y] = [reach + distance * Math.cos(angle), reach + distance * Math.sin(angle)];
    const radius = 3.2 + 5 * Math.sqrt(amount / most);
    return `<circle class="pop" ${later((i / dots.length) * 20)} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius.toFixed(1)}" fill="${colorOf(kind)}"/>`;
  });
  return svg('dots', reach * 2, reach * 2, `<g class="turn">${drawn.join('')}</g>`);
}

const FEWEST_COLUMNS = 5;
/** A column per month, centered when there are only a few. */
function columns(months: MonthTotal[]) {
  const isMany = months.length > 6;
  const step = isMany ? 24 : 34;
  const width = Math.max(FEWEST_COLUMNS, months.length) * step;
  const start = (width - months.length * step) / 2;
  return { step, many: isMany ? ' many' : '', width, left: (i: number) => start + i * step };
}

const MOST_COINS = 14;
/** A round amount per coin that keeps the tallest pile within reach. */
export function coinValue(months: MonthTotal[]) {
  const least = Math.max(1, ...months.map((m) => m.amount)) / MOST_COINS;
  const size = 10 ** Math.floor(Math.log10(least));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map((n) => n * size).find((n) => n >= least)!;
}
/** A pile of coins for each month's income. */
export function coinsArt(months: MonthTotal[]) {
  const value = coinValue(months);
  const coin = 9;
  const height = (MOST_COINS + 1) * coin + 24;
  const base = height - 20;
  const { step, many, width, left } = columns(months);
  const piles = months.map(({ month, amount }, i) => {
    const count = amount > 0 ? Math.max(1, Math.round(amount / value)) : 0;
    const coins = Array.from(
      { length: count },
      (_, n) =>
        `<g class="drop" ${later(i * 1.2 + n * 0.7)}><rect x="${left(i) + 3}" y="${base - (n + 1) * coin}" width="${step - 6}" height="${coin - 1.5}" rx="3.5"/><rect class="shine" x="${left(i) + 7}" y="${base - (n + 1) * coin + 1.8}" width="7" height="1.8" rx=".9"/></g>`,
    );
    return `${coins.join('')}<text x="${left(i) + step / 2}" y="${height - 5}">${monthName(month)}</text>`;
  });
  return svg(`coins${many}`, width, height, piles.join(''));
}

/** The months side by side, the biggest one lit up with its amount. */
export function skylineArt({ months, top }: YearReview['spent'], topText: string) {
  if (!top) {
    return '';
  }
  const height = 200;
  const base = height - 20;
  const { step, many, width, left } = columns(months);
  const bars = months.map(({ month, amount }, i) => {
    const tall = Math.max(3, (Math.max(0, amount) / top.amount) * (base - 26));
    const middle = left(i) + step / 2;
    const isTop = month === top.month;
    // near an edge the amount would be cut off
    const at = Math.min(width - 26, Math.max(26, middle));
    return `<rect class="rise${isTop ? ' top' : ''}" ${later(i)} x="${left(i) + 3}" y="${base - tall}" width="${step - 6}" height="${tall}" rx="4"/>${isTop ? `<text class="num late" x="${at}" y="${base - tall - 7}">${topText}</text>` : ''}<text x="${middle}" y="${height - 5}">${monthName(month)}</text>`;
  });
  return svg(`sky${many}`, width, height, bars.join(''));
}

interface Circle {
  x: number;
  y: number;
  r: number;
}
/** Places circles, largest first, touching two others and as near to the middle as they fit. */
export function packCircles(radii: number[], gap = 3): Circle[] {
  const placed: Circle[] = [];
  const isFree = (c: Circle) =>
    placed.every((p) => Math.hypot(p.x - c.x, p.y - c.y) >= p.r + c.r + gap - 0.01);
  for (const r of radii) {
    const spots: Circle[] = placed.length ? [] : [{ x: 0, y: 0, r }];
    if (placed.length === 1) {
      spots.push({ x: placed[0]!.r + r + gap, y: 0, r });
    }
    for (const a of placed) {
      for (const b of placed) {
        const apart = Math.hypot(b.x - a.x, b.y - a.y);
        const [fromA, fromB] = [a.r + r + gap, b.r + r + gap];
        if (a === b || apart > fromA + fromB) {
          continue;
        }
        const along = (fromA ** 2 - fromB ** 2 + apart ** 2) / (2 * apart);
        const aside = Math.sqrt(Math.max(0, fromA ** 2 - along ** 2));
        const [dx, dy] = [(b.x - a.x) / apart, (b.y - a.y) / apart];
        spots.push({ x: a.x + dx * along - dy * aside, y: a.y + dy * along + dx * aside, r });
      }
    }
    const [spot] = spots.filter(isFree).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    if (spot) {
      placed.push(spot);
    }
  }
  return placed;
}
/** Categories as bubbles, their areas in proportion. The list beside it has the names. */
export function bubblesArt(parts: { amount: number; color: string; percent: string }[]) {
  const most = parts[0]!.amount;
  const circles = packCircles(parts.map((p) => Math.max(4, 70 * Math.sqrt(p.amount / most))));
  const left = Math.min(...circles.map((c) => c.x - c.r)) - 4;
  const top = Math.min(...circles.map((c) => c.y - c.r)) - 4;
  const width = Math.max(...circles.map((c) => c.x + c.r)) - left + 4;
  const height = Math.max(...circles.map((c) => c.y + c.r)) - top + 4;
  const drawn = circles.map(({ x, y, r }, i) => {
    const { color, percent } = parts[i]!;
    const label =
      r >= 20
        ? `<text class="num" x="${x - left}" y="${y - top + r * 0.2}" style="font-size:${(r * 0.6).toFixed(1)}px">${percent}</text>`
        : '';
    return `<g class="pop" ${later(i * 2)}><circle cx="${x - left}" cy="${y - top}" r="${r}" fill="${color}"/>${label}</g>`;
  });
  return svg('bubbles', width, height, drawn.join(''));
}

const NAME_ON_RECEIPT = 24;
/** A receipt with the latest visits. */
export function receiptArt(shop: NonNullable<YearReview['shop']>, amount: (n: number) => string) {
  const [width, line] = [240, 21];
  const more = shop.visits - shop.latest.length;
  const name = shop.name.length > NAME_ON_RECEIPT ? `${shop.name.slice(0, NAME_ON_RECEIPT - 1)}…` : shop.name;
  const rows = shop.latest.map((v) => [shortDate(v.date), amount(v.amount)]);
  if (more > 0) {
    rows.push([`and ${more} more`, '']);
  }
  const end = 62 + rows.length * line;
  const height = end + 50;
  const teeth = Array.from(
    { length: 13 },
    (_, i) => `L${width - i * 20} ${i % 2 ? height - 8 : height}`,
  ).join(' ');
  const lines = rows.map(
    ([left, right], i) =>
      `<text x="20" y="${68 + i * line}">${left}</text><text class="end" x="${width - 20}" y="${68 + i * line}">${right}</text>`,
  );
  return svg(
    'receipt',
    width,
    height + 4,
    `<g class="print"><path d="M0 0H${width}V${height} ${teeth}Z"/><text class="num mid" x="${width / 2}" y="32">${esc(name)}</text><path class="cutline" d="M20 46H${width - 20}M20 ${end + 2}H${width - 20}"/>${lines.join('')}<text class="num" x="20" y="${end + 26}">${shop.visits} visits</text><text class="num end" x="${width - 20}" y="${end + 26}">${amount(shop.amount)}</text></g>`,
  );
}

/** A small calendar per month: days are lit when nothing was bought, in another color for the longest run. */
export function calendarArt({ busy, run }: NonNullable<YearReview['quiet']>, since: IsoDate, to: IsoDate) {
  const bought = new Set(busy);
  const months: IsoDate[][] = [];
  for (let day = since; day <= to; day = addDays(day, 1)) {
    const month = months.at(-1);
    if (month && monthOf(month[0]!) === monthOf(day)) {
      month.push(day);
    } else {
      months.push([day]);
    }
  }
  const across = months.length > 4 ? 3 : Math.min(2, months.length);
  const [step, wide, tall] = [11, 92, 88];
  const drawn = months.map((days, i) => {
    const [x, y] = [(i % across) * wide, Math.floor(i / across) * tall];
    const offset = parseDate(`${monthOf(days[0]!)}-01`).getDay();
    const dots = days.map((day) => {
      const place = offset + dayOf(day) - 1;
      const kind = bought.has(day) ? 'bought' : day >= run.from && day <= run.to ? 'run' : 'free';
      return `<circle class="pop ${kind}" ${later(i * 1.5 + dayOf(day) / 4)} cx="${x + (place % 7) * step + 5}" cy="${y + 20 + Math.floor(place / 7) * step}" r="4.2"/>`;
    });
    return `<text x="${x + 1}" y="${y + 10}">${monthName(days[0]!)}</text>${dots.join('')}`;
  });
  return svg('days', across * wide - 14, Math.ceil(months.length / across) * tall - 6, drawn.join(''));
}

/** A jar filled to the part of the income that was put away. */
export function jarArt(percent: number) {
  const text = percent < 0.5 ? '&lt;1%' : `${Math.round(percent)}%`;
  const [top, bottom] = [48, 228];
  const level = bottom - (Math.min(100, Math.max(2, percent)) / 100) * (bottom - top);
  const wave = `M-200 ${level}q25 -7 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0V240H-200Z`;
  return svg(
    'jar',
    200,
    240,
    `<clipPath id="yr-jar"><rect x="24" y="40" width="152" height="192" rx="30"/></clipPath><g clip-path="url(#yr-jar)"><g class="fill"><path class="wave" d="${wave}"/></g></g><rect class="glass" x="24" y="40" width="152" height="192" rx="30"/><rect class="lid" x="38" y="10" width="124" height="24" rx="8"/><text class="num mid" x="100" y="150">${text}</text>`,
  );
}

/** The net worth as a mountain range, from before the first entry to the last day. */
export function mountainArt(points: number[], from: string, to: string) {
  if (points.length < 2) {
    return '';
  }
  const [width, height, edge] = [360, 220, 12];
  const [high, low] = [Math.max(...points), Math.min(...points)];
  const at = points.map((value, i) => [
    edge + (i / (points.length - 1)) * (width - 2 * edge),
    150 - ((value - low) / (high - low || 1)) * 110,
  ]);
  const line = at.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L');
  const [first, last] = [at[0]!, at.at(-1)!];
  const above = -16;
  const below = 28;
  const firstLabel = first[1]! + (at[1]![1]! < first[1]! ? below : above);
  const lastLabel = last[1]! + (at.at(-2)![1]! < last[1]! ? below : above);
  return svg(
    'range',
    width,
    height,
    `<path class="under late" d="M${line}V${height}H${edge}Z"/><path class="line" pathLength="1" d="M${line}"/><circle class="pop" ${later(0)} cx="${first[0]}" cy="${first[1]}" r="6"/><circle class="late" cx="${last[0]}" cy="${last[1]}" r="8"/><text class="num" x="${edge}" y="${firstLabel}">${from}</text><text class="num end late" x="${width - edge}" y="${lastLabel}">${to}</text>`,
  );
}

const MOST_STOCKS = 6;
/** Each stock's gain as a bar, up or down from the line. */
export function stocksArt(
  list: NonNullable<YearReview['stocks']>['list'],
  percent: (n: number, of: number) => string,
) {
  const shown = list.length > MOST_STOCKS ? [...list.slice(0, MOST_STOCKS - 1), list.at(-1)!] : list;
  const shares = shown.map((s) => s.gain / s.paid);
  const most = Math.max(0.01, ...shares.map(Math.abs));
  const [step, reach] = [60, 120];
  const up = shares.some((n) => n >= 0) ? reach : 0;
  const down = shares.some((n) => n < 0) ? reach : 0;
  const line = up + 24;
  const width = Math.max(3, shown.length) * step;
  const start = (width - shown.length * step) / 2;
  const bars = shown.map(({ symbol, gain, paid }, i) => {
    const tall = Math.max(3, (Math.abs(shares[i]!) / most) * (reach - 10));
    const isUp = gain >= 0;
    const middle = start + (i + 0.5) * step;
    const sign = gain < 0 ? '−' : '+';
    return `<rect class="${isUp ? 'rise' : 'sink'}" ${later(i * 1.5)} x="${middle - 20}" y="${isUp ? line - tall : line}" width="40" height="${tall}" rx="6"/><text class="num late" x="${middle}" y="${isUp ? line - tall - 7 : line + tall + 19}">${sign}${percent(Math.abs(gain), paid)}</text><text x="${middle}" y="${isUp ? line + 18 : line - 8}">${esc(symbol)}</text>`;
  });
  return svg(
    'stocks',
    width,
    line + down + 28,
    `<path class="cutline" d="M0 ${line}H${width}"/>${bars.join('')}`,
  );
}

/** What is in the middle of the badge. */
const EMBLEMS: Record<MoneyType, string> = {
  saver:
    '<rect x="70" y="112" width="60" height="13" rx="6"/><rect x="76" y="95" width="60" height="13" rx="6"/><rect x="66" y="78" width="60" height="13" rx="6"/>',
  regular:
    '<path d="M68 78h54v28a22 22 0 0 1-22 22h-10a22 22 0 0 1-22-22Z"/><path class="stroke" d="M122 86h6a10 10 0 0 1 0 22h-7M84 70q-5-6 0-12M100 70q-5-6 0-12"/>',
  quiet: '<path d="M112 66a36 36 0 1 0 24 52a30 30 0 0 1-24-52Z"/>',
  bigBuy:
    '<path d="M78 70h44l18 22-40 44-40-44Z"/><path class="facet" d="M60 92h80M86 92l14 44 14-44-14-22Z"/>',
  allRounder: '<path d="M100 62l11 26 28 2-21 18 7 28-25-15-25 15 7-28-21-18 28-2Z"/>',
};
/** A badge for the money type. */
export function badgeArt(type: MoneyType) {
  const rays = Array.from({ length: 40 }, (_, i) => {
    const [radius, angle] = [i % 2 ? 80 : 96, (i / 40) * 2 * Math.PI];
    return `${(100 + radius * Math.cos(angle)).toFixed(1)} ${(100 + radius * Math.sin(angle)).toFixed(1)}`;
  });
  return svg(
    'badge',
    200,
    200,
    `<g class="stamp"><path class="turn" d="M${rays.join('L')}Z"/><circle cx="100" cy="100" r="64"/><g class="emblem">${EMBLEMS[type]}</g></g>`,
  );
}

/** Paper falling once over the last slide. */
export function confettiArt() {
  const colors = [
    'var(--wants)',
    'var(--net)',
    'var(--tax)',
    'var(--invest)',
    'var(--savings)',
    'var(--ded)',
  ];
  const pieces = Array.from({ length: 60 }, (_, i) => {
    const x = (i * 61.8) % 100;
    return `<i style="left:${x.toFixed(1)}%;background:${colors[i % colors.length]};--i:${(i * 7) % 20};--t:${(i * 137) % 720}deg"></i>`;
  });
  return `<div class="confetti" aria-hidden="true">${pieces.join('')}</div>`;
}
