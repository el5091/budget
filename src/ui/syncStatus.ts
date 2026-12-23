import { $ } from '../lib/dom.ts';

export function showSyncStatus(t, c) {
  $('#me-sy').textContent = t;
  const s = $('#sync');
  s.className = c || '';
  s.lastElementChild.textContent = t;
}
