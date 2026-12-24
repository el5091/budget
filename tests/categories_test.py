"""Categories inside Needs and Wants: guesses, choosing, the breakdown, sorting the past, your own list."""
import os
import sys
import tempfile
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    slices = lambda: t.texts('#bd-l .slt')
    past = lambda: t.texts('#xt td.m:nth-child(3)')

    def fill(desc, amount, date='2026-12-10'):
        tap('#nv-add', 50)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)

    def save():
        tap('#f-exp .pri', 400)

    def edit_first():
        page.evaluate("document.querySelector('#xt tr[data-ed] td.a').click()")
        page.wait_for_timeout(200)

    t.visit('2026-12-24')
    t.sign_up('cats@example.com')
    t.add_account('Checking', 'checking', '5000')
    t.view('plan')
    check('no breakdown before any spending', page.is_visible('#bd'), False)

    # guessed, followed, overruled
    fill('Aldi', '80')
    check('guessed from the name', [page.input_value('#e-cat'), page.input_value('#e-sub')], ['needs', 'Groceries'])
    page.select_option('#e-cat', 'wants')
    check('another bucket, other categories', [page.input_value('#e-sub'), 'Travel' in text('#e-sub'), 'Groceries' in text('#e-sub')], ['', True, False])
    page.select_option('#e-cat', 'savings')
    check('none for savings', page.is_visible('#e-sub'), False)
    page.select_option('#e-cat', 'needs')
    check('and back', page.input_value('#e-sub'), 'Groceries')
    save()
    fill('Corner store', '20')
    page.select_option('#e-cat', 'needs')
    page.select_option('#e-sub', 'Groceries')
    page.fill('#e-desc', 'Corner store gas')
    check('a chosen category stays while typing', page.input_value('#e-sub'), 'Groceries')
    page.fill('#e-desc', 'Corner store')
    save()
    fill('Corner store', '5')
    check('the next one follows', [page.input_value('#e-cat'), page.input_value('#e-sub')], ['needs', 'Groceries'])
    save()
    fill('Aldi', '300', '2026-11-10')
    save()
    fill('Netflix', '15', '2026-12-20')
    page.select_option('#e-sub', '')
    save()
    t.view('activity')
    check('shown in Activity', past(), ['Wants', 'Needs Groceries', 'Needs Groceries', 'Needs Groceries'])
    page.fill('#xq', 'grocer')
    check('search finds a category', len(past()), 3)
    page.fill('#xq', '')

    # where it went
    t.view('plan')
    check('breakdown', slices(), ['Groceriesusually $300$105', 'No category$15'])
    page.locator('.bds').first.click()
    page.wait_for_timeout(300)
    check('tap opens those expenses', [page.evaluate('location.hash'), len(past()), text('#x-sub')], ['#/activity', 3, 'Groceries ×'])
    page.click('#x-sub')
    check('tap again shows all of Needs', [page.is_visible('#x-sub'), len(past())], [False, 3])
    page.click('#xf [data-f=all]')
    t.view('plan')
    page.locator('.bds').last.click()
    page.wait_for_timeout(300)
    check('those without a category', [text('#x-sub'), past()], ['No category ×', ['Wants']])
    t.view('plan')
    page.click('#bd-s')
    page.wait_for_timeout(400)
    check('sorts what is left', [slices()[-1], 'Sorted 1 expense' in text('#toast')], ['Subscriptionsnew this month$15', True])
    check('nothing more to sort', page.is_visible('#bd-s'), False)
    page.click('#undo')
    page.wait_for_timeout(400)
    check('undo', slices()[-1], 'No category$15')

    # edit
    t.view('activity')
    page.click('#xf [data-f=all]')
    edit_first()
    page.select_option('#ed-sub', 'Fun')
    tap('#ed-s')
    check('edit changes it', past()[0], 'Wants Fun')
    edit_first()
    check('edit shows it', page.input_value('#ed-sub'), 'Fun')
    page.select_option('#ed-cat', 'xfer')
    check('no category for a transfer', page.is_visible('#ed-sub'), False)
    tap('#ed-s')
    check('and it is dropped', past()[0], 'Transfer')
    page.click('#undo')
    page.wait_for_timeout(300)

    # your own list
    t.view('me')
    page.click('#ct summary')
    page.fill('#ct-needs', 'Kids <b>')
    page.press('#ct-needs', 'Enter')
    page.wait_for_timeout(300)
    check('added, as plain text', [page.locator('#ct-l b').count(), page.locator('[data-ctn=needs]').last.input_value()], [0, 'Kids <b>'])
    check('ready for another', page.evaluate('document.activeElement.id'), 'ct-needs')
    page.fill('#ct-needs', 'groceries')
    page.press('#ct-needs', 'Enter')
    check('no twins', 'already have' in text('#toast'))
    box = page.locator('[data-ctn=needs]').nth(1)
    box.fill('Food')
    box.press('Tab')
    page.wait_for_timeout(500)
    t.view('plan')
    check('renamed in the past too', slices()[0], 'Foodusually $300$105')
    page.click('#undo')
    page.wait_for_timeout(500)
    check('undo renames back', slices()[0], 'Groceriesusually $300$105')
    t.view('me')
    box = page.locator('[data-ctn=needs]').nth(1)
    box.fill('health')
    box.press('Tab')
    page.wait_for_timeout(500)
    check('same name as another merges', [text('#toast').startswith('Groceries merged into Health'), page.locator('[data-ctn=needs]').count()], [True, 8])
    page.click('#undo')
    page.wait_for_timeout(500)
    page.locator('[data-ctd=needs]').nth(1).click()
    page.wait_for_timeout(300)
    t.view('plan')
    check('removing keeps past expenses', slices()[0], 'Groceriesusually $300$105')
    fill('Aldi', '1')
    check('but it is not offered', 'Groceries' in text('#e-sub'), False)
    tap('#add-x')

    # bank import
    path = os.path.join(tempfile.mkdtemp(), 'bank.csv')
    with open(path, 'w', newline='\n') as file:
        file.write('Date,Description,Amount,Category\n12/11/2026,SHELL OIL 5521,-40.00,Gas\n12/12/2026,ZZQ CORP,-9.00,Restaurants\n12/13/2026,ZZQ CORP,-8.00,Restaurants\n')
    tap('#nv-add', 50)
    page.click('#f-exp [data-import]')
    page.set_input_files('#im-f', path)
    page.wait_for_selector('.imr')
    subs = lambda: page.locator('[data-im=sub]').evaluate_all('l=>l.map(s=>s.value)')
    check('import guesses', subs(), ['Dining out', 'Dining out', 'Transport'])
    page.locator('[data-im=sub]').first.select_option('Fun')
    check('the same shop follows', subs(), ['Fun', 'Fun', 'Transport'])
    page.locator('[data-im=cat]').first.select_option('needs')
    check('changing the bucket guesses again', page.locator('[data-im=cat]').evaluate_all('l=>l.map(s=>s.value)'), ['needs', 'needs', 'needs'])
    if t.shots:
        page.locator('#im').screenshot(path=f'{t.shots}/import.png')
    page.click('#im-bn')
    page.click('#im-go')
    page.wait_for_timeout(500)
    check('imported with a category', 'Needs Transport' in past())

    # a repeating one hands it on
    fill('Spotify', '10', '2026-12-26')
    page.select_option('#e-rep', 'monthly')
    save()
    t.view('plan')
    t.fits('#bd .bds,#bd .slt,#bd .hd', 'breakdown')
    t.view('me')
    t.fits('#ct-l input,#ct-l div,#ct-l form', 'settings')
    tap('#lockb')
    check('locking clears it', [text('#bd-l'), t.page.input_value('#ed-sub') if page.locator('#ed-sub').count() else ''], ['', ''])
    t.visit('2026-12-27')
    t.view('activity')
    check('logged with its category', past()[0], 'Wants Subscriptions')


with sync_playwright() as pw:
    context = pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900})
    Suite(context, sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
