import datetime,json,sys,time
from playwright.sync_api import sync_playwright
from harness import WEB,serve,keep_options_open
serve()
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
with sync_playwright() as pw:
  br=pw.chromium.launch();ctx=br.new_context(viewport={"width":390,"height":800});keep_options_open(ctx);ctx.set_default_timeout(5000);page=ctx.new_page()
  errs=[];page.on("pageerror",lambda e:errs.append("uncaught "+str(e)[:300]))
  page.on("console",lambda m:errs.append("console "+m.text[:300]) if m.type=="error" else None);hosts=set();ctx.on("request",lambda r:hosts.add(r.url.split("/")[2]) if r.url.startswith("http") else None)
  def go(pg=None):
    pg=pg or page;pg.goto(WEB);pg.wait_for_timeout(2500);return pg.main_frame
  fr=go()
  J=lambda s,a=None: fr.evaluate(s,a)
  T=lambda s: J(f"document.querySelector({json.dumps(s)}).click()")
  V=lambda s: J(f"document.querySelector({json.dumps(s)}).textContent.trim()")
  W=lambda ms=300: page.wait_for_timeout(ms)
  is_open=lambda i: J("i=>document.querySelector(i).open",i)
  def until(cond,n=40):
    for i in range(n):
      if J(cond): return True
      W(250)
    return False
  def unlock(): fr.fill('#lk-p1','maple tugboat crimson fern');page.click('#lk-go');until("document.querySelector('#lock').hidden")
  today=J("(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()");td=datetime.date.fromisoformat(today)
  page.click('#au-sw');fr.fill('#au-e','new@example.com');fr.fill('#au-p','velvet otter lantern quilt');page.click('#au-go');page.wait_for_selector('#lk-p2')
  fr.fill('#lk-p1','maple tugboat crimson fern');fr.fill('#lk-p2','maple tugboat crimson fern');page.click('#lk-go')
  ck('setup opens by itself',until("document.querySelector('#su').open"),True);ck('starts with the balance',V('#su-h'),'How much is in the account you spend from?')
  page.click('#su-go');ck('needs a balance',V('#su-e').startswith('Enter a balance'),True);fr.fill('#su-bal','1500.50')
  # locking throws the answers away, and setup comes back
  page.evaluate("document.querySelector('#lockf').click()");W();ck('lock closes setup and empties it',[is_open('#su'),V('#su-b')],[False,'']);unlock()
  ck('setup returns after unlocking',until("document.querySelector('#su').open"),True);ck('answers gone',fr.input_value('#su-bal'),'')
  fr.fill('#su-bal','1500.50');page.click('#su-go');ck('question 2',V('#su-n'),'Question 2 of 2');ck('nothing saved yet',J("document.querySelectorAll('.card').length"),0)
  page.click('#su-bk');ck('Back keeps the balance',fr.input_value('#su-bal'),'1500.50');page.click('#su-go')
  fr.fill('#su-net','2000');fr.fill('#su-next',today);page.click('#su-go');ck('payday must be later than today',V('#su-e').startswith('Pick a date after today'),True)
  nx=(td+datetime.timedelta(days=5)).isoformat();fr.fill('#su-next',nx);page.click('#su-go');until("document.querySelectorAll('.card').length===1")
  ck('net worth starts from the real balance',V('#k-nw'),'$1,501');ck('paycheck repeats, none logged yet',[V('#recl .rrow b'),J("document.querySelectorAll('#pt tr[data-ed]').length")],['Paycheck',0])
  ck('the split starts at the usual one',J("['needs','wants','savings','invest'].map(k=>document.querySelector('#t-'+k).value)"),['50','30','10','10'])
  W(700);ck('then the app, with nothing in the way',J("document.querySelectorAll('dialog[open]').length"),0)
  # the other accounts, as the first step afterwards
  def account(name,kind,bal): T('#nv-add');T('.tabs button[data-t=acct]');fr.fill('#a-name',name);fr.select_option('#a-type',kind);fr.fill('#a-bal',bal);T('#f-acct .pri');W(600)
  ck('the line asks for the others',V('#chk-t'),'Next: Add your savings, cards and loans');account('Credit card','credit','200');account('Car <b>loan</b>','loan','4000')
  ck('three accounts',J("[...document.querySelectorAll('.card b')].map(b=>b.textContent).sort()"),['Car <b>loan</b>','Checking','Credit card'])
  ck('debts count',V('#k-nw'),'−$2,700')
  # checklist
  ck('checklist counts',V('#chk-n'),'3 of 7 done');page.click('[data-chk=exp]');fr.fill('#e-desc','Rent');fr.fill('#e-amt','100');T('#f-exp .pri');until("document.querySelector('#chk-n').textContent==='4 of 7 done'")
  ck('expense ticks off',V('#chk-n'),'4 of 7 done');page.click('[data-chk=plan]');T('#pl-keep');W(500);J("location.hash='#/overview'");W(300)
  for i in range(4): T('#nv-add');fr.fill('#e-desc','Bread');fr.fill('#e-amt','3.50');T('#f-exp .pri');W(500)
  page.click('[data-chk=rk]');fr.fill('#rk-p','maple tugboat crimson fern');page.click('#rk-go');until("document.querySelector('#rk-k').textContent");fr.fill('#rk-c',V('#rk-k')[-4:]);page.click('#rk-go');until("!document.querySelector('#rk').open");page.click('[data-chk=bk]');T('#bk-cp');W(2200);T('#bk-c');ck('checklist leaves when finished',until("document.querySelector('#chk').hidden"),True)
  W(800);fr=go();until("document.querySelector('#lock').hidden");W(1000);ck('nothing pops up next time',J("document.querySelectorAll('dialog[open]').length"),0)
  # a phone: our sheets, never the system pickers
  ph=br.new_context(viewport={'width':390,'height':760},has_touch=True,is_mobile=True);keep_options_open(ph);ph.set_default_timeout(5000);m=ph.new_page();m.on('pageerror',lambda e:errs.append('phone '+str(e)[:300]))
  m.goto(WEB);m.wait_for_selector('#au-e');m.fill('#au-e','new@example.com');m.fill('#au-p','velvet otter lantern quilt');m.tap('#au-go');m.wait_for_selector('#lk-p1',state='visible');m.fill('#lk-p1','maple tugboat crimson fern');m.tap('#lk-go');m.wait_for_selector('#lock',state='hidden');m.wait_for_timeout(900)
  def tapc(sel):
    m.locator(sel).evaluate("e=>e.scrollIntoView({block:'center'})");b=m.locator(sel).bounding_box();m.touchscreen.tap(b['x']+b['width']/2,b['y']+b['height']/2);m.wait_for_timeout(350)
  pop=lambda: m.evaluate("(()=>{const d=document.querySelector('#dd');if(!d)return null;const r=d.getBoundingClientRect();return [d.className.includes('sheet'),Math.round(innerHeight-r.bottom),Math.round(r.width)]})()")
  m.tap('#nv-add');tapc('#e-cat');ck('phone dropdown is a bottom sheet',pop(),[True,0,390]);m.tap('#dd [data-i="1"]');ck('phone picks from the sheet',[m.input_value('#e-cat'),pop()],['wants',None])
  tapc('#e-date');ck('phone calendar is a sheet',pop(),[True,0,390]);m.tap('#dd [data-cm="-1"]');lab=m.text_content('#dd .ch b');m.touchscreen.tap(195,60);m.wait_for_timeout(350);ck('tap outside closes only the sheet',[pop(),m.evaluate("document.querySelector('#add').open")],[None,True])
  m.tap('#add-x');m.tap('#meb');m.wait_for_timeout(300);tapc('#al');ck('setting outside a label opens too',pop(),[True,0,390]);m.tap('#dd [data-i="1"]');ck('auto-lock changed from the sheet',m.evaluate("document.querySelector('#al').value"),'15');ph.close()
  ck('no script or page errors',errs,[])
  print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print('errors:',errs[:5])

sys.exit(1 if F else 0)
