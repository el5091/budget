import sys,time
from playwright.sync_api import sync_playwright
from harness import WEB,serve,keep_options_open
serve()
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern'
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();ctx=br.new_context(viewport={'width':1100,'height':900});keep_options_open(ctx);ctx.set_default_timeout(6000);p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:200]))
    J=lambda s,a=None:p.evaluate(s,a);W=lambda ms=400:p.wait_for_timeout(ms);T=lambda s:J("s=>document.querySelector(s).click()",s);V=lambda s:J("s=>document.querySelector(s).textContent.trim()",s)
    card=lambda n:J("n=>{const c=[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n);return c?c.querySelector('.num').textContent:null}",n)
    vis=lambda s:J("s=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0}",s)
    pays=lambda:J("[...document.querySelectorAll('#pt tr[data-ed]')].map(r=>r.innerText?r.textContent.replace(/\\s+/g,' '):r.textContent.replace(/\\s+/g,' '))")
    pick=lambda s,l:p.select_option(s,label=l)
    def answer():
      if vis('#qst'): T('#qst');W(100)
    def on(day):
      ctx.clock.set_fixed_time(day+'T12:00:00');p.goto(WEB);W(1800)
      if J("!document.querySelector('#lock').hidden") and p.is_visible('#lk-p1'): p.fill('#lk-p1',PHRASE);p.click('#lk-go');p.wait_for_selector('#lock',state='hidden');W(900)
      answer()
    # setup: the amount varies; afterwards a tenth goes to savings
    on('2026-12-21');p.click('#au-sw');p.fill('#au-e','pay@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');p.wait_for_selector('#su-go')
    p.fill('#su-bal','1000');p.click('#su-go');ck('setup does not ask for gross',vis('#su-gross'),False);p.fill('#su-next','2026-12-25');p.click('#su-go');W(900)
    ck('typical amount is optional',vis('#su'),False);T('#nv-add');T('.tabs button[data-t=acct]');p.fill('#a-name','Savings');p.select_option('#a-type','savings');p.fill('#a-bal','500');T('#f-acct .pri');W(700)
    rule=lambda:(J("document.querySelector('.rrow[data-ed]').click()"),W(300))
    rule();ck('setup makes it vary',[p.is_checked('#ed-vary'),p.is_checked('#ed-adj')],[True,True]);T('#ed-sadd');pick('#ed-s0-to','Savings');p.fill('#ed-s0-v','110');T('#ed-spl [data-row="0"] [data-spu="pct"]');T('#ed-s');ck('over 100% refused','more than' in V('#ed-e'),True)
    p.fill('#ed-s0-v','10');p.fill('#ed-net','1800');ck('says who gets the rest',V('#ed-snote'),'$1,620.00 the rest');p.fill('#ed-net','');T('#ed-s');W(700);rule();ck('split is kept',[p.input_value('#ed-s0-v'),J("document.querySelector('#ed-s0-to').selectedOptions[0].textContent")],['10','Savings']);T('#ed-c')
    ck('nothing logged by itself',[card('Checking'),vis('#pdc'),pays()],['$1,000.00',False,[]]);ck('repeating list says it varies','Varies' in V('#recl') and 'Dec 24' in V('#recl'),True)
    ck('nothing logged by itself',[card('Checking'),vis('#pdc'),pays()],['$1,000.00',False,[]]);ck('repeating list says it varies','Varies' in V('#recl') and 'Dec 24' in V('#recl'),True)
    on('2026-12-23');ck('no question before payday',vis('#pdc'),False)
    # Christmas is a Friday: the money comes on Thursday
    on('2026-12-24');ck('asks a day early',vis('#pdc'),True);ck('and says why','Dec 25 is a bank holiday' in V('#pdc'),True);ck('still nothing logged',card('Checking'),'$1,000.00')
    ck('payday buttons do not touch',J("document.querySelector('#pd-skip').getBoundingClientRect().left-document.querySelector('#pd-go').getBoundingClientRect().right>=8"),True);p.click('#pd-go');ck('amount needed',V('#pd-e')!='',True);p.fill('#pd-net','2000');ck('split filled in',V('#pd-snote'),'$1,800.00 the rest');W(1500);ck('typing survives a sync',p.input_value('#pd-net'),'2000')
    p.click('#pd-go');W(900);ck('split into both',[card('Checking'),card('Savings')],['$2,800.00','$700.00']);ck('card goes away',vis('#pdc'),False);ck('row names both',['Checking + Savings' in x and 'Dec 24' in x for x in pays()],[True])
    p.click('#undo');W(900);answer();ck('undo takes it back and asks again',[card('Checking'),card('Savings'),vis('#pdc')],['$1,000.00','$500.00',True]);p.fill('#pd-net','2000');p.click('#pd-go');W(900)
    on('2026-12-25');ck('does not ask twice',[vis('#pdc'),len(pays())],[False,1])
    on('2027-01-08');p.click('#pd-skip');W(900);ck('skip logs nothing',[card('Checking'),vis('#pdc')],['$2,800.00',False])
    # a different split this time only
    on('2027-01-22');p.fill('#pd-net','1500');T('[data-row="0"] [data-spu="amt"]');p.fill('#pd-s0-v','1600');p.click('#pd-go');ck('split above the check refused','more than' in V('#pd-e'),True);p.fill('#pd-s0-v','500');p.click('#pd-go');W(900);ck('changed split used',[card('Checking'),card('Savings')],['$3,800.00','$1,200.00'])
    on('2027-02-20');ck('missed ones asked oldest first',['Feb 5' in V('#pdc'),'1 more' in V('#pdc')],[True,True]);p.fill('#pd-net','100');ck('usual split is back',V('#pd-snote'),'$90.00 the rest');T('#lockb');ck('locking clears the card',J("document.querySelector('#pdc').innerHTML"),'')
    on('2027-02-20');p.click('#pd-skip');W(700);ck('then the next','Feb 19' in V('#pdc'),True);p.click('#pd-skip');W(700)
    # one-off check with a split, then edit it
    def add():
      T('#nv-add');T('.tabs button[data-t=pay]')
    add();p.fill('#p-net','1000');pick('#p-to','Checking');p.click('#p-sadd');pick('#p-s0-to','Checking');p.fill('#p-s0-v','200');ck('same account twice trades places',J("document.querySelector('#p-to').selectedOptions[0].textContent"),'Savings');pick('#p-s0-to','Savings');T('#f-pay .pri');W(900);ck('one-off split',[card('Checking'),card('Savings')],['$4,600.00','$1,400.00'])
    add();T('#p-last');ck('same as last brings the split',[p.input_value('#p-net'),p.input_value('#p-s0-v')],['1000','200']);T('#add-x')
    J("document.querySelector('#pt tr[data-ed] td.a').click()");W(300);ck('edit shows the split',p.input_value('#ed-s0-v'),'200');p.fill('#ed-s0-v','300');T('#ed-s');W(900);ck('edit moves the money',[card('Checking'),card('Savings')],['$4,500.00','$1,500.00'])
    J("document.querySelector('#pt tr[data-ed] td.a').click()");W(300);T('#ed-spl [data-spx]');T('#ed-s');W(900);ck('removing the split gives it all to one',[card('Checking'),card('Savings')],['$4,800.00','$1,200.00'])
    # same amount every time still logs itself, split and moved for the weekend (Sat Feb 27 -> Fri Feb 26)
    add();p.fill('#p-date','2027-02-20');p.fill('#p-net','400');pick('#p-to','Checking');pick('#p-s0-to','Savings');p.fill('#p-s0-v','25');T('[data-row="0"] [data-spu="pct"]');pick('#p-rep','Every week');ck('repeat options appear',vis('#p-adj'),True);T('#f-pay .pri');W(1500);ck('this one is logged as typed',[card('Checking'),card('Savings')],['$5,100.00','$1,300.00'])
    on('2027-02-25');ck('not yet',card('Checking'),'$5,100.00');on('2027-02-26');W(600);ck('logged early for the weekend',[card('Checking'),card('Savings')],['$5,400.00','$1,400.00'])
    J("document.querySelector('.rrow[data-ed]').click()");W(300);ck('repeat can be switched to varies',vis('#ed-vary') and vis('#ed-adj'),True);T('#ed-c')
    ck('no page errors',errs,[]);print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
except Exception as e:
  F+=1;print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print(' - stopped:',str(e)[:500])
  import traceback;print(' - at',[l.lineno for l in traceback.extract_tb(e.__traceback__) if 'paycheck_test' in l.filename])
sys.exit(1 if F else 0)
