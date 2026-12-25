/* A page of a PDF is loose pieces of text with a position. This puts them back into lines of words, and
   finds the dates and amounts on a line. Positions are in points, from the top left. */
import { MONTHS } from '../lib/dates.ts';

export interface Piece {
  text: string;
  page: number;
  x: number;
  right: number;
  y: number;
  height: number;
}
export interface Word {
  text: string;
  x: number;
  right: number;
}
export interface Line {
  page: number;
  y: number;
  height: number;
  words: Word[];
  text: string;
}
export interface Money {
  size: number;
  /** How the bank marked it, if it did. */
  mark: '-' | '+' | 'CR' | 'DR' | '';
  hasDollar: boolean;
  /** Which words of the line it takes up; `end` is the first one after it. */
  start: number;
  end: number;
  x: number;
  right: number;
}
export interface PartialDate {
  year: number | null;
  month: number;
  day: number;
  /** How many words it takes up. */
  length: number;
}

/** Pieces closer than this, in text heights, belong to one word. Half an amount would be a wrong amount, so
    numbers may be further apart. */
const JOINED = 0.15;
const JOINED_NUMBER = 0.25;
const isJoined = (a: Word, b: Word, height: number) =>
  b.x - a.right < height * (/[\d.,$]$/.test(a.text) && /^[\d.,]/.test(b.text) ? JOINED_NUMBER : JOINED);

function wordsOf(piece: Piece): Word[] {
  const perLetter = (piece.right - piece.x) / piece.text.length;
  return [...piece.text.matchAll(/\S+/g)].map(({ 0: text, index }) => ({
    // footnote signs may touch an amount
    text: text.replace(/[−–—]/g, '-').replace(/(\d)[*†‡\u2190-\u2bff]+$/, '$1'),
    x: piece.x + index * perLetter,
    right: piece.x + (index + text.length) * perLetter,
  }));
}

function lineOf(pieces: Piece[]): Line {
  const { page, y } = pieces[0]!;
  const height = Math.max(...pieces.map((p) => p.height));
  const words: Word[] = [];
  for (const word of pieces.flatMap(wordsOf).sort((a, b) => a.x - b.x)) {
    const last = words.at(-1);
    // some files draw text twice, slightly apart, to make it look bold
    const isTwice = last && last.text === word.text && word.x - last.x < 0.2 * height;
    if (isTwice) {
      continue;
    }
    if (last && isJoined(last, word, height)) {
      last.text += word.text;
      last.right = Math.max(last.right, word.right);
    } else {
      words.push({ ...word });
    }
  }
  return { page, y, height, words, text: words.map((w) => w.text).join(' ') };
}

export function linesOf(pieces: Piece[]): Line[] {
  const sorted = pieces.filter((p) => p.text.trim()).sort((a, b) => a.page - b.page || a.y - b.y);
  const lines: Piece[][] = [];
  for (const piece of sorted) {
    const first = lines.at(-1)?.[0];
    const isSameLine =
      first?.page === piece.page && piece.y - first.y < 0.4 * Math.min(first.height, piece.height);
    if (isSameLine) {
      lines.at(-1)!.push(piece);
    } else {
      lines.push([piece]);
    }
  }
  return lines.map(lineOf);
}

const AMOUNT = /^[-+($]*(?:\d{1,3}(?:,\d{3})+|\d*)\.\d\d\)?-?(?:cr|dr)?$/i;
const BEFORE = /^(?:\$|[-+(]\$?|\$[-+(])$/;
const AFTER = /^(?:-|\)|cr|dr)$/i;

export function amountsOn({ words, height }: Line): Money[] {
  const found: Money[] = [];
  /** The empty space before a word. */
  const gap = (i: number) => (i > 0 && i < words.length ? words[i]!.x - words[i - 1]!.right : Infinity);
  for (let i = 0; i < words.length; i++) {
    if (!AMOUNT.test(words[i]!.text)) {
      continue;
    }
    let start = i;
    let end = i + 1;
    const free = found.at(-1)?.end ?? 0;
    // "SHOP - 45.10": the sign belongs to whatever it is closer to
    while (start > free && BEFORE.test(words[start - 1]!.text)) {
      const isDollar = words[start - 1]!.text === '$';
      if (gap(start) > (isDollar ? 8 : 3) * height || (!isDollar && gap(start) > gap(start - 1) + 0.1)) {
        break;
      }
      start--;
    }
    if (end < words.length && AFTER.test(words[end]!.text) && gap(end) < Math.min(height, gap(end + 1))) {
      end++;
    }
    const text = words
      .slice(start, end)
      .map((w) => w.text)
      .join('')
      .toUpperCase();
    const mark = text.match(/CR$|DR$/)?.[0] ?? (/[-(]/.test(text) ? '-' : text.includes('+') ? '+' : '');
    found.push({
      size: Number(text.replace(/[^\d.]/g, '')),
      mark: mark as Money['mark'],
      hasDollar: text.includes('$'),
      start,
      end,
      x: words[i]!.x,
      right: words[i]!.right,
    });
    i = end - 1;
  }
  return found;
}

const isDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= 31;
const MONTH_NAME =
  /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\.?$/i;
const monthNumber = (word = '') =>
  MONTH_NAME.test(word) ? MONTHS.findIndex((m) => m.toLowerCase() === word.slice(0, 3).toLowerCase()) + 1 : 0;
const fullYear = (text: string) => Number(text.length === 2 ? `20${text}` : text);

/** 12/03 · 12/03/26 · 2026-12-03 · Dec 3 · December 3, 2026; null if there is no date at this word. */
export function dateAt(words: Word[], index: number): PartialDate | null {
  const [first = '', second = '', third = ''] = words.slice(index, index + 3).map((w) => w.text);
  const iso = first.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  if (iso) {
    const [year, month, day] = iso.slice(1).map(Number) as [number, number, number];
    return isDay(month, day) ? { year, month, day, length: 1 } : null;
  }
  const numbers = first.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d\d))?[*,]?$/);
  if (numbers) {
    const month = Number(numbers[1]);
    const day = Number(numbers[2]);
    const year = numbers[3] ? fullYear(numbers[3]) : null;
    return isDay(month, day) ? { year, month, day, length: 1 } : null;
  }
  const month = monthNumber(first);
  const day = Number(second.match(/^(\d{1,2}),?$/)?.[1] ?? 0);
  if (!isDay(month, day)) {
    return null;
  }
  const year = third.match(/^(20\d\d),?$/)?.[1];
  return { year: year ? Number(year) : null, month, day, length: year ? 3 : 2 };
}
