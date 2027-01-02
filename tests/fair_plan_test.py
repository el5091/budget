"""Pay still to come counts in the plan: rent before the second check is not overspending. Plan, Overview, safe to spend."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def log(kind, fields, selects):
        tap('#nv-add', 80)
        tap(f'.tabs button[data-t={kind}]', 80)
        for selector, value in selects.items():
            page.select_option(selector, **({'label': value} if selector in ('#e-from', '#p-to') else {'value': value}))
        for selector, value in fields.items():
            page.fill(selector, value)
        tap('#e-go' if kind == 'exp' else '#f-pay .pri', 700)

    t.visit('2027-01-13')
    t.sign_up('ann@example.com')
    t.add_account('Chase', 'checking', '9000')
    log('pay', {'#p-date': '2027-01-08', '#p-src': 'Work', '#p-net': '2000'}, {'#p-rep': 'biweekly', '#p-to': 'Chase'})
    log('exp', {'#e-date': '2027-01-01', '#e-desc': 'Rent', '#e-amt': '1700'}, {'#e-cat': 'needs', '#e-from': 'Chase'})
    t.view('plan')
    check('not over: the second check counts', [text('#b-needs-t'), text('#b-needs-n'), page.get_attribute('#b-needs-n', 'class')], ['of about $2,000', '$300 left, about $16 a day', 'mute sm'])
    check('says which', text('#b-sum'), 'Targets plan about $4,000 of about $4,000 take-home. Counts the paycheck due Jan 22.')
    t.fits('#b-sum,.brow,.brow *', 'fair-plan')
    t.view('overview')
    check('left to assign', [text('#k-net'), text('#k-left'), text('#k-left-n')], ['$2,000', '$2,300', 'with the paycheck due Jan 22'])
    check('the bars', 'of about $2,000' in text('#ov-b'))
    t.fits('.kg,.kg p,#ov-b *', 'fair-overview')
    # 3200 - 1700 = 1500 for 19 days, 9 of them until payday
    check('safe to spend', text('#sts-a'), '$710')
    tap('#sts', 300)
    check('explained', 'with pay still to come$3,200.00' in text('#sf-l') and 'Kept for after payday (10 of 19 days)' in text('#sf-l') and 'Left in your plan$710.52' in text('#sf-l'), True)
    t.fits('#sf,#sf-l dl,#sf-l dt,#sf-l dd', 'fair-safe')
    tap('#sf-x')
    log('exp', {'#e-date': '2027-01-12', '#e-desc': 'Roof', '#e-amt': '500'}, {'#e-cat': 'needs', '#e-from': 'Chase'})
    t.view('plan')
    check('really over is still over', [text('#b-needs-n'), page.get_attribute('#b-needs-n', 'class')], ['$200 over target', 'neg sm'])
    tap('#prev', 300)
    check('a month that is over counts nothing', text('#b-needs-t'), '')


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
