/* Face ID and its kin: the switch in My account, and the button on the lock screen. */
import {
  isDeviceUnlockOn,
  removeDeviceUnlock,
  startDeviceSetup,
  unlockWithDevice,
} from '../app/deviceUnlock.ts';
import type { DeviceSetup } from '../app/deviceUnlock.ts';
import { $, $button, $dialog, $input, confirmTwice } from '../lib/dom.ts';
import { onSubmit, whileBusy } from '../lib/forms.ts';
import { canUsePasskey, deviceUnlockName, wasCancelled } from '../security/passkey.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const name = deviceUnlockName();
const titled = name[0]!.toUpperCase() + name.slice(1);
/** Reads right after "with" and "use". */
const spoken = name === 'fingerprint or face' ? 'your fingerprint or face' : name;

let isPossible = false;
let setup: DeviceSetup | null = null;

export function drawDeviceUnlock() {
  const isOn = isDeviceUnlockOn();
  $('#pk-on').hidden = isOn || !isPossible;
  $('#pk-off').hidden = !isOn;
  $('#pk-m').textContent = isOn
    ? 'On for this device. Your passphrase always works too.'
    : isPossible
      ? `Open your budget with ${spoken} instead of typing your passphrase. Set up on each device.`
      : 'Not available in this browser. An iPhone needs iOS 18 or later.';
}

function reset() {
  setup?.cancel();
  setup = null;
  $input('#pk-p').value = '';
  $('#pk-e').textContent = '';
  $('#pk-l').hidden = false;
  $('#pk-t').textContent =
    `First your passphrase. After that, anyone who can unlock this device, by ${spoken} or its passcode, may be able to open your budget on it.`;
  $('#pk-go').textContent = 'Continue';
}
const showStep = (text: string, button: string) => {
  $('#pk-t').textContent = text;
  $('#pk-go').textContent = button;
};

async function continueSetup() {
  const error = $('#pk-e');
  error.textContent = '';
  if (!setup) {
    const started = await startDeviceSetup($input('#pk-p').value);
    if (!$dialog('#pk').open) {
      return;
    }
    if (!started) {
      error.textContent = 'That passphrase did not work.';
      return;
    }
    setup = started;
    $input('#pk-p').value = '';
    $('#pk-l').hidden = true;
    showStep(
      'Passphrase checked. Your device will ask to save a passkey: that is what opens your budget.',
      `Set up ${name}`,
    );
    return;
  }
  try {
    const result = await setup.next();
    if (!$dialog('#pk').open) {
      return;
    }
    if (result === 'again') {
      showStep('Almost done. Confirm once more to finish.', 'Finish');
    } else if (result === 'done') {
      setup = null;
      $dialog('#pk').close();
      drawDeviceUnlock();
      toast(`${titled} is on for this device`);
    } else {
      error.textContent = 'This device can’t do this yet. Your passphrase keeps working as before.';
    }
  } catch (e) {
    error.textContent = wasCancelled(e) ? 'Cancelled. Tap to try again.' : 'That did not work. Try again.';
  }
}

/** The lock screen offers it only while it would work. */
export function drawUnlockButton(isAsking: boolean) {
  const isOffered = isAsking && isDeviceUnlockOn();
  $('#lk-pk').hidden = !isOffered;
  $('#lk-or').hidden = !isOffered;
  $('#lk-pk').textContent = `Unlock with ${spoken}`;
  $('#lk-go').classList.toggle('pri', !isOffered);
  return isOffered;
}
async function unlock() {
  const error = $('#lk-err');
  error.textContent = '';
  await whileBusy($button('#lk-pk'), 'Checking…', async () => {
    try {
      if (!(await unlockWithDevice($input('#lk-rem').checked))) {
        error.textContent = `${titled} could not open your budget. Use your passphrase.`;
      }
    } catch (e) {
      error.textContent = wasCancelled(e)
        ? 'Cancelled. Try again, or use your passphrase.'
        : `${titled} did not work. Use your passphrase.`;
    }
  });
}

export function initDeviceUnlock() {
  $('#pk-n').textContent = titled;
  $('#pk-h').textContent = `Turn on ${name}`;
  $('#pk-on').addEventListener('click', () => {
    reset();
    $dialog('#pk').showModal();
  });
  onSubmit('#pk-f', async () => {
    await whileBusy($button('#pk-go'), 'Checking…', continueSetup);
    if ($dialog('#pk').open && $('#pk-l').hidden) {
      $('#pk-go').focus();
    }
  });
  $('#pk-c').addEventListener('click', () => $dialog('#pk').close());
  $dialog('#pk').addEventListener('close', reset);
  onLockScreen(reset);
  confirmTwice($button('#pk-off'), { ask: () => 'Tap again to turn off' }, () => {
    removeDeviceUnlock();
    drawDeviceUnlock();
    toast(`${titled} is off for this device`);
  });
  $('#lk-pk').addEventListener('click', () => void unlock());
  void canUsePasskey().then((can) => {
    isPossible = can;
    drawDeviceUnlock();
  });
}
