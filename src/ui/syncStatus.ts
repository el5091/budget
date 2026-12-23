import { $ } from '../lib/dom.ts';
import type { SyncStatus } from '../sync/syncStore.ts';

export function showSyncStatus({ text, tone }: SyncStatus) {
  const badge = $('#sync');
  badge.className = tone;
  badge.lastElementChild!.textContent = text;
  $('#me-sy').textContent = text;
}
