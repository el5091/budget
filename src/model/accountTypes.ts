import { optionHtml } from '../lib/dom.ts';
import type { Account, AccountPlan, AccountType } from './types.ts';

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
  { key: 'cash', name: 'Cash', color: 'var(--cash)' },
  { key: 'other', name: 'Other', color: 'var(--mute)' },
  { key: 'credit', name: 'Credit card', color: 'var(--debt)', owed: true },
  { key: 'loan', name: 'Loan', color: 'var(--debt)', owed: true },
];
const OTHER = ACCOUNT_TYPES.find((t) => t.key === 'other')!;

export const accountType = (key: string) => ACCOUNT_TYPES.find((t) => t.key === key) ?? OTHER;
export const accountRank = (key: string) => ACCOUNT_TYPES.indexOf(accountType(key));
export const isOwedType = (key: string) => accountType(key).owed === true;
export const isLiability = (account: Account | undefined) => !!account && isOwedType(account.type);

const PLANS: Record<AccountPlan, string> = {
  '401k': '401(k) or 403(b)',
  roth: 'Roth IRA',
  ira: 'Traditional IRA',
  hsa: 'HSA',
  crypto: 'Crypto wallet',
};
export const planName = ({ plan }: Pick<Account, 'plan'>) =>
  plan && Object.hasOwn(PLANS, plan) ? PLANS[plan] : '';
/** The choices with the special investment accounts, written like "invest/roth". */
export const detailedTypeOptions = (selected?: string) =>
  ACCOUNT_TYPES.flatMap((t) => [
    optionHtml(t.key, t.name, t.key === selected),
    ...(t.key === 'invest'
      ? Object.entries(PLANS).map(([plan, name]) =>
          optionHtml(`invest/${plan}`, name, selected === `invest/${plan}`),
        )
      : []),
  ]).join('');
export const detailedType = ({ type, plan }: Pick<Account, 'type' | 'plan'>) =>
  plan ? `${type}/${plan}` : type;
export function readDetailedType(value: string): Pick<Account, 'type' | 'plan'> {
  const [type, plan] = value.split('/') as [AccountType, AccountPlan?];
  return { type, ...(plan ? { plan } : {}) };
}

export const accountTypeOptions = (selected?: string) =>
  ACCOUNT_TYPES.map((t) => optionHtml(t.key, t.name, t.key === selected)).join('');

export const accountSwatch = (key: string) =>
  isOwedType(key)
    ? '<i style="background:none;box-shadow:inset 0 0 0 2px var(--debt)"></i>'
    : `<i style="background:${accountType(key).color}"></i>`;
