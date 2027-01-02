"""Alerts on Overview and the weekly check-in: when it shows, what it says, correcting a balance, every width."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def expense(name, amount, date, cat='wants', repeats=''):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', name)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', cat)
        page.select_option('#e-from', label='Checking')
        page.select_option('#e-rep', repeats)
        tap('#e-go', 500)

    shown = lambda: page.is_visible('#wkc')
    t.visit('2026-12-10')
    t.sign_up('week@example.com')
    t.add_account('Checking', 'checking', '800')
    t.add_account('Visa <b>', 'credit', '60')
    t.view('overview')
    tap('#chk-hide')  # what to set up next comes before the week
    check('nothing to look back at', [shown(), page.is_visible('#al-l')], [False, False])
    expense('Corner cafe', '25', '2026-12-09')
    expense('Rent', '900', '2026-12-18', 'needs', 'monthly')
    check('not before the week is over', shown(), False)

    # alerts
    check('an account runs short', t.texts('#al-l button'), ['Checking runs short on Dec 18. It needs $125.00 more.See bills'])
    tap('#al-l button')
    check('leads to the bills', page.evaluate("Math.abs(document.querySelector('#up').getBoundingClientRect().top)<300"))
    t.fits('#al-l,#al-l button,#al-l span', 'alert')
    tap('#prev')
    check('only next to this month', page.is_visible('#al-l'), False)
    tap('#next')

    # Sunday
    t.visit('2026-12-13')
    check('offered on Sunday', [shown(), 'Dec 6 – Dec 12' in text('#wkc-n')], [True, True])
    t.fits('#wkc,#wkc button,#wkc p', 'card')
    page.click('#wkc [data-week]')
    review = text('#wk-l')
    check('what was spent', ['$25 on everyday spending' in review, 'In a few weeks' in review], [True, True])
    check('worth a look', 'Checking runs short' in review)
    check('next week', '1 bill, $900.00 in all.' in review or review, True)
    check('names are text', 'Visa <b> owed$60.00' in review or review, True)
    page.keyboard.press('Escape')
    check('closing is not finishing', shown())
    page.click('#wkc [data-week]')
    # a wrong balance, corrected on the way, with an entry dated ahead
    page.click('#wk-ok')
    tap('#undo') if page.is_visible('#undo') else None
    expense('Tickets', '40', '2026-12-30')
    t.view('me', 'mp-dt')
    page.click('.me [data-week]')
    page.click('.wkb button:has-text("Checking")')
    check('the same balance in both', [page.input_value('#ed-bal'), '$735.00 because' in text('#ed-n')], ['775', True])
    page.fill('#ed-bal', '1500')
    page.click('#ed-s')
    page.wait_for_timeout(600)
    check('corrected in place', [page.is_visible('#wk'), '$1,500.00' in text('.wkb'), 'runs short' in text('#wk-l') and text('#wk-l')], [True, True, False])
    check('keyboard back where it was', page.evaluate('document.activeElement.textContent').startswith('Checking'))
    t.fits('#wk,#wk p,#wk li,#wk button,#wk dl', 'week')
    page.click('#wk-ok')
    page.wait_for_timeout(500)
    t.view('overview')
    check('done for this week', [shown(), page.is_visible('#wk')], [False, False])
    t.visit('2026-12-16')
    check('still done after opening again', shown(), False)

    # the next ones
    t.visit('2026-12-20')
    check('back the week after', shown())
    page.click('#wkc-x')
    page.wait_for_timeout(500)
    check('can be skipped', shown(), False)
    tap('#undo', 600)
    check('and taken back', shown())
    page.click('#wkc [data-week]')
    check('bills apart from the rest', ['$0 on everyday' in text('#wk-l'), 'Plus $900.00 in repeating bills.' in text('#wk-l')], [True, True])
    page.click('.wkb button:has-text("Checking")')
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(400)
    check('locking empties it', [page.is_visible('#wk'), text('#wk-l'), text('#wkc-n'), text('#al-l'), text('#ed-n') + text('#ed-t')], [False, '', '', '', ''])
    t.unlock()

    # my account
    t.view('me', 'mp-dt')
    page.click('#me-wkt')
    page.wait_for_timeout(500)
    t.view('overview')
    check('turned off', shown(), False)
    t.view('me', 'mp-dt')
    check('says so', [text('#me-wkt'), text('#me-wk').startswith('Off.')], ['Turn on', True])
    page.click('.me [data-week]')
    check('can still be opened', page.is_visible('#wk'))
    page.click('#wk-ok')
    page.click('#me-wkt')
    page.wait_for_timeout(500)
    t.fits('.set,.set button,.set p', 'settings')

    # a plan about to run out
    tap('#nv-add', 50)
    tap('.tabs button[data-t=pay]', 50)
    page.fill('#p-src', 'Job')
    page.fill('#p-net', '2000')
    page.fill('#p-date', '2026-12-19')
    tap('#f-pay .pri', 500)
    expense('Concert', '520', '2026-12-19')
    t.view('overview')
    check('nearly used up', '$15 left in Wants for 12 more days.See plan' in t.texts('#al-l button') or t.texts('#al-l button'), True)
    tap('#al-l button:last-child')
    check('leads to the plan', page.is_visible('[data-v=plan]'))


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
