"""Face ID and its kin, with Chromium's pretend authenticator: setting up, unlocking, and every way it must stop."""
import json
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
EMAIL = 'face@example.com'


class Device:
    """A pretend Face ID for one page."""

    def __init__(self, page, prf=True):
        self.cdp = page.context.new_cdp_session(page)
        self.cdp.send('WebAuthn.enable')
        self.id = self.cdp.send('WebAuthn.addVirtualAuthenticator', {'options': {
            'protocol': 'ctap2', 'ctap2Version': 'ctap2_1', 'transport': 'internal', 'hasResidentKey': True,
            'hasUserVerification': True, 'hasPrf': prf, 'isUserVerified': True, 'automaticPresenceSimulation': True}})['authenticatorId']

    def recognises(self, yes):
        self.cdp.send('WebAuthn.setUserVerified', {'authenticatorId': self.id, 'isUserVerified': yes})

    def keys(self):
        return self.cdp.send('WebAuthn.getCredentials', {'authenticatorId': self.id})['credentials']

    def lose_keys(self):
        self.cdp.send('WebAuthn.clearCredentials', {'authenticatorId': self.id})


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    saved = lambda p=page: p.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('bt-passkey:')).map(k=>localStorage[k])[0]||null")
    locked = lambda p=page: p.evaluate("!document.querySelector('#lock').hidden")
    until = lambda p, test: next((True for _ in range(60) if test(p) or p.wait_for_timeout(100)), False)

    def turn_on(p, phrase=t.PHRASE):
        p.evaluate('location.hash="#/me"')
        p.click('#pk-on')
        p.fill('#pk-p', phrase)
        p.click('#pk-go')
        until(p, lambda q: q.inner_text('#pk-e') or not q.is_visible('#pk-l'))

    def finish(p):
        for _ in range(3):
            if not p.is_visible('#pk'):
                return
            p.click('#pk-go')
            p.wait_for_timeout(700)

    def tap_unlock(p=page):
        p.click('#lk-pk')
        until(p, lambda q: not locked(q) or q.inner_text('#lk-err'))
        p.wait_for_timeout(300)

    device = Device(page)
    t.visit('2026-12-24')
    t.sign_up(EMAIL)
    t.add_account('Checking', 'checking', '5000')
    t.view('me', 'mp-ac')
    check('offered, off at first', [page.is_visible('#pk-on'), page.is_visible('#pk-off'), saved()], [True, False, None])

    turn_on(page, 'wrong passphrase here')
    check('needs the right passphrase', [text('#pk-e'), len(device.keys())], ['That passphrase did not work.', 0])
    page.click('#pk-c')
    page.click('#pk-on')
    check('closing empties it', [page.input_value('#pk-p'), text('#pk-e'), text('#pk-go')], ['', '', 'Continue'])
    check('says who else could open it', 'passcode' in text('#pk-t'))
    page.click('#pk-c')
    turn_on(page)
    check('then asks for a tap', [page.is_visible('#pk-l'), page.input_value('#pk-p'), text('#pk-go').startswith('Set up')], [False, '', True])
    if t.shots:
        page.locator('#pk').screenshot(path=f'{t.shots}/setup.png')
    finish(page)
    check('on', [page.is_visible('#pk'), page.is_visible('#pk-off'), len(device.keys())], [False, True, 1])

    # what is kept, and where
    record = json.loads(saved())
    check('only a wrapped key is kept', sorted(record), ['id', 'kid', 'salt', 'wk'])
    check('no name or email in the passkey', [EMAIL in json.dumps(device.keys()), t.PHRASE in saved()], [False, False])
    check('nothing about it is synced', page.evaluate("""async()=>{const names=(await indexedDB.databases()).map(d=>d.name);let all='';for(const n of names){const db=await new Promise(r=>{const q=indexedDB.open(n);q.onsuccess=()=>r(q.result)});for(const s of db.objectStoreNames){all+=JSON.stringify(await new Promise(r=>{const q=db.transaction(s).objectStore(s).getAll();q.onsuccess=()=>r(q.result)}))}db.close()}return all.includes(%s)}""" % json.dumps(record['id'])), False)

    # unlocking
    tap('#lockb')
    check('lock screen offers it', [page.is_visible('#lk-pk'), page.is_visible('#lk-p1'), text('#ac-l') if page.locator('#ac-l').count() else ''], [True, True, ''])
    page.wait_for_timeout(100)
    check('without opening the keyboard', page.evaluate('document.activeElement.id'), 'lk-pk')
    t.fits('#lock .in,#lock button,#lock p', 'lock')
    page.fill('#lk-p1', t.PHRASE)
    page.uncheck('#lk-rem')
    tap_unlock()
    check('unlocked', [locked(), page.locator('.card').count()], [False, 1])
    tap('#lockb')
    check('a passphrase typed before is not left in the box', page.input_value('#lk-p1'), '')
    tap_unlock()
    page.reload()
    until(page, lambda q: q.is_visible('#lk-p1'))
    check('not remembered when asked not to', [locked(), page.is_visible('#lk-pk')], [True, True])
    tap_unlock()
    check('works after a reload', locked(), False)
    tap('#lockb')
    t.unlock()
    check('the passphrase still works', locked(), False)

    # tampering
    good = saved()
    name = page.evaluate("Object.keys(localStorage).find(k=>k.startsWith('bt-passkey:'))")
    put = lambda value: page.evaluate('([k,v])=>localStorage[k]=v', [name, value])
    tap('#lockb')
    bad = json.loads(good)
    bad['wk']['ct'] = ('B' if bad['wk']['ct'][0] == 'A' else 'A') + bad['wk']['ct'][1:]
    put(json.dumps(bad))
    tap_unlock()
    check('a damaged copy opens nothing', [locked(), 'Use your passphrase' in text('#lk-err')], [True, True])
    put('{"kid":"' + bad['kid'] + '"}')
    tap_unlock()
    check('nor does a broken one', locked(), True)
    put(good)
    tap_unlock()
    check('the real one does', locked(), False)

    # changing the passphrase here keeps it; changing it elsewhere ends it
    tab = t.context.new_page()  # the same device, twice
    tab.goto(page.url.split('#')[0])
    until(tab, lambda q: q.is_visible('#lk-p1') or not locked(q))
    if locked(tab):
        tab.fill('#lk-p1', t.PHRASE)
        tab.click('#lk-go')
        until(tab, lambda q: not locked(q))
    t.view('me', 'mp-ac')
    page.click('#cpb')
    page.fill('#cp-o', t.PHRASE)
    page.fill('#cp-n', 'copper lantern meadow violin')
    page.fill('#cp-n2', 'copper lantern meadow violin')
    page.click('#cp-s')
    page.wait_for_selector('#cp', state='hidden')
    page.wait_for_timeout(800)
    until(tab, lambda q: locked(q))
    check('another tab locks, and leaves it on', [locked(tab), saved() is not None], [True, True])
    tab.close()
    tap('#lockb')
    tap_unlock()
    check('survives a new passphrase set here', locked(), False)

    other_context = t.browser.new_context()
    other = other_context.new_page()
    # not every computer running this has Windows Hello, so say it is missing
    other.add_init_script('PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable=async()=>false')
    other.on('pageerror', lambda e: t.errors.append(str(e)[:200]))
    other.goto(page.url.split('#')[0])
    other.wait_for_selector('#au-e')
    other.fill('#au-e', EMAIL)
    other.fill('#au-p', t.SIGN)
    other.click('#au-go')
    other.wait_for_selector('#lk-p1', state='visible')
    check('another device has its own', [other.is_visible('#lk-pk'), saved(other)], [False, None])
    other.fill('#lk-p1', 'copper lantern meadow violin')
    other.click('#lk-go')
    until(other, lambda q: not locked(q))
    other.evaluate('location.hash="#/me"')
    check('explains when it cannot', [other.is_visible('#pk-on'), 'Not available' in other.inner_text('#pk-m')], [False, True])
    other.click('#cpb')
    other.fill('#cp-o', 'copper lantern meadow violin')
    other.fill('#cp-n', t.PHRASE)
    other.fill('#cp-n2', t.PHRASE)
    other.click('#cp-s')
    until(page, lambda q: locked(q))
    check('a passphrase changed elsewhere ends it', [locked(), page.is_visible('#lk-pk'), saved()], [True, False, None])
    other_context.close()
    t.unlock()

    # turning off, losing the passkey, signing out
    turn_on(page)
    finish(page)
    page.click('#pk-off')
    page.click('#pk-off')
    check('turned off', [saved(), page.is_visible('#pk-on')], [None, True])
    tap('#lockb')
    check('and not offered', page.is_visible('#lk-pk'), False)
    t.unlock()
    turn_on(page)
    finish(page)
    device.lose_keys()
    tap('#lockb')
    page.click('#lk-pk')
    page.wait_for_timeout(1500)
    check('passkey deleted from the phone', locked(), True)
    t.unlock()

    # cancelling and locking while it is being set up
    t.view('me', 'mp-ac')
    page.click('#pk-off')
    page.click('#pk-off')
    turn_on(page)
    check('the next button has the focus', page.evaluate('document.activeElement.id'), 'pk-go')
    device.cdp.send('WebAuthn.setAutomaticPresenceSimulation', {'authenticatorId': device.id, 'enabled': False})
    page.click('#pk-go')
    page.wait_for_timeout(300)
    page.click('#pk-c')
    page.wait_for_timeout(200)
    device.cdp.send('WebAuthn.setAutomaticPresenceSimulation', {'authenticatorId': device.id, 'enabled': True})
    page.wait_for_timeout(800)
    check('cancelled for real', [saved(), page.is_visible('#pk-on')], [None, True])
    turn_on(page)
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(300)
    check('locking stops the setup', [page.is_visible('#pk'), text('#pk-go'), saved()], [False, 'Continue', None])
    t.unlock()
    turn_on(page)
    finish(page)
    check('on again', saved() is not None)
    tap('#lockb')
    device.recognises(False)  # last on this device: the pretend one stops for good after a few refusals
    tap_unlock()
    check('someone else stays out', [locked(), 'passphrase' in text('#lk-err')], [True, True])
    t.unlock()
    t.view('me', 'mp-ac')
    page.click('#sob')
    page.click('#sob')
    page.wait_for_selector('#au-e')
    check('signing out removes it', saved(), None)

    # a device whose passkeys give no secret
    plain_context = t.browser.new_context()
    plain = plain_context.new_page()
    Device(plain, prf=False)
    plain.goto(page.url.split('#')[0])
    plain.wait_for_selector('#au-e')
    plain.fill('#au-e', EMAIL)
    plain.fill('#au-p', t.SIGN)
    plain.click('#au-go')
    plain.wait_for_selector('#lk-p1', state='visible')
    plain.fill('#lk-p1', t.PHRASE)
    plain.click('#lk-go')
    until(plain, lambda q: not locked(q))
    plain.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    turn_on(plain)
    plain.click('#pk-go')
    plain.wait_for_timeout(1000)
    check('says so when the device is not able', ['can’t do this yet' in plain.inner_text('#pk-e'), saved(plain)], [True, None])


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.browser = browser
    suite.run(steps)
