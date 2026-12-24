"""Searching every month, and the three parts of Plan."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    rows = lambda: page.locator('#xt tr[data-ed]').count()

    def add(line):
        tap('#nv-add', 50)
        page.fill('#e-quick', line)
        tap('#e-go', 350)

    t.visit('2026-12-24')
    t.sign_up('search@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Blue Visa', 'credit', '0')
    for line in ('coffee 4.50 yesterday', 'coffee 5 nov 3', 'coffee beans 14 on jul 4', 'rent $1,350 dec 1', 'shoes 60 with blue visa', 'refund shoes 20 with blue visa'):
        add(line)
    t.view('activity')
    check('one month without a search', [rows(), text('#x-tot')], [4, '4 entries · $1,394.50 ·'])
    page.fill('#xq', 'coffee')
    check('every month', [rows(), text('#x-tot'), t.texts('#xt td:first-child')], [3, '3 found · $23.50 ·', ['Dec 23, 2026', 'Nov 3, 2026', 'Jul 4, 2026']])
    for query, count in (('beans coffee', 1), ('visa', 2), ('1350', 1), ('1,350', 1), ('4.50', 1), ('housing', 1), ('nothing like it', 0)):
        page.fill('#xq', query)
        check(f'search {query}', rows(), count)
    check('says it looked everywhere', text('#xt'), 'Nothing matches, in any month.')
    page.fill('#xq', 'coffee')
    tap('#xf [data-f=needs]')
    check('with a bucket', text('#xt'), 'Nothing matches in this bucket, in any month.')
    tap('#xf [data-f=all]')
    page.locator('#xt tr', has_text='Jul 4').locator('b').first.click()
    check('opens one from another month', page.input_value('#ed-date'), '2026-07-04')
    page.fill('#ed-amt', '15')
    tap('#ed .pri', 500)
    check('stays in the search', [rows(), text('#x-tot')], [3, '3 found · $24.50 ·'])
    t.fits('#xq,#expenses .hd,#xt td', 'search')
    page.set_viewport_size({'width': 390, 'height': 844})
    check('in view on a phone', page.evaluate("(()=>{const r=document.querySelector('#xq').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.width>300})()"))
    page.set_viewport_size({'width': 1280, 'height': 900})
    tap('#lockb')
    check('cleared when locked', page.input_value('#xq'), '')
    t.unlock()

    # many results come in steps
    csv = 'Date,Description,Amount\n' + ''.join(f'{1 + n % 12}/{1 + n % 28}/2025,TEA HOUSE {n},-{1 + n % 9}.00\n' for n in range(250))
    page.click('#expenses [data-import]')
    page.set_input_files('#im-f', {'name': 'x.csv', 'mimeType': 'text/csv', 'buffer': csv.encode()})
    page.wait_for_selector('#im-l .imr')
    if page.is_visible('#im-by'):
        page.click('#im-by')
    page.click('#im-go')
    page.wait_for_selector('#im', state='hidden')
    page.fill('#xq', 'tea')
    check('first hundred', [rows(), text('#x-tot').startswith('250 found'), text('#x-more')], [100, True, 'Show more (150 left)'])
    tap('#x-more')
    tap('#x-more')
    check('all of them', [rows(), page.is_visible('#x-more')], [250, False])
    page.fill('#xq', '')

    # the parts of Plan
    t.view('plan')
    seen = lambda: [page.is_visible(s) for s in ('#buckets', '#plans', '#goals', '#trends')]
    check('starts with this month', seen(), [True, True, False, False])
    t.fits('#pv,#pv button', 'plan')
    page.set_viewport_size({'width': 390, 'height': 844})
    tall = page.evaluate('document.documentElement.scrollHeight')
    check('shorter on a phone', tall < 3000, True)
    tap('#pv [data-s=goals]')
    check('goals', seen(), [False, False, True, False])
    tap('#pv [data-s=trends]', 500)
    check('trends', seen(), [False, False, False, True])
    check('charts fit their place', page.evaluate("['#tr-nw','#tr-sp'].map(s=>{const e=document.querySelector(s);return Math.abs(e.viewBox.baseVal.width-e.clientWidth)<2&&e.clientWidth>250})"), [True, True])
    t.view('overview')
    t.view('plan')
    check('remembers the part', seen(), [False, False, False, True])
    check('says which one', t.texts('#pv [aria-pressed=true]'), ['Trends'])


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
