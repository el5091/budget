/* The cards someone added to Overview from other pages. Each asks the same functions as the page it comes from, so the
   two can never disagree, and a tap on it opens that page. */
import { esc, find } from '../lib/dom.ts';
import { changeHtml, money, moneyWhole, priceMoney } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { nameOf } from '../model/assets.ts';
import { accountSwatch, accountType, isLiability, planName } from '../model/accountTypes.ts';
import { accountName, balanceOf, findAccount, netWorth, trend, viewedStats } from '../model/balances.ts';
import { NUMBER_PARTS, goalsInOrder, keyOf, kindOf } from '../model/dashboard.ts';
import { goalProgress } from '../model/goals.ts';
import { gainSinceBought, holdingValue, ownedHoldings, previousPrice, quoteFor } from '../model/holdings.ts';
import { isCurrentViewed, periodWord } from '../model/period.ts';
import { safeToSpend } from '../model/safeToSpend.ts';
import { viewedBreakdown } from '../model/setAside.ts';
import { inOrder, investSettings } from '../model/stockOrder.ts';
import {
  SPLIT_BUCKETS,
  categoryByRef,
  categoryColor,
  categoryRef,
  subcategories,
} from '../model/subcategories.ts';
import type { Account, DashCard, Goal, Holding } from '../model/types.ts';
import { watchedIn, watchlists } from '../model/watchlists.ts';
import { findRecord, records } from '../state/records.ts';
import { debtLabel, monthHtml } from './accounts.ts';
import { outlook } from './goals.ts';
import { accountLabel, categoryLabel } from './icons.ts';
import { noteOf, roundedDown } from './safeToSpend.ts';
import { changeDay, dayChange, stockButton } from './stockBits.ts';
import { drawNetWorth, setAside } from './trends.ts';

export interface CardBody {
  name: string;
  /** Empty while there is nothing to show, like safe to spend beside an earlier month. */
  html: string;
  /** What it was about is no longer there. */
  isGone?: boolean;
}

const MOST_STOCKS = 6;
const MOST_DEBTS = 5;
const WORTH_CHART = '#dc-nw';
const TREND_MONTHS = 6;

interface Small {
  to: string;
  label: string;
  value: string;
  isBad?: boolean;
  /** HTML between the number and the note. */
  more?: string;
  note?: string;
}
/** A number with a name, which opens the page it is from. */
const smallHtml = ({ to, label, value, isBad, more = '', note = '' }: Small) =>
  `<button type="button" class="mc" data-to="${to}"><span class="mcl">${label}</span><span class="num${isBad ? ' neg' : ''}">${value}</span>${more}${note ? `<span class="mcn">${note}</span>` : ''}</button>`;
const invitation = (label: string, text: string, attribute: string) =>
  `<button type="button" class="mc" ${attribute}><span class="mcl">${label}</span><span class="mci">${text}</span></button>`;

const gone = (what: string): CardBody => ({ name: what, html: '', isGone: true });

function numberBody(part: string): CardBody {
  const name = Object.hasOwn(NUMBER_PARTS, part) ? NUMBER_PARTS[part]! : '';
  if (!name) {
    return gone('Number');
  }
  if (part === 'safe') {
    const safe = isCurrentViewed() ? safeToSpend() : null;
    const html = safe
      ? smallHtml({ to: 'safe', label: name, value: roundedDown(safe.amount), note: noteOf(safe) })
      : '';
    return { name, html };
  }
  if (part === 'worth') {
    return {
      name,
      html: smallHtml({
        to: 'accounts',
        label: name,
        value: moneyWhole(netWorth()),
        note: 'Across accounts',
      }),
    };
  }
  const stats = viewedStats();
  const left = stats.net - stats.spent;
  const values: Record<string, string> = {
    net: moneyWhole(stats.net),
    spent: moneyWhole(stats.spent),
    left: moneyWhole(left),
    rate: stats.net ? `${Math.round((setAside(stats) / stats.net) * 100)}%` : '—',
  };
  const note = `This ${periodWord()}`;
  return {
    name,
    html: smallHtml({
      to: 'plan',
      label: name,
      value: values[part]!,
      note,
      isBad: part === 'left' && left < 0,
    }),
  };
}

function goalBody(goal: Goal): CardBody {
  const progress = goalProgress(goal);
  const { saved, percent } = progress;
  const place = accountName(goal.acct);
  return {
    name: goal.name,
    html: smallHtml({
      to: 'goals',
      label: esc(goal.name),
      value: `${percent}%`,
      more: `<span class="trk" aria-hidden="true"><span class="f" style="width:${percent}%"></span></span>`,
      note: `<b>${money(saved)}</b> of ${money(goal.amt)}${place ? ` in ${esc(place)}` : ''}. ${progress.hasAccount ? outlook(goal, progress) : 'Its account was deleted or is a debt now.'}`,
    }),
  };
}
/** The goal meant. Without one it is the first that has no card of its own yet. */
function goalOf({ of }: DashCard, cards: DashCard[]) {
  return of
    ? findRecord('goal', of)
    : goalsInOrder().find((g) => !cards.some((c) => c.c === 'goal' && c.of === g.id));
}

function accountBody(account: Account): CardBody {
  const balance = balanceOf(account);
  const owed = isLiability(account);
  return {
    name: account.name,
    html: smallHtml({
      to: 'accounts',
      label: `${accountSwatch(account.type)}${accountLabel(account)}`,
      value: money(owed ? Math.abs(balance) : balance),
      isBad: owed ? balance > 0 : balance < 0,
      note: `${owed ? debtLabel(balance) : planName(account) || accountType(account.type).name}${monthHtml(account).replaceAll('div', 'span')}`,
    }),
  };
}

function categoryBody(ref: string): CardBody {
  const category = categoryByRef(ref);
  if (!category) {
    return gone('Category');
  }
  const { name } = category;
  const slices = SPLIT_BUCKETS.flatMap(viewedBreakdown).filter((slice) => slice.name === name);
  const usual = sumBy(slices, (s) => s.usual ?? 0);
  return {
    name,
    html: smallHtml({
      to: 'month',
      label: `<i style="background:${categoryColor(name)}"></i>${categoryLabel(name)}`,
      value: moneyWhole(sumBy(slices, (s) => s.amount)),
      note: `This ${periodWord()}${usual >= 0.5 ? `, usually ${moneyWhole(usual)}` : ''}`,
    }),
  };
}

function investedBody(name: string): CardBody {
  const owned = ownedHoldings().filter((h) => h.sh > 0);
  if (!owned.length) {
    return { name, html: invitation(name, 'Add your first stock', 'data-add="hold"') };
  }
  const value = sumBy(owned, holdingValue);
  const before = sumBy(owned, (h) => {
    const quote = quoteFor(h.sym);
    return quote ? h.sh * previousPrice(quote) : holdingValue(h);
  });
  const { gain, paid, unknown } = gainSinceBought(owned);
  const since = unknown.length < owned.length ? `<br>${changeHtml(gain, paid)} since you bought` : '';
  return {
    name,
    html: smallHtml({
      to: 'invest',
      label: name,
      value: money(value),
      note: `${changeHtml(value - before, before)} ${changeDay(owned)}${since}`,
    }),
  };
}

function debtsBody(name: string): CardBody {
  const debts = records.acct
    .filter(isLiability)
    .map((a) => ({ label: accountLabel(a), balance: balanceOf(a) }))
    .filter((d) => d.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const total = sumBy(debts, (d) => d.balance);
  const rows = debts
    .slice(0, MOST_DEBTS)
    .map((d) => `<span><span>${d.label}</span><b>${money(d.balance)}</b></span>`);
  const rest = debts.length - rows.length;
  return {
    name,
    html: smallHtml({
      to: 'accounts',
      label: name,
      value: money(total),
      isBad: total > 0,
      more: rows.length ? `<span class="mcr">${rows.join('')}</span>` : '',
      note: !debts.length ? 'Nothing owed.' : rest > 0 ? `and ${rest} more` : '',
    }),
  };
}

const stockRow = (h: Holding) => {
  const quote = quoteFor(h.sym);
  const name = nameOf(h);
  return `<div class="rc" data-stock="${esc(h.sym)}"><span>${stockButton(h.sym)}<small>${esc(name)}</small></span><span class="wr"><span class="num">${quote ? priceMoney(quote.p) : '—'}</span><small>${dayChange(quote)}</small></span></div>`;
};
function watchlistBody(id: string): CardBody {
  const list = watchlists().find((l) => l.id === id);
  if (!list) {
    return gone('Watchlist');
  }
  const watched = inOrder(watchedIn(id), investSettings());
  const rest = watched.length - MOST_STOCKS;
  const rows = watched.slice(0, MOST_STOCKS).map(stockRow).join('');
  return {
    name: list.name,
    html: `<div class="hd"><h2>${esc(list.name)}</h2><a class="more" href="#/invest" data-show-part="iv-watch">See all</a></div>${rows || '<p class="mute">Nothing on this list yet.</p>'}${rest > 0 ? `<p class="mute mcn">and ${rest} more</p>` : ''}`,
  };
}

export function cardBody(card: DashCard, cards: DashCard[]): CardBody {
  const { c, of = '' } = card;
  const { name } = kindOf(card)!;
  switch (c) {
    case 'number':
      return numberBody(of);
    case 'goal': {
      const goal = goalOf(card, cards);
      return goal
        ? goalBody(goal)
        : of
          ? gone(name)
          : { name, html: invitation('Saving for something?', 'Add a goal', 'data-to="new-goal"') };
    }
    case 'account': {
      const account = findAccount(of);
      return account ? accountBody(account) : gone(name);
    }
    case 'category':
      return categoryBody(of);
    case 'invested':
      return investedBody(name);
    case 'debts':
      return debtsBody(name);
    case 'watchlist':
      return watchlistBody(of);
    case 'worth':
      return {
        name,
        html: `<div class="hd"><h2>Net worth</h2><button type="button" class="more" data-to="trends">See trends</button></div><svg id="dc-nw" role="img" aria-label="Net worth over the last ${TREND_MONTHS} months"></svg>`,
      };
    default:
      return { name, html: '' };
  }
}

/** Charts need to know how wide they are, so they come after the cards are in place. */
export function drawCardCharts() {
  if (!find(WORTH_CHART)?.getClientRects().length) {
    return;
  }
  const months = trend(TREND_MONTHS);
  const last = months.at(-1);
  if (last) {
    drawNetWorth(WORTH_CHART, months, last);
  }
}

const categoryCards = (): DashCard[] =>
  subcategories().map((category) => ({ c: 'category', of: categoryRef(category) }));
/** Everything that can be added, by group. What is there already is left out. */
export function offeredCards(cards: DashCard[]) {
  const kinds: { title: string; cards: DashCard[] }[] = [
    { title: 'One number', cards: Object.keys(NUMBER_PARTS).map((of) => ({ c: 'number', of })) },
    { title: 'Savings goals', cards: goalsInOrder().map(({ id }) => ({ c: 'goal', of: id })) },
    { title: 'Accounts', cards: records.acct.map(({ id }) => ({ c: 'account', of: id })) },
    { title: 'In all', cards: [{ c: 'worth' }, { c: 'invested' }, { c: 'debts' }] },
    { title: 'Watchlists', cards: watchlists().map(({ id }) => ({ c: 'watchlist', of: id })) },
    { title: 'Categories', cards: categoryCards() },
  ];
  const used = new Set(cards.map(keyOf));
  return kinds
    .map((group) => ({
      ...group,
      cards: group.cards
        .filter((card) => !used.has(keyOf(card)))
        .map((card) => ({ card, name: cardBody(card, cards).name })),
    }))
    .filter((group) => group.cards.length);
}
