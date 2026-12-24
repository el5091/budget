// Unit tests for the recovery key: its shape, typing mistakes, and what it opens.
const { newRecoveryKey, inGroups, recoveryKeyProblem, tidyKey, secretOfKey } = await import('../src/security/recoveryKey.ts');
const { newDataKey, newSalt, wrapWithSecret, unwrapWithSecret } = await import('../src/security/crypto.ts');
let failed = 0;
let count = 0;
const eq = (name, got, want) => {
  count++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++;
    console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want));
  }
};
const keys = Array.from({ length: 2000 }, newRecoveryKey);
eq('all different', new Set(keys).size, 2000);
eq('all pass their own check', keys.filter((k) => recoveryKeyProblem(k)), []);
eq('only clear letters', keys.every((k) => /^[0-9A-HJKMNP-TV-Z]{28}$/.test(k)), true);
const seen = {};
for (const c of keys.map((k) => k.slice(0, 27)).join('')) seen[c] = (seen[c] ?? 0) + 1;
eq('every character about as often', Object.keys(seen).length === 32 && Object.values(seen).every((n) => n > 1400 && n < 2000), true);
const key = keys[0];
eq('groups of four', inGroups(key).split('-').map((g) => g.length), [4, 4, 4, 4, 4, 4, 4]);
eq('typed loosely', tidyKey(` ${inGroups(key).toLowerCase().replaceAll('0', 'o').replaceAll('1', 'l')} `), key);
eq('too short', recoveryKeyProblem(key.slice(1)).includes('This has 27'), true);
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let missed = 0;
for (let i = 0; i < 28; i++) for (const c of alphabet) if (c !== key[i] && !recoveryKeyProblem(key.slice(0, i) + c + key.slice(i + 1))) missed++;
eq('any one wrong character is caught', missed, 0);
let swaps = 0;
let caught = 0;
for (const k of keys) for (let i = 0; i < 27; i++) if (k[i] !== k[i + 1]) { swaps++; if (recoveryKeyProblem(k.slice(0, i) + k[i + 1] + k[i] + k.slice(i + 2))) caught++; }
eq('nearly all swapped neighbours too', caught / swaps > 0.99, true);

const dataKey = newDataKey();
const salt = newSalt();
const wk = await wrapWithSecret(secretOfKey(key), dataKey, salt, 'dek-recovery');
const opens = (secret, wrapped, label) => unwrapWithSecret(secret, wrapped, label).then((k) => Buffer.from(k).equals(Buffer.from(dataKey)), () => false);
eq('opens with the key', await opens(secretOfKey(key), { salt, wk }, 'dek-recovery'), true);
eq('not with another', await opens(secretOfKey(keys[1]), { salt, wk }, 'dek-recovery'), false);
eq('not passed off as device unlock', await opens(secretOfKey(key), { salt, wk }, 'dek-device/u1'), false);
eq('not with another salt', await opens(secretOfKey(key), { salt: newSalt(), wk }, 'dek-recovery'), false);
const mine = { salt, wk: await wrapWithSecret(secretOfKey(key), dataKey, salt, 'dek-device/u1') };
eq('device unlock is tied to its account', [await opens(secretOfKey(key), mine, 'dek-device/u1'), await opens(secretOfKey(key), mine, 'dek-device/u2')], [true, false]);
console.log(`${count - failed}/${count} recovery key checks passed`);
process.exit(failed ? 1 : 0);
