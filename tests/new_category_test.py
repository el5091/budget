"""Making a category where you pick one, and which bucket a refund in a bank file goes to."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
NEW = '+ New category'
FILE = '''Date,Description,Amount
12/14/2026,COSTCO WHSE #1195,-95.37
12/13/2026,COSTCO WHSE,20.00
12/12/2026,COSTCO WHSE REFUND,5.00
12/11/2026,SPRING GARDEN CHINESE RES,-21.58
12/10/2026,QQZ TOYS,-30.00
12/09/2026,QQZ TOYS REFUND,10.00
12/08/2026,WALMART DEPOSIT,8.00
'''


def steps(t):
    page, check, tap, text, texts = t.page, t.check, t.tap, t.text, t.texts
    line = lambda name: page.locator('#im-l .imr', has=page.locator(f'b:text-is("{name}")'))
    row = lambda name: line(name).locator('select').evaluate_all('l=>l.map(s=>s.selectedOptions[0].text)')

    def name_it(name):
        page.fill('#nc-n', name)
        page.press('#nc-n', 'Enter')
        page.wait_for_timeout(400)

    t.visit('2026-12-20')
    t.sign_up('newcat@example.com')
    t.add_account('Checking', 'checking', '1000')

    # the add form
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 50)
    page.fill('#e-desc', 'Vet bill')
    page.fill('#e-amt', '60')
    page.select_option('#e-cat', 'needs')
    page.select_option('#e-sub', 'Health')
    page.select_option('#e-sub', label=NEW)
    check('asks for a name', [page.is_visible('#nc'), page.is_visible('#nc-b')], [True, True])
    t.fits('#nc h2, #nc p, #nc button, #nc select', 'new-category')
    page.click('#nc-x')
    check('cancel keeps the old one', [page.input_value('#e-sub'), page.is_visible('#nc')], ['Health', False])
    page.select_option('#e-sub', label=NEW)
    check('starts empty', page.input_value('#nc-n'), '')
    page.press('#nc-n', 'Enter')
    check('needs a name', [text('#nc-e'), page.is_visible('#nc')], ['Give it a name.', True])
    name_it('Pets')
    check('made and chosen', [page.input_value('#e-sub'), page.is_visible('#nc'), page.is_visible('#add')], ['Pets', False, True])
    page.fill('#e-desc', 'Vet bill gas')
    check('stays while typing', page.input_value('#e-sub'), 'Pets')
    page.select_option('#e-cat', 'wants')
    check('in the other bucket too', page.input_value('#e-sub'), 'Pets')
    page.select_option('#e-cat', 'needs')
    page.select_option('#e-sub', label=NEW)
    name_it('groceries')
    check('one you have is chosen, not doubled', [page.input_value('#e-sub'), texts('#e-sub option').count('Groceries')], ['Groceries', 1])
    page.select_option('#e-sub', 'Pets')
    tap('#e-go', 500)
    t.view('activity')
    check('saved', 'Pets' in text('#xt'))

    # with our own list, by mouse and keyboard
    page.click('#xt tr[data-ed] td.a')
    page.wait_for_timeout(200)
    page.click('#ed-sub')
    page.locator('#dd [data-i]').last.click()
    check('from the list', [page.is_visible('#nc'), page.evaluate('document.activeElement.id')], [True, 'nc-n'])
    page.keyboard.press('Escape')
    check('escape closes only this', [page.is_visible('#nc'), page.is_visible('#ed'), page.input_value('#ed-sub')], [False, True, 'Pets'])
    page.focus('#ed-sub')
    page.keyboard.press('Enter')
    page.keyboard.press('End')
    page.keyboard.press('Enter')
    name_it('Vet')
    check('in the edit window', page.input_value('#ed-sub'), 'Vet')
    page.click('#ed-s')
    page.wait_for_timeout(500)
    check('edited', 'Vet' in text('#xt'))

    # a bank file
    tap('#expenses [data-import]')
    page.set_input_files('#im-f', {'name': 'x.csv', 'mimeType': 'text/csv', 'buffer': FILE.encode()})
    page.wait_for_selector('#im-l .imr')
    check('a restaurant', row('Spring Garden Chinese Res'), ['Wants', 'Dining out'])
    check('a refund goes where the shop goes', row('Costco Whse Refund'), ['Refund', 'Needs', 'Groceries'])
    options = line('Costco Whse Refund').locator('[data-im=cat] option').all_text_contents()
    check('a refund is of something spent', options, ['Needs', 'Wants'])
    check('money in at first', row('Walmart Deposit')[0], 'Money in, to budget')
    line('Walmart Deposit').locator('[data-im=as]').select_option('refund')
    check('money in that is a refund after all', row('Walmart Deposit'), ['Refund', 'Needs', 'Groceries'])
    line('Qqz Toys').locator('[data-im=sub]').select_option(label=NEW)
    name_it('Toys')
    check('made in the import', row('Qqz Toys'), ['Wants', 'Toys'])
    check('its refund follows', row('Qqz Toys Refund'), ['Refund', 'Wants', 'Toys'])
    check('others offer it', 'Toys' in line('Spring Garden Chinese Res').locator('[data-im=sub] option').all_text_contents())
    line('Qqz Toys').locator('[data-im=cat]').select_option('needs')
    check('bucket too', row('Qqz Toys Refund')[:2], ['Refund', 'Needs'])
    line('Qqz Toys').locator('[data-im=cat]').select_option('savings')
    check('but never into savings', row('Qqz Toys Refund')[:2], ['Refund', 'Needs'])
    line('Qqz Toys').locator('[data-im=cat]').select_option('wants')
    line('Qqz Toys').locator('[data-im=sub]').select_option(label='Toys')
    t.fits('#im .ims, #im .imr', 'import')
    page.click('#im-by')
    page.click('#im-go')
    page.wait_for_selector('#im', state='hidden')
    page.wait_for_timeout(400)
    check('refund saved with it', page.evaluate("[...document.querySelectorAll('#xt tr')].find(r=>r.textContent.includes('Qqz Toys Refund')).textContent.includes('Toys')"))
    t.view('me', 'mp-dt')
    names = page.evaluate("[...document.querySelectorAll('[data-ctn]')].map(e=>e.value)")
    check('in your list', [n in names for n in ('Pets', 'Vet', 'Toys')], [True, True, True])

    # tied to a bucket and an account
    t.add_account('Chase', 'credit', '0')
    t.view('me', 'mp-dt')
    page.evaluate("document.querySelector('#ct').open=true")
    tie = lambda name, kind, label: (page.locator(f'[{kind}][data-name="{name}"]').select_option(label=label), page.wait_for_timeout(400))
    tie('Groceries', 'data-cto', 'Always Wants')
    check('says so', 'Groceries: always Wants from now on' in text('#toast'))
    tie('Groceries', 'data-ctf', 'Chase')
    page.set_viewport_size({'width': 320, 'height': 844})
    # the text needs its own width plus the padding and the arrow
    bad = page.evaluate("""()=>{const c=document.createElement('canvas').getContext('2d');return [...document.querySelectorAll('#ct-l .cat')].filter(r=>{const [a,b]=[...r.querySelectorAll('select')];const box=[a,b].map(s=>s.getBoundingClientRect());const cut=[a,b].some(s=>{const y=getComputedStyle(s);c.font=y.font;return c.measureText(s.selectedOptions[0].text).width>s.clientWidth-parseFloat(y.paddingLeft)-parseFloat(y.paddingRight)});return cut||box[0].right>box[1].left||box[1].right>r.getBoundingClientRect().right+1}).length}""")
    check('nothing overlaps or is cut off on a small phone', bad, 0)
    t.fits('#ct-l .cat, #ct-l select, #ct-l input[type=text]', 'settings')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 50)
    account = lambda: page.evaluate("document.querySelector('#e-from').selectedOptions[0].text")
    form = lambda: [page.input_value('#e-cat'), page.input_value('#e-sub'), account()]
    before = account()
    page.select_option('#e-cat', 'needs')
    page.select_option('#e-sub', 'Groceries')
    check('choosing it fills in both', form(), ['wants', 'Groceries', 'Chase'])
    page.select_option('#e-cat', 'needs')
    check('Needs cannot have it', form(), ['needs', '', before])
    tap('#add-x')
    t.visit('2026-12-20')
    tap('#nv-add', 50)
    page.fill('#e-desc', 'Aldi')
    check('typing the shop does too', form(), ['wants', 'Groceries', 'Chase'])
    check('and says why', 'Groceries always counts there' in text('#e-hint'))
    page.fill('#e-desc', 'Zq thing')
    check('the account goes back', account(), before)
    page.select_option('#e-from', label='Checking')
    page.fill('#e-desc', 'Aldi')
    check('an account chosen by hand stays', form(), ['wants', 'Groceries', 'Checking'])
    tap('#add-x')
    t.visit('2026-12-20')
    tap('#nv-add', 50)
    page.fill('#e-desc', 'Aldi')
    page.fill('#e-amt', '33')
    tap('#e-go', 500)
    tap('#nv-add', 50)
    check('the next one starts as usual', account(), before)
    tap('#add-x')
    t.view('activity')
    check('saved in Wants', 'Aldi' in text('#xt') and page.evaluate("[...document.querySelectorAll('#xt tr')].find(r=>r.textContent.includes('Aldi')).textContent.includes('Wants')"))
    check('past ones stay', page.evaluate("[...document.querySelectorAll('#xt tr')].find(r=>r.textContent.includes('Costco Whse')).textContent.includes('Needs')"))
    tap('#expenses [data-import]')
    page.set_input_files('#im-f', {'name': 'y.csv', 'mimeType': 'text/csv', 'buffer': b'Date,Description,Amount\n12/19/2026,COSTCO WHSE #1195,-12\n12/18/2026,KROGER 5,-13\n12/17/2026,KROGER REFUND,2\n12/16/2026,DENTIST,-14\n'})
    page.wait_for_selector('#im-l .imr')
    check('import: like last time, but in its bucket', row('Costco Whse #1195'), ['Wants', 'Groceries'])
    check('import: a new shop', [row('Kroger 5'), row('Kroger Refund')], [['Wants', 'Groceries'], ['Refund', 'Wants', 'Groceries']])
    line('Dentist').locator('[data-im=sub]').select_option('Groceries')
    check('import: choosing it moves the line', row('Dentist'), ['Wants', 'Groceries'])
    page.click('#im-x')

    # locking
    tap('#nv-add', 50)
    page.select_option('#e-cat', 'wants')
    page.select_option('#e-sub', label=NEW)
    page.fill('#nc-n', 'Secret')
    tap('#lockb', 600)
    check('cleared when locked', [page.is_visible('#nc'), page.input_value('#nc-n')], [False, ''])


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
