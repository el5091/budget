/* Company names for stocks that were added by ticker alone. Asked for by ticker, once, and saved with the stock. */
import { withTimeout } from '../lib/async.ts';
import { isListed } from '../model/holdings.ts';
import { brandName, nameIn } from '../model/stockNames.ts';
import { records, saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';

const AT_ONCE = 5;
const TIMEOUT_MS = 8000;
const asked = new Set<string>();

export async function findMissingNames() {
  const { remote } = session;
  if (!remote?.findStocks) {
    return;
  }
  const isNameless = (h: { sym: string; name?: string }) => !h.name && !brandName(h.sym);
  const symbols = new Set(records.hold.filter((h) => isListed(h) && isNameless(h)).map((h) => h.sym));
  for (const symbol of [...symbols].filter((s) => !asked.has(s)).slice(0, AT_ONCE)) {
    asked.add(symbol);
    let found: unknown;
    try {
      ({ found } = await withTimeout(remote.findStocks(symbol), TIMEOUT_MS));
    } catch {
      asked.delete(symbol); // the page works without names; try at the next refresh
      return;
    }
    const name = nameIn(found, symbol);
    if (!session.key) {
      return;
    }
    const nameless = records.hold.filter((h) => h.sym === symbol && !h.name);
    if (name && nameless.length) {
      await saveRecords(nameless.map((h) => ({ collection: 'hold' as const, record: { ...h, name } })));
    }
  }
}
