"""One style and one name for each thing, on every page and in every window. The rules are in CLAUDE.md, Design rules."""
import re
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve

PAGES = [('overview', ''), ('activity', 'expenses'), ('activity', 'paychecks'), ('activity', 'repeats'), ('plan', 'month'),
         ('plan', 'goals'), ('plan', 'trends'), ('accounts', ''), ('invest', ''),
         ('me', 'mp-ac'), ('me', 'mp-lk'), ('me', 'mp-dt'), ('me', 'mp-hp')]
# these look different on purpose: full screen, and the first steps
SPECIAL = ('yr', 'su')
# words with another name now; "bucket" stays only in the code
OLD_WORDS = r'bucket|log it|usual plan|left to assign|allocated|sorting words|recognise|this tracker|the tracker|where the money sits|deposit to|deposited to|went into|moves into|paid back\b(?! to)|new list|edit list|delete list|show me around|\bgross\b|deductions?\b|\bious?\b|outstanding|pays? down|\btargets?\b|unassigned|account password|twelvedata|finnhub'

# every text that can be read, also in attributes, and in what is not on screen right now
WORDS = """()=>{const out=[];const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
while(walk.nextNode()){const n=walk.currentNode;if(!n.parentElement.closest('script,style,#xt,#sk'))out.push(n.textContent)}
for(const e of document.querySelectorAll('[aria-label],[data-tip],[placeholder]'))out.push(e.getAttribute('aria-label')||'',e.dataset.tip||'',e.placeholder||'');
return out.join('\\n')}"""


def steps(t):
    page, check, tap = t.page, t.check, t.tap
    js = page.evaluate
    old_words = set()

    def look_for_old_words():
        old_words.update(w.lower() for w in re.findall(OLD_WORDS, js(WORDS), re.I))

    t.visit('2026-12-27')
    t.sign_up('ann@example.com')
    for view, part in PAGES:
        t.view(view)
        look_for_old_words()
    t.view('overview')
    tap('#sample', 1500)
    for view, part in PAGES:
        t.view(view)
        if part:
            tap(f'[data-v={view}] .parts [data-s={part}]')
        look_for_old_words()
    for ref in ('#recl .rrow', '#xt tr[data-ed]', '#pt tr[data-ed]', '#ot tr[data-ed]', '#cards [data-ed]'):
        js(f"document.querySelector('{ref}').click()")
        page.wait_for_timeout(150)
        look_for_old_words()
        js("document.querySelector('#ed').close()")
    check('each thing has one name', sorted(old_words), [])

    # every window, opened empty: what they share does not depend on what is in them
    windows = js("[...document.querySelectorAll('dialog')].map(d=>d.id)")
    windows = [w for w in windows if w not in SPECIAL]
    look = '''id=>{const d=document.getElementById(id);d.showModal();const s=getComputedStyle(d),r=d.getBoundingClientRect();
      const x=[...d.querySelectorAll('button[aria-label=Close]')].filter(b=>b.getClientRects().length).map(b=>{const q=b.getBoundingClientRect();return [q.width,q.height,Math.round(r.right-q.right),Math.round(q.top-r.top)]});
      const place=[Math.round(r.left),Math.round(innerWidth-r.right),Math.round(innerHeight-r.bottom),s.borderRadius];
      const wide=innerWidth>600&&Math.abs(r.left-(innerWidth-r.right))<2;
      const out=JSON.stringify([s.backgroundColor,s.color,x,innerWidth>600?[wide,s.borderRadius,s.paddingLeft]:place]);
      d.querySelector('button[aria-label=Close]').click();return [out,d.open]}'''
    for width, scheme in ((390, 'light'), (390, 'dark'), (1280, 'light'), (1280, 'dark')):
        page.set_viewport_size({'width': width, 'height': 844})
        page.emulate_media(color_scheme=scheme)
        seen = {}
        for w in windows:
            style, is_open = js(look, w)
            seen.setdefault(style, []).append(w)
            if is_open:
                seen.setdefault('the × does not close it', []).append(w)
        check(f'every window looks and closes alike {width} {scheme}', [len(seen), list(seen.values()) if len(seen) > 1 else []], [1, []])
    page.emulate_media(color_scheme='light')
    page.set_viewport_size({'width': 1280, 'height': 900})

    # sizes of what is on each page. The header has to fit its words, and pictures are drawn by the charts
    sizes = '''v=>{const q=s=>[...document.querySelectorAll(`[data-v=${v}] `+s)].filter(e=>e.getClientRects().length&&!e.closest('svg,.dcb'));
      const size=e=>Math.round(parseFloat(getComputedStyle(e).fontSize)),words=e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
      const isHead=e=>getComputedStyle(e).fontFamily.includes('Sofia');
      const all=q('*').filter(words),bad=(l,ok)=>[...new Set(l.filter(e=>!ok.includes(size(e))).map(e=>`${e.tagName}.${e.className}#${e.id} ${size(e)}`))];
      const big=all.filter(e=>isHead(e)&&size(e)>36);
      return {text:bad(all.filter(e=>!isHead(e)&&!e.closest('button.x,.icb,.stp')),[12,14,16]),
        heads:bad(all.filter(e=>isHead(e)&&size(e)<=36),[20,22,28,36]),big:big.length>1?big.map(e=>e.id):[],
        orange:q('.hd .pri').map(e=>e.textContent),
        corners:[...new Set(q('*').map(e=>getComputedStyle(e).borderTopLeftRadius).filter(r=>r.endsWith('px')&&!['0px','2px','3px','4px','7px','8px','10px','16px'].includes(r)))]}}'''
    for width in (390, 1280):
        page.set_viewport_size({'width': width, 'height': 900})
        for view, part in PAGES:
            t.view(view)
            if part:
                tap(f'[data-v={view}] .parts [data-s={part}]')
            check(f'one set of sizes and corners: {view} {part} {width}', js(sizes, view), {'text': [], 'heads': [], 'big': [], 'orange': [], 'corners': []})
    row = '''[...document.querySelectorAll('[data-v=me] .set:not(.sw)')].filter(s=>s.getClientRects().length).map(s=>{
      const r=s.getBoundingClientRect().right,c=[...s.querySelectorAll('button,select')].filter(b=>b.getClientRects().length&&!b.closest('#me-yr')||innerWidth>600&&b.getClientRects().length).map(b=>b.getBoundingClientRect().right);
      return c.length&&Math.abs(r-Math.max(...c))>4?s.querySelector('b').textContent:''}).filter(Boolean)'''
    for width in (320, 360, 390):
        page.set_viewport_size({'width': width, 'height': 900})
        check(f'every tab of My account fits {width}', js('''()=>{const p=document.querySelector('.me .parts');return p.scrollWidth<=p.clientWidth+1}'''), True)
    for width in (390, 1280):
        page.set_viewport_size({'width': width, 'height': 900})
        for part in ('mp-ac', 'mp-lk', 'mp-dt', 'mp-hp'):
            t.view('me', part)
            check(f'one part of My account at a time {part} {width}', js('''()=>[...document.querySelectorAll('.mp')].filter(e=>e.getClientRects().length).map(e=>e.id)'''), [part])
            check(f'every button there ends at the right edge {part} {width}', js(row), [])
    check('the years have their button', page.locator('#me-yr button').count() > 0)
    t.view('activity')
    tap('[data-v=activity] .parts [data-s=paychecks]')
    check('money in is green, with a plus', js('''[...document.querySelectorAll('#pt .b b')].every(e=>e.className==='up'&&e.textContent[0]==='+')'''), True)


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)
