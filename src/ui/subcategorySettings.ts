/* My account: the categories inside Needs and Wants. Each change saves at once and can be undone. */
import { $, $input, closest, esc, setHtml } from '../lib/dom.ts';
import { categoryInfo } from '../model/buckets.ts';
import {
  SPLIT_BUCKETS,
  SUBCATEGORIES_ID,
  addCategory,
  removeCategory,
  renameCategory,
  subcategoriesOf,
} from '../model/subcategories.ts';
import type { ListChange, SplitBucket } from '../model/subcategories.ts';
import type { Subcategory } from '../model/types.ts';
import { deleteRecord, findRecord, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const MAX_LENGTH = 30;

const rowHtml = (bucket: SplitBucket, { name }: Subcategory, index: number) =>
  `<div class="ctr"><input id="ctn-${bucket}-${index}" data-ctn="${bucket}" data-name="${esc(name)}" value="${esc(name)}" maxlength="${MAX_LENGTH}" aria-label="Rename ${esc(name)}" autocomplete="off"><button type="button" class="x" id="ctd-${bucket}-${index}" data-ctd="${bucket}" data-name="${esc(name)}" aria-label="Remove ${esc(name)}">×</button></div>`;
const bucketHtml = (bucket: SplitBucket) =>
  `<div><p>${categoryInfo(bucket).name}</p>${subcategoriesOf(bucket)
    .map((s, i) => rowHtml(bucket, s, i))
    .join(
      '',
    )}<form class="ctr" data-cta="${bucket}"><input id="ct-${bucket}" maxlength="${MAX_LENGTH}" placeholder="New category" aria-label="New category in ${categoryInfo(bucket).name}" autocomplete="off"><button>Add</button></form></div>`;

export function drawSubcategorySettings() {
  setHtml($('#ct-l'), SPLIT_BUCKETS.map(bucketHtml).join(''));
}
/** A change redraws the list, which takes away the box the cursor was in or on its way to. */
const keepFocusNear = (id: string) =>
  setTimeout(() => {
    if (document.activeElement === document.body) {
      document.getElementById(id)?.focus();
    }
  });

function apply({ list, done, problem }: ListChange) {
  if (!list) {
    if (problem) {
      toast(problem);
    }
    return;
  }
  const before = findRecord('cfg', SUBCATEGORIES_ID);
  void saveRecord('cfg', list);
  toast(done!, () => {
    if (before) {
      return saveRecord('cfg', before);
    }
    deleteRecord('cfg', SUBCATEGORIES_ID);
    return Promise.resolve();
  });
}

export function initSubcategorySettings() {
  const area = $('#ct-l');
  onLockScreen(() => setHtml(area, ''));
  area.addEventListener('submit', (event) => {
    event.preventDefault();
    const bucket = closest(event, '[data-cta]')!.dataset.cta as SplitBucket;
    const name = $input(`#ct-${bucket}`).value.trim();
    if (name) {
      apply(addCategory(bucket, name));
      keepFocusNear(`ct-${bucket}`);
    }
  });
  area.addEventListener('change', (event) => {
    const input = closest<HTMLInputElement>(event, '[data-ctn]');
    if (!input || !session.key) {
      return; // locking takes the cursor away from a half-typed name
    }
    const { ctn, name } = input.dataset;
    const change = renameCategory(ctn as SplitBucket, name!, input.value.trim());
    if (!change.list) {
      input.value = name!;
    }
    apply(change);
    keepFocusNear(input.id);
  });
  area.addEventListener('click', (event) => {
    const button = closest(event, '[data-ctd]');
    if (button) {
      apply(removeCategory(button.dataset.ctd as SplitBucket, button.dataset.name!));
      keepFocusNear(button.id);
    }
  });
}
