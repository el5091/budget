"""The two-question start, and asking for the recovery key once there is something to lose."""
import json
import sys
import urllib.request
from playwright.sync_api import sync_playwright
from harness import API, WEB, Suite, serve

serve()
DAY = '2027-01-04'


def dump():
    return json.loads(urllib.request.urlopen(API + '/dump').read())


def rows(t):
    """What the server holds for the person of this page."""
    uid = t.page.evaluate("JSON.parse(localStorage['bt-last-user']).uid")
    return [r for r in dump() if r['uid'] == uid and r.get('data')]


def create(t, email, day=DAY):
    """As a new person does it, up to the first question."""
    page = t.page
    t.visit(day)
    page.click('#au-sw')
    page.fill('#au-e', email)
    page.fill('#au-p', t.SIGN)
    page.click('#au-go')
    page.wait_for_selector('#lk-p2')
    t.warning = t.text('#lk-msg')
    page.fill('#lk-p1', t.PHRASE)
    page.fill('#lk-p2', t.PHRASE)
    page.click('#lk-go')
    page.wait_for_selector('#su[open]')


def answer_both(t, balance='2500', pay='2000', payday='2027-01-15'):
    page = t.page
    page.fill('#su-bal', balance)
    page.click('#su-go')
    page.fill('#su-net', pay)
    page.fill('#su-next', payday)
    page.click('#su-go')
    page.wait_for_selector('#su', state='hidden')
    page.wait_for_timeout(900)


def spend(t, name, amount='5.00'):
    page = t.page
    t.tap('#nv-add', 80)
    page.fill('#e-desc', name)
    page.fill('#e-amt', amount)
    t.tap('#e-go', 500)


def device(t, email=None, day=DAY):
    """Another device of the same person, signed in and unlocked."""
    other = Suite(t.browser.new_context(viewport={'width': 390, 'height': 844}))
    other.errors = t.errors
    other.visit(day)
    page = other.page
    page.fill('#au-e', email)
    page.fill('#au-p', t.SIGN)
    page.click('#au-go')
    page.wait_for_selector('#lk-p1', state='visible')
    page.wait_for_timeout(500)
    other.unlock()
    return other


def two_questions(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'start@example.com')
    check('the passphrase screen says what is at stake', ['Nobody can reset' in t.warning, 'lost for good' in t.warning, 'recovery key' in t.warning], [True] * 3)
    check('first question', [text('#su-n'), text('#su-h'), page.locator('#su input').count()], ['Question 1 of 2', 'How much is in the account you spend from?', 1])
    check('a backup can be restored instead', page.is_visible('#su [data-su=restore]'))
    t.fits('#su,#su *:not(.vh)', 'question-1')
    page.click('#su-go')
    check('needs an answer', text('#su-e').startswith('Enter'))
    page.fill('#su-bal', '=2000+500')
    page.press('#su-bal', 'Enter')
    check('second question, a sum and Enter work', [text('#su-n'), text('#su-h')], ['Question 2 of 2', 'When is your next payday?'])
    check('nothing is saved yet', [count('acct'), count('rec')], [0, 0])
    t.fits('#su,#su *:not(.vh)', 'question-2')
    page.click('#su-bk')
    check('Back keeps the answer', page.input_value('#su-bal').startswith('2500'))
    page.click('#su-go')
    page.fill('#su-next', DAY)
    page.click('#su-go')
    check('payday is later than today', text('#su-e').startswith('Pick a date after today'))
    page.fill('#su-next', '2027-01-15')
    page.select_option('#su-freq', 'biweekly')
    page.fill('#su-net', '2000')
    page.click('#su-go')
    page.wait_for_selector('#su', state='hidden')
    page.wait_for_timeout(900)
    check('then the app, with nothing in the way', [page.locator('dialog[open]').count(), page.evaluate('location.hash')], [0, '#/overview'])
    check('and a real number', [text('#sts-a'), text('#sts-n')], ['$2,500', 'until payday, Jan 15, about $227 a day'])
    check('one account and one paycheck', [count('acct'), count('rec'), count('pay')], [1, 1, 0])
    check('no targets saved for them', 'targets' in [r['id'] for r in rows(t)], False)
    check('next: the other accounts', text('#chk-t'), 'Next: Add your savings, cards and loans')
    t.fits('#dash,#chk,#chk *:not(.vh)', 'after-start')

    # someone with one account says so, and only this step goes
    page.click('#chk-hide')
    page.wait_for_timeout(500)
    check('no others', text('#chk-t'), 'Next: Add your first expense')
    t.tap('#undo', 500)
    check('undo', text('#chk-t'), 'Next: Add your savings, cards and loans')
    page.click('#chk-go')
    check('opens the account form', page.is_visible('#f-acct'))
    page.click('#add-x')
    t.add_account('Visa', 'credit', '300')
    check('the card counts at once', [text('#sts-a'), text('#chk-t')], ['$2,200', 'Next: Add your first expense'])
    spend(t, 'Coffee', '4.50')
    check('then the split', text('#chk-t'), 'Next: Choose how to split your pay')
    page.click('#chk-go')
    page.wait_for_timeout(300)
    check('which says it is a start', [page.is_visible('#pl-st'), '50 / 30 / 10 / 10' in text('#pl-st')], [True, True])
    t.fits('#pl-st,#pl-st *', 'plan-start')
    page.click('#pl-keep')
    page.wait_for_timeout(500)
    check('keeping it is enough', [page.is_visible('#pl-st'), 'targets' in [r['id'] for r in rows(t)]], [False, True])
    t.view('overview')
    check('the key is not asked for yet', text('#chk-t'), 'Next: Save a backup')

    t.visit('2027-01-15')
    t.answer()
    check('payday asks how much came in', page.is_visible('#pdc'))


def key_after_five(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    due = lambda: [page.is_visible('#chk'), text('#chk-t') == 'Next: Save a recovery key']
    create(t, 'five@example.com')
    answer_both(t)
    page.click('#chk-hide')
    page.wait_for_timeout(300)
    for n in range(4):
        spend(t, f'Coffee {n}')
    check('not after four', due()[1], False)
    page.click('#chk-hide')  # no more steps to set up
    page.wait_for_timeout(500)
    check('steps put away', page.is_visible('#chk'), False)
    spend(t, 'Coffee again')
    check('asked after five, also when steps were put away', due(), [True, True])
    check('cannot be hidden, and says why', [page.is_visible('#chk-hide'), 'Nobody can reset your passphrase' in text('#chk-w')], [False, True])
    check('one offer at a time', page.evaluate("[...document.querySelectorAll('#ofr > *')].filter(e=>e.getClientRects().length).length"), 1)
    t.fits('#chk,#chk *:not(.vh)', 'key-due')
    page.click('#chk-go')
    check('the window', [page.is_visible('#rk'), text('#rk-x')], [True, 'Not now'])
    page.click('#rk-x')
    page.wait_for_timeout(400)
    check('not now does not lose it', due(), [True, True])
    page.reload()
    page.wait_for_timeout(1800)
    check('nor does a reload', due(), [True, True])
    other = device(t, 'five@example.com')
    check('another device asks too', [other.text('#chk-t'), other.page.is_visible('#chk')], ['Next: Save a recovery key', True])
    check('the server cannot read any of it', any(w in json.dumps(dump()) for w in ('since', 'sample"', '2027-01-04"')), False)

    other.page.click('#chk-go')
    other.page.fill('#rk-p', t.PHRASE)
    other.page.click('#rk-go')
    other.page.wait_for_selector('#rk-k', state='visible')
    other.page.fill('#rk-c', other.text('#rk-k')[-4:])
    other.page.click('#rk-go')
    other.page.wait_for_selector('#rk', state='hidden')
    other.page.wait_for_timeout(1500)
    check('a key ends it there', other.text('#chk-t') == 'Next: Save a recovery key' and other.page.is_visible('#chk'), False)
    page.wait_for_timeout(1500)
    check('and here', page.is_visible('#chk'), False)
    page.reload()
    page.wait_for_timeout(1800)
    check('for good', page.is_visible('#chk'), False)
    t.visit('2027-01-11')
    check('someone with a key gets the other offers', page.is_visible('#wkc'))
    other.context.close()


def key_after_days(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'days@example.com')
    answer_both(t)
    t.visit('2027-01-06')
    check('not after two days', text('#chk-t'), 'Next: Add your savings, cards and loans')
    t.visit('2027-01-07')
    check('after three, before the other steps', [text('#chk-t'), page.is_visible('#chk-hide')], ['Next: Save a recovery key', False])


def skipped(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'skip@example.com')
    page.click('#su-x')
    page.wait_for_timeout(600)
    check('skipped: the questions wait in the line', [count('acct'), text('#chk-t')], [0, 'Next: Add your accounts'])
    t.visit('2027-01-09')
    check('nothing to lose, no key asked', [text('#chk-t'), page.locator('dialog[open]').count()], ['Next: Add your accounts', 0])
    page.click('#chk-go')
    page.fill('#su-bal', '100')
    page.click('#su-go')
    page.click('#su-sk')
    page.wait_for_timeout(700)
    check('payday skipped', [count('acct'), count('rec')], [1, 0])
    check('something to lose now', text('#chk-t'), 'Next: Save a recovery key')


def samples(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'sample@example.com')
    page.click('#su-x')
    page.wait_for_timeout(500)
    t.tap('#sample', 1800)
    check('made-up entries are nothing to lose', text('#chk-t') == 'Next: Save a recovery key' and page.is_visible('#chk'), False)
    for n in range(5):
        spend(t, f'Coffee {n}')
    check('five of your own are', [page.is_visible('#chk'), text('#chk-t')], [True, 'Next: Save a recovery key'])
    t.view('me', 'mp-dt')
    t.tap('#clear', 100)
    t.tap('#clear', 1200)
    t.view('overview')
    check('cleared: back to the start', text('#chk-t'), 'Next: Add your accounts')
    for n in range(5):
        spend(t, f'Tea {n}')
    check('counts from there', text('#chk-t'), 'Next: Save a recovery key')


def halfway(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'half@example.com')
    page.fill('#su-bal', '900')
    page.click('#su-go')
    page.reload()
    page.wait_for_selector('#su[open]')
    check('a reload asks again, nothing doubled', [text('#su-n'), count('acct')], ['Question 1 of 2', 0])

    # both devices are at the questions, and neither hears of the other until it has answered
    other = device(t, 'half@example.com')
    other.page.wait_for_selector('#su[open]')
    other.context.set_offline(True)
    t.context.set_offline(True)
    answer_both(t, '1000', '1500')
    check('works offline', text('#sts-a'), '$1,000')
    answer_both(other, '1100', '1600')
    t.context.set_offline(False)
    page.wait_for_timeout(2500)
    other.context.set_offline(False)
    other.page.wait_for_timeout(3500)
    page.reload()
    page.wait_for_timeout(2000)
    check('still one account and one paycheck', [count('acct'), count('rec')], [1, 1])
    check('the same on both', [text('#sts-a'), other.text('#sts-a')], ['$1,100', '$1,100'])
    for device_ in (t, other):
        device_.view('activity', 'rep') if device_.page.locator('[data-v=activity] .parts [data-s=rep]').count() else device_.view('activity')
    check('the paycheck goes into that account', ['Checking' in d.text('#recl') for d in (t, other)], [True, True])

    third = device(t, 'half@example.com')
    check('a third is not asked', third.page.locator('dialog[open]').count(), 0)
    third.context.close()

    # one is at the questions while the other finishes
    late = Suite(t.browser.new_context(viewport={'width': 390, 'height': 844}))
    late.errors = t.errors
    create(late, 'late@example.com')
    first = device(t, 'late@example.com')
    first.page.wait_for_selector('#su[open]')
    answer_both(first)
    late.page.wait_for_timeout(2500)
    check('the questions step aside', [late.page.locator('#su[open]').count(), late.text('#sts-a')], [0, '$2,500'])


def locked(t):
    page, check, text = t.page, t.check, t.text
    count = lambda coll: len([r for r in rows(t) if r['coll'] == coll])
    create(t, 'lock@example.com')
    page.fill('#su-bal', '777')
    page.click('#su-go')
    page.fill('#su-net', '888')
    page.evaluate("document.querySelector('#lockf').click()")
    page.wait_for_timeout(300)
    check('locking empties the questions', [page.locator('#su[open]').count(), page.evaluate("document.querySelector('#su-b').innerHTML")], [0, ''])
    t.unlock()
    page.wait_for_selector('#su[open]')
    check('and they come back empty', [text('#su-n'), page.input_value('#su-bal')], ['Question 1 of 2', ''])


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    parts = [two_questions, key_after_five, key_after_days, skipped, samples, halfway, locked]
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)

    def steps(first):
        for part in parts:
            context = browser.new_context(viewport={'width': 1280, 'height': 900})
            t = Suite(context, first.shots)
            t.browser, t.errors, t.failures = browser, first.errors, first.failures
            try:
                part(t)
            except Exception as error:
                import traceback
                lines = [x.lineno for x in traceback.extract_tb(error.__traceback__) if 'start_test' in x.filename]
                first.failures.append(f'{part.__name__} stopped at {lines}: {str(error)[:300]}')
            first.passed += t.passed
            context.close()

    suite.run(steps)
