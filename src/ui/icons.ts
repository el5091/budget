/* Draws the icon of a category or an account in front of its name. Screen readers skip it: the name says enough. */
import { esc } from '../lib/dom.ts';
import { findAccount } from '../model/balances.ts';
import { categoryIcon } from '../model/subcategories.ts';
import type { Account } from '../model/types.ts';

export const iconHtml = (icon: string | undefined) =>
  icon ? `<span class="emo" aria-hidden="true">${esc(icon)}</span>` : '';
/** The name as HTML, with its icon. */
export const categoryLabel = (name: string) => iconHtml(categoryIcon(name)) + esc(name);
export const accountLabel = ({ icon, name }: Account) => iconHtml(icon) + esc(name);
/** Empty for an account that is no longer there. */
export function accountLabelOf(id: string | undefined) {
  const account = findAccount(id);
  return account ? accountLabel(account) : '';
}
