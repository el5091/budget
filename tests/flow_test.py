"""The flow chart on Overview: buckets split into categories, with every label readable at every width."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
# labels that touch, run into each other or leave the chart
CLASHES = """()=>{const s=document.querySelector('#sk');const texts=[...s.querySelectorAll('text')].map(t=>({name:t.textContent,b:t.getBoundingClientRect()}));const bad=[];const page=document.documentElement.clientWidth;texts.forEach((t,i)=>{if(t.b.right>page||t.b.left<0)bad.push(t.name+' leaves the page');texts.slice(i+1).forEach(o=>{if(t.b.left<o.b.right-1&&o.b.left<t.b.right-1&&t.b.top<o.b.bottom-4&&o.b.top<t.b.bottom-4)bad.push(t.name+' / '+o.name)})});return bad}"""
SPENT = [
    ('Aldi', '620', 'wants', 'Groceries'), ('Noodle bar', '410', 'wants', 'Dining out'), ('Shoes', '300', 'wants', 'Shopping'),
    ('Rent', '900', 'needs', 'Housing'), ('Electric', '140', 'needs', 'Utilities'), ('Verizon', '95', 'needs', 'Phone & internet'),
    ('Bus', '12', 'needs', 'Transport'), ('Dentist', '9', 'needs', 'Health'), ('Mystery', '80', 'needs', ''),
]


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    names = lambda: page.evaluate("[...document.querySelectorAll('#sk .sk-n')].map(e=>[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data).join(''))")

    def add(desc, amount, bucket, sub):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.select_option('#e-cat', bucket)
        if bucket in ('needs', 'wants'):
            page.select_option('#e-sub', sub)
        tap('#e-go', 350)

    def readable(view):
        for scheme in ('light', 'dark'):
            page.emulate_media(color_scheme=scheme)
            for width in (320, 360, 390, 768, 1024, 1280):
                page.set_viewport_size({'width': width, 'height': 844})
                page.wait_for_timeout(250)
                check(f'{view}: labels at {width} {scheme}', page.evaluate(CLASHES), [])
                if t.shots and (width, scheme) in ((320, 'dark'), (390, 'light'), (768, 'light'), (1280, 'dark')):
                    page.locator('#sk').screenshot(path=f'{t.shots}/{view}-{width}.png')
        page.set_viewport_size({'width': 1280, 'height': 900})
        page.wait_for_timeout(250)

    def colors():
        """The color each bar is drawn in, by its name."""
        bars = page.evaluate("[...document.querySelectorAll('#sk > rect')].map(e=>getComputedStyle(e).fill)")
        return dict(zip(names(), bars))

    t.visit('2026-12-20')
    t.sign_up('flow@example.com')
    t.add_account('Checking', 'checking', '5000')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=pay]', 50)
    for box, value in (('#p-src', 'Job'), ('#p-gross', '3509'), ('#p-ded', '313'), ('#p-tax', '872')):
        page.fill(box, value)
    tap('#f-pay .pri', 600)
    add('Mystery', '100', 'wants', '')
    check('no categories yet: as before', names(), ['Before taxes', 'Taxes', 'Taken out', 'Take-home', 'Wants', 'Not spent yet'])
    for one in SPENT:
        add(*one)
    add('Emergency', '200', 'savings', '')
    t.view('overview')
    check('needs and wants, biggest first', names(), ['Before taxes', 'Taxes', 'Taken out', 'Take-home', 'From balances', 'Needs', 'Wants', 'Savings', 'Housing', 'Utilities', 'Phone & internet', 'Other Needs', 'Groceries', 'Dining out', 'Shopping', 'Other Wants'])
    check('with amounts', all(x in text('#sk') for x in ('Groceries$620', 'Housing$900', 'Other Needs$101')))
    for scheme in ('light', 'dark'):
        page.emulate_media(color_scheme=scheme)
        page.wait_for_timeout(100)
        now = colors()
        parts = ['Housing', 'Utilities', 'Phone & internet', 'Groceries', 'Dining out', 'Shopping']
        check(f'every category has its own color {scheme}', len({now[n] for n in parts + ['Needs', 'Wants', 'Other Wants', 'From balances', 'Taxes', 'Taken out', 'Take-home']}), 13)
        check(f'and what is left is one gray {scheme}', now['Other Needs'], now['Other Wants'])
    readable('split')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(300)
    check('on a phone they replace their bucket', names(), ['Before taxes', 'Taxes', 'Taken out', 'Take-home', 'From balances', 'Housing', 'Utilities', 'Phone & inter…', 'Other Needs', 'Groceries', 'Dining out', 'Shopping', 'Other Wants', 'Savings'])
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.wait_for_timeout(300)
    green = colors()['Groceries']

    # the bars on Plan
    chart = colors()
    t.view('plan')
    bars = page.evaluate("Object.fromEntries([...document.querySelectorAll('#bd-l .bds')].map(b=>[b.dataset.name,getComputedStyle(b.querySelector('.f')).backgroundColor]))")
    same = ['Housing', 'Utilities', 'Phone & internet', 'Groceries', 'Dining out', 'Shopping']
    check('the same colors on Plan', [bars[n] for n in same], [chart[n] for n in same])
    check('gray without a category', bars[''], chart['Other Needs'])
    if t.shots:
        for scheme, width in (('light', 1280), ('dark', 390)):
            page.emulate_media(color_scheme=scheme)
            page.set_viewport_size({'width': width, 'height': 1400})
            page.wait_for_timeout(500)
            page.locator('#bd').screenshot(path=f'{t.shots}/plan-{width}.png')
        page.set_viewport_size({'width': 1280, 'height': 900})

    # a name of your own is only text
    t.view('me', 'mp-dt')
    page.evaluate("document.querySelector('#ct').open=true")
    box = page.locator('[data-ctn][data-name="Groceries"]')
    box.fill('<b>Food</b> & everything')
    box.press('Tab')
    page.wait_for_timeout(400)
    t.view('overview')
    page.wait_for_timeout(200)
    check('escaped and shortened', [page.locator('#sk b').count(), '<b>Food</b> & eve…' in names()], [0, True])
    check('and it keeps its color', colors()['<b>Food</b> & eve…'], green)
    before = colors()
    add('Concert', '700', 'wants', 'Fun')
    t.view('overview')
    page.wait_for_timeout(200)
    after = colors()
    check('a new biggest one changes no colors', [n for n in before if n in after and before[n] != after[n]], [])
    check('and it is there', 'Fun' in after)
    tap('#lockb', 600)
    check('gone when locked', 'Food' in page.inner_html('#sk'), False)


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
