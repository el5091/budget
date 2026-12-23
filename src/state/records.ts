import { seal } from '../security/crypto.ts';
import { session } from './session.ts';
import { render } from '../ui/render.ts';
import { toast } from '../ui/toast.ts';

export const records = { acct: [], pay: [], exp: [], owed: [], cfg: [], rec: [], hold: [], mkt: [] };

export async function saveRecord(k, o) {
  const i = records[k].findIndex((x) => x.id === o.id);
  if (i < 0) records[k].push(o);
  else records[k][i] = o;
  render();
  if (!session.key || !session.db) return;
  const { id, ...d } = o;
  await session.db.doc(`${session.base}/${k}/${id}`).set(await seal(d, `${k}/${id}`));
}

export async function deleteRecord(k, id, undo = true) {
  const o = records[k].find((x) => x.id === id);
  records[k] = records[k].filter((x) => x.id !== id);
  render();
  if (session.db) await session.db.doc(`${session.base}/${k}/${id}`).delete();
  if (undo && o) toast('Deleted', () => saveRecord(k, o));
}
