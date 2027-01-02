/* The shape of everything the app saves. Field names are short because they are stored in every saved
   entry; changing one needs a migration in validate.ts. */

export type IsoDate = string; // 2026-01-31
export type IsoMonth = string; // 2026-01

export type Bucket = 'needs' | 'wants' | 'savings' | 'invest';
/** Where an expense goes: a bucket, or a transfer between accounts, which is not spending. */
export type Category = Bucket | 'xfer';
export type AccountType = 'checking' | 'savings' | 'invest' | 'cash' | 'credit' | 'loan' | 'other';
export type AccountPlan = '401k' | 'roth' | 'ira' | 'hsa' | 'crypto';
export type Frequency = 'weekly' | 'biweekly' | 'semi' | 'monthly';
export type TargetUnit = 'pct' | 'amt';

export interface Saved {
  id: string;
}

export interface Account extends Saved {
  name: string;
  type: AccountType;
  /** Balance before any logged entry; for cards and loans, what was owed. */
  open: number;
  /** What kind of investment account it is, if a special one. */
  plan?: AccountPlan;
  /** One emoji, shown in front of its name. */
  icon?: string;
  /** Money in it that no savings goal may count. */
  keep?: number;
}

/** Part of a paycheck that goes to another account: an amount, or a share of the check. */
export interface SplitPart {
  to: string;
  amt?: number;
  pct?: number;
}

/** Dollars, or shares in percent, for each bucket. */
export type Plan = Record<Bucket, number>;

export interface Paycheck extends Saved {
  date: IsoDate;
  src: string;
  gross: number;
  tax: number;
  /** Insurance, 401(k) and so on. Without it, `tax` may include them. */
  ded?: number | undefined;
  net: number;
  /** Gets whatever `split` leaves over. */
  to: string;
  split?: SplitPart[];
  /** What this check is for, in dollars. Without one it follows the usual targets. */
  plan?: Plan;
  /** Other money in, such as interest or a gift, rather than pay. "plan" is planned with like pay; "kept"
      only raises the balance of its account. It has no taxes: gross and net are the same. */
  extra?: 'plan' | 'kept';
  /** Id of the repeating entry that logged this one. */
  rec?: string;
}

export interface Expense extends Saved {
  date: IsoDate;
  desc: string;
  /** Less than zero for a refund: money that came back to `from`. */
  amt: number;
  cat: Category;
  /** Category inside the bucket, by name. */
  sub?: string;
  from: string;
  to: string;
  rec?: string;
}

export interface Iou extends Saved {
  who: string;
  amt: number;
  date: IsoDate;
  note: string;
  paid: boolean;
  paidDate?: IsoDate;
  to?: string;
  /** The expense this is someone's part of. */
  exp?: string;
}

export type PaycheckTemplate = Omit<Paycheck, 'id' | 'date' | 'rec'>;
export type ExpenseTemplate = Omit<Expense, 'id' | 'date' | 'rec'>;

interface RepeatingBase extends Saved {
  freq: Frequency;
  start: IsoDate;
  /** Day of the month, kept so the 31st survives short months. */
  day: number;
  /** Last date already logged or skipped. */
  last?: IsoDate;
  active: boolean;
  /** The amount differs each time, so Overview asks instead of logging it. */
  vary?: boolean;
}
export interface RepeatingPaycheck extends RepeatingBase {
  kind: 'pay';
  t: PaycheckTemplate;
  /** Paid on the business day before a weekend or bank holiday. */
  adj?: boolean;
}
/** Someone who shares an expense. */
export interface Person {
  who: string;
  /** What they pay; 0 for an equal part. */
  amount: number;
}
export interface RepeatingExpense extends RepeatingBase {
  kind: 'exp';
  t: ExpenseTemplate;
  /** With budgets by payday: part of it counts in each budget that leads up to it, not all in the one it is paid in. */
  spread?: boolean;
  /** Who pays a part of it each time. Logging it makes their IOUs. */
  share?: Person[];
}
export type Repeating = RepeatingPaycheck | RepeatingExpense;

/** Shares you own, or a stock you only watch. See holdings.ts for how the numbers fit together. */
export interface Holding extends Saved {
  sym: string;
  /** The company's name, once known. */
  name?: string;
  acct?: string;
  sh: number;
  cost?: number;
  base?: number;
  off?: number;
  rg?: number;
  in?: boolean;
  /** The day it was added here, which is not when it was bought. */
  since?: IsoDate;
  watch?: boolean;
  /** Id of the watchlist it is on; without one it is the first list. */
  list?: string;
  /** Purchases whose day is known, oldest first. Together never more than `sh`; the rest has no date. */
  lots?: Lot[];
}
/** Shares bought on one day and still held; `c` is what was paid for them in all. */
export interface Lot {
  d: IsoDate;
  sh: number;
  c?: number;
}

/** buy and sell; div: money paid out; in and out: shares that moved without a price; split: shares gained or
    lost by one. */
export type TradeKind = 'buy' | 'sell' | 'div' | 'in' | 'out' | 'split';
/** A line of a broker's file. Kept so the next file only adds what is new. */
export interface Trade extends Saved {
  acct: string;
  sym: string;
  d: IsoDate;
  k: TradeKind;
  sh: number;
  /** Dollars, never below zero. */
  amt?: number;
  /** Tells the same line apart from another in a later file. */
  key: string;
}

/** Price now, previous close, and when it was quoted (seconds; 0 when typed in). */
export interface Quote {
  p: number;
  pc: number;
  t: number;
}
export type Quotes = Record<string, Quote>;

/** The newest prices, saved under the id "last". */
export interface LatestPrices extends Saved {
  at: number;
  q: Quotes;
}
/** One a day: total value, total gain, and how far the market moved each account. */
export interface DailySnapshot extends Saved {
  d: IsoDate;
  v: number;
  g: number;
  a: Record<string, number>;
}
/** Closing prices of one stock, packed: day n is `s` plus the first n+1 steps of `o`. */
export interface PriceHistory extends Saved {
  sym: string;
  /** The day it was fetched. */
  at: IsoDate;
  s: IsoDate;
  o: number[];
  p: number[];
}
/** What the price service knows about a company. */
export interface StockFacts {
  industry?: string;
  ipo?: string;
  /** Millions of dollars. */
  cap?: number;
  pe?: number;
  high?: number;
  low?: number;
  beta?: number;
  yield?: number;
}
export type MarketRecord = LatestPrices | DailySnapshot;

type TargetValues = Record<Bucket, number>;
export type Targets = Saved &
  TargetValues &
  Partial<Record<`m_${Bucket}`, TargetUnit>> & {
    /** Both sides of the last % / $ switch, so switching back changes nothing. */
    was?: { pct: TargetValues; amt: TargetValues };
  };

/** Something to save for, counted from the money in one account. See goals.ts. */
export interface Goal extends Saved {
  name: string;
  amt: number;
  acct: string;
  /** Place in line among the goals of its account. */
  rank: number;
  by?: IsoDate;
}

export interface SetupProgress {
  done?: IsoDate;
  backup?: IsoDate;
  hide?: boolean;
  /** The day the two questions were answered. Only people who started with them have it. */
  since?: IsoDate;
  /** Said to have no other accounts than the first. */
  only?: boolean;
  /** How many of the entries are made up, to look around with. */
  sample?: number;
}

/** The weekly check-in: the last day of the newest week that was looked at or skipped. */
export interface CheckIn extends Saved {
  done?: IsoDate;
  off?: boolean;
}

/** The newest year whose review was looked at or put away. */
export interface YearReviewSeen extends Saved {
  seen?: string;
}

export type StockSort = 'worth' | 'day' | 'gain' | 'name' | 'bought';
/** How the Invest page is set up. */
export interface InvestSettings extends Saved {
  sort?: StockSort;
  /** Lowest first. */
  up?: boolean;
}

/** A list of stocks to follow, under a name of your own. */
export interface Watchlist extends Saved {
  name: string;
}

/** Your own words for sorting expenses into buckets. */
export interface SortWords extends Saved {
  words: Partial<Record<Category, string[]>>;
}

/** A plan kept by name for other paychecks, as shares of take-home. */
export interface SavedPlan extends Saved, Plan {
  name: string;
}

/** `key` marks one of the app's own, so guesses still find it under another name. */
export interface Subcategory {
  name: string;
  /** Ties a built-in one to the words it is guessed from. */
  key?: string;
  /** Names it had before. Entries keep the name they were saved with and are found by it. */
  was?: string[];
  /** Removed: no longer offered, but past entries keep its name. */
  gone?: true;
  /** Always counted in this bucket; left out when it can be in either. */
  only?: 'needs' | 'wants';
  /** The account it is usually paid from. */
  from?: string;
  /** One emoji, shown in front of its name. */
  icon?: string;
}
/** What a budget covers: a calendar month, or payday to payday. */
export interface PeriodSettings extends Saved {
  by: 'month' | 'pay';
  /** The repeating paycheck that starts each one, or "any" for every paycheck logged. Without it, the main one. */
  rule?: string;
  /** How often pay comes, for paychecks that are logged one by one. */
  every?: Frequency;
}

/** How the app looks. What is missing is standard; a name this version does not know is kept and not used. */
export interface LookSettings extends Saved {
  theme?: string;
  /** The tab the app opens on. */
  start?: string;
  /** Names from palette.ts, or a color of your own like #1a2b3c. */
  main?: string;
  colors?: Record<string, string>;
}

/** One card on Overview. */
export interface DashCard {
  /** What kind it is; see dashboard.ts. */
  c: string;
  /** What it is about: the id of a goal, account or list, a category, or the name of a number. */
  of?: string;
  /** Its width in sixths. */
  w?: number;
  off?: boolean;
  /** The lines it shows, when not all of them. */
  show?: string[];
}
/** Overview's cards, once changed. */
export interface DashSettings extends Saved {
  cards: DashCard[];
}

/** Your categories, once changed from the ones everyone starts with. */
export interface Subcategories extends Saved {
  list: Subcategory[];
}
/** How they were saved when each bucket had its own. */
export interface OldSubcategories extends Saved {
  cats: Partial<Record<Bucket, Subcategory[]>>;
}

export interface Records {
  acct: Account[];
  pay: Paycheck[];
  exp: Expense[];
  owed: Iou[];
  /** Settings, told apart by id: targets, setup progress, check-in, budget period, look, dashboard, sort words, categories, saved plans. */
  cfg: (
    | Saved
    | CheckIn
    | PeriodSettings
    | LookSettings
    | DashSettings
    | YearReviewSeen
    | InvestSettings
    | Watchlist
    | Targets
    | SortWords
    | Subcategories
    | OldSubcategories
    | SavedPlan
    | (Saved & SetupProgress)
  )[];
  rec: Repeating[];
  hold: Holding[];
  mkt: MarketRecord[];
  trade: Trade[];
  hist: PriceHistory[];
  goal: Goal[];
}
export type Collection = keyof Records;
export type RecordOf<C extends Collection> = Records[C][number];
