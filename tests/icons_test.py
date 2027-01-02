"""Icons: turning them on and off, choosing one, where they show, and where they must not."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve

serve()
FAMILY = '👨‍👩‍👧‍👦'


def steps(t):
    page, check, tap = t.page, t.check, t.tap
    icons = lambda area: page.locator(f'{area} .emo').count()
    face = lambda name: page.evaluate("n=>document.querySelector(`[data-cti][data-name=\"${n}\"]`).textContent", name)
    everywhere = lambda: page.evaluate("document.querySelectorAll('.emo').length + [...document.querySelectorAll('#sk tspan[aria-hidden]')].length")

    def choose(name, icon):
        tap(f'[data-cti][data-name="{name}"]', 100)
        tap(f'#ic-l [data-icon="{icon}"]')

    t.visit('2026-12-16')
    t.sign_up('icons@example.com')
    page.wait_for_timeout(300)
    tap('#sample', 1500)
    check('nobody gets them unasked', everywhere(), 0)
    t.view('me', 'mp-lk')
    check('only adding is offered', [page.is_visible('#ic-all'), page.is_visible('#ic-none')], [True, False])

    # one
    t.view('me', 'mp-dt')
    page.evaluate("document.querySelector('#ct').open=true")
    page.click('[data-cti][data-name=Groceries]')
    check('the window', [t.text('#ic-t'), page.is_visible('#ic-n')], ['Icon for Groceries', False])
    for nonsense in ('', 'food', '🛒🛒', '<b>x</b>'):
        page.fill('#ic-o', nonsense)
        page.press('#ic-o', 'Enter')
        check(f'refused {nonsense}', [page.is_visible('#ic'), 'not one emoji' in t.text('#ic-e')], [True, True])
    page.fill('#ic-o', FAMILY)
    page.press('#ic-o', 'Enter')
    page.wait_for_timeout(300)
    check('a family is one', [face('Groceries'), page.evaluate("document.activeElement.dataset.name")], [FAMILY, 'Groceries'])
    tap('#undo')
    check('undo', [face('Groceries'), everywhere()], ['', 0])
    choose('Groceries', '🛒')
    tap('[data-cti][data-name=Groceries]')
    check('the chosen one is marked', t.texts('#ic-l [aria-pressed=true]'), ['🛒'])
    tap('#ic-n')
    check('none again', face('Groceries'), '')

    # all
    t.view('me', 'mp-lk')
    tap('#ic-all')
    check('suggested', [face('Groceries'), face('Travel'), page.is_visible('#ic-all'), page.is_visible('#ic-none')], ['🛒', '✈️', False, True])
    t.view('accounts')
    check('accounts too', icons('#cards') == page.locator('#cards .card').count())
    t.view('overview')
    check('latest and the chart', [icons('#ov-r') > 2, page.locator('#sk tspan[aria-hidden]').count() > 3], [True, True])
    page.evaluate("document.querySelector('[data-bar^=needs-]').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
    check('the card of a bar', icons('#skc'), 1)
    page.keyboard.press('Escape')
    t.view('plan')
    check('where it went', icons('#bd-l') > 3)
    t.view('activity')
    check('the list', icons('#xt') > 5)
    check('never read out', page.evaluate("[...document.querySelectorAll('.emo')].every(e=>e.getAttribute('aria-hidden')==='true')"))

    # lists to choose from
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 100)
    page.focus('#e-sub')
    page.keyboard.press('Enter')
    check('in our list', [page.locator('#dd .emo').count() > 10, page.evaluate("[...document.querySelector('#e-sub').options].some(o=>o.text.includes('🛒'))")], [True, False])
    page.keyboard.type('gro')
    page.keyboard.press('Enter')
    check('typing a name finds it', page.input_value('#e-sub'), 'Groceries')
    page.keyboard.press('Escape')
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")

    # an account, in its edit window
    t.view('accounts')
    tap('#cards [data-ed]')
    before = t.text('#ed-icon')
    tap('#ed-icon')
    tap('#ic-l [data-icon="🔑"]')
    check('chosen, not saved yet', [t.text('#ed-icon'), '🔑' in t.text('#cards'), before != '🔑'], ['🔑', False, True])
    tap('#ed-c')
    tap('#cards [data-ed]')
    check('cancel keeps the old one', t.text('#ed-icon'), before)
    tap('#ed-icon')
    tap('#ic-l [data-icon="🔑"]')
    balance = t.text('#cards .num')
    tap('#ed-s')
    check('saved, and the balance stays', ['🔑' in t.text('#cards'), t.text('#cards .num')], [True, balance])
    tap('#cards [data-ed]')
    tap('#ed-icon')
    tap('#ic-n')
    tap('#ed-s')
    check('removed from one', '🔑' in t.text('#cards'), False)

    # not where a spreadsheet or a search would trip over it
    t.view('activity')
    page.fill('#xq', 'groceries')
    page.wait_for_timeout(300)
    check('search goes by name', page.locator('#xt tr').count() > 0)
    page.fill('#xq', '')
    with page.expect_download() as file:
        t.view('me', 'mp-dt')
        page.evaluate("document.querySelector('#exb').click()")
        page.wait_for_timeout(200)
        page.evaluate("[...document.querySelectorAll('dialog[open] button')].find(b=>/save|download/i.test(b.textContent))?.click()")
    with open(file.value.path(), encoding='utf-8-sig') as saved:
        text = saved.read()
    check('the spreadsheet has names only', ['Groceries' in text, '🛒' in text], [True, False])
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")

    # sizes
    t.fits('#ct-l,#ct-l .ctr,#ct-l .ctr > *:not(input):not(select)', 'icons-me')
    tap('[data-cti][data-name=Groceries]')
    t.fits('#ic,#ic *:not(svg *)', 'icons-window')
    tap('#ic-x')
    t.view('accounts')
    t.fits('#cards .card', 'icons-accounts')
    t.view('overview')
    for width in (320, 390, 600, 768, 1280):
        page.set_viewport_size({'width': width, 'height': 900})
        page.wait_for_timeout(250)
        check(f'chart labels stay inside {width}', page.evaluate("""()=>{const s=document.querySelector('#sk').getBoundingClientRect();return [...document.querySelectorAll('#sk text')].filter(e=>e.getBoundingClientRect().right>s.right+1).map(e=>e.textContent)}"""), [])
    t.fits('#dash .dc', 'icons-overview')

    # locking
    t.view('me', 'mp-dt')
    tap('[data-cti][data-name=Travel]')
    tap('#lockb')
    check('locked', [page.is_visible('#ic'), t.text('#ic-t'), t.text('#ic-l'), everywhere()], [False, '', '', 0])
    t.unlock()
    check('back', face('Travel'), '✈️')

    # off
    tap('#ic-none')
    check('all gone', [everywhere(), page.is_visible('#ic-none')], [0, False])
    tap('#undo')
    check('undo brings them back', everywhere() > 20)


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
