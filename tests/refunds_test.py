"""Refunds: logged by hand, edited, imported from a bank, and what they do to every total."""
import re
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
CARD = '''Date,Description,Type,Amount
12/20/2026,TARGET 0042,Return,25.00
12/18/2026,BLUE LANTERN,Sale,-60.00
12/15/2026,OLD MILL,Adjustment,5.00
12/17/2026,Payment Thank You,Payment,300.00
12/16/2026,BLUE LANTERN,Adjustment,8.00
'''
BANK = '''Date,Description,Amount
12/21/2026,ACME PAYROLL,900.00
12/20/2026,GREEN MARKET,12.00
12/19/2026,GREEN MARKET,-50.00
12/18/2026,ELECTRIC CO REFUND,33.00
'''


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    csv = lambda name, body: {'name': name, 'mimeType': 'text/csv', 'buffer': body.encode()}
    card = lambda name: page.evaluate("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).textContent.replace(/\\s+/g,' ')", name)

    def add(desc, amount, bucket, account, refund=False):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.select_option('#e-cat', bucket)
        page.select_option('#e-from', label=account)
        if refund:
            page.check('#e-back')
        if refund and t.shots and desc == 'Shoes':
            page.locator('#add').screenshot(path=f'{t.shots}/add.png')
        tap('#e-go', 500)

    t.visit('2026-12-22')
    t.sign_up('back@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Visa', 'credit', '200')
    add('Shoes', '80', 'wants', 'Visa')
    tap('#nv-add', 50)
    page.check('#e-back')
    check('form changes for a refund', [text('#e-frl'), page.is_visible('#e-repw'), text('#e-go')], ['Paid back to', False, 'Add refund'])
    page.select_option('#e-cat', 'savings')
    check('nowhere else to go', page.is_visible('#e-tow'), False)
    page.uncheck('#e-back')
    check('and back', [text('#e-frl'), page.is_visible('#e-repw'), text('#e-go'), page.is_visible('#e-tow')], ['Paid from', True, 'Add expense', True])
    tap('#add-x')
    add('Shoes', '30.50', 'wants', 'Visa', refund=True)
    check('says what happened', '$30.50 back, taken off Wants' in text('#toast'))
    check('the tick does not stay', [page.is_checked('#e-back'), text('#e-go')], [False, 'Add expense'])
    t.view('activity')
    check('listed', ['Refund' in text('#xt'), '+$30.50' in text('#xt'), text('#x-tot').startswith('2 entries · $49.50')], [True, True, True])
    t.view('overview')
    check('less spent', [text('#k-sp'), any(x.startswith('Shoes') and 'Refund · ' in x and x.endswith('+$30.50') for x in t.texts('#ov-r .rc'))], ['$50', True])
    t.view('accounts')
    check('less owed', ['$249.50' in card('Visa'), '−$31 refunded' in card('Visa'), 'paid' in card('Visa')], [True, True, False])

    # more back than spent, as with last month's purchase
    add('Old coat', '100', 'wants', 'Checking', refund=True)
    t.view('overview')
    check('below zero reads well', [text('#k-sp'), '−$51' in text('#ov-b'), 'NaN' in page.inner_html('#sk'), page.evaluate("[...document.querySelectorAll('#ov-b .f')].every(f=>f.getBoundingClientRect().width===0)")], ['−$51', True, False, True])
    t.view('plan')
    html = page.inner_html('#plan') if page.query_selector('#plan') else page.inner_html('main')
    check('plan draws nothing negative', [re.findall(r'width: ?-|dasharray="-|height="-|NaN', html), '-$' in page.inner_text('body')], [[], False])
    if t.shots:
        page.screenshot(path=f'{t.shots}/plan.png', full_page=True)

    # editing
    t.view('activity')
    page.locator('#xt tr', has_text='Old coat').locator('b').first.click()
    check('edit shows a plain amount', [text('#ed-t'), page.input_value('#ed-amt'), page.is_checked('#ed-back'), page.is_visible('#ed-to')], ['Edit refund', '100', True, False])
    if t.shots:
        page.locator('#ed').screenshot(path=f'{t.shots}/edit.png')
    page.uncheck('#ed-back')
    check('can be an expense after all', [page.is_visible('#ed-to'), 'Paid from' in text('#ed-f')], [True, True])
    tap('#ed .pri', 500)
    t.view('accounts')
    check('now paid instead', '$900.00' in card('Checking'))
    t.view('activity')
    page.locator('#xt tr', has_text='Old coat').locator('b').first.click()
    page.check('#ed-back')
    tap('#ed .pri', 500)
    t.view('accounts')
    check('and back again', '$1,100.00' in card('Checking'))
    tap('#nv-add', 50)
    page.fill('#e-desc', 'Shoes')
    page.press('#e-desc', 'Tab')
    page.wait_for_timeout(300)
    check('past entry fills in the price, not the refund', page.input_value('#e-amt'), '80')
    page.fill('#e-amt', '')
    page.fill('#e-desc', '')
    tap('#add-x')

    # from a card
    t.view('activity')
    page.click('#expenses [data-import]')
    page.set_input_files('#im-f', csv('visa.csv', CARD))
    page.wait_for_selector('#im-l .imr')
    check('groups', t.texts('#im-l h3'), ['Check these 1', 'From your other accounts 1', 'Money back 3'])
    check('an unknown shop has to be ticked', page.evaluate("[...document.querySelectorAll('#im-l .imr')].filter(r=>!r.querySelector('input').checked).map(r=>r.querySelector('b').textContent)"), ['Old Mill'])
    page.click('#im-l .imr:has-text("Payment Thank You") label')
    check('total is what it cost', text('#im-go'), 'Import 3 · $27.00')
    if t.shots:
        page.locator('#im').screenshot(path=f'{t.shots}/import.png')
    page.click('#im-bn')
    page.click('#im-go')
    page.wait_for_selector('#im', state='hidden')
    t.view('accounts')
    check('card balance follows', '$276.50' in card('Visa'))
    t.view('activity')
    page.click('#expenses [data-import]')
    page.set_input_files('#im-f', csv('visa.csv', CARD))
    page.wait_for_selector('#im-l .imr')
    check('nothing twice', [t.texts('#im-l h3'), page.is_disabled('#im-go')], [['From your other accounts 1', 'Money back 1', 'Already logged 3'], False])
    # from a bank account
    page.select_option('#im-a', label='Checking')
    page.set_input_files('#im-f', csv('checking.csv', BANK))
    page.wait_for_timeout(400)
    ticked = page.evaluate("[...document.querySelectorAll('#im-l .imr')].map(r=>r.querySelector('b').textContent+' '+r.querySelector('input').checked+' '+r.querySelector('.num').textContent)")
    check('sure ones ticked, likely ones offered, pay is a paycheck', ticked, ['Green Market true $50.00', 'Acme Payroll true +$900.00', 'Green Market false +$12.00', 'Electric Co Refund true +$33.00'])
    page.click('#im-l .imr:has-text("Acme") label')
    page.click('#im-by')
    page.click('#im-go')
    page.wait_for_selector('#im', state='hidden')
    t.view('accounts')
    check('balance kept', '$1,100.00' in card('Checking'))
    t.view('activity')
    tap('#nv-add', 50)
    page.check('#e-back')
    t.fits('#add label,#add button', 'refund')
    # one bucket far below zero does not push the others out of the spending chart
    page.fill('#e-desc', 'Returned laptop')
    page.fill('#e-amt', '900')
    page.select_option('#e-cat', 'wants')
    tap('#e-go', 500)
    tap('#nv-add', 50)
    page.fill('#e-desc', 'Rent')
    page.fill('#e-amt', '1000')
    page.select_option('#e-cat', 'needs')
    tap('#e-go', 500)
    t.view('plan')
    tap('#pv [data-s=trends]', 400)
    outside = page.evaluate("(()=>{const s=document.querySelector('#tr-sp').getBoundingClientRect();return [...document.querySelectorAll('#tr-sp *')].filter(e=>{const r=e.getBoundingClientRect();return r.height&&(r.top<s.top-1||r.bottom>s.bottom+1)}).length})()")
    check('chart stays in its frame', [page.is_visible('#tr-sp'), outside], [True, 0])


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
