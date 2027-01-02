/* The flow chart on Overview: gross pay to taxes and take-home, from there into the buckets, and on to what each was
   spent on. A phone has no room for that last column, so there the categories take the place of their bucket. */
import { $, esc, setHtml } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { splitForFlow } from '../model/flowSplit.ts';
import { SPLIT_BUCKETS, categoryColor, categoryIcon } from '../model/subcategories.ts';
import type { SplitBucket } from '../model/subcategories.ts';
import { viewedBreakdown } from '../model/setAside.ts';
import { periodWord } from '../model/period.ts';
import { sumBy } from '../lib/numbers.ts';
import { viewedStats } from '../model/balances.ts';
import type { MonthStats } from '../model/balances.ts';
import { BUCKETS, categoryInfo, perBucket } from '../model/buckets.ts';
import { explainFlow, landedIn, moneyInName } from '../model/flowExplain.ts';
import type { FlowSubject } from '../model/flowExplain.ts';
import { isLoaded } from '../state/records.ts';
import { setFlowBars } from './flowCard.ts';

const GAP = 24;
const NODE_WIDTH = 12;
const NARROW = 560;
const SMALLEST = 0.005; // less than a cent is rounding noise
const HATCH = 'url(#hat)';

interface FlowNode extends FlowSubject {
  column: 0 | 1 | 2 | 3;
  /** What it says, if that is not its size. */
  amount?: number;
  name: string;
  icon?: string;
  fill: string;
  linkFill?: string;
  outline?: boolean;
}
interface Link {
  from: string;
  to: string;
  value: number;
}
interface Placed extends FlowNode {
  x: number;
  y: number;
  height: number;
  /** How far down its sides the links already reach. */
  used: { out: number; in: number };
}

/** A made-up month, drawn in grey while there is nothing to show. */
const EXAMPLE: MonthStats = {
  paychecks: [],
  extras: [],
  gross: 100,
  tax: 22,
  ded: 0,
  net: 78,
  spent: 78,
  byBucket: perBucket((b) => (78 * b.startPercent) / 100),
};

/** A band cannot be thinner than nothing: a bucket with more refunded than spent is left out. */
function withoutNegatives(stats: MonthStats): MonthStats {
  const byBucket = perBucket((b) => Math.max(0, stats.byBucket[b.key]));
  return { ...stats, byBucket, spent: sumBy(BUCKETS, (b) => byBucket[b.key]) };
}

/** The categories of Needs and Wants, named after their bucket so that two can share a name. */
function categoryNodes(spent: number, isNarrow: boolean) {
  const nodesOf = (bucket: SplitBucket): FlowNode[] => {
    const { name } = categoryInfo(bucket);
    const parts = splitForFlow(viewedBreakdown(bucket), {
      most: isNarrow ? 4 : 5,
      smallest: spent * 0.03,
      other: `Other ${name}`,
    });
    return parts.map((part, i) => ({
      id: `${bucket}-${i}`,
      column: isNarrow ? 2 : 3,
      value: part.share,
      amount: part.amount,
      name: part.name,
      icon: part.others ? undefined : categoryIcon(part.name),
      fill: part.others ? 'var(--g)' : categoryColor(part.name),
      category: { bucket, part },
    }));
  };
  return new Map<string, FlowNode[]>(SPLIT_BUCKETS.map((bucket) => [bucket, nodesOf(bucket)]));
}

function buildFlow(stats: MonthStats, categories: Map<string, FlowNode[]>, isNarrow: boolean) {
  const fromBalances = Math.max(0, stats.spent - stats.net);
  const unassigned = Math.max(0, stats.net - stats.spent);
  const partsOf = (key: string) => categories.get(key) ?? [];
  const spending = BUCKETS.flatMap((b): FlowNode[] => {
    const parts = partsOf(b.key);
    const bucket = {
      id: b.key,
      column: 2 as const,
      value: stats.byBucket[b.key],
      name: b.name,
      fill: b.color,
    };
    return isNarrow && parts.length ? parts : [bucket];
  });
  const nodes: FlowNode[] = [
    {
      id: 'gross',
      column: 0,
      value: stats.gross,
      name: moneyInName(stats),
      fill: 'var(--ink)',
    },
    { id: 'tax', column: 1, value: stats.tax, name: 'Taxes', fill: HATCH, linkFill: 'var(--tax)' },
    { id: 'ded', column: 1, value: stats.ded, name: 'Taken out', fill: 'var(--ded)' },
    { id: 'net', column: 1, value: stats.net, name: 'Take-home', fill: 'var(--net)' },
    { id: 'balances', column: 1, value: fromBalances, name: 'From balances', fill: 'var(--mute)' },
    ...spending,
    {
      id: 'rest',
      column: 2,
      value: unassigned,
      name: 'Not spent yet',
      fill: 'var(--line)',
      linkFill: 'var(--line)',
      outline: true,
    },
    ...(isNarrow ? [] : BUCKETS.flatMap((b) => partsOf(b.key))),
  ];
  const links: Link[] = [
    { from: 'gross', to: 'tax', value: stats.tax },
    { from: 'gross', to: 'ded', value: stats.ded },
    { from: 'gross', to: 'net', value: stats.net },
  ];
  // take-home fills them in order; what it cannot cover comes from balances
  let left = stats.net;
  for (const { id, value } of spending) {
    const covered = Math.min(value, left);
    left -= covered;
    links.push({ from: 'net', to: id, value: covered }, { from: 'balances', to: id, value: value - covered });
  }
  links.push({ from: 'net', to: 'rest', value: unassigned });
  if (!isNarrow) {
    for (const { key } of BUCKETS) {
      links.push(...partsOf(key).map((part) => ({ from: key, to: part.id, value: part.value })));
    }
  }
  const isVisible = ({ value }: { value: number }) => value > SMALLEST;
  return { nodes: nodes.filter(isVisible), links: links.filter(isVisible) };
}

/** Which accounts the month's take-home was paid into; nothing to say when it is only one. */
function drawLanded() {
  const parts = landedIn(viewedStats()).map(
    (a) => `<span>${esc(a.name)} <b>${moneyWhole(a.amount)}</b></span>`,
  );
  setHtml($('#skb'), parts.length > 1 ? `<span>Take-home went to</span>${parts.join('')}` : '');
}

export function drawMoneyFlow() {
  const svg = $<SVGSVGElement>('#sk');
  const note = $('#ske');
  const width = Math.max(280, svg.clientWidth || 600);
  const isNarrow = width < NARROW;
  const month = withoutNegatives(viewedStats());
  const isEmpty = !month.gross && !month.spent;
  note.hidden = !isEmpty;
  note.textContent = !isEmpty
    ? ''
    : isLoaded()
      ? `Log a paycheck or expense to see where this ${periodWord()}’s money goes.`
      : 'Loading…';

  drawLanded();

  const categories = isEmpty ? new Map<string, FlowNode[]>() : categoryNodes(month.spent, isNarrow);
  const { nodes, links } = buildFlow(isEmpty ? EXAMPLE : month, categories, isNarrow);
  const columns = [0, 1, 2, 3].map((c) => nodes.filter((n) => n.column === c)).filter((c) => c.length);
  const mostNodes = Math.max(...columns.map((c) => c.length));
  const isSplit = nodes.some((n) => n.column === 3);
  // two lines of text need more room than the smallest bars leave
  const gap = isNarrow && mostNodes > 5 ? 34 : GAP;
  const usual = Math.min(460, Math.max(isNarrow ? 360 : 280, width * 0.56));
  const height = Math.round(Math.max(usual, gap * mostNodes + 200));
  const scale = Math.min(...columns.map((c) => (height - gap * (c.length - 1)) / sumBy(c, (n) => n.value)));
  const labelWidth = isNarrow ? 112 : isSplit ? 190 : 150;
  const lastX = width - labelWidth - NODE_WIDTH;
  const columnX = (isSplit ? [0, 0.32, 0.66, 1] : [0, isNarrow ? 0.4 : 0.46, 1]).map((part) =>
    Math.round(lastX * part),
  );

  const placed = new Map<string, Placed>();
  for (const column of columns) {
    const total = sumBy(column, (n) => n.value * scale) + gap * (column.length - 1);
    let y = (height - total) / 2;
    for (const node of column) {
      const size = node.value * scale;
      placed.set(node.id, {
        ...node,
        x: columnX[node.column]!,
        y,
        height: Math.max(2, size),
        used: { out: 0, in: 0 },
      });
      y += size + gap;
    }
  }
  const ribbons = links.map((link, i) => ribbon(link, placed, scale, isEmpty, `fl${i}`));
  const bars = [...placed.values()].map((node) => bar(node, isEmpty));
  // on top of every bar: on a small phone a name can reach the next one
  const labels = isEmpty ? [] : [...placed.values()].map(label);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.style.height = `${height}px`;
  const areas = isEmpty ? [] : [...placed.values()].map((node) => tapArea(node, gap, columnX, width));
  const isChanged = setHtml(
    svg,
    `<defs><pattern id="hat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--tax)"/><rect width="2.5" height="6" fill="var(--bg)"/></pattern></defs>${ribbons.join('')}${bars.join('')}${labels.join('')}<g>${areas.join('')}</g>`,
  );
  $('#skt').hidden = isEmpty;
  if (isChanged) {
    setFlowBars(
      isEmpty
        ? []
        : [...placed.values()].map((node) => ({
            id: node.id,
            name: node.name,
            icon: node.icon,
            amount: shownAmount(node),
            x: node.x,
            top: Math.min(node.y, middleOf(node) - LABEL_HALF),
            bottom: middleOf(node) + LABEL_HALF,
            path: pathThrough(node.id, links),
            explain: () => explainFlow(node, month),
          })),
    );
  }
}

const LABEL_HALF = 18;
const middleOf = ({ y, height }: Placed) => y + height / 2;
const shownAmount = ({ amount, value }: FlowNode) => amount ?? value;
const bandId = ({ from, to }: Link) => `${from}>${to}`;

/** A bar, all that leads to it and all it leads to. */
function pathThrough(id: string, links: Link[]) {
  const path = new Set([id]);
  const follow = (start: string, near: 'from' | 'to', far: 'from' | 'to') => {
    for (const link of links.filter((l) => l[near] === start)) {
      path.add(bandId(link)).add(link[far]);
      follow(link[far], near, far);
    }
  };
  follow(id, 'to', 'from');
  follow(id, 'from', 'to');
  return path;
}

/** Over a bar and its label, up to halfway to the next one: a small bar alone is too small to hit. */
function tapArea(node: Placed, gap: number, columnX: number[], width: number) {
  const end = columnX.find((x) => x > node.x) ?? width;
  return `<rect role="button" tabindex="0" data-bar="${node.id}" aria-label="${esc(`${node.name}, ${moneyWhole(shownAmount(node))}`)}" x="${node.x}" y="${node.y - gap / 2}" width="${Math.min(end - node.x, 200)}" height="${node.height + gap}" fill="transparent"/>`;
}

/** A band that fades from the color it leaves to the color it reaches. */
function ribbon(
  { from, to, value }: Link,
  nodes: Map<string, Placed>,
  scale: number,
  isExample: boolean,
  gradientId: string,
) {
  const source = nodes.get(from);
  const target = nodes.get(to);
  if (!source || !target) {
    return '';
  }
  const thickness = value * scale;
  const y0 = source.y + source.used.out;
  const y1 = target.y + target.used.in;
  source.used.out += thickness;
  target.used.in += thickness;
  const x0 = source.x + NODE_WIDTH;
  const x1 = target.x;
  const middle = (x0 + x1) / 2;
  const gradient = isExample
    ? ''
    : `<linearGradient id="${gradientId}" gradientUnits="userSpaceOnUse" x1="${x0}" x2="${x1}" y1="0" y2="0"><stop stop-color="${source.fill}"/><stop offset="1" stop-color="${target.linkFill ?? target.fill}"/></linearGradient>`;
  const fill = isExample ? 'var(--line)' : `url(#${gradientId})`;
  const opacity = isExample ? 0.6 : 0.42;
  return `${gradient}<path data-part="${from}>${to}" d="M${x0},${y0}C${middle},${y0} ${middle},${y1} ${x1},${y1}L${x1},${y1 + thickness}C${middle},${y1 + thickness} ${middle},${y0 + thickness} ${x0},${y0 + thickness}Z" fill="${fill}" opacity="${opacity}"/>`;
}
function bar(node: Placed, isExample: boolean) {
  const outline = node.outline && !isExample ? ' stroke="var(--net)" stroke-dasharray="3 3"' : '';
  const fill = isExample ? 'var(--line)' : node.fill;
  return `<rect data-part="${node.id}" x="${node.x}" y="${node.y}" width="${NODE_WIDTH}" height="${node.height}" rx="2" fill="${fill}"${outline}/>`;
}
function label(node: Placed) {
  const x = node.x + NODE_WIDTH + 8;
  const middle = node.y + node.height / 2;
  const value = moneyWhole(shownAmount(node));
  if (node.column === 3) {
    return `<text data-part="${node.id}" x="${x}" y="${middle + 5}" class="sk-n">${nameText(node, 18)}<tspan dx="7" class="sk-v">${value}</tspan></text>`;
  }
  return `<text data-part="${node.id}" x="${x}" y="${middle - 3}" class="sk-n">${nameText(node, 14)}</text><text data-part="${node.id}" x="${x}" y="${middle + 14}" class="sk-v">${value}</text>`;
}
/** An icon takes the place of this many letters. */
const ICON_ROOM = 4;
/** A name of your own can be longer than its place; the whole of it shows when you point at it. */
function nameText({ name, icon }: FlowNode, longest: number) {
  const most = icon ? longest - ICON_ROOM : longest;
  const mark = icon ? `<tspan aria-hidden="true">${esc(icon)} </tspan>` : '';
  return name.length > most
    ? `<title>${esc(name)}</title>${mark}${esc(name.slice(0, most - 1).trimEnd())}…`
    : mark + esc(name);
}
