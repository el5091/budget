/* What kind of thing a ticker is. Crypto is written like BTC-USD. */
import { sumBy } from '../lib/numbers.ts';
import { formatShares, plural } from '../lib/format.ts';
import type { Holding } from './types.ts';
import { brandName } from './stockNames.ts';
import { holdingValue } from './holdings.ts';

const CRYPTO_END = '-USD';
export const isCrypto = (symbol: string) => symbol.endsWith(CRYPTO_END);
/** BTC-USD is just BTC to people. */
export const shownSymbol = (symbol: string) =>
  isCrypto(symbol) ? symbol.slice(0, -CRYPTO_END.length) : symbol;
/** "3 shares", or "0.5 BTC". */
export const amountHeld = (symbol: string, shares: number) =>
  `${formatShares(shares)} ${isCrypto(symbol) ? shownSymbol(symbol) : plural(shares, 'share')}`;

const FUND = /\b(etfs?|etn|funds?|index|spdr|ishares|vanguard|proshares|direxion|invesco qqq)\b/i;
export const nameOf = (h: Pick<Holding, 'sym' | 'name'>) => h.name ?? brandName(h.sym) ?? '';
/** Goes by the name, as the price service does not say. */
export const isFund = (h: Pick<Holding, 'sym' | 'name'>) => !isCrypto(h.sym) && FUND.test(nameOf(h));

/** Funds that follow the same 500 companies. */
export const SP500_FUNDS = ['VOO', 'SPY', 'IVV', 'SPYM', 'SPLG', 'FXAIX', 'SWPPX', 'VFIAX'];

export interface MixPart {
  key: 'stocks' | 'funds' | 'crypto' | 'cash';
  name: string;
  value: number;
}
/** How the money is spread, largest groups first in a fixed order; empty ones are left out. */
export function mixOf(owned: Holding[], cash: number): MixPart[] {
  const total = (fits: (h: Holding) => boolean) => sumBy(owned.filter(fits), holdingValue);
  const parts: MixPart[] = [
    { key: 'funds', name: 'Funds', value: total(isFund) },
    { key: 'stocks', name: 'Single stocks', value: total((h) => !isFund(h) && !isCrypto(h.sym)) },
    { key: 'crypto', name: 'Crypto', value: total((h) => isCrypto(h.sym)) },
    { key: 'cash', name: 'Cash', value: Math.max(0, cash) },
  ];
  return parts.filter((part) => part.value > 0);
}
