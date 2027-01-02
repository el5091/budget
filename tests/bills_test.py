"""Bills whose amount varies: adding one, being asked, answering, matching one already logged, every width."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def bill(name, amount, date, freq='monthly', vary=True, account='Checking', cat='needs'):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', name)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', cat)
        page.select_option('#e-from', label=account)
        if cat == 'xfer':
            page.select_option('#e-to', label='Visa')
        page.select_option('#e-rep', freq)
        if vary:
            page.check('#e-vary')
        tap('#e-go', 700)

    def balance(name):
        t.view('accounts')
        got = page.evaluate("n=>[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n).querySelector('.num').textContent", name)
        t.view('overview')
        return got

    def asked():
        t.answer()
        return text('#blc h2') if page.is_visible('#blc') else None

    t.visit('2026-12-10')
    t.sign_up('bills@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Visa', 'credit', '200')

    # the form
    page.click('#nv-add')
    check('no question before it repeats', page.is_visible('#e-vary'), False)
    page.select_option('#e-rep', 'monthly')
    check('asked once it repeats', page.is_visible('#e-vary'))
    page.fill('#e-desc', 'Water')
    tap('#e-go')
    check('a fixed bill needs an amount', text('#add-e'), 'Add a description and an amount')
    page.check('#e-vary')
    check('amount becomes optional', text('#e-aml'), 'Amount (optional)')
    page.check('#e-back')
    check('refunds do not repeat', page.is_visible('#e-vary'), False)
    page.uncheck('#e-back')
    tap('#e-go', 700)
    t.view('overview')
    check('due today without an amount: asked right away', asked(), 'How much was Water?')
    page.click('#blc #bl-go')
    check('amount needed', text('#bl-e'), 'Enter how much it was.')
    page.fill('#bl-amt', '=20+12.50')
    page.fill('#bl-date', '2026-12-20')
    page.click('#bl-go')
    check('not a day ahead', text('#bl-e'), 'Pick the day it was paid.')
    page.fill('#bl-date', '2026-12-09')
    page.wait_for_timeout(1500)
    check('typing survives a sync', page.input_value('#bl-date'), '2026-12-09')
    tap('#bl-go', 800)
    check('logged as answered', [balance('Checking'), asked()], ['$967.50', None])
    tap('#undo', 800)
    check('undo asks again', [balance('Checking'), asked()], ['$1,000.00', 'How much was Water?'])
    page.fill('#bl-amt', '32.50')
    tap('#bl-go', 800)
    page.click('#nv-add')
    check('the form starts clean', [page.is_visible('#e-vary'), page.is_checked('#e-vary'), text('#e-aml')], [False, False, 'Amount'])
    tap('#add-x')

    # typed amount counts for the first one
    bill('Electric', '90', '2026-12-10')
    check('first one logged as typed', [balance('Checking'), asked()], ['$877.50', None])
    bill('Pay Visa', '', '2026-12-28', cat='xfer')
    bill('Gaslight', '50', '2026-12-15')
    t.view('overview')
    page.click('#up-r [data-days="30"]')
    coming = t.texts('#up-l .rc')
    check('coming up shows a guess', [c for c in coming if 'Electric' in c or 'Gaslight' in c or 'Visa' in c], ['GaslightDec 15 · Needs · from Checkingabout $50.00', 'Pay VisaDec 28 · Transfer · amount not known, so not countedVaries'])
    check('and says about', 'about $50.00 in all' in text('#up-s') or text('#up-s'), True)
    t.view('activity')
    check('repeating list', all('Varies' in r for r in t.texts('#recl .rrow')))

    # due: nothing is logged, but the money is held back
    t.visit('2026-12-16')
    check('asked on the day', [asked(), 'Due Dec 15.' in text('#blc')], ['How much was Gaslight?', True])
    check('nothing logged yet', balance('Checking'), '$877.50')
    check('waiting in Coming up', 'GaslightDec 15, waiting for the amount · Needs · from Checkingabout $50.00' in t.texts('#up-l .rc'))
    page.click('#sts')
    check('held back from safe to spend', 'this month−$50.00' in text('#sf-l') or text('#sf-l'), True)
    page.click('#sf-x')
    if t.shots:
        page.screenshot(path=t.shots + '/bill.png')
    t.fits('#blc,#blc label,#blc button,#blc p', 'bill')
    # it was already logged by hand
    tap('#nv-add', 50)
    page.fill('#e-desc', 'GASLIGHT CO 1234')
    page.fill('#e-amt', '61.20')
    page.fill('#e-date', '2026-12-14')
    page.select_option('#e-from', label='Checking')
    tap('#e-go', 700)
    check('offers the one already logged', '$61.20 on Dec 14' in text('#blc .fnd'))
    t.fits('#blc .fnd', 'found')
    check('no longer held back', 'Gaslight' in ' '.join(t.texts('#up-l .rc')), False)
    tap('#bl-use', 800)
    check('matched, not added twice', [balance('Checking'), asked()], ['$816.30', None])
    check('one entry, under the name it had', [r.count('GASLIGHT') for r in t.texts('#xt tr') if 'GASLIGHT' in r], [1])
    tap('#undo', 800)
    check('undo of a match', [balance('Checking'), asked()], ['$816.30', 'How much was Gaslight?'])
    # another device answers the same bill by typing it, before it hears of the match
    context = page.context.browser.new_context(viewport={'width': 1280, 'height': 900})
    context.clock.set_fixed_time('2026-12-16T12:00:00')
    b = context.new_page()
    b.goto(page.url)
    b.fill('#au-e', 'bills@example.com')
    b.fill('#au-p', t.SIGN)
    b.click('#au-go')
    b.wait_for_selector('#lk-p1')
    b.fill('#lk-p1', t.PHRASE)
    b.click('#lk-go')
    b.click('#qst')
    context.set_offline(True)
    tap('#bl-use', 1200)
    b.fill('#bl-amt', '61.20')
    b.press('#bl-amt', 'Enter')
    b.wait_for_timeout(700)
    check('Enter adds it', b.is_visible('#blc'), False)
    context.set_offline(False)
    page.wait_for_timeout(3500)
    both = lambda p: p.evaluate("[...document.querySelectorAll('#xt tr')].filter(r=>/gaslight/i.test(r.textContent)).length")
    check('counted once on both', [both(page), both(b), balance('Checking')], [1, 1, '$816.30'])
    context.close()
    # deleting it does not ask again, so start over from a new bill
    bill('Gaslight Two', '50', '2026-12-17')
    t.visit('2026-12-17')
    t.answer()
    tap('#bl-skip', 800)
    check('skipped', [balance('Checking'), asked()], ['$816.30', None])

    # several at once, oldest first
    t.visit('2027-01-20')
    check('oldest first, with a count', [asked(), '4 more' in text('#blc') or text('#blc')], ['How much was Pay Visa?', True])
    before = asked()
    page.evaluate("(()=>{const s=document.querySelector('#bl-skip');s.click();document.querySelector('#bl-skip').click()})()")
    page.wait_for_timeout(150)
    page.evaluate("document.querySelector('#bl-skip').click()")
    page.wait_for_timeout(700)
    check('a double tap skips one', '3 more' in text('#blc') or text('#blc'))
    tap('#undo', 900)
    check('and undo brings it back', asked(), before)
    page.focus('#bl-amt')
    page.fill('#bl-amt', '150')
    page.press('#bl-amt', 'Enter')
    page.wait_for_timeout(800)
    check('keyboard goes on to the next', page.evaluate('document.activeElement.textContent'), asked())
    check('a payment reaches the card', balance('Visa'), '$50.00')
    check('remembers last time', 'Last time it was $32.50' in text('#blc') or 'Last time it was $90.00' in text('#blc'))
    tap('#lockb')
    check('locking empties it', page.evaluate("document.querySelector('#blc').innerHTML"), '')
    t.unlock()
    check('back after unlocking', asked() is not None)

    # editing the rule
    t.view('activity')
    tap('#av [data-s=repeats]')
    page.evaluate("[...document.querySelectorAll('.rrow')].find(r=>r.textContent.includes('Pay Visa')).click()")
    check('edit shows it varies', page.is_checked('#ed-vary'))
    page.uncheck('#ed-vary')
    page.click('#ed-s')
    check('fixed again needs an amount', 'amount' in text('#ed-e'))
    page.fill('#ed-amt', '75')
    tap('#ed-s', 700)
    check('fixed', '$75.00' in [r for r in t.texts('#recl .rrow') if 'Pay Visa' in r][0])


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
