"""Exporting to a spreadsheet, and messages to remind someone of an IOU."""
import csv
import sys
from playwright.sync_api import sync_playwright
from harness import WEB, Suite, serve

serve()


def steps(t):
    page, check, tap, text, texts = t.page, t.check, t.tap, t.text, t.texts

    def expense(desc, amount, date):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-date', date)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.select_option('#e-cat', 'wants')
        tap('#e-go', 500)

    def iou(who, amount, note, date):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=owed]', 50)
        page.fill('#o-who', who)
        page.fill('#o-amt', amount)
        page.fill('#o-note', note)
        page.fill('#o-date', date)
        tap('#f-owed .pri', 500)

    t.visit('2026-12-20')
    t.sign_up('export@example.com')
    t.add_account('Checking', 'checking', '1000')
    tap('#exb')
    check('nothing to save yet', [text('#ex-n'), page.is_disabled('#ex-go')], ['Nothing logged then.', True])
    page.click('#ex-x')
    expense('=HYPERLINK("http://x")', '5', '2026-12-03')
    expense('Café, late', '7.25', '2026-12-04')
    expense('Old one', '9', '2025-06-01')
    tap('#exb')
    check('periods', texts('#ex-p option'), ['Dec 2026', 'All of 2026', 'All of 2025', 'Everything'])
    check('this month first', text('#ex-n'), '2 entries')
    check('says it is not encrypted', 'not encrypted' in text('#ex'))
    t.fits('#ex p, #ex button, #ex select', 'export')
    page.select_option('#ex-p', label='Everything')
    check('everything', text('#ex-n'), '3 entries')
    with page.expect_download() as download:
        page.click('#ex-go')
    check('name', download.value.suggested_filename, 'budget-all.csv')
    rows = list(csv.reader(open(download.value.path(), encoding='utf-8-sig', newline='')))
    check('rows', [[r[0], r[2], r[6]] for r in rows], [['Date', 'Description', 'Money out'], ['2025-06-01', 'Old one', '9.00'], ['2026-12-03', '\'=HYPERLINK("http://x")', '5.00'], ['2026-12-04', 'Café, late', '7.25']])
    check('window closes', page.is_visible('#ex'), False)

    # reminders
    iou('Sam', '40', 'dinner', '2026-12-10')
    iou('Ana', '12.50', '', '2026-12-20')
    t.view('accounts')
    tap('#ot tr:nth-child(1) [data-rem]')
    check('message', [text('#rm-t'), page.input_value('#rm-m')], ['Remind Sam', 'Hey Sam, just a reminder that you still owe me $40 for dinner (Dec 10). Thanks!'])
    t.fits('#rm p, #rm button', 'remind')
    page.fill('#rm-m', 'Hi Sam!')
    page.click('#rm-cp')
    page.wait_for_timeout(300)
    check('copies what is in the box', [page.evaluate('navigator.clipboard.readText()'), page.is_visible('#rm')], ['Hi Sam!', False])
    tap('#ot tr:nth-child(2) [data-rem]')
    check('without a note or an age', page.input_value('#rm-m'), 'Hey Ana, just a reminder that you still owe me $12.50. Thanks!')
    check('does not open the edit window', page.is_visible('#ed'), False)
    tap('#lockb', 600)
    check('cleared when locked', [page.input_value('#rm-m'), text('#rm-t'), page.is_visible('#rm')], ['', '', False])
    t.unlock()
    t.view('accounts')
    check('the list is on screen', page.is_visible('#ot [data-rem]'))
    t.fits('#owed td, #owed button, #owed select', 'owed')
    tap('#ot tr:nth-child(1) [data-rep]', 600)
    check('none once repaid', len(texts('#ot [data-rem]')), 1)


with sync_playwright() as p:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
    context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=WEB.rstrip('/'))
    Suite(context, sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
