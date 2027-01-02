"""Money in that is not pay: logged once, weekly, with an amount that varies, edited, and made from an old refund."""
import re
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text, texts = t.page, t.check, t.tap, t.text, t.texts
    card = lambda name: page.evaluate("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).textContent.replace(/\\s+/g,' ')", name)

    def form():
        tap('#nv-add', 50)
        tap('.tabs button[data-t=in]', 100)

    def add(what, amount, account, repeats='', vary=False):
        form()
        page.fill('#i-src', what)
        page.fill('#i-amt', amount)
        page.select_option('#i-to', label=account)
        page.select_option('#i-rep', repeats)
        if vary:
            page.check('#i-vary')
        tap('#f-in .pri', 700)

    t.visit('2026-12-10')
    t.sign_up('div@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Savings', 'savings', '500')

    form()
    check('no question about varying yet', page.is_visible('#i-vary'), False)
    tap('#f-in .pri')
    check('asks for what is missing', [page.is_visible('#add'), text('#add-e')], [True, 'Say what it is and add an amount'])
    page.select_option('#i-to', label='Checking')
    check('checking is planned with', [page.is_checked('#i-plan'), 'take-home' in text('#i-hint')], [True, True])
    page.select_option('#i-to', label='Savings')
    check('savings is not', [page.is_checked('#i-plan'), 'Your plan stays' in text('#i-hint')], [False, True])
    page.select_option('#i-rep', 'weekly')
    check('a repeat may vary', page.is_visible('#i-vary'))
    t.fits('#f-in label, #f-in p, .tabs button', 'form')
    page.click('#add-x')

    add('Dividend', '12.50', 'Savings', 'weekly')
    check('savings goes up', '$512.50' in card('Savings'), True)
    check('take-home does not', text('#k-net'), '$0')
    check('nothing was spent', text('#k-sp'), '$0')
    check('in Latest', texts('#ov-r .rc'), ['DividendDec 10 · Money in+$12.50'])
    check('next one is on its way', any('Dividend' in r and 'Dec 17' in r and '+$12.50' in r for r in texts('#up-l .rc')))
    add('From Sam', '40', 'Checking')
    check('a gift counts as take-home', text('#k-net'), '$40')
    form()
    page.fill('#i-src', 'dividend')
    check('remembers where the last one went', [page.evaluate("document.querySelector('#i-to').selectedOptions[0].text"), page.is_checked('#i-plan')], ['Savings', False])
    page.click('#add-x')

    t.view('activity')
    tap('#av [data-s=paychecks]')
    check('listed apart from paychecks', [len(texts('#it tr')), texts('#pt tr')], [2, ['No paychecks logged this month.']])
    check('year so far', text('#i-ytd'), '2026 so far: $52.50 ·')
    t.fits('#paychecks td, #paychecks h2', 'activity')

    tap('#it tr:nth-child(1)' if 'Dividend' in texts('#it tr')[0] else '#it tr:nth-child(2)')
    check('its own window', [text('#ed-t'), page.is_visible('#ed-gross'), page.is_visible('#ed-mv')], ['Edit money in', False, False])
    page.fill('#ed-amt', '15')
    tap('#ed-s', 500)
    check('edited', '$515' in card('Savings'), True)

    # moving money out of savings is not a refund
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 50)
    page.select_option('#e-cat', 'savings')
    check('nothing to say about a deposit', text('#e-nr'), '')
    page.check('#e-back')
    check('points to money in and transfers', ['Money in' in text('#e-nr'), 'Transfer' in text('#e-nr')], [True, True])
    t.fits('#e-nr', 'refund')
    page.uncheck('#e-back')
    page.fill('#e-desc', 'To checking')
    page.fill('#e-amt', '50')
    page.select_option('#e-cat', 'xfer')
    page.select_option('#e-from', label='Savings')
    page.select_option('#e-to', label='Checking')
    tap('#e-go', 600)
    check('a transfer is neither spent nor unsaved', [text('#k-sp'), text('#k-rate')], ['$0', '0%'])
    check('and moves the money', ['$465' in card('Savings'), '$1,090' in card('Checking')], [True, True])
    tap('#nv-add', 50)
    page.fill('#e-desc', 'Move back')
    page.fill('#e-amt', '50')
    page.select_option('#e-cat', 'xfer')
    page.select_option('#e-from', label='Checking')
    page.select_option('#e-to', label='Savings')
    tap('#e-go', 600)
    names = lambda selector: [re.sub(r'(Dec|Transfer).*', '', r) for r in texts(selector)]
    check('Latest starts with what was added last', names('#ov-r .rc')[:2], ['Move back', 'To checking'])
    check('so does the list of expenses', texts('#xt td.a')[:2], ['Move back', 'To checking'])

    # weekly on its own, and one that varies
    add('Interest', '', 'Savings', 'weekly', True)
    t.view('overview')
    t.answer()
    check('asks how much', [page.is_visible('#pdc'), text('#pdc h2'), page.is_visible('#pd-gross')], [True, 'How much came in?', False])
    t.fits('#pdc, #pdc label', 'card')
    page.fill('#pd-net', '3.21')
    tap('#pd-go', 700)
    check('answered', [page.is_visible('#pdc'), '$518.21' in card('Savings')], [False, True])
    t.visit('2026-12-24')
    check('two more dividends by themselves', '$543.21' in card('Savings'), True)
    t.answer()
    check('and two questions', '1 more to enter' in text('#pdc'), True)
    tap('#pd-skip', 500)
    tap('#pd-skip', 500)
    t.view('activity')
    tap('#av [data-s=repeats]')
    check('repeats say what they are', all('money in' in r for r in texts('#recl .rrow')), True)
    tap('#recl .rrow:nth-child(1)')
    check('repeat has its own window', [text('#ed-t'), page.is_visible('#ed-inplan'), page.is_visible('#ed-gross')], ['Edit repeating entry', True, False])
    tap('#ed-c')

    # the way it had to be done before
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 50)
    page.fill('#e-desc', 'Old dividend')
    page.fill('#e-amt', '20')
    page.select_option('#e-cat', 'savings')
    page.select_option('#e-from', label='Savings')
    page.check('#e-back')
    tap('#e-go', 600)
    before = card('Savings')
    tap('#av [data-s=expenses]')
    tap('#xt tr:nth-child(1)')
    check('a refund can become money in', page.is_visible('#ed-mv'))
    t.fits('#ed, #ed .row', 'edit')
    tap('#ed-mv', 700)
    check('moved, not counted twice', [any('Old dividend' in r for r in texts('#xt tr')), any('Old dividend' in r for r in texts('#it tr'))], [False, True])
    check('balance is the same', '$563.21' in before and '$563.21' in card('Savings'), True)
    tap('#toast button', 700)
    check('undo puts it back', [any('Old dividend' in r for r in texts('#xt tr')), any('Old dividend' in r for r in texts('#it tr'))], [True, False])
    t.visit('2026-12-24')
    check('all still there after a reload', '$563.21' in card('Savings'), True)


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
