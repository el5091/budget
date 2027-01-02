/* The colors the app offers, and what makes any other color readable. Each has one version for light and one for
   dark. The standard ones are also in base.css, which the page needs before any script runs; a test compares them. */

export interface Tone {
  light: string;
  dark: string;
}
interface Offered extends Tone {
  name: string;
}

const OFFERED = {
  vermilion: { name: 'Vermilion', light: '#ff4a1c', dark: '#ff4a1c' },
  brown: { name: 'Brown', light: '#8a5a3c', dark: '#c08a64' },
  gold: { name: 'Gold', light: '#85700b', dark: '#b79d2b' },
  leaf: { name: 'Leaf green', light: '#63a017', dark: '#94d457' },
  sage: { name: 'Sage', light: '#729871', dark: '#a3caa2' },
  forest: { name: 'Forest green', light: '#04693d', dark: '#29975e' },
  green: { name: 'Green', light: '#17936a', dark: '#43c08f' },
  emerald: { name: 'Emerald', light: '#068665', dark: '#2eb88f' },
  sky: { name: 'Sky blue', light: '#4c8fd8', dark: '#8ec2fd' },
  blue: { name: 'Blue', light: '#2f6fde', dark: '#6a9df5' },
  navy: { name: 'Navy', light: '#244eb5', dark: '#4a7ae4' },
  slate: { name: 'Slate', light: '#3a5a7e', dark: '#6183a9' },
  indigo: { name: 'Indigo', light: '#705bcd', dark: '#9b8afe' },
  violet: { name: 'Violet', light: '#8450d6', dark: '#ab8af0' },
  lavender: { name: 'Lavender', light: '#786895', dark: '#a595c4' },
  plum: { name: 'Plum', light: '#77319b', dark: '#a25cc8' },
  berry: { name: 'Berry', light: '#893365', dark: '#b75d8e' },
  mauve: { name: 'Mauve', light: '#a87c9c', dark: '#dbadcf' },
} satisfies Record<string, Offered>;
/** Always the same kind of money in every chart, so only the app's main color may use them too. */
const KEPT = {
  teal: { name: 'Teal', light: '#0b8ea3', dark: '#3dbdcc' },
  amber: { name: 'Amber', light: '#c98500', dark: '#e3ae45' },
  pink: { name: 'Pink', light: '#c14a86', dark: '#e283b0' },
} satisfies Record<string, Offered>;
/** For the four buckets together: far apart for people who see red and green alike, too. */
const CLEAR = {
  clearBlue: { name: 'Clear blue', light: '#1649ae', dark: '#1570d1' },
  clearGreen: { name: 'Clear green', light: '#109d7b', dark: '#45e77a' },
  clearViolet: { name: 'Clear violet', light: '#bf64e4', dark: '#ceb5fe' },
} satisfies Record<string, Offered>;

const NAMED: Record<string, Offered> = { ...OFFERED, ...KEPT, ...CLEAR };
export const OFFERED_COLORS = Object.keys(OFFERED);
export const MAIN_COLORS = [...OFFERED_COLORS, ...Object.keys(KEPT)];
export const KEPT_COLORS = Object.keys(KEPT);

/** A color of your own, written like #1a2b3c. Nothing else from a saved entry may reach a style. */
export const isOwnColor = (id: string) => /^#[0-9a-f]{6}$/.test(id);
export const isColor = (id: unknown): id is string =>
  typeof id === 'string' && (Object.hasOwn(NAMED, id) || isOwnColor(id));
export const colorName = (id: string) => (Object.hasOwn(NAMED, id) ? NAMED[id]!.name : 'Your own color');

/* Color math: sRGB to OKLab and back, where equal steps look equally large. */
type Three = [number, number, number];
const toLinear = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Three;
function toLab([r, g, b]: Three): Three {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function fromLab([lightness, a, b]: Three): Three {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const toHex = (color: Three) =>
  `#${color
    .map((c) => Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)))
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const luminance = (hex: string) => {
  const [r, g, b] = toLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** From 1 (the same) to 21 (black on white). Shapes need 3, text 4.5. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** How different two colors look: under 2 is the same to most people. */
export function difference(a: string, b: string) {
  const [x, y] = [toLab(toLinear(a)), toLab(toLinear(b))];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** Hue in degrees and strength from 0 to 1, as the two sliders show them. */
export function toHueAndStrength(hex: string) {
  const [, a, b] = toLab(toLinear(hex));
  const hue = Math.round((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { hue, strength: Math.min(1, Math.hypot(a, b) / STRONGEST) };
}
const STRONGEST = 0.25;
/** The strongest the screen can show of it: strength gives way until the color exists. */
function colorAt(lightness: number, strength: number, hue: number) {
  const angle = (hue * Math.PI) / 180;
  for (let c = strength; c > 0; c -= 0.004) {
    const color = fromLab([lightness, c * Math.cos(angle), c * Math.sin(angle)]);
    if (color.every((part) => part >= -0.0005 && part <= 1.0005)) {
      return toHex(color);
    }
  }
  return toHex(fromLab([lightness, 0, 0]));
}
export const fromHueAndStrength = (hue: number, strength: number) => colorAt(0.6, strength * STRONGEST, hue);

/** What colors are drawn on: the page and its soft panels, and in dark also the slides of the year in review. */
const BACKGROUNDS = {
  light: ['#ffffff', '#f4f2f0'],
  dark: ['#120d0b', '#1d1613', '#2a201b', '#40160a', '#0c3226', '#38240a', '#14234a', '#2b1a47', '#401330'],
};
const READABLE = 3.05;
/** Keeps the hue and strength, and moves the lightness only as far as it takes to read well. */
function readable(hex: string, theme: keyof typeof BACKGROUNDS) {
  const [lightness, a, b] = toLab(toLinear(hex));
  const [strength, hue] = [Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
  const isClear = (color: string) => BACKGROUNDS[theme].every((on) => contrast(color, on) >= READABLE);
  // almost black or white would look like text or an empty space
  const [least, most] = theme === 'light' ? [0.4, 0.65] : [0.6, 0.85];
  let level = Math.min(most, Math.max(least, lightness));
  let color = level === lightness ? hex : colorAt(level, strength, hue);
  while (!isClear(color)) {
    level += theme === 'light' ? -0.005 : 0.005;
    color = colorAt(level, strength, hue);
  }
  return color;
}

/** Both versions of a color; null for anything that is not one. */
export function toneOf(id: unknown): Tone | null {
  if (!isColor(id)) {
    return null;
  }
  return isOwnColor(id) ? { light: readable(id, 'light'), dark: readable(id, 'dark') } : NAMED[id]!;
}
/** As a style: the browser takes the one that fits, also inside panels that are always dark. */
export const cssOf = ({ light, dark }: Tone) => `light-dark(${light}, ${dark})`;

/** The ink for text on it. White on vermilion is how the app has always looked, though black reads better. */
export function inkOn(hex: string) {
  if (hex === OFFERED.vermilion.light || contrast(hex, '#ffffff') >= 4.5) {
    return '#ffffff';
  }
  return contrast(hex, '#0d0d0d') >= 4.5 ? '#0d0d0d' : '#000000';
}
