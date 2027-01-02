"""My account -> Look: theme, start page and colors, on this device and others, before unlocking and after signing out."""
import sys

from playwright.sync_api import sync_playwright

from harness import API, WEB, Suite, serve

serve()
DAY = '2026-12-16'
VERMILION, TEAL = 'rgb(255, 74, 28)', 'rgb(11, 142, 163)'
VAR = "n=>{const e=document.createElement('i');e.style.color=`var(--${n})`;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c}"


def steps(t):
    page, check = t.page, t.check
    color = lambda name, p=page: p.evaluate(VAR, name)
    theme = lambda p=page: p.evaluate("getComputedStyle(document.body).backgroundColor==='rgb(255, 255, 255)'?'light':'dark'")
    copy = lambda p=page: p.evaluate("Object.entries(localStorage).filter(([k])=>k.startsWith('bt-look')).map(([,v])=>v)")

    t.visit(DAY)
    t.sign_up('look@example.com')
    page.wait_for_timeout(300)
    t.tap('#sample', 1500)
    check('nothing is saved or changed by itself', [copy(), color('main'), theme()], [[], VERMILION, 'light'])

    # light or dark
    t.view('me', 'mp-lk')
    t.tap('#lo-th [data-th=dark]')
    check('dark at once', [theme(), t.text('#toast span'), t.text('#lo-th [aria-pressed=true]')], ['dark', 'Always dark', 'Dark'])
    page.emulate_media(color_scheme='dark')
    t.tap('#lo-th [data-th=light]')
    check('light on a dark device', theme(), 'light')
    t.tap('#undo')
    check('undo', theme(), 'dark')
    page.emulate_media(color_scheme='light')
    check('the copy on the device says only that', copy(), ['{"theme":"dark"}'])

    # the app's color
    t.tap('[data-lo=main]')
    check('the kept colors are offered for the app', page.locator('#lc-l button').count(), 21)
    t.tap('[data-lc=teal]')
    check('only the app changes', [color('main'), color('wants'), color('bad'), color('debt')], ['rgb(61, 189, 204)', VERMILION, VERMILION, VERMILION])
    check('the text on it', color('on-main'), 'rgb(13, 13, 13)')

    # buckets and categories trade
    t.tap('[data-lo=wants]')
    check('colors that mean something else are not offered', page.locator('#lc-l [data-lc=teal],#lc-l [data-lc=amber],#lc-l [data-lc=pink]').count(), 0)
    check('says who has it', page.get_attribute('[data-lc=leaf]', 'aria-label'), 'Leaf green, now Groceries')
    t.tap('[data-lc=leaf]')
    check('traded', t.text('#toast span'), 'Wants is now leaf green, and Groceries vermilion')
    t.view('overview')
    bar = lambda n: page.evaluate("n=>getComputedStyle(document.querySelectorAll('#ov-b .f')[n]).backgroundColor", n)
    check('on Overview', bar(1), 'rgb(148, 212, 87)')
    check('in the flow chart', page.evaluate("[...document.querySelectorAll('#sk > rect')].some(r=>getComputedStyle(r).fill==='rgb(148, 212, 87)')"))
    t.view('plan')
    check('on Plan', page.evaluate("[...document.querySelectorAll('[data-v=plan] i,[data-v=plan] .f')].some(r=>getComputedStyle(r).backgroundColor==='rgb(148, 212, 87)')"))
    t.view('accounts')
    check('debts keep theirs', page.evaluate("getComputedStyle(document.querySelector('#debt div')).borderTopColor"), VERMILION)

    # a color of your own
    t.view('me', 'mp-lk')
    t.tap('[data-lo=needs]')
    page.evaluate("document.querySelector('#lc-o').open=true")
    page.fill('#lc-c', 'nope')
    page.press('#lc-c', 'Enter')
    check('nonsense is refused', [t.text('#lc-e'), page.is_visible('#lc')], ['That is not a color code. It looks like #3a7bd5.', True])
    page.fill('#lc-c', '111')
    check('says it was adjusted', t.text('#lc-n'), 'Made a little lighter or darker where needed, so it stays readable.')
    page.fill('#lc-c', '#43c08f')
    check('says it looks like another bucket', 'color of Savings' in t.text('#lc-n'))
    page.fill('#lc-c', '#ff00aa')
    page.press('#lc-c', 'Enter')
    page.wait_for_timeout(200)
    check('saved', t.text('#toast span'), 'Needs is now your own color')
    t.tap('[data-lo=needs]')
    check('the box shows what was asked for', page.input_value('#lc-c'), '#ff00aa')
    page.focus('#lc-h')
    page.keyboard.press('ArrowRight')
    check('sliders write the code', page.input_value('#lc-c') != '#ff00aa')
    page.keyboard.press('Escape')

    # a name with quotes and tags is only ever text
    page.evaluate("document.querySelector('#lo-cd').open=true")
    check('each category has a button', page.locator('#lo-c button').count(), 14)

    # before unlocking, and the start page
    page.select_option('#lo-st', 'plan')
    page.wait_for_timeout(300)
    check('only the theme, the color and the page are on the device', copy(), ['{"theme":"dark","start":"plan","main":"teal"}'])
    t.tap('#lockb')
    page.goto('about:blank')
    page.goto(WEB)
    page.wait_for_selector('#lk-go')
    page.wait_for_timeout(500)
    check('the lock screen has the look', [theme(), color('main'), color('wants')], ['dark', 'rgb(61, 189, 204)', VERMILION])
    t.unlock()
    check('opens on Plan', [page.evaluate('location.hash'), page.is_visible('[data-v=plan]')], ['#/plan', True])
    check('and has every color again', color('wants'), 'rgb(148, 212, 87)')
    t.view('accounts')
    page.reload()
    page.wait_for_timeout(1000)
    check('a reload stays where you were', page.evaluate('location.hash'), '#/accounts')
    t.tap('#lockb')
    t.unlock()
    check('so does locking', page.evaluate('location.hash'), '#/accounts')
    check('no flash: set before the page is drawn', page.evaluate("[...document.head.children].findIndex(e=>/look\\.js/.test(e.src))<[...document.head.children].findIndex(e=>/app\\.css/.test(e.href))"))
    page.context.set_offline(True)
    page.reload()
    page.wait_for_timeout(1200)
    check('offline too', theme(), 'dark')
    page.context.set_offline(False)
    page.reload()
    page.wait_for_timeout(1000)

    # another device
    other = Suite(t.context.browser.new_context(viewport={'width': 390, 'height': 844}))
    other.visit(DAY)
    check('the sign-in screen is standard', [theme(other.page), color('main', other.page)], ['light', VERMILION])
    other.page.fill('#au-e', 'look@example.com')
    other.page.fill('#au-p', t.SIGN)
    other.page.click('#au-go')
    other.page.wait_for_selector('#lk-go')
    other.page.wait_for_timeout(700)
    other.unlock()
    check('the look is there', [theme(other.page), color('wants', other.page)], ['dark', 'rgb(148, 212, 87)'])
    check('and the start page, once', other.page.evaluate('location.hash'), '#/plan')
    other.tap('[data-lo=main]')
    other.tap('[data-lc=vermilion]')
    page.wait_for_timeout(1200)
    check('a change arrives', color('main'), VERMILION)

    # easier to tell apart, and back to standard
    t.view('me', 'mp-lk')
    t.tap('#lo-cb')
    check('four clear colors', [color('savings'), page.is_hidden('#lo-cb')], ['rgb(69, 231, 122)', True])
    t.tap('#lo-r')
    check('standard again', [color('needs'), color('wants'), page.is_hidden('#lo-rw')], ['rgb(106, 157, 245)', VERMILION, True])
    t.tap('#undo')
    check('undo brings them back', color('savings'), 'rgb(69, 231, 122)')
    t.tap('#lo-r')
    t.tap('#lo-th [data-th=""]')
    check('automatic again', theme(), 'light')

    t.fits('#me .lo button,#me .set .rng button', 'look')
    t.tap('[data-lo=main]')
    page.evaluate("document.querySelector('#lc-o').open=true")
    t.fits('#lc *:not(span)', 'colors')
    t.tap('#lockb')
    check('locking closes it', [page.is_visible('#lc'), t.text('#lc-l'), t.text('#lo-c')], [False, '', ''])
    t.unlock()

    # signing out leaves nothing
    t.view('me', 'mp-lk')
    t.tap('#lo-th [data-th=dark]')
    other.page.wait_for_timeout(1000)
    other.view('me', 'mp-ac')
    other.page.on('dialog', lambda d: d.accept())
    other.tap('#sob', 200)
    other.tap('#sob', 1500)
    check('signed out', [copy(other.page), theme(other.page)], [[], 'light'])
    check('no errors there', other.errors, [])


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
