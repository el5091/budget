/* Guesses the bucket and category of a new expense: first from your own words, which are saved encrypted with your budget,
   then from the general ones below. This file is public, so nothing personal belongs in it. */
import { shopKey } from '../model/bankMatch.ts';
import { CATEGORIES } from '../model/buckets.ts';
import {
  findSubcategory,
  homeOf,
  isSplitBucket,
  subcategories,
  subcategoriesIn,
  subcategoryName,
} from '../model/subcategories.ts';
import type { Category, SortWords } from '../model/types.ts';
import { records, saveRecord } from '../state/records.ts';

const COMMON_WORDS: [Category, RegExp][] = [
  [
    'needs',
    /\b(rent|mortgage|electric|util|water|heat|insur|grocer|aldi|phone|internet|wifi|car pay|medical|doctor|pharm|gas\b|fuel|toll|childcare|vet\b)/i,
  ],
  [
    'wants',
    /\b(netflix|spotify|hulu|disney|hbo|steam|game|restaur|chinese|thai\b|ramen|noodle|hibachi|bbq|steakhouse|diner\b|deli\b|eatery|buffet|ice cream|bubble tea|dinner|lunch|bar\b|coffee|starbucks|doordash|uber eats|amazon|movie|concert|cloth|shoe|tcg|pokemon|gift|trip|hobby)/i,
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
  /** One of your own words, which decides the bucket whatever the category. */
  isOwn?: true;
}
function guessOwn(description: string): Guess | null {
  const text = description.toLowerCase();
  const own = ownSortWords();
  for (const { key } of CATEGORIES) {
    const word = own[key]?.find((w) => text.includes(w));
    if (word) {
      return { category: key, word, isOwn: true };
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

/** Whether this is no more than a word the app sorts by, like "coffee" or "groceries". */
export function isSortWord(name: string) {
  const text = name.toLowerCase();
  const word = guessCategory(name)?.word.toLowerCase();
  return !!word && (text === word || (!text.includes(' ') && text.startsWith(word)));
}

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
): { category: Category; reason: string; isOwn?: true } | null {
  const own = guessOwn(description);
  if (own) {
    return { category: own.category, reason: `your word “${own.word}”`, isOwn: true };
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

/** Categories by the key they start with. The first match wins, so order matters. */
const SUBCATEGORY_WORDS: [key: string, pattern: RegExp][] = [
  ['loans', /\b(loan|car pay|student debt)/i],
  ['insurance', /\b(insur|geico|progressive|state farm|allstate)/i],
  ['phone', /\b(phone|internet|wifi|cell\b|verizon|t-?mobile|at&t|comcast|xfinity|spectrum)/i],
  ['utilities', /\b(electric|util|water|sewer|trash|heat|(gas|power|energy) (bill|co)\b)/i],
  ['housing', /\b(rent\b|mortgage|hoa\b|landlord)/i],
  [
    'groceries',
    /\b(grocer|supermarket|aldi|walmart|wal-mart|costco|kroger|safeway|publix|trader joe|whole foods|lidl|market basket)/i,
  ],
  ['health', /\b(medical|doctor|dentist|dental|pharm|cvs|walgreens|rite aid|hospital|clinic|vet\b|health)/i],
  [
    'dining',
    /\b(restaur|chinese|thai\b|ramen|noodle|hibachi|bbq|steakhouse|diner\b|deli\b|eatery|buffet|ice cream|bubble tea|dining|dinner|lunch|brunch|coffee|starbucks|doordash|grubhub|uber ?eats|mcdonald|chipotle|dunkin|panera|taco|wendy|burger|pizz|cafe|grill|bistro|bakery|brewing|brewery|tavern|sushi|bar\b)/i,
  ],
  [
    'transport',
    /\b(gas\b|gasoline|fuel|toll|parking|transit|uber|lyft|exxon|mobil\b|shell\b|sunoco|chevron|speedway|citgo|automotive|car wash)/i,
  ],
  ['subscriptions', /\b(netflix|spotify|hulu|disney|hbo|audible|youtube|subscription)/i],
  ['travel', /\b(airbnb|hotel|flight|airline|airways|trip|travel|vacation)/i],
  ['gifts', /\b(gift|present for|flowers)/i],
  [
    'fun',
    /\b(steam|game|movie|concert|cinema|theat|ticket|playstation|nintendo|xbox|tcg|pokemon|hobby|entertain)/i,
  ],
  ['shopping', /\b(amazon|cloth|shoe|best buy|etsy|ebay|target\b|shopping|merchandise)/i],
];

/** Guesses categories the way you chose them before, then by keyword. Make one guesser for many expenses. */
export function subcategoryGuesser() {
  const chosen = new Map<string, { date: string; sub: string }>();
  const nameOf = (cat: string, desc: string) => `${cat}:${shopKey(desc) || desc.toLowerCase()}`;
  for (const expense of records.exp) {
    const { cat, desc, date } = expense;
    const sub = subcategoryName(expense);
    // in the same bucket first, or else in any
    for (const name of [nameOf(cat, desc), nameOf('', desc)]) {
      if (sub && date >= (chosen.get(name)?.date ?? '')) {
        chosen.set(name, { date, sub });
      }
    }
  }
  /** `canMove`: may also be one that always counts in the other bucket, so look at the bucket afterwards. */
  return (description: string, bucket: string, kind = '', canMove = false) => {
    if (!isSplitBucket(bucket)) {
      return '';
    }
    const list = canMove ? subcategories() : subcategoriesIn(bucket);
    for (const name of [nameOf(bucket, description), nameOf('', description)]) {
      const before = chosen.get(name)?.sub;
      if (before && list.some((s) => s.name === before)) {
        return before;
      }
    }
    for (const text of [description, kind]) {
      const found = SUBCATEGORY_WORDS.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);
      const likelyFirst = [
        ...found.filter((key) => homeOf(key) === bucket),
        ...found.filter((key) => homeOf(key) !== bucket),
      ];
      const match = likelyFirst.map((key) => list.find((s) => s.key === key)).find(Boolean);
      if (match) {
        return match.name;
      }
    }
    return '';
  };
}
export const guessSubcategory = (description: string, bucket: string, kind?: string, canMove?: boolean) =>
  subcategoryGuesser()(description, bucket, kind, canMove);
/** The bucket an expense belongs in once its category is known. */
export const bucketFor = (sub: string, otherwise: Category): Category =>
  (isSplitBucket(otherwise) && findSubcategory(sub)?.only) || otherwise;
