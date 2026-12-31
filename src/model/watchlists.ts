/* Lists of stocks to follow. The first one always exists; it is only saved once it has another name. */
import { records } from '../state/records.ts';
import type { Holding, Saved, Watchlist } from './types.ts';

const PREFIX = 'list_';
export const MAIN_LIST = `${PREFIX}main`;
export const MAX_LISTS = 20;
export const newListId = (id: string) => PREFIX + id;

const isWatchlist = (setting: Saved): setting is Watchlist => setting.id.startsWith(PREFIX);
export function watchlists(): Watchlist[] {
  const saved = records.cfg.filter(isWatchlist);
  const main = saved.find((list) => list.id === MAIN_LIST) ?? { id: MAIN_LIST, name: 'Watching' };
  const others = saved.filter((list) => list.id !== MAIN_LIST).sort((a, b) => a.name.localeCompare(b.name));
  return [main, ...others];
}
/** The list a stock is on; one whose list is gone falls back to the first. */
export const listIdOf = (h: Holding) =>
  h.list && records.cfg.some((c) => c.id === h.list) ? h.list : MAIN_LIST;
export const watchedIn = (listId: string) => records.hold.filter((h) => h.watch && listIdOf(h) === listId);
export const isWatchedIn = (symbol: string, listId: string) =>
  watchedIn(listId).some((h) => h.sym === symbol);

export function nameProblem(name: string, id: string) {
  if (!name) {
    return 'Give it a name.';
  }
  const isTaken = watchlists().some((l) => l.id !== id && l.name.toLowerCase() === name.toLowerCase());
  return isTaken ? 'You already have a list with that name.' : '';
}
