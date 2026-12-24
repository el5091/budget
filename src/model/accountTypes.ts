import { optionHtml } from '../lib/dom.ts';
import type { Account, AccountType } from './types.ts';

interface AccountTypeInfo {
  key: AccountType;
  name: string;
  color: string;
  /** Money you owe, so it counts against net worth. */
  owed?: boolean;
}

/** Every kind of account, in the order the Accounts tab lists them. */
export const ACCOUNT_TYPES: AccountTypeInfo[] = [
  { key: 'checking', name: 'Checking', color: 'var(--ink)' },
  { key: 'savings', name: 'Savings', color: 'var(--savings)' },
  { key: 'invest', name: 'Investment', color: 'var(--invest)' },
  { key: 'cash', name: 'Cash', color: 'var(--vt)' },
  { key: 'other', name: 'Other', color: 'var(--mute)' },
  { key: 'credit', name: 'Credit card', color: 'var(--v)', owed: true },
  { key: 'loan', name: 'Loan', color: 'var(--v)', owed: true },
];
const OTHER = ACCOUNT_TYPES.find((t) => t.key === 'other')!;

export const accountType = (key: string) => ACCOUNT_TYPES.find((t) => t.key === key) ?? OTHER;
export const accountRank = (key: string) => ACCOUNT_TYPES.indexOf(accountType(key));
export const isOwedType = (key: string) => accountType(key).owed === true;
export const isLiability = (account: Account | undefined) => !!account && isOwedType(account.type);

export const accountTypeOptions = (selected?: string) =>
  ACCOUNT_TYPES.map((t) => optionHtml(t.key, t.name, t.key === selected)).join('');

export const accountSwatch = (key: string) =>
  isOwedType(key)
    ? '<i style="background:none;box-shadow:inset 0 0 0 2px var(--v)"></i>'
    : `<i style="background:${accountType(key).color}"></i>`;
