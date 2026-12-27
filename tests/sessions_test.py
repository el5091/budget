"""Accounts when things go wrong: two people in one browser, lost answers, a stolen device, interrupted steps."""
import json
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, WEB, Suite, serve

NEW = 'copper lantern walrus thimble'


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


code = lambda email: ask('/codes')[email]['code']
rows = lambda uid, coll='acct': [r['id'] for r in ask('/dump') if r['uid'] == uid and r['coll'] == coll and not r['deleted']]


def steps(t):
    check, browser = t.check, t.page.context.browser

    def person(email=None):
        """A device of its own, signed up if there is an email."""
        context = browser.new_context(viewport={'width': 1000, 'height': 800})
        s = Suite(context)
        s.errors = t.errors
        s.page.on('pageerror', lambda e: t.errors.append(str(e)[:200]))
        s.visit('2026-12-24')
        if email:
            s.sign_up(email)
            s.add_account('Checking', 'checking', '500')
            s.page.wait_for_timeout(800)
        return s

    def sign_in(page, email, password):
        page.fill('#au-e', email)
        page.fill('#au-p', password)
        page.click('#au-go')
        page.wait_for_selector('#au-e', state='hidden')
        page.wait_for_timeout(1200)

    # two people in one browser
    ann = person('ann@example.com')
    ask('/signup', {'email': 'bob@example.com', 'pw': t.SIGN})
    tab = ann.context.new_page()
    tab.goto(WEB)
    tab.wait_for_timeout(1500)
    # Bob's tab still shows the sign-in screen from before Ann signed in
    ann.page.evaluate("""async([api,pw])=>{const r=await fetch(api+'/signin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'bob@example.com',pw})});
      const s=await r.json();localStorage.setItem('mock-session',JSON.stringify(s))}""", [API, t.SIGN])
    tab.close()
    ann.page.wait_for_timeout(200)
    other = ann.context.new_page()
    other.goto(WEB)
    other.wait_for_selector('#lk-p2')
    other.evaluate("localStorage.setItem('mock-session',localStorage.getItem('mock-session')+' ')")
    ann.page.wait_for_selector('#lk-p2')
    check('the first tab lets go of her budget', ann.text('#who'), 'bob@example.com')
    check('nothing of hers went to Bob', [len(rows('u0')), rows('u1'), rows('u1', 'vault')], [1, [], []])
    other.close()
    ann.tap('#lk-so')
    ann.tap('#lk-so', 1200)
    ann.page.wait_for_selector('#au-e')
    sign_in(ann.page, 'ann@example.com', t.SIGN)
    if ann.page.is_visible('#lk-p1'):
        ann.unlock()
    check('her budget still opens', ann.text('#k-nw'), '$500')

    # a device signed out from elsewhere
    phone = person()
    sign_in(phone.page, 'ann@example.com', t.SIGN)
    phone.unlock()
    phone.context.set_offline(True)
    phone.add_account('Made offline', 'cash', '20')
    ann.view('me')
    ann.tap('#me-pw')
    ann.page.fill('#my-p', t.SIGN)
    ann.page.fill('#my-n', NEW)
    ann.tap('#my-go', 1500)
    phone.context.set_offline(False)
    phone.page.wait_for_selector('#au-e')
    phone.context.set_offline(True)
    phone.page.reload()
    phone.page.wait_for_timeout(1500)
    check('does not open offline either', [phone.page.is_visible('#au-e'), phone.text('#lk-msg').startswith('You were signed out')], [True, True])
    phone.context.set_offline(False)
    sign_in(phone.page, 'ann@example.com', NEW)
    check('and asks for the passphrase again', phone.page.is_visible('#lk-p1'))
    phone.unlock()
    phone.page.wait_for_timeout(2000)
    check('what it had not sent is not lost', [phone.text('#k-nw'), len(rows('u0'))], ['$520', 2])

    # a session that cannot be checked is not a session that ended
    ann.context.add_init_script("let r;Object.defineProperty(window,'BT_REMOTE',{get:()=>r,set:v=>{r=v;if(sessionStorage.flaky)r.session=async()=>{throw new Error('timeout')}}})")
    ann.page.evaluate("sessionStorage.flaky=1")
    ann.page.reload()
    ann.page.wait_for_timeout(1500)
    check('opens what is on the device', [ann.page.is_visible('#au-e'), ann.text('#k-nw')], [False, '$520'])
    ann.page.evaluate("delete sessionStorage.flaky")

    # email changed on another device, and lost answers on the way
    def change_email(to):
        ann.view('me')
        ann.tap('#me-ml')
        ann.page.fill('#my-p', NEW)
        ann.page.fill('#my-m', to)
        ann.tap('#my-go', 700)
        ann.page.fill('#my-c1', code(ann.text('#me-em')))
        ann.page.fill('#my-c2', code(to))

    ann.page.reload()
    ann.page.wait_for_timeout(1500)
    if ann.page.is_visible('#lk-p1'):
        ann.unlock()
    change_email('ann2@example.com')
    ann.lose_answer('/verify')
    ann.tap('#my-go', 900)
    check('says no answer came', ann.text('#my-er').startswith('No answer'))
    ann.tap('#my-go', 900)
    check('first answer lost, still done', [ann.text('#me-em'), ann.page.is_visible('#my')], ['ann2@example.com', False])
    phone.view('me')
    phone.tap('#me-pw')
    phone.page.fill('#my-p', NEW)
    phone.page.fill('#my-n', t.SIGN)
    phone.tap('#my-go', 1800)
    check('right password, though the email changed elsewhere', 'Password changed' in phone.text('#toast'))

    # one code only, when the server is set up that way
    ask('/onecode', {'on': True})
    ann.page.wait_for_selector('#au-e')
    sign_in(ann.page, 'ann2@example.com', t.SIGN)
    ann.unlock()
    ann.view('me')
    ann.tap('#me-ml')
    ann.page.fill('#my-p', t.SIGN)
    ann.page.fill('#my-m', 'mistyped@example.com')
    ann.tap('#my-go', 700)
    ann.page.fill('#my-c1', code('ann2@example.com'))
    ann.page.fill('#my-c2', '1')
    ann.tap('#my-go', 700)
    check('never to an address that got no code', ann.text('#me-em'), 'ann2@example.com')
    ask('/onecode', {'on': False})

    # calling it off
    ann.tap('#my-re')
    ann.page.fill('#my-p', t.SIGN)
    ann.page.fill('#my-m', 'later@example.com')
    ann.page.evaluate("document.querySelector('#my-go').click();document.querySelector('#my-x').click();document.querySelector('#lockb').click()")
    ann.page.wait_for_timeout(1000)
    check('nothing opens over the lock screen', [ann.page.is_visible('#my'), ann.text('#my-t') + ann.text('#my-c2n'), 'later@example.com' in ask('/codes')], [False, '', False])
    ann.unlock()

    # an entry that is too long does not hold up the rest
    ask('/longest', {'of': 1500})
    ann.add_account('x' * 1800, 'cash', '1')
    before = len(rows('u0'))
    ann.add_account('Short', 'cash', '2')
    ann.page.wait_for_timeout(1500)
    ann.view('me')
    check('the rest arrives', [len(rows('u0')) - before, ann.text('#me-sy')], [1, '1 entry is too long to sync. Shorten the text.'])
    ask('/longest')
    check('boxes have a limit', ann.page.evaluate("(()=>{const b=document.querySelector('#e-desc');b.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));return b.maxLength})()"), 2000)

    # invited, but interrupted before the password was saved
    ask('/invite', {'email': 'cat@example.com'})
    cat = person()
    cat.context.add_init_script("Object.defineProperty(window,'BT_CONFIG',{value:{inviteOnly:true,accountsReady:true}})")
    cat.page.reload()
    cat.page.click('text=I have an invitation')
    cat.page.fill('#au-e', 'cat@example.com')
    cat.page.fill('#au-c', code('cat@example.com'))
    cat.page.fill('#au-p', NEW)
    cat.page.route('**/password', lambda route: route.abort())
    cat.page.click('#au-go')
    cat.page.wait_for_timeout(700)
    check('the code is not asked for twice', [cat.page.is_visible('#au-c'), cat.text('#au-err').startswith('No answer')], [False, True])
    cat.page.unroute('**/password')
    cat.page.reload()
    cat.page.wait_for_selector('#au-p')
    check('asked for a password first', [cat.text('#lk-msg').startswith('Your code worked'), cat.page.is_visible('#au-e'), cat.page.is_visible('#lk-p2')], [True, False, False])
    cat.page.fill('#au-p', NEW)
    cat.lose_answer('/password')
    for _ in range(3):  # the first answer gets lost: saved, but it does not know
        cat.page.click('#au-go')
        cat.page.wait_for_timeout(700)
        if cat.page.is_visible('#lk-p2'):
            break
    check('then on to the passphrase', cat.page.is_visible('#lk-p2'))
    cat.tap('#lk-so')
    cat.tap('#lk-so', 1200)
    sign_in(cat.page, 'cat@example.com', NEW)
    check('and the password works', cat.page.is_visible('#lk-p2'))
    check('signing out leaves no settings', cat.page.evaluate("Object.keys(localStorage).filter(k=>/bt-(lock|vault|passkey)/.test(k)).length"), 0)


with sync_playwright() as p:
    serve()
    browser = p.chromium.launch()
    Suite(browser.new_context()).run(steps)
