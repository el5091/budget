/* Guesses the bucket of a new expense: first from your own words, which are saved encrypted with your budget,
   then from the general ones below. This file is public, so nothing personal belongs in it. */
import { CATEGORIES } from '../model/buckets.ts';
import type { Category, SortWords } from '../model/types.ts';
import { records, saveRecord } from '../state/records.ts';

const COMMON_WORDS: [Category, RegExp][] = [
  [
    'needs',
    /rent|mortgage|electric|util|water|heat|insur|grocer|aldi|phone|internet|wifi|car pay|medical|doctor|pharm|gas\b|fuel|toll|childcare|vet\b/i,
  ],
  [
    'wants',
    /netflix|spotify|hulu|disney|hbo|steam|game|restaur|dinner|lunch|bar\b|coffee|starbucks|doordash|uber eats|amazon|movie|concert|cloth|shoe|tcg|pokemon|gift|trip|hobby/i,
  ],
  ['savings', /sav|emergency|hysa|rainy/i],
  ['invest', /invest|401|ira|roth|brokerage|fidelity|vanguard|schwab|robinhood|crypto|etf|stock|index/i],
  ['xfer', /card payment|credit card|pay off|payoff|transfer|loan payment/i],
];

const SORT_WORDS_ID = 'words';
export const ownSortWords = () =>
  (records.cfg.find((c) => c.id === SORT_WORDS_ID) as SortWords | undefined)?.words ?? {};
export const saveSortWords = (words: SortWords['words']) => saveRecord('cfg', { id: SORT_WORDS_ID, words });

export const parseWords = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  ),
];

export function guessCategory(description: string): { category: Category; word: string } | null {
  const text = description.toLowerCase();
  const own = ownSortWords();
  for (const { key } of CATEGORIES) {
    const word = own[key]?.find((w) => text.includes(w));
    if (word) {
      return { category: key, word };
    }
  }
  for (const [category, pattern] of COMMON_WORDS) {
    const match = description.match(pattern);
    if (match) {
      return { category, word: match[0] };
    }
  }
  return null;
}
