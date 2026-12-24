/* Guesses the bucket of a new expense: first from your own words, which are saved encrypted with your budget,
   then from the general ones below. This file is public, so nothing personal belongs in it. */
import { CATEGORIES } from '../model/buckets.ts';
import type { Category, SortWords } from '../model/types.ts';
import { records, saveRecord } from '../state/records.ts';

const COMMON_WORDS: [Category, RegExp][] = [
  [
    'needs',
    /\b(rent|mortgage|electric|util|water|heat|insur|grocer|aldi|phone|internet|wifi|car pay|medical|doctor|pharm|gas\b|fuel|toll|childcare|vet\b)/i,
  ],
  [
    'wants',
    /\b(netflix|spotify|hulu|disney|hbo|steam|game|restaur|dinner|lunch|bar\b|coffee|starbucks|doordash|uber eats|amazon|movie|concert|cloth|shoe|tcg|pokemon|gift|trip|hobby)/i,
  ],
  ['savings', /\b(sav|emergency|hysa|rainy)/i],
  ['invest', /\b(invest|401|ira|roth|brokerage|fidelity|vanguard|schwab|robinhood|crypto|etf|stock|index)/i],
  ['xfer', /\b(card payment|credit card|pay off|payoff|transfer|loan payment)/i],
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

interface Guess {
  category: Category;
  word: string;
}
function guessOwn(description: string): Guess | null {
  const text = description.toLowerCase();
  const own = ownSortWords();
  for (const { key } of CATEGORIES) {
    const word = own[key]?.find((w) => text.includes(w));
    if (word) {
      return { category: key, word };
    }
  }
  return null;
}
function firstMatch(patterns: [Category, RegExp][], text: string): Guess | null {
  for (const [category, pattern] of patterns) {
    const match = text.match(pattern);
    if (match) {
      return { category, word: match[0] };
    }
  }
  return null;
}
export const guessCategory = (description: string) =>
  guessOwn(description) ?? firstMatch(COMMON_WORDS, description);

/** Moving your own money, as banks write it. Paying a card is not spending: its purchases already are. */
const BANK_TRANSFER =
  /\b(credit (card|crd)|card (payment|pmt|autopay)|crcardpmt|cardmember serv|payment to .*card|transfer (to|from)|(online|internal|funds) transfer|gsbank)|^(?!.*mortgage).*\b(discover|amex|american express|citi|chase|capital one|barclay\w*|synchrony)\b.*\b(e-?payment|epay|autopay|pymt|pmt|payment)\b/i;
/** Chains found all over the country; local shops belong in your own words. */
const BANK_SHOPS: [Category, RegExp][] = [
  [
    'needs',
    /\b(walmart|wal-mart|costco|kroger|safeway|publix|trader joe|whole foods|lidl|supermarket|market basket|cvs|walgreens|rite aid|exxon\w*|mobil|shell|sunoco|chevron|speedway|citgo|verizon|t-mobile|tmobile|at&t|comcast|xfinity|spectrum|geico|progressive|state farm|allstate|parking|transit|dental|dentist|hospital|clinic)\b/i,
  ],
  [
    'wants',
    /\b(mcdonald\w*|chipotle|dunkin\w*|grubhub|uber ?eats|panera|taco bell|wendy\w*|burger|pizza|pizzeria|cafe|grill|bistro|bakery|brewing|brewery|tavern|sushi|best buy|ticketmaster|audible|youtube|playstation|nintendo|xbox|etsy|ebay|cinemas?|theatre|theater|airbnb|hotel|liquor)\b/i,
  ],
];
/** Buckets for the categories some banks add to each line. */
const BANK_KINDS: [Category, RegExp][] = [
  [
    'needs',
    /grocer|supermarket|\bgas|fuel|bill|utilit|health|medical|pharm|insur|educat|automotive|phone|rent|home/i,
  ],
  ['wants', /food|dining|restaurant|merchandise|shopping|entertain|travel|personal|gift/i],
];

/** The bucket for a line in a bank file, with the reason. Your own words come first here too. */
export function guessBankCategory(
  description: string,
  kind: string,
): { category: Category; reason: string } | null {
  const own = guessOwn(description);
  if (own) {
    return { category: own.category, reason: `your word “${own.word}”` };
  }
  if (BANK_TRANSFER.test(description)) {
    return { category: 'xfer', reason: 'moves money, not spending' };
  }
  const shop = firstMatch(BANK_SHOPS, description) ?? firstMatch(COMMON_WORDS, description);
  if (shop) {
    return { category: shop.category, reason: `keyword “${shop.word.toLowerCase()}”` };
  }
  const bank = firstMatch(BANK_KINDS, kind);
  return bank && { category: bank.category, reason: `your bank says ${kind}` };
}
