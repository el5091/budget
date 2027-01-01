/* Savings goals, on Plan. */
import { monthName, yearOf } from '../lib/dates.ts';
import { $, closest, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { newId } from '../lib/numbers.ts';
import { accountName, assetAccounts, defaultAccountId } from '../model/balances.ts';
import { goalProgress, goalsOf, lastRank, moveFirst } from '../model/goals.ts';
import type { GoalProgress } from '../model/goals.ts';
import type { Goal, IsoDate } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { findRecord, records, saveRecords } from '../state/records.ts';
import { openAddDialog } from './addDialog.ts';
import { openNewEntry } from './editDialog.ts';
import { refTo } from './entryRow.ts';
import { toast } from './toast.ts';

const monthYear = (date: IsoDate) => `${monthName(date)} ${yearOf(date)}`;

/** One plain sentence on when it will be reached. */
export function outlook({ by }: Goal, progress: GoalProgress) {
  const { hasAccount, isReached, monthly, reachedOn, needed } = progress;
  if (!hasAccount) {
    return 'Its account was deleted or is a debt now. Tap to choose another.';
  }
  if (isReached) {
    return 'Reached.';
  }
  const pace =
    monthly === null
      ? 'Too early to tell how fast this account grows.'
      : monthly <= 0
        ? 'This account has not been growing lately.'
        : `It grows about ${moneyWhole(monthly)} a month`;
  const arrives = reachedOn ? `, so you get there around ${monthYear(reachedOn)}.` : '';
  const sentence = monthly !== null && monthly > 0 ? pace + (arrives || '.') : pace;
  if (!by) {
    return sentence;
  }
  if (by <= clock.today) {
    return `${sentence} The date you set has passed.`;
  }
  return reachedOn && reachedOn <= by
    ? `On track for ${monthYear(by)}. ${sentence}`
    : `To make ${monthYear(by)}, add ${moneyWhole(needed ?? 0)} a month. ${sentence}`;
}

function goalHtml(goal: Goal) {
  const progress = goalProgress(goal);
  const { saved, percent, isReached, reachedOn, monthly } = progress;
  const inLine = goalsOf(goal.acct);
  const isWaiting = !isReached && inLine[0]?.id !== goal.id;
  const isLate = !isReached && !!goal.by && monthly !== null && !(reachedOn && reachedOn <= goal.by);
  const first = isWaiting
    ? `<button type="button" class="sg" data-gf="${esc(goal.id)}">Fill this one first</button>`
    : '';
  const place = accountName(goal.acct);
  return `<div class="gl${isReached ? ' done' : ''}" data-ed="${refTo('goal', goal)}">
    <p class="glh"><button type="button" class="gln" data-ed="${refTo('goal', goal)}" aria-label="Edit ${esc(goal.name)}">${esc(goal.name)}</button><span class="num">${percent}%</span></p>
    <div class="trk" role="img" aria-label="${percent}% saved"><div class="f" style="width:${percent}%"></div></div>
    <p class="gla"><b>${money(saved)}</b> of ${money(goal.amt)}${place ? ` in ${esc(place)}` : ''}</p>
    <p class="${isLate ? 'late' : 'mute'}">${outlook(goal, progress)}</p>${first}
  </div>`;
}

export function drawGoals() {
  const order = records.acct.map((a) => a.id);
  const goals = [...records.goal].sort(
    (a, b) => order.indexOf(a.acct) - order.indexOf(b.acct) || a.rank - b.rank || a.id.localeCompare(b.id),
  );
  setHtml(
    $('#gl-l'),
    goals.map(goalHtml).join('') ||
      '<p class="mute">Saving for something? Add an emergency fund, a trip or a car, and see when you will get there.</p>',
  );
}

export function addGoal() {
  const accounts = assetAccounts();
  const account = accounts.find((a) => a.type === 'savings')?.id ?? defaultAccountId();
  if (!account) {
    toast('First add the account you save in');
    return openAddDialog('acct');
  }
  openNewEntry('goal', { id: newId(), name: '', amt: 0, acct: account, rank: lastRank(account) + 1 });
}

export function initGoals() {
  $('#gl-add').addEventListener('click', addGoal);
  $('#gl-l').addEventListener('click', (event) => {
    const goal = findRecord('goal', closest(event, '[data-gf]')?.dataset.gf);
    if (!goal) {
      return;
    }
    const before = goalsOf(goal.acct);
    const save = (goals: Goal[]) =>
      saveRecords(goals.map((record) => ({ collection: 'goal' as const, record })));
    void save(moveFirst(goal));
    toast(`${goal.name} fills first`, () => save(before));
  });
}
