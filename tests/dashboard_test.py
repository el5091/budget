"""Edit my dashboard: moving by mouse, finger, buttons and keyboard, hiding, widths, saving, warnings that cannot get lost."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve

serve()
DAY = '2026-12-16'
STANDARD = ['attention', 'numbers', 'flow', 'upcoming', 'buckets', 'latest']


def steps(t):
    page, check, tap = t.page, t.check, t.tap
    order = lambda p=page: p.evaluate("[...document.querySelectorAll('#dash > .dc')].filter(e=>!e.hidden).map(e=>e.dataset.dc)")
    look = lambda: page.evaluate("[...document.querySelectorAll('#dash > .dc:not([hidden])')].map(e=>[e.dataset.dc,Math.round(e.getBoundingClientRect().top)]).sort((a,b)=>a[1]-b[1]).map(e=>e[0])")
    button = lambda key, action: f'[data-dc="{key}"] > .dce [data-e={action}]'
    focused = lambda: page.evaluate("[document.activeElement.closest('.dc')?.dataset.dc,document.activeElement.dataset.e]")

    def width(key, w):
        tap(button(key, 'options'), 50)
        tap(f'[data-dc="{key}"] > .dce [data-w="{w}"]', 50)
        tap(button(key, 'options'), 50)

    def drag(key, target, side, steps=6):
        """side: where on the target to let go, from 0 to 1 across and down"""
        page.locator(button(key, 'grab')).scroll_into_view_if_needed()
        a = page.locator(button(key, 'grab')).bounding_box()
        b = page.locator(f'#dash > [data-dc="{target}"]').bounding_box()
        page.mouse.move(a['x'] + 10, a['y'] + 10)
        page.mouse.down()
        page.mouse.move(b['x'] + b['width'] * side[0], b['y'] + b['height'] * side[1], steps=steps)

    t.visit(DAY)
    t.sign_up('dash@example.com')
    page.wait_for_timeout(300)
    check('an empty budget can be arranged too', page.is_visible('#de-go'))
    tap('#sample', 1500)
    check('standard, warnings only when there are any', order(), STANDARD[1:])

    # buttons
    tap('#de-go')
    check('edit mode shows every card', [order(), focused()[0], page.is_visible('#ofr')], [STANDARD, None, False])
    check('what is under the controls cannot be used', page.evaluate("[...document.querySelectorAll('#dash > .dc > :not(.dce)')].every(e=>e.inert)"))
    tap(button('latest', 'up'))
    tap(button('latest', 'up'))
    check('moved up twice, the button keeps the focus', [order(), focused()], [['attention', 'numbers', 'flow', 'latest', 'upcoming', 'buckets'], ['latest', 'up']])
    check('said out loud', t.text('#de-s'), 'Latest, place 4 of 6')
    tap(button('attention', 'up'))
    check('the first cannot go up', order()[0], 'attention')
    tap('#de-no')
    check('cancel changes nothing', [order(), page.locator('.dce').count(), page.evaluate("[...document.querySelectorAll('#dash [inert],#ofr[inert]')].length")], [STANDARD[1:], 0, 0])
    tap('#de-go')
    tap('#de-ok')
    check('done without a change saves nothing', page.evaluate("document.querySelector('#toast').classList.contains('show')&&document.querySelector('#toast').textContent.includes('Dashboard')"), False)

    # keyboard
    tap('#de-go')
    page.focus(button('buckets', 'grab'))
    page.keyboard.press('ArrowUp')
    check('arrows do nothing before picking up', order(), STANDARD)
    page.keyboard.press('Enter')
    check('picked up', [page.get_attribute(button('buckets', 'grab'), 'aria-pressed'), t.text('#de-s').startswith('Plan picked up')], ['true', True])
    page.keyboard.press('ArrowUp')
    page.keyboard.press('ArrowLeft')
    check('moved', [order(), focused()], [['attention', 'numbers', 'buckets', 'flow', 'upcoming', 'latest'], ['buckets', 'grab']])
    page.keyboard.press('Escape')
    check('escape puts it back', [order(), t.text('#de-s')], [STANDARD, 'Plan put back, place 5 of 6'])
    page.keyboard.press(' ')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    check('dropped', [order()[-2:], t.text('#de-s')], [['latest', 'buckets'], 'Plan dropped, place 6 of 6'])

    # picked up, then something else
    page.focus(button('buckets', 'grab'))
    page.keyboard.press('Enter')
    page.focus(button('flow', 'grab'))
    now = order()
    page.keyboard.press('ArrowDown')
    check('arrows only move what was picked up', order(), now)
    page.keyboard.press('Enter')
    check('enter on another picks that one up', [page.get_attribute(button(k, 'grab'), 'aria-pressed') for k in ('flow', 'buckets')], ['true', 'false'])
    # the arrow also scrolled the page, which glides on for a moment: aim once it is still
    page.evaluate('''()=>new Promise(done=>{let at=-1,still=0;const look=()=>{still=scrollY===at?still+1:0;at=scrollY;
        still>=10?done():requestAnimationFrame(look)};look()})''')
    page.evaluate("document.querySelector('[data-dc=flow]').scrollIntoView({block:'center'})")
    box = page.locator(button('flow', 'grab')).bounding_box()
    page.mouse.move(box['x'] + 9, box['y'] + 9)
    page.mouse.down()
    check('the mouse takes over from the keyboard', [page.locator('.dragged').count(), page.locator('.picked').count()], [1, 0])
    page.mouse.up()
    check('let go in place', [order(), page.locator('.dragged').count()], [now, 0])

    # away and back
    t.view('me', 'mp-lk')
    tap('#lo-de')
    check('an unfinished draft is kept', order(), now)

    # mouse, on a screen tall enough to see both ends
    page.set_viewport_size({'width': 1280, 'height': 1600})
    drag('latest', 'numbers', (0.2, 0.5))
    check('a line shows where it goes', page.evaluate("[...document.querySelectorAll('.to-before')].map(e=>e.dataset.dc)"), ['numbers'])
    page.mouse.up()
    check('dropped before', order(), ['attention', 'latest', 'numbers', 'flow', 'upcoming', 'buckets'])
    drag('latest', 'upcoming', (0.5, 0.9))
    page.mouse.up()
    check('dropped below a wide one', order(), ['attention', 'numbers', 'flow', 'upcoming', 'latest', 'buckets'])
    drag('latest', 'attention', (0.5, 0.1))
    page.dispatch_event('#dash', 'pointercancel')
    page.mouse.up()
    check('a drag that is cut off changes nothing', [order()[0], page.locator('.dragged,.to-before,.to-after').count()], ['attention', 0])

    page.set_viewport_size({'width': 1280, 'height': 900})

    # width, hiding, parts
    width('flow', 6)
    check('full width', page.evaluate("document.querySelector('[data-dc=flow]').clientWidth===document.querySelector('#dash').clientWidth"))
    tap(button('attention', 'options'))
    check('warnings have no hide button', [page.locator(button('attention', 'hide')).count(), 'not be hidden' in t.text('[data-dc=attention] .dco')], [0, True])
    tap(button('attention', 'options'))
    tap(button('upcoming', 'options'))
    tap(button('upcoming', 'hide'))
    check('hidden, and listed', [order(), t.texts('#de-off div > span'), t.text('#de-s')], [['attention', 'numbers', 'flow', 'latest', 'buckets'], ['Coming up'], 'Coming up hidden'])
    tap(button('numbers', 'options'))
    page.uncheck('[data-part=worth]')
    page.uncheck('[data-part=rate]')
    check('lines can be left out', [page.is_visible('#k-nw'), page.is_visible('#k-rate'), page.evaluate("document.querySelector('#k-net').getClientRects().length>0")], [False, False, True])
    for part in ('net', 'spent', 'left'):
        page.uncheck(f'[data-part={part}]')
    check('but not the last one', page.is_disabled('[data-part=safe]'))
    tap('#de-ok')
    check('saved', [order(), t.text('#toast span')], [['numbers', 'flow', 'latest', 'buckets'], 'Dashboard saved'])
    check('seen in the order it is read', look(), ['numbers', 'flow', 'latest', 'buckets'])

    # what used to lead to a hidden card
    tap('#nv-add', 50)
    tap('.tabs button[data-t=exp]', 50)
    page.fill('#e-desc', 'Rent')
    page.fill('#e-amt', '9000')
    page.fill('#e-date', '2026-12-20')
    tap('#f-exp .pri', 500)
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    if page.is_visible('[data-al=short]'):
        tap('[data-al=short]')
    check('bills open in a window', [page.is_visible('#uw #up-l'), 'Rent' in t.text('#uw')], [True, True])
    tap('#uw-x')
    check('and go back', page.evaluate("document.querySelector('#up').parentElement.dataset.dc"), 'upcoming')
    check('warnings come first', order()[0], 'attention')

    # the month before: nothing to say there
    tap('#prev')
    check('another month', order(), ['flow', 'latest', 'buckets'])
    tap('#next')

    # warnings further down
    tap('#de-go')
    for _ in range(4):
        tap(button('attention', 'down'), 50)
    tap('#de-ok')
    check('a line on top leads there', [order()[-1], page.is_visible('#at-j'), t.text('#at-j').endswith('see below')], ['attention', True, True])
    tap('#at-j')
    check('it gets the focus', page.evaluate("!!document.activeElement.closest('#al-l')"))
    t.view('plan')
    check('a dot on the tab', [page.is_visible('#nv-at'), 'you' in t.text('#nv-at')], [True, True])
    t.view('overview')
    check('not while there', page.is_visible('#nv-at'), False)

    # other devices
    other = Suite(t.context.browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True))
    other.visit(DAY)
    other.page.fill('#au-e', 'dash@example.com')
    other.page.fill('#au-p', t.SIGN)
    other.page.click('#au-go')
    other.page.wait_for_selector('#lk-go')
    other.page.wait_for_timeout(700)
    other.unlock()
    check('the same on the phone', order(other.page), order())
    other.tap('#de-go')
    check('only rows while arranging', other.page.evaluate("[...document.querySelectorAll('#dash > .dc')].filter(e=>!e.hidden).every(e=>e.offsetHeight<90)"))
    touch = other.page.context.new_cdp_session(other.page)
    a = other.page.locator('[data-dc=attention] .dh').bounding_box()
    b = other.page.locator('#dash > [data-dc=numbers]').bounding_box()
    at = lambda box, y: [{'x': box['x'] + 20, 'y': y}]
    touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': at(a, a['y'] + 20)})
    for n in range(1, 8):
        touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': at(a, a['y'] + 20 + (b['y'] + 6 - a['y'] - 20) * n / 7)})
    touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    other.page.wait_for_timeout(300)
    check('dragged with a finger', order(other.page)[0], 'attention')

    # both at once: the draft stays, Done wins, Undo brings the other one back
    tap('#de-go')
    tap(button('latest', 'up'))
    tap('#de-ok', 1500)
    mine = order()
    check('a draft is not disturbed', order(other.page)[0], 'attention')
    other.tap('#de-ok', 1500)
    check('the later one wins', order()[0], 'attention')
    other.tap('#undo', 1500)
    check('undo brings back what was there', [order(), order(other.page)], [mine, mine])
    check('no errors there', other.errors, [])

    # nothing changed here, but elsewhere
    tap('#de-go')
    other.tap('#de-go')
    other.tap('[data-dc=latest] > .dce [data-e=up]')
    other.tap('#de-ok', 1500)
    tap('#de-ok', 1500)
    check('done without a change leaves the newer layout alone', [order(), order(other.page) != mine], [order(other.page), True])
    mine = order()

    # locking halfway
    tap('#de-go')
    tap('#de-add')
    tap('#lockb')
    check('locking ends it', [page.is_visible('#da'), t.text('#da-l'), page.locator('.dce').count(), page.is_visible('#de-b')], [False, '', 0, False])
    t.unlock()
    check('and nothing was saved', order(), mine)

    # a half-typed answer is not moved away
    t.fits('#dash .dc,#dash .dc *:not(svg *):not(.vh)', 'cards')
    tap('#de-go')
    tap(button('numbers', 'options'))
    t.fits('#dash .dce,#dash .dcb,#dash .dco,#de-b', 'editing')
    tap('#de-no')
    t.view('me', 'mp-lk')
    check('reset is in My account', page.is_visible('#lo-dr'))
    tap('#lo-dr')
    t.view('overview')
    check('standard again', order(), STANDARD)
    tap('#undo')
    check('undo', order(), mine)
    page.reload()
    page.wait_for_timeout(1200)
    check('after a reload', order(), mine)


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
