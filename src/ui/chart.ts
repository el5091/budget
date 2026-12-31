/* The pieces shared by the charts: axis, sizes, and the line chart. */
import { $, esc } from '../lib/dom.ts';
import { moneyScale } from '../lib/format.ts';

const TOP = 20;
const BOTTOM = 24;
const DOT = { normal: 3.5, last: 5 };

export interface Scale {
  low: number;
  high: number;
  step: number;
}
/** A round step: 1, 2, 2.5, 5 or 10 times a power of ten. */
function roundStep(size: number) {
  const power = 10 ** Math.floor(Math.log10(size));
  const factor = size / power;
  return ([1, 2, 2.5, 5].find((f) => factor <= f) ?? 10) * power;
}
export function chartScale(low: number, high: number): Scale {
  const step = roundStep((high - low) / 3 || 1);
  return { low: Math.floor(low / step) * step, high: Math.ceil(high / step) * step, step };
}

/** An SVG sized to its box, with helpers to place things in it. */
export function openChart(selector: string, { height, left }: { height: number; left: number }) {
  const svg = $<SVGSVGElement>(selector);
  const width = Math.max(280, svg.clientWidth || 500);
  const baseline = height - BOTTOM;
  const plotHeight = height - TOP - BOTTOM;
  return {
    width,
    baseline,
    plotHeight,
    y: (value: number, { low, high }: Scale) => baseline - ((value - low) / (high - low || 1)) * plotHeight,
    label: (x: number, text: string, anchor = 'middle') =>
      `<text x="${x}" y="${height - 4}" text-anchor="${anchor}" class="ax">${esc(text)}</text>`,
    draw(scale: Scale, body: string) {
      const values: number[] = [];
      for (let value = scale.low; value <= scale.high + scale.step / 1e6; value += scale.step) {
        values.push(value);
      }
      const amounts = moneyScale(values);
      const lines = values.map((value, i) => {
        const y = this.y(value, scale);
        return `<line x1="${left}" x2="${width}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" class="ax">${amounts[i]}</text>`;
      });
      svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      svg.style.height = `${height}px`;
      svg.innerHTML = lines.join('') + body;
    },
  };
}
export function clearChart(selector: string) {
  const svg = $<SVGSVGElement>(selector);
  svg.innerHTML = '';
  svg.style.height = '0';
}

export interface LinePoint {
  /** Position from 0 (left) to 1 (right). */
  at: number;
  value: number;
  label?: string;
  anchor?: 'start' | 'middle' | 'end';
  tip?: string;
  noDot?: boolean;
}
export function drawLineChart(
  selector: string,
  points: LinePoint[],
  options: { height: number; left: number; scale: Scale; lastValue?: string; color?: string },
) {
  const { left, scale, lastValue, color = 'var(--v)' } = options;
  const chart = openChart(selector, options);
  const placed = points.map((p, i) => ({
    ...p,
    x: left + 12 + p.at * (chart.width - left - 40),
    y: chart.y(p.value, scale),
    isLast: i === points.length - 1,
  }));
  const first = placed[0]!;
  const last = placed.at(-1)!;
  const line = placed.map((p) => `${p.x},${p.y}`).join(' ');
  const dots = placed
    .filter((p) => !p.noDot)
    .map((p) => {
      const tip = p.tip ? ` data-tip="${esc(p.tip)}"` : '';
      return `<circle cx="${p.x}" cy="${p.y}" r="${p.isLast ? DOT.last : DOT.normal}" fill="${p.isLast ? color : 'var(--bg)'}" stroke="${color}" stroke-width="2"${tip}/>`;
    });
  const labels = placed.filter((p) => p.label).map((p) => chart.label(p.x, p.label!, p.anchor));
  const callout = lastValue
    ? `<text x="${Math.min(last.x, chart.width - 4)}" y="${last.y - 12}" text-anchor="end" class="axv">${esc(lastValue)}</text>`
    : '';
  chart.draw(
    scale,
    `<polygon points="${first.x},${chart.baseline} ${line} ${last.x},${chart.baseline}" fill="${color}" opacity=".12"/>
     <polyline points="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
     ${dots.join('')}${labels.join('')}${callout}`,
  );
}
