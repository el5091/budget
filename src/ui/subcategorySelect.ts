/* The category list next to a bucket: in the add form, the edit window and the bank import. */
import { optionHtml, setHtml } from '../lib/dom.ts';
import { subcategoriesOf } from '../model/subcategories.ts';

/** `current` stays listed even after it was removed from your categories. */
export function subcategoryOptions(bucket: string, current = '') {
  const names = subcategoriesOf(bucket).map((s) => s.name);
  if (current && !names.includes(current)) {
    names.push(current);
  }
  return (
    optionHtml('', 'No category') + names.map((name) => optionHtml(name, name, name === current)).join('')
  );
}
/** Lists a bucket's categories, or hides the list when the bucket has none. */
export function fillSubcategorySelect(select: HTMLSelectElement, bucket: string, current: string) {
  setHtml(select, subcategoryOptions(bucket, current));
  select.value = current;
  select.closest('label')!.hidden = !subcategoriesOf(bucket).length && !current;
}
