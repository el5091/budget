"""Getting in with an emailed code, invitations, changing the password or email, deleting the account, storage limits."""
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, WEB, Suite, serve

SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
NEW = 'copper lantern walrus thimble'


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def code(email):
    return ask('/codes')[email]['code']


def steps(t):
    page, check, text, tap = t.page, t.check, t.text, t.tap
    error = lambda p=page: p.inner_text('#au-err')
    said = lambda p=page: p.inner_text('#lk-msg')

    def device(email=None, password=None, **options):
        context = page.context.browser.new_context(viewport={'width': 390, 'height': 844}, **options)
        context.set_default_timeout(6000)
        context.clock.set_fixed_time('2026-12-24T12:00:00')
        p = context.new_page()
        p.on('pageerror', lambda e: t.errors.append(str(e)[:200]))
        p.goto(WEB)
        p.wait_for_selector('#au-e')
        if email:
            p.fill('#au-e', email)
            p.fill('#au-p', password)
            p.click('#au-go')
            p.wait_for_selector('#lk-p1')
        return p

    def open_budget(p, phrase=t.PHRASE):
        p.fill('#lk-p1', phrase)
        p.click('#lk-go')
        p.wait_for_selector('#lock', state='hidden')
        p.wait_for_timeout(500)

    def submit(p, wait=700):
        p.click('#au-go')
        p.wait_for_timeout(wait)

    t.visit('2026-12-24')
    check('nothing left behind on a new device', page.is_visible('#au-rm'), False)
    t.sign_up('ann@example.com')
    t.add_account('Checking', 'checking', '500')
    page.wait_for_timeout(1500)

    # forgot the password, on a phone that closes the app while the email is read
    phone = device()
    phone.click('text=Forgot your password?')
    check('only asks for the email', [phone.is_visible('#au-p'), phone.is_visible('#au-c')], [False, False])
    submit(phone)
    check('needs an email', error(phone), 'Enter your email.')
    phone.fill('#au-e', 'nobody@example.com')
    submit(phone)
    unknown = said(phone)
    phone.click('text=Send a new code')
    phone.fill('#au-e', 'ann@example.com')
    submit(phone)
    check('does not tell who has an account', said(phone), unknown)
    check('asks for the code', [phone.is_visible('#au-c'), phone.is_visible('#au-p'), phone.evaluate('document.activeElement.id')], [True, True, 'au-c'])
    phone.reload()
    phone.wait_for_selector('#au-c')
    check('still there after the app was closed', phone.input_value('#au-e'), 'ann@example.com')
    phone.fill('#au-c', '000000')
    phone.fill('#au-p', 'short')
    submit(phone)
    check('new password is checked first', error(phone), 'Use at least 12 characters.')
    phone.fill('#au-p', t.SIGN)
    submit(phone)
    check('wrong code', error(phone), 'That code is not right, or it has expired.')
    right = code('ann@example.com')
    phone.fill('#au-c', f' {right[:3]} {right[3:]} ')
    submit(phone)
    check('same password as before', error(phone), 'That is already your password. Choose a new one.')
    phone.fill('#au-p', NEW)
    if SHOTS:
        phone.screenshot(path=f'{SHOTS}/reset-390.png', full_page=True)
    submit(phone, 1200)
    check('signed in, though the code was used up by then', phone.is_visible('#lk-p1'))
    phone.fill('#lk-p1', NEW)
    phone.click('#lk-go')
    phone.wait_for_timeout(1500)
    check('says which password this is', 'opens with your passphrase' in phone.inner_text('#lk-err'))
    open_budget(phone)
    check('same budget', phone.evaluate("document.querySelector('#k-nw').textContent"), '$500')

    # the first device
    page.wait_for_selector('#au-e')
    check('signed out elsewhere', [said().startswith('You were signed out'), 'ann@example.com' in text('#au-rmt')], [True, True])
    check('and nothing shows', page.evaluate("document.querySelectorAll('.card').length"), 0)
    page.fill('#au-e', 'ann@example.com')
    page.fill('#au-p', t.SIGN)
    submit(page)
    check('old password is refused', error(), 'That email or password is not right.')
    page.fill('#au-p', NEW)
    submit(page, 1500)
    if page.is_visible('#lk-p1'):
        t.unlock()
    check('back in', page.is_visible('#lock'), False)

    # changing the password
    t.view('me')
    tap('#me-pw')
    page.fill('#my-p', NEW)
    check('emptied as it closes, not a moment later', page.evaluate("(document.querySelector('#my-x').click(), document.querySelector('#my-p').value)"), '')
    tap('#me-pw')
    check('its own words', [text('#my-h'), page.is_visible('#my-m'), page.is_visible('#my-c1')], ['Change account password', False, False])
    page.fill('#my-p', NEW)
    page.fill('#my-n', t.PHRASE)
    tap('#my-go', 1500)
    check('never the passphrase', text('#my-er').startswith('That is your passphrase'))
    page.fill('#my-p', 'something else')
    page.fill('#my-n', t.SIGN)
    tap('#my-go', 1500)
    check('needs the current one', text('#my-er'), 'That account password is not right.')
    page.fill('#my-p', NEW)
    page.press('#my-n', 'Enter')
    page.wait_for_selector('#my', state='hidden')
    check('changed', 'Password changed' in text('#toast'))
    check('boxes are emptied', [page.input_value('#my-p'), page.input_value('#my-n')], ['', ''])
    page.wait_for_timeout(1800)
    check('this device stays in', page.is_visible('#lock'), False)
    phone.wait_for_selector('#au-e')
    check('the other one does not', said(phone).startswith('You were signed out'))

    # removing what is left on a device
    phone.click('#au-rmb')
    phone.wait_for_timeout(200)
    check('asks twice', phone.inner_text('#au-rmb').startswith('Changes not synced'))
    phone.click('#au-rmb')
    phone.wait_for_timeout(700)
    left = phone.evaluate("(async()=>[(await indexedDB.databases()).map(d=>d.name).filter(n=>n.startsWith('bt-sync')).length,Object.keys(localStorage).filter(k=>/vault|last-user|passkey/.test(k)).length])()")
    check('nothing left', [left, phone.is_visible('#au-rm')], [[0, 0], False])

    # changing the email
    ask('/signup', {'email': 'taken@example.com', 'pw': 'x'})
    tap('#me-ml')
    for value, want in (('nonsense', 'Enter the new email.'), ('Ann@example.com', 'That is already your email.')):
        page.fill('#my-m', value)
        page.fill('#my-p', t.SIGN)
        tap('#my-go', 500)
        check(f'refuses {value}', text('#my-er'), want)
    page.fill('#my-m', 'taken@example.com')
    tap('#my-go', 700)
    check('refuses one in use', text('#my-er'), 'That email already has an account.')
    page.fill('#my-m', 'ann.new@example.com')
    tap('#my-go', 700)
    check('two codes', [text('#my-c1n'), text('#my-c2n')], ['Code sent to ann@example.com', 'Code sent to ann.new@example.com'])
    t.fits('#my,#my p,#my label,#my button', 'codes')
    tap('#my-x')
    page.reload()
    page.wait_for_selector('#lock', state='hidden')
    page.wait_for_timeout(700)
    t.view('me')
    tap('#me-ml')
    check('can be finished later', page.is_visible('#my-c1'))
    tap('#my-go')
    check('needs both', text('#my-er'), 'Enter both codes.')
    page.fill('#my-c1', code('ann@example.com'))
    page.fill('#my-c2', '1')
    tap('#my-go', 700)
    check('a wrong new address uses up nothing', [text('#my-er'), page.is_visible('#my-c1'), page.is_visible('#my-c2')], ['That code is not right, or it has expired.', True, True])
    page.fill('#my-c1', '1')
    page.fill('#my-c2', code('ann.new@example.com'))
    tap('#my-go', 700)
    check('first accepted, second wrong', [text('#my-er'), page.is_visible('#my-c1'), page.is_visible('#my-c2')], ['That code is not right, or it has expired.', True, False])
    check('not changed yet', text('#me-em'), 'ann@example.com')
    page.fill('#my-c1', code('ann@example.com'))
    tap('#my-go', 700)
    check('changed email', [text('#me-em'), page.is_visible('#my')], ['ann.new@example.com', False])
    tap('#me-ml')
    check('starts afresh next time', page.is_visible('#my-m'))
    tap('#my-x')
    t.add_account('Savings', 'savings', '100')
    page.wait_for_timeout(1200)
    check('still syncing', text('#me-sy'), 'Encrypted · synced')

    # storage limit
    ask('/room', {'room': 3})
    t.add_account('Too much', 'cash', '1')
    page.wait_for_timeout(1200)
    check('says it is full', text('#me-sy'), 'Not synced — your online storage is full')
    ask('/room')

    # sizes
    t.view('me')
    t.fits('#me .set,#me p,#me button', 'account')
    for button, name in (('#me-pw', 'password'), ('#me-ml', 'email'), ('#me-del', 'delete')):
        tap(button)
        t.fits('#my,#my p,#my label,#my button', name)
        tap('#my-x')

    # locking
    tap('#me-del')
    page.fill('#my-p', t.SIGN)
    tap('#lockb')
    check('locking empties it', [page.is_visible('#my'), page.input_value('#my-p'), text('#my-t')], [False, '', ''])
    t.unlock()

    # deleting
    other = device('ann.new@example.com', t.SIGN)
    open_budget(other)
    uid = next(r['uid'] for r in ask('/dump') if r['coll'] == 'acct')
    t.view('me')
    tap('#me-del')
    page.fill('#my-p', 'not it')
    tap('#my-go', 700)
    check('needs the password', [text('#my-er'), len([r for r in ask('/dump') if r['uid'] == uid]) > 0], ['That account password is not right.', True])
    page.fill('#my-p', t.SIGN)
    page.evaluate("document.querySelector('#my-go').click();document.querySelector('#my-x').click()")
    page.wait_for_timeout(1000)
    check('Cancel stops it', [len([r for r in ask('/dump') if r['uid'] == uid]) > 0, page.is_visible('#lock')], [True, False])
    tap('#me-del')
    page.fill('#my-p', t.SIGN)
    t.lose_answer('/delete')
    tap('#my-go', 1200)
    page.wait_for_selector('#au-e')
    page.wait_for_timeout(500)
    check('nothing on the server', len([r for r in ask('/dump') if r['uid'] == uid]), 0)
    left = page.evaluate("(async()=>[(await indexedDB.databases()).map(d=>d.name).filter(n=>n.startsWith('bt-sync')).length,Object.keys(localStorage).filter(k=>/vault|last-user|passkey|email-change/.test(k)).length])()")
    check('nor on the device', [left, page.is_visible('#au-rm')], [[0, 0], False])
    page.fill('#au-e', 'ann.new@example.com')
    page.fill('#au-p', t.SIGN)
    submit(page)
    check('cannot sign in', error(), 'That email or password is not right.')
    other.wait_for_selector('#au-e')
    check('the other device can clean up', other.is_visible('#au-rmb'))

    # invitations
    ask('/invite', {'email': 'bob@example.com'})
    guest = device(color_scheme='dark')
    guest.context.add_init_script("Object.defineProperty(window,'BT_CONFIG',{value:{inviteOnly:true,accountsReady:true}})")
    guest.reload()
    guest.wait_for_selector('#au-e')
    check('no open sign-up', guest.locator('text=New here').count(), 0)
    guest.click('text=I have an invitation')
    check('terms are shown', guest.is_visible('#au-tm'))
    guest.fill('#au-e', 'bob@example.com')
    guest.fill('#au-c', code('bob@example.com'))
    guest.fill('#au-p', NEW)
    for width in (320, 390):
        guest.set_viewport_size({'width': width, 'height': 844})
        check(f'invitation fits {width}', guest.evaluate("[...document.querySelectorAll('#lock,#lock *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>innerWidth).length"), 0)
        if SHOTS:
            guest.screenshot(path=f'{SHOTS}/invite-{width}.png')
    submit(guest, 1000)
    check('next, a passphrase', guest.is_visible('#lk-p2'))
    guest.fill('#lk-p1', NEW)
    guest.fill('#lk-p2', NEW)
    guest.click('#lk-go')
    guest.wait_for_timeout(400)
    check('not the same one', guest.inner_text('#lk-err'), 'Use something different from your account password.')

    # before the server is set up for all this (README step 9), nothing offers what would fail
    early = device()
    early.context.add_init_script("Object.defineProperty(window,'BT_CONFIG',{value:{inviteOnly:true}})")
    early.reload()
    early.wait_for_selector('#au-e')
    shown = lambda *ids: [i for i in ids if early.locator(i).is_visible()]
    check('only signing in at first', shown('#au-go', '#au-sw', '#au-sw2', '#au-legal'), ['#au-go'])
    ask('/signup', {'email': 'eve@example.com', 'pw': t.SIGN})
    early.fill('#au-e', 'eve@example.com')
    early.fill('#au-p', t.SIGN)
    submit(early, 1000)
    early.fill('#lk-p1', t.PHRASE)
    early.fill('#lk-p2', t.PHRASE)
    early.click('#lk-go')
    early.wait_for_selector('#lock', state='hidden')
    early.wait_for_timeout(500)
    early.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());location.hash='#/me'")
    early.wait_for_timeout(300)
    check('and only the password can be changed', shown('#me-pw', '#me-ml', '#me-del', '#me-legal', '#clear'), ['#me-pw', '#clear'])
    if SHOTS:
        early.screenshot(path=f'{SHOTS}/me-early.png', full_page=True)

    # the privacy page
    legal = page.context.new_page()
    legal.on('console', lambda m: t.errors.append(m.text[:200]) if m.type == 'error' else None)
    for width, scheme in ((320, 'dark'), (390, 'light'), (1280, 'light')):
        legal.set_viewport_size({'width': width, 'height': 844})
        legal.emulate_media(color_scheme=scheme)
        legal.goto(WEB + 'privacy.html')
        check(f'privacy page fits {width}', legal.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        if SHOTS:
            legal.screenshot(path=f'{SHOTS}/privacy-{width}.png', full_page=True)
    check('no scripts on it', legal.locator('script').count(), 0)


with sync_playwright() as p:
    serve()
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), SHOTS).run(steps)
