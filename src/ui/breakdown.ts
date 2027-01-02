/* Plan: what Needs and Wants went to, by category. */
import { subcategoryGuesser } from '../app/sortWords.ts';
import { $, $button, closest, esc, setHtml } from '../lib/dom.ts';
import { moneyWhole, plural } from '../lib/format.ts';
import { categoryInfo, chip } from '../model/buckets.ts';
import { viewedBreakdown } from '../model/setAside.ts';
import { periodWord } from '../model/period.ts';
import { SPLIT_BUCKETS, categoryColor, isSplitBucket } from '../model/subcategories.ts';
import type { Slice, SplitBucket } from '../model/subcategories.ts';
import type { Expense } from '../model/types.ts';
import { records, saveRecords } from '../state/records.ts';
import { showExpenses } from './activity.ts';
import { categoryLabel } from './icons.ts';
import { toast } from './toast.ts';

function sliceHtml(bucket: SplitBucket, slice: Slice, longest: number) {
  const { name, amount, usual } = slice;
  const compare =
    usual === null ? '' : usual >= 0.5 ? `usually ${moneyWhole(usual)}` : `new this ${periodWord()}`;
  return `<button type="button" class="bds" data-sl="${bucket}" data-name="${esc(name)}"><span class="slt"><span>${name ? categoryLabel(name) : 'No category'}${compare ? `<small>${compare}</small>` : ''}</span><b class="num">${moneyWhole(amount)}</b></span><span class="trk"><span class="f" style="width:${(Math.max(0, amount) / longest) * 100}%;background:${name ? categoryColor(name) : 'var(--g)'}"></span></span></button>`;
}
function bucketHtml(bucket: SplitBucket) {
  const slices = viewedBreakdown(bucket);
  if (!slices.length) {
    return '';
  }
  const { color, name } = categoryInfo(bucket);
  const longest = Math.max(...slices.map((s) => s.amount), 0.01);
  return `<div><p class="slh">${chip(color, name)}</p>${slices.map((s) => sliceHtml(bucket, s, longest)).join('')}</div>`;
}

const needsCategory = (e: Expense) => isSplitBucket(e.cat) && !e.sub;

export function drawBreakdown() {
  const html = SPLIT_BUCKETS.map(bucketHtml).join('');
  setHtml($('#bd-l'), html);
  $('#bd').hidden = !html;
  $('#bd-s').hidden = !records.exp.some(needsCategory);
}

/** Gives every expense without a category the one it most likely has. */
async function sortPast() {
  // saved while offline, these could later replace changes made on another device
  if (!navigator.onLine) {
    toast('You are offline. Sort these once you are connected.');
    return;
  }
  const guess = subcategoryGuesser();
  const open = records.exp.filter(needsCategory);
  const before: Expense[] = [];
  const sorted: Expense[] = [];
  for (const expense of open) {
    const sub = guess(expense.desc, expense.cat);
    if (sub) {
      before.push(expense);
      sorted.push({ ...expense, sub });
    }
  }
  const left = open.length - sorted.length;
  const rest = left ? ` ${left} left: tap one to choose, and the next like it will follow.` : '';
  if (!sorted.length) {
    toast(`Could not tell for ${left} ${plural(left, 'expense')}. Tap one in Activity to choose.`);
    return;
  }
  const save = (list: Expense[]) =>
    saveRecords(list.map((record) => ({ collection: 'exp' as const, record })));
  $button('#bd-s').disabled = true;
  await save(sorted);
  $button('#bd-s').disabled = false;
  toast(`Sorted ${sorted.length} ${plural(sorted.length, 'expense')}.${rest}`, () => save(before));
}

export function initBreakdown() {
  $('#bd-s').addEventListener('click', () => void sortPast());
  $('#bd-l').addEventListener('click', (event) => {
    const slice = closest(event, '[data-sl]');
    if (slice) {
      showExpenses(slice.dataset.sl!, slice.dataset.name!);
    }
  });
}
