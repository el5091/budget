import { $ } from '../lib/dom.ts';
import { isValidRecord } from '../model/validate.ts';
import { unseal } from '../security/crypto.ts';
import { records } from './records.ts';
import { session } from './session.ts';
import { render } from '../ui/render.ts';

export const loadedCollections = new Set();

export const sealedRecords = {};

export const loadSequence = {};

export const unreadableCounts = {};

export function drawUnreadableNotice() {
  const n = session.key ? Object.values(unreadableCounts).reduce((a, b) => a + b, 0) : 0,
    e = $('#bad');
  e.hidden = !n;
  e.textContent = n
    ? `${n} ${n > 1 ? 'entries' : 'entry'} could not be read, so ${n > 1 ? 'they are' : 'it is'} not counted. ${n > 1 ? 'They' : 'It'} may be damaged, or not saved by this app. Nothing was deleted. If something of yours is missing, restore a backup from My account.`
    : '';
}

export async function openSealedRecords(k) {
  if (!session.key || !sealedRecords[k]) return;
  const n = (loadSequence[k] = (loadSequence[k] || 0) + 1),
    out = [];
  let bad = 0;
  for (const { id, d } of sealedRecords[k]) {
    if (!d) continue;
    let o = null;
    if (d.ct)
      try {
        o = await unseal(d, `${k}/${id}`);
      } catch (e) {}
    if (isValidRecord(k, o)) out.push({ ...o, id });
    else {
      bad++;
      const was = records[k].find((x) => x.id === id);
      if (was) out.push(was);
    }
  }
  if (loadSequence[k] !== n || !session.key) return;
  records[k] = out;
  unreadableCounts[k] = bad;
  loadedCollections.add(k);
  render();
  drawUnreadableNotice();
}

export const isLoaded = () =>
  session.mode === 'local' ||
  (session.mode === 'db' && loadedCollections.size >= Object.keys(records).length);
