"""Savings goals on Plan: adding, filling in order, dates, editing, on a pretend clock."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    goals = lambda: page.locator('.gl').evaluate_all("l=>l.map(g=>[g.querySelector('.gln').textContent,g.querySelector('.num').textContent,g.querySelector('.gla b').textContent])")
    says = lambda n: page.locator('.gl').nth(n).locator('.mute,.late').text_content()

    def add(name, amount, keep=None, by=None, account=None):
        page.click('#gl-add')
        page.fill('#ed-name', name)
        page.fill('#ed-goal', amount)
        if account:
            page.select_option('#ed-acct', label=account)
        if keep is not None:
            page.fill('#ed-keep', keep)
        if by:
            page.fill('#ed-by', by)
        tap('#ed-s')

    def move(amount, date):
        tap('#nv-add', 50)
        page.fill('#e-desc', 'To savings')
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', 'savings')
        page.select_option('#e-from', label='Checking')
        page.select_option('#e-to', label='Savings')
        tap('#f-exp .pri', 400)

    t.visit('2026-12-24')
    t.sign_up('goals@example.com')
    t.view('plan')
    tap('#pv [data-s=goals]')
    page.click('#gl-add')
    check('needs an account first', [page.is_visible('#f-acct'), 'First add the account' in text('#toast')], [True, True])
    tap('#add-x')
    t.add_account('Checking', 'checking', '5000')
    t.add_account('Savings', 'savings', '8000')
    t.add_account('Card', 'credit', '100')
    check('says what it is for', 'emergency fund' in text('#gl-l'))

    page.click('#gl-add')
    check('starts on savings, no debts, nothing to delete', [page.locator('#ed-acct').evaluate('s=>[...s.options].map(o=>o.textContent)'), page.locator('#ed-acct').evaluate('s=>s.selectedOptions[0].textContent'), page.is_visible('#ed-d')], [['Checking', 'Savings'], 'Savings', False])
    tap('#ed-s')
    check('needs a name and amount', text('#ed-e'), 'Add a name and an amount.')
    page.fill('#ed-name', 'Emergency <i>fund')
    page.fill('#ed-goal', '5000*2')
    page.fill('#ed-keep', '2000')
    page.press('#ed-keep', 'Tab')
    check('says what counts', text('#ed-n').startswith('Savings holds $8,000.00, and $6,000.00 of it counts toward this goal.'))
    page.select_option('#ed-acct', label='Checking')
    check('each account has its own', [page.input_value('#ed-keep'), text('#ed-n').startswith('Checking holds $5,000.00, and $5,000.00')], ['', True])
    page.select_option('#ed-acct', label='Savings')
    page.fill('#ed-keep', '2000')
    tap('#ed-s')
    check('added', goals(), [['Emergency <i>fund', '60%', '$6,000.00']])
    check('too early to say when', says(0), 'Too early to tell how fast this account grows.')
    page.click('#undo')
    page.wait_for_timeout(300)
    check('undo takes it away', goals(), [])
    page.click('#gl-add')
    check('undo gives the account its number back', page.input_value('#ed-keep'), '')
    page.click('#ed-c')
    add('Emergency fund', '6000', '2200')
    page.click('#gl-add')
    check('the next goal sees what is kept', page.input_value('#ed-keep'), '2200')
    page.click('#ed-c')
    add('Trip', '1000')
    check('the second starts empty', goals()[1], ['Trip', '0%', '$0.00'])

    # money coming in fills them in order
    for amount, date in (('100', '2026-10-24'), ('50', '2026-11-24'), ('150', '2026-12-20')):
        move(amount, date)
    t.view('plan')
    tap('#pv [data-s=goals]')
    check('first fills, the rest spills over', goals(), [['Emergency fund', '100%', '$6,000.00'], ['Trip', '10%', '$100.00']])
    check('reached', says(0), 'Reached.')
    check('when, at this pace', says(1), 'It grows about $150 a month, so you get there around Jun 2027.')
    page.locator('.gl').nth(1).get_by_text('Fill this one first').click()
    page.wait_for_timeout(300)
    check('changed order', goals(), [['Trip', '100%', '$1,000.00'], ['Emergency fund', '85%', '$5,100.00']])
    page.click('#undo')
    page.wait_for_timeout(300)
    check('and back', goals()[0][0], 'Emergency fund')

    # a date
    page.locator('.gl').nth(1).locator('.gla').click()
    check('edit shows what is saved', [text('#ed-t'), page.input_value('#ed-keep'), page.input_value('#ed-by'), page.is_visible('#ed-d')], ['Edit goal', '2200', '', True])
    page.fill('#ed-by', '2027-03-24')
    tap('#ed-s')
    check('behind', [says(1), page.locator('.gl .late').count()], ['To make Mar 2027, add $304 a month. It grows about $150 a month, so you get there around Jun 2027.', 1])
    page.locator('.gl').nth(1).locator('.gla').click()
    page.fill('#ed-by', '2027-12-01')
    tap('#ed-s')
    check('on track', says(1).startswith('On track for Dec 2027.'))
    page.locator('.gl').nth(1).locator('.gla').click()
    page.click('#ed-by')
    page.get_by_text('No date', exact=True).click()
    check('the date can be taken off', page.input_value('#ed-by'), '')
    tap('#ed-s')
    check('and it is', says(1).startswith('It grows'))

    # editing the amount keeps the money; saying another amount changes it
    page.locator('.gl').nth(1).locator('.gla').click()
    page.fill('#ed-goal', '2000')
    tap('#ed-s')
    check('bigger goal, same money', goals()[1], ['Trip', '5%', '$100.00'])
    page.locator('.gl').nth(1).locator('.gla').click()
    page.fill('#ed-keep', '2260')
    tap('#ed-s')
    check('more kept, less for the last in line', goals(), [['Emergency fund', '100%', '$6,000.00'], ['Trip', '2%', '$40.00']])
    page.locator('.gl').nth(1).locator('.gla').click()
    page.select_option('#ed-acct', label='Checking')
    page.fill('#ed-keep', '4200')
    tap('#ed-s')
    check('moved to another account', sorted(goals()), [['Emergency fund', '100%', '$6,000.00'], ['Trip', '25%', '$500.00']])
    check('checking is shrinking', 'has not been growing' in text('#gl-l'))

    move('10', '2026-12-30')
    t.view('plan')
    tap('#pv [data-s=goals]')
    check('a transfer dated ahead changes nothing yet', ['$500.00' in text('#gl-l'), '$6,000.00 of' in text('#gl-l')], [True, True])

    t.fits('#goals .gl,#goals .glh,#goals .hd', 'goals')
    page.locator('.gln').first.focus()
    page.keyboard.press('Enter')
    check('opens from the keyboard', page.is_visible('#ed'))
    page.click('#ed-d')
    page.click('#ed-d')
    page.wait_for_timeout(300)
    check('deleted', len(goals()), 1)
    page.click('#undo')
    page.wait_for_timeout(300)
    check('and back again', len(goals()), 2)

    t.view('accounts')
    page.evaluate("[...document.querySelectorAll('.card')].find(c=>c.textContent.includes('Savings')).querySelector('button').click()")
    page.click('#ed-d')
    page.click('#ed-d')
    t.view('plan')
    tap('#pv [data-s=goals]')
    check('its account is gone', 'Its account was deleted' in text('#gl-l'))
    t.view('me', 'mp-ac')
    page.click('#clear')
    page.click('#clear')
    page.wait_for_timeout(400)
    check('Clear all data clears goals', goals(), [])
    page.click('#undo') if page.locator('#undo').count() else None
    tap('#lockb')
    check('locking clears it', page.locator('.gl').count(), 0)


with sync_playwright() as pw:
    context = pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900})
    Suite(context, sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
