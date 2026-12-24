"""The recovery key: making one, opening a forgotten budget with it, and everything that must not work."""
import json
import sys
import urllib.request
from playwright.sync_api import sync_playwright
from harness import API, Suite, serve

serve()
EMAIL = 'forgot@example.com'
NEW = 'copper lantern meadow violin'


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    dump = lambda: json.loads(urllib.request.urlopen(API + '/dump').read())
    row = lambda: next((r['data'] for r in dump() if r['id'] == 'recovery'), None)
    locked = lambda p=page: p.evaluate("!document.querySelector('#lock').hidden")
    until = lambda p, test: next((True for _ in range(80) if test(p) or p.wait_for_timeout(100)), False)

    def make(phrase=None):
        t.view('me')
        page.click('#rk-on')
        page.fill('#rk-p', phrase or t.PHRASE)
        page.click('#rk-go')
        until(page, lambda p: p.is_visible('#rk-k') or p.inner_text('#rk-e'))
        return text('#rk-k')

    def turn_on(key):
        page.fill('#rk-c', key[-4:].lower())
        page.click('#rk-go')
        page.wait_for_selector('#rk', state='hidden')
        page.wait_for_timeout(700)

    def recover(p, key, phrase=NEW, again=None):
        p.fill('#lk-r', key)
        p.fill('#lk-p1', phrase)
        p.fill('#lk-p2', again or phrase)
        p.click('#lk-go')
        until(p, lambda q: not locked(q) or q.inner_text('#lk-err'))
        p.wait_for_timeout(500)

    def sign_in():
        p = t.browser.new_context(viewport={'width': 390, 'height': 844}).new_page()
        p.on('pageerror', lambda e: t.errors.append(str(e)[:200]))
        p.goto(page.url.split('#')[0])
        p.wait_for_selector('#au-e')
        p.fill('#au-e', EMAIL)
        p.fill('#au-p', t.SIGN)
        p.click('#au-go')
        p.wait_for_selector('#au-f', state='hidden')
        p.wait_for_timeout(1000)
        return p

    t.visit('2026-12-24')
    t.sign_up(EMAIL)
    t.add_account('Checking', 'checking', '5000')
    t.view('overview')
    check('checklist asks for one', 'Save a recovery key' in text('#chk-l'))
    t.view('me')
    check('says what is at stake', ['lost for good' in text('#rk-m'), page.is_visible('#rk-off')], [True, False])
    tap('#lockb')
    check('no key, no button', page.is_visible('#lk-rec'), False)
    t.unlock()

    check('needs the passphrase', [make('not my passphrase'), text('#rk-e')], ['', 'That passphrase did not work.'])
    page.click('#rk-x')
    first = make()
    check('shows a key', [len(first), first.count('-'), page.is_visible('#rk-1')], [34, 6, False])
    if t.shots:
        page.locator('#rk').screenshot(path=f'{t.shots}/key.png')
        page.set_viewport_size({'width': 320, 'height': 640})
        page.locator('#rk').screenshot(path=f'{t.shots}/key320.png')
        page.set_viewport_size({'width': 1280, 'height': 900})
    page.click('#rk-x')
    page.wait_for_timeout(500)
    check('closing keeps nothing', [row(), text('#rk-k')], [None, ''])
    first = make()
    page.fill('#rk-c', 'ZZZZ')
    page.click('#rk-go')
    check('must show it was saved', [text('#rk-e'), row()], ['That does not match the end of the key above.', None])
    with page.expect_download() as download:
        page.click('#rk-sv')
    saved = open(download.value.path(), encoding='utf-8').read()
    check('file has the key', [first in saved, download.value.suggested_filename], [True, 'budget-recovery-key.txt'])
    turn_on(first)
    check('on', [text('#rk-m').startswith('Made Dec 24, 2026.'), page.is_visible('#rk-off')], [True, True])
    check('ticked off', 'Save a recovery key — done' in text('#chk-l'))
    server = json.dumps(dump())
    check('server never sees the key', [first in server, first.replace('-', '') in server, sorted(row())], [False, False, ['at', 'check', 'salt', 'v', 'wk']])

    # forgotten, on another device
    other = sign_in()
    check('offered on any device', other.is_visible('#lk-rec'))
    other.click('#lk-rec')
    check('asks for the key and a new passphrase', [other.is_visible('#lk-r'), other.is_visible('#lk-p2'), other.inner_text('#lk-ln'), other.is_visible('#lk-p1-sg'), other.is_visible('#lk-rec')], [True, True, 'New passphrase', True, False])
    if t.shots:
        other.screenshot(path=f'{t.shots}/recover.png')
    recover(other, first[:-1])
    check('too short', 'This has 27' in other.inner_text('#lk-err'))
    recover(other, first[:-1] + ('A' if first[-1] != 'A' else 'B'))
    check('typing mistake', 'not right' in other.inner_text('#lk-err'))
    recover(other, first, 'password')
    check('weak passphrase refused', 'at least 12' in other.inner_text('#lk-err').lower())
    recover(other, first, NEW, 'something else entirely')
    check('typed twice', 'do not match' in other.inner_text('#lk-err'))
    other.click('#lk-back')
    check('back', [other.is_visible('#lk-r'), other.inner_text('#lk-go'), other.input_value('#lk-p1')], [False, 'Unlock', ''])
    other.click('#lk-rec')
    check('nothing left in the boxes', [other.input_value('#lk-r'), other.input_value('#lk-p1')], ['', ''])
    recover(other, first.lower().replace('-', ' '))
    check('opens', [locked(other), other.locator('.card').count()], [False, 1])
    until(page, locked)
    check('the first device asks again', locked())
    page.fill('#lk-p1', t.PHRASE)
    page.click('#lk-go')
    until(page, lambda p: p.inner_text('#lk-err'))
    check('old passphrase is over', locked())
    t.PHRASE = NEW
    t.unlock()
    check('new one works', locked(), False)

    # a new key ends the old one; another budget's key opens nothing
    second = make()
    turn_on(second)
    tap('#lockb')
    page.click('#lk-rec')
    recover(page, first)
    check('replaced key refused', [locked(), 'does not open this budget' in text('#lk-err')], [True, True])
    page.click('#lk-back')
    t.unlock()

    # a backup opens with it, also in a brand-new account
    t.view('me')
    page.click('#bkb')
    page.click('#bk-cp')
    backup = page.input_value('#bk-x')
    page.click('#bk-c')
    stranger = t.browser.new_context().new_page()
    stranger.goto(page.url.split('#')[0])
    stranger.click('#au-sw')
    stranger.fill('#au-e', 'fresh@example.com')
    stranger.fill('#au-p', t.SIGN)
    stranger.click('#au-go')
    stranger.wait_for_selector('#lk-p2')
    stranger.fill('#lk-p1', 'maple tugboat crimson fern')
    stranger.fill('#lk-p2', 'maple tugboat crimson fern')
    stranger.click('#lk-go')
    stranger.wait_for_selector('#su-go')
    stranger.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    stranger.evaluate("document.querySelector('#bkb').click()")
    stranger.fill('#bk-t', backup)
    stranger.fill('#bk-p', first)
    stranger.click('#bk-r')
    until(stranger, lambda p: p.inner_text('#bk-e'))
    check('old key does not open the backup', stranger.is_visible('#bk'))
    stranger.fill('#bk-p', second)
    stranger.click('#bk-r')
    stranger.wait_for_selector('#bk', state='hidden')
    check('the key does', stranger.locator('.card').count(), 1)

    # the passphrase's record is lost: the recovery key repairs it
    uid = next(r['uid'] for r in dump() if r['id'] == 'recovery')
    urllib.request.urlopen(urllib.request.Request(API + '/upsert', json.dumps({'uid': uid, 'rows': [{'coll': 'vault', 'id': 'meta', 'data': None, 'deleted': True}]}).encode(), {'content-type': 'application/json'}))
    third = sign_in()
    check('offered when the key record is missing', [third.is_visible('#lk-rec'), third.is_visible('#lk-p1')], [True, False])
    third.click('#lk-rec')
    recover(third, second)
    check('repaired', [locked(third), third.locator('.card').count()], [False, 1])
    until(page, locked)
    t.unlock()

    # removing, and erasing everything
    t.view('me')
    page.click('#rk-off')
    page.click('#rk-off')
    page.wait_for_timeout(800)
    check('removed', [row(), page.is_visible('#rk-off')], [None, False])
    turn_on(make())
    check('and back', row() is not None)
    page.click('#rk-on')
    page.fill('#rk-p', NEW)
    page.click('#rk-go')
    page.wait_for_selector('#rk-k')
    tap('#lockb')
    check('locking hides a new key', [text('#rk-k'), page.is_visible('#rk')], ['', False])
    t.fits('#lock .in,#lock button,#lock p', 'lock')
    page.click('#lk-rec')
    t.fits('#lock .in,#lock button,#lock p,#lock input', 'recover')
    page.click('#lk-back')
    page.click('#lk-reset')
    page.click('#lk-reset')
    page.wait_for_selector('#lk-p2')
    page.wait_for_timeout(800)
    check('erasing removes it', [row(), page.is_visible('#lk-rec')], [None, False])


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.browser = browser
    suite.run(steps)
