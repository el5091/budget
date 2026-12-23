import { $ } from '../lib/dom.ts';
import { newId } from '../lib/numbers.ts';
import { importDataKey, unseal, unwrapDataKey, wrapDataKey } from '../security/crypto.ts';
import {
  readDeviceKey,
  rememberedKeyName,
  saveDeviceKey,
  saveKeyRecord,
  wipeDeviceKeys,
} from '../security/keyStore.ts';
import { passwordProblem } from '../security/passwordRules.ts';
import { session } from '../state/session.ts';
import { ownNames, updateStrength } from './passwordStrength.ts';
import { toast } from './toast.ts';

export function initChangePassphrase() {
  /* change passphrase */
  $('#cpb').onclick = () => {
    for (const i of ['#cp-o', '#cp-n', '#cp-n2']) $(i).value = '';
    $('#cp-e').textContent = '';
    updateStrength();
    $('#cp').showModal();
  };
  $('#cp-c').onclick = () => $('#cp').close();
  $('#cp-s').onclick = async () => {
    const o = $('#cp-o').value,
      n = $('#cp-n').value,
      e = $('#cp-e'),
      b = $('#cp-s');
    const no =
      passwordProblem(n, ownNames()) ||
      (n === o ? 'Pick something different from your current passphrase.' : '');
    if (no) return (e.textContent = no);
    if (n !== $('#cp-n2').value) return (e.textContent = 'The new passphrases do not match.');
    b.disabled = true;
    b.textContent = 'Changing…';
    try {
      let r;
      try {
        r = await unwrapDataKey(o, session.keyRecord);
        await unseal(session.keyRecord.check, 'check', await importDataKey(r));
      } catch (x) {
        return (e.textContent = 'Current passphrase is not right.');
      }
      const kept = await readDeviceKey(rememberedKeyName());
      await saveKeyRecord(await wrapDataKey(n, r, { kid: newId(), check: session.keyRecord.check }));
      await wipeDeviceKeys();
      if (kept && session.key) await saveDeviceKey(rememberedKeyName(), session.key); // a new kid makes every other device ask again
      $('#cp').close();
      toast('Passphrase changed — your other devices will ask for it');
    } catch (x) {
      e.textContent = 'Could not save — check your connection and try again.';
    } finally {
      b.disabled = false;
      b.textContent = 'Change passphrase';
    }
  };
}
