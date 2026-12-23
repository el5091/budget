import os,sys,json,subprocess,shutil,time,re,datetime
HERE=os.path.dirname(os.path.abspath(__file__));APP=os.path.join(os.path.dirname(HERE),'dist');SITE=os.path.join(HERE,'.site')
def stage(site=SITE,test_config=True):
    shutil.rmtree(site,ignore_errors=True);shutil.copytree(APP,site,ignore=shutil.ignore_patterns('tests','.git','*.zip'))
    if test_config: shutil.copy(os.path.join(HERE,'config.test.js'),os.path.join(site,'config.js'))
    csp=os.path.join(site,'index.html');h=open(csp,encoding='utf-8').read();host='https://cpuojrqilhcbiqeergga.supabase.co';assert host in h;open(csp,'w',encoding='utf-8').write(h.replace(host,'http://127.0.0.1:8081'))  # let the page reach the stand-in server
from playwright.sync_api import sync_playwright
os.environ.setdefault("NO_PROXY", "127.0.0.1,localhost")
for n in ("NODE_OPTIONS","NODE_PATH","NODE_COMPILE_CACHE","PLAYWRIGHT_NODEJS_PATH"): os.environ.pop(n,None)
os.environ["WS_NO_BUFFER_UTIL"]=os.environ["WS_NO_UTF_8_VALIDATE"]="1"
stage()
mock=subprocess.Popen(['node',os.path.join(HERE,'mock-server.js')]);web=subprocess.Popen(['python3','-m','http.server','8080','-d',SITE],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(1.5)
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern'
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();ctx=br.new_context(viewport={'width':1100,'height':900});ctx.set_default_timeout(6000);p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:200]))
    J=lambda s,a=None:p.evaluate(s,a);W=lambda ms=400:p.wait_for_timeout(ms);T=lambda s:J("s=>document.querySelector(s).click()",s);V=lambda s:J("s=>document.querySelector(s).textContent.trim()",s)
    card=lambda n:J("n=>{const c=[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n);return c?c.querySelector('.num').textContent:null}",n)
    vis=lambda s:J("s=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0}",s)
    pays=lambda:J("[...document.querySelectorAll('#pt tr[data-ed]')].map(r=>r.innerText?r.textContent.replace(/\\s+/g,' '):r.textContent.replace(/\\s+/g,' '))")
    pick=lambda s,l:p.select_option(s,label=l)
    def on(day):
      ctx.clock.set_fixed_time(day+'T12:00:00');p.goto('http://localhost:8080/');W(1800)
      if J("!document.querySelector('#lock').hidden") and p.is_visible('#lk-p1'): p.fill('#lk-p1',PHRASE);p.click('#lk-go');p.wait_for_selector('#lock',state='hidden');W(900)
    # setup: the amount varies, a tenth goes to savings
    on('2026-12-21');p.click('#au-sw');p.fill('#au-e','pay@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');p.wait_for_selector('#su-go')
    p.locator('#su-b input[type=number]').nth(0).fill('1000');p.locator('#su-b input[type=number]').nth(1).fill('500');p.click('#su-go')
    ck('setup starts on "varies"',p.input_value('#su-vary'),'1');ck('and does not ask for gross',vis('#su-gross'),False)
    p.fill('#su-next','2026-12-25');p.click('#su-sadd');pick('#su-s0-to','Savings');p.fill('#su-s0-v','110');T('[data-spu="su:0:pct"]');p.click('#su-go');ck('over 100% refused','more than' in V('#su-e'),True)
    p.fill('#su-s0-v','10');p.fill('#su-net','1800');ck('says who gets the rest',V('#su-snote'),'Checking gets the rest: $1,620.00');p.click('#su-go');p.click('#su-bk');ck('split survives going back',[p.input_value('#su-s0-v'),J("document.querySelector('#su-s0-to').selectedOptions[0].textContent")],['10','Savings'])
    p.fill('#su-net','');p.click('#su-go');ck('typical amount is optional',V('#su-n'),'Step 3 of 3');p.click('#su-go');W(900);J("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    ck('nothing logged by itself',[card('Checking'),vis('#pdc'),pays()],['$1,000.00',False,[]]);ck('repeating list says it varies','Varies' in V('#recl') and 'Dec 24' in V('#recl'),True)
    on('2026-12-23');ck('no question before payday',vis('#pdc'),False)
    # Christmas is a Friday: the money comes on Thursday
    on('2026-12-24');ck('asks a day early',vis('#pdc'),True);ck('and says why','Dec 25 is a bank holiday' in V('#pdc'),True);ck('still nothing logged',card('Checking'),'$1,000.00')
    ck('payday buttons do not touch',J("document.querySelector('#pd-skip').getBoundingClientRect().left-document.querySelector('#pd-go').getBoundingClientRect().right>=8"),True);p.click('#pd-go');ck('amount needed',V('#pd-e')!='',True);p.fill('#pd-net','2000');ck('split filled in',V('#pd-snote'),'Checking gets the rest: $1,800.00');W(1500);ck('typing survives a sync',p.input_value('#pd-net'),'2000')
    p.click('#pd-go');W(900);ck('split into both',[card('Checking'),card('Savings')],['$2,800.00','$700.00']);ck('card goes away',vis('#pdc'),False);ck('row names both',['Checking + Savings' in x and 'Dec 24' in x for x in pays()],[True])
    p.click('#undo');W(900);ck('undo takes it back and asks again',[card('Checking'),card('Savings'),vis('#pdc')],['$1,000.00','$500.00',True]);p.fill('#pd-net','2000');p.click('#pd-go');W(900)
    on('2026-12-25');ck('does not ask twice',[vis('#pdc'),len(pays())],[False,1])
    on('2027-01-08');p.click('#pd-skip');W(900);ck('skip logs nothing',[card('Checking'),vis('#pdc')],['$2,800.00',False])
    # a different split this time only
    on('2027-01-22');p.fill('#pd-net','1500');T('[data-spu="pd:0:amt"]');p.fill('#pd-s0-v','1600');p.click('#pd-go');ck('split above the check refused','more than' in V('#pd-e'),True);p.fill('#pd-s0-v','500');p.click('#pd-go');W(900);ck('changed split used',[card('Checking'),card('Savings')],['$3,800.00','$1,200.00'])
    on('2027-02-20');ck('missed ones asked oldest first',['Feb 5' in V('#pdc'),'1 more' in V('#pdc')],[True,True]);p.fill('#pd-net','100');ck('usual split is back',V('#pd-snote'),'Checking gets the rest: $90.00');T('#lockb');ck('locking clears the card',J("document.querySelector('#pdc').innerHTML"),'')
    on('2027-02-20');p.click('#pd-skip');W(700);ck('then the next','Feb 19' in V('#pdc'),True);p.click('#pd-skip');W(700)
    # one-off check with a split, then edit it
    def add():
      T('#nv-add');T('.tabs button[data-t=pay]')
    add();p.fill('#p-net','1000');pick('#p-to','Checking');p.click('#p-sadd');pick('#p-s0-to','Checking');p.fill('#p-s0-v','200');T('#f-pay .pri');ck('same account twice refused','once' in V('#add-e'),True);pick('#p-s0-to','Savings');T('#f-pay .pri');W(900);ck('one-off split',[card('Checking'),card('Savings')],['$4,600.00','$1,400.00'])
    add();T('#p-last');ck('same as last brings the split',[p.input_value('#p-net'),p.input_value('#p-s0-v')],['1000','200']);T('#add-x')
    J("document.querySelector('#pt tr[data-ed] td.a').click()");W(300);ck('edit shows the split',p.input_value('#ed-s0-v'),'200');p.fill('#ed-s0-v','300');T('#ed-s');W(900);ck('edit moves the money',[card('Checking'),card('Savings')],['$4,500.00','$1,500.00'])
    J("document.querySelector('#pt tr[data-ed] td.a').click()");W(300);T('#ed-spl [data-spx]');T('#ed-s');W(900);ck('removing the split gives it all to one',[card('Checking'),card('Savings')],['$4,800.00','$1,200.00'])
    # same amount every time still logs itself, split and moved for the weekend (Sat Feb 27 -> Fri Feb 26)
    add();p.fill('#p-date','2027-02-20');p.fill('#p-net','400');pick('#p-to','Checking');p.click('#p-sadd');pick('#p-s0-to','Savings');p.fill('#p-s0-v','25');T('[data-spu="p:0:pct"]');pick('#p-rep','Every week');ck('repeat options appear',vis('#p-adj'),True);T('#f-pay .pri');W(1500);ck('this one is logged as typed',[card('Checking'),card('Savings')],['$5,100.00','$1,300.00'])
    on('2027-02-25');ck('not yet',card('Checking'),'$5,100.00');on('2027-02-26');W(600);ck('logged early for the weekend',[card('Checking'),card('Savings')],['$5,400.00','$1,400.00'])
    J("document.querySelector('.rrow[data-ed]').click()");W(300);ck('repeat can be switched to varies',vis('#ed-vary') and vis('#ed-adj'),True);T('#ed-c')
    ck('no page errors',errs,[]);print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
except Exception as e:
  F+=1;print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print(' - stopped:',str(e)[:500])
  import traceback;print(' - at',[l.lineno for l in traceback.extract_tb(e.__traceback__) if 'paycheck_test' in l.filename])
finally: mock.terminate();web.terminate()
sys.exit(1 if F else 0)
