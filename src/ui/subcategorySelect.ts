/* The category list next to a bucket: in the add form, the edit window and the bank import. */
import { optionHtml, setHtml } from '../lib/dom.ts';
import { categoryInfo } from '../model/buckets.ts';
import { SPLIT_BUCKETS, categoryIcon, isSplitBucket, subcategories } from '../model/subcategories.ts';

/** Every category, also those tied to the other bucket: choosing one moves the expense there.
   `current` stays listed even after it was removed from your categories. */
export function subcategoryOptions(bucket: string, current = '') {
  const names = isSplitBucket(bucket) ? subcategories().map((s) => s.name) : [];
  if (current && !names.includes(current)) {
    names.push(current);
  }
  return (
    optionHtml('', 'No category') +
    names.map((name) => optionHtml(name, name, name === current, categoryIcon(name))).join('') +
    (isSplitBucket(bucket) ? '<option data-new>+ New category</option>' : '')
  );
}
/** Lists a bucket's categories, or hides the list when the bucket cannot have any. */
export function fillSubcategorySelect(select: HTMLSelectElement, bucket: string, current: string) {
  setHtml(select, subcategoryOptions(bucket, current));
  select.value = current;
  select.dataset.was = current;
  select.closest('label')!.hidden = !isSplitBucket(bucket) && !current;
}
/** Whether a category always counts in one bucket. */
export const tieOptions = (only = '') =>
  optionHtml('', 'Needs or Wants') +
  SPLIT_BUCKETS.map((b) => optionHtml(b, `Always ${categoryInfo(b).name}`, b === only)).join('');
