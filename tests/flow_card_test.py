"""The card that explains a bar of the flow chart: by mouse, by tap and by keyboard."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
SPENT = [('Flight', '1900', 'Travel'), ('Hotel', '380', 'Travel'), ('Taxi', '40', 'Travel'), ('Bus', '27', 'Travel'), ('Noodles', '436', 'Dining out'), ('<i>Aldi</i>', '412', 'Groceries'), ('Shoes', '186', 'Shopping'), ('Movie', '40', 'Fun'), ('Netflix', '23', '')]
INSIDE = "()=>{const c=document.querySelector('#skc').getBoundingClientRect();return c.left>=0&&c.right<=document.documentElement.clientWidth&&c.top>=0&&c.bottom<=innerHeight}"
# what a finger would hit in the middle of the card
ON_TOP = "()=>{const c=document.querySelector('#skc');const b=c.getBoundingClientRect();return [[.5,.1],[.5,.5],[.1,.9]].every(([x,y])=>c.contains(document.elementFromPoint(b.left+b.width*x,b.top+b.height*y)))}"


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    shown = lambda: page.is_visible('#skc')
    bar = lambda name: page.locator(f'#sk [role=button][aria-label^="{name}"]')
    dimmed = lambda: page.evaluate("[...document.querySelectorAll('#sk>rect:not(.on)')].length") if page.locator('#sk.dim').count() else 0
    away = lambda: (page.mouse.move(2, 2), page.wait_for_timeout(400))

    def add(desc, amount, bucket, sub=''):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.select_option('#e-cat', bucket)
        if bucket in ('needs', 'wants'):
            page.select_option('#e-sub', sub)
        tap('#e-go', 350)

    def point(name):
        bar(name).hover(position={'x': 6, 'y': 12})
        page.wait_for_timeout(150)

    t.visit('2026-12-20')
    t.sign_up('card@example.com')
    check('nothing to explain in an empty month', [page.locator('#sk [role=button]').count(), page.is_visible('#skt')], [0, False])
    t.add_account('Checking', 'checking', '5000')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=pay]', 50)
    for box, value in (('#p-src', 'Job'), ('#p-gross', '3509'), ('#p-ded', '313'), ('#p-tax', '872')):
        page.fill(box, value)
    tap('#f-pay .pri', 600)
    for desc, amount, sub in SPENT:
        add(desc, amount, 'wants', sub)
    t.view('overview')
    page.wait_for_timeout(300)
    page.locator('#sk').scroll_into_view_if_needed()

    # mouse
    away()
    check('says that you can', page.is_visible('#skt'))
    check('closed at first', shown(), False)
    point('Travel')
    check('pointing opens it', [shown(), text('#skc h3'), 'Flight$1,900' in text('#skc'), 'Bus' in text('#skc')], [True, 'Travel$2,347', True, False])
    check('the rest dims', dimmed() > 3)
    check('its path does not', page.evaluate("[...document.querySelectorAll('#sk>rect.on')].length"), 5)
    page.locator('#skc a, #skc button').first.hover()
    page.wait_for_timeout(500)
    check('the mouse can reach its button', shown())
    away()
    check('and leaving closes it', [shown(), page.inner_html('#skc'), dimmed()], [False, '', 0])
    point('Groceries')
    check('names are only text', [page.locator('#skc i').count(), '<i>Aldi</i>' in text('#skc')], [0, True])
    point('From balances')
    check('moving on changes it', 'more than you took home' in text('#skc'))
    bar('Travel').click(position={'x': 6, 'y': 12})
    away()
    check('a click keeps it open', [shown(), 'Travel' in text('#skc')], [True, True])
    check('without a focus ring', page.evaluate("document.activeElement.closest('#sk')"), None)
    bar('Travel').hover(position={'x': 6, 'y': 12})
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    check('Escape closes it, also with the mouse on a bar', shown(), False)
    bar('Travel').click(position={'x': 6, 'y': 12})
    page.mouse.click(5, 300)
    check('so does a click elsewhere', shown(), False)
    away()

    # every bar, at every width, inside the screen and on top
    for scheme, width in (('dark', 320), ('light', 390), ('dark', 768), ('light', 1280)):
        page.emulate_media(color_scheme=scheme)
        page.set_viewport_size({'width': width, 'height': 844})
        page.wait_for_timeout(300)
        names = page.evaluate("[...document.querySelectorAll('#sk [role=button]')].map(e=>e.getAttribute('aria-label').split(',')[0])")
        bad = []
        for name in names:
            bar(name).scroll_into_view_if_needed()
            hit = bar(name).tap if width < 760 else bar(name).click
            hit(position={'x': 6, 'y': 12})
            page.wait_for_timeout(350)
            if not (shown() and page.evaluate(INSIDE) and page.evaluate(ON_TOP) and text('#skc h3').startswith(name)):
                bad.append(name)
            if t.shots and name in ('Travel', 'From balances', 'Other Wants'):
                page.screenshot(path=f'{t.shots}/card-{width}-{name[:5].strip()}.png')
            page.keyboard.press('Escape')
        check(f'every card fits at {width}', [len(names) > 7, bad], [True, []])
        check(f'bars are big enough to tap at {width}', page.evaluate("Math.min(...[...document.querySelectorAll('#sk [role=button]')].map(e=>{const b=e.getBoundingClientRect();return Math.min(b.width,b.height)}))") >= 24)
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.wait_for_timeout(300)

    # keyboard
    bar('Shopping').focus()
    page.keyboard.press('Shift+Tab')
    page.wait_for_timeout(150)
    check('focus opens it', [shown(), 'Groceries' in text('#skc')], [True, True])
    page.keyboard.press('Tab')
    page.wait_for_timeout(150)
    check('and follows', 'Shopping' in text('#skc'))
    page.keyboard.press('Enter')
    check('Enter goes to its button', page.evaluate("document.activeElement.closest('#skc')!==null"))
    page.keyboard.press('Escape')
    check('Escape goes back', [shown(), page.evaluate("document.activeElement.getAttribute('aria-label')")], [False, 'Shopping, $186'])
    page.keyboard.press('Enter')
    check('Enter opens it again', shown())
    page.keyboard.press('Escape')

    # what it leads to
    bar('Travel').click(position={'x': 6, 'y': 12})
    tap('#skc button', 400)
    check('all of them in Activity', [page.url.endswith('#/activity'), len(t.texts('#xt tr[data-ed]'))], [True, 4])
    t.view('overview')
    page.wait_for_timeout(200)
    check('closed after that', shown(), False)
    bar('Travel').click(position={'x': 6, 'y': 12})
    tap('#prev', 300)
    check('another month closes it', shown(), False)
    tap('#next', 300)
    bar('Travel').click(position={'x': 6, 'y': 12})
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(600)
    check('locking clears it', page.inner_html('#skc'), '')


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}, has_touch=True), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
