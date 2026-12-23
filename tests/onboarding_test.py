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
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();ctx=br.new_context(viewport={"width":390,"height":800});ctx.set_default_timeout(5000);page=ctx.new_page()
    errs=[];page.on("pageerror",lambda e:errs.append("uncaught "+str(e)[:300]))
    page.on("console",lambda m:errs.append("console "+m.text[:300]) if m.type=="error" else None);hosts=set();ctx.on("request",lambda r:hosts.add(r.url.split("/")[2]) if r.url.startswith("http") else None)
    def go(pg=None):
      pg=pg or page;pg.goto("http://localhost:8080/");pg.wait_for_timeout(2500);return pg.main_frame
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
    ck('setup opens by itself',until("document.querySelector('#su').open"),True);ck('starts with balances',V('#su-h'),'What do you have right now?')
    page.click('#su-go');ck('needs one balance',V('#su-e').startswith('Enter at least one balance'),True)
    amt=page.locator('#su-b input[type=number]');nm=page.locator('.sur label:first-child input');ty=page.locator('.sur select')
    ck('cards ask what you owe',page.locator('.sur label:nth-child(3) span').all_text_contents(),['Balance now','Balance now','You owe now'])
    amt.nth(0).fill('1500.50');amt.nth(2).fill('200');page.click('[data-su=add]');nm.nth(3).fill('Car <b>loan</b>');ty.nth(3).select_option('loan');amt.nth(3).fill('4000')
    ck('label follows type',page.locator('.sur label:nth-child(3) span').nth(3).text_content(),'You owe now')
    # locking throws the draft away, and setup comes back
    page.evaluate("document.querySelector('#lockf').click()");W();ck('lock closes setup and empties it',[is_open('#su'),V('#su-b')],[False,'']);unlock()
    ck('setup returns after unlocking',until("document.querySelector('#su').open"),True);ck('draft gone',amt.nth(0).input_value(),'')
    amt.nth(0).fill('1500.50');amt.nth(2).fill('200');page.click('[data-su=add]');nm.nth(3).fill('Car <b>loan</b>');ty.nth(3).select_option('loan');amt.nth(3).fill('4000')
    page.click('#su-go');ck('step 2',V('#su-n'),'Step 2 of 3');ck('nothing saved yet',J("document.querySelectorAll('.card').length"),0)
    ck('only real accounts offered for deposit',J("[...document.querySelectorAll('#su-to option')].map(o=>o.textContent)"),['Not tracked','Checking'])
    page.click('#su-bk');ck('Back keeps balances',amt.nth(0).input_value(),'1500.50');page.click('#su-go')
    fr.select_option('#su-vary','');page.click('#su-go');ck('pay needs an amount',V('#su-e').startswith('Enter your take-home'),True)
    fr.fill('#su-net','2000');fr.fill('#su-gross','1500');page.click('#su-go');ck('gross below net refused',V('#su-e').startswith('Before taxes'),True)
    fr.fill('#su-gross','2600');fr.fill('#su-next',today);page.click('#su-go');ck('payday must be later than today',V('#su-e').startswith('Pick a date after today'),True)
    nx=(td+datetime.timedelta(days=5)).isoformat();fr.fill('#su-next',nx);page.click('#su-go');ck('step 3',V('#su-n'),'Step 3 of 3')
    ck('monthly amount from biweekly pay',V('#su-a-needs'),'about $2,167 a month')
    fr.fill('#su-t-needs','60');ck('shows overshoot',V('#su-sum'),'Adds up to 110% — 10% too much.');page.click('#su-go');ck('must be 100%',V('#su-e').startswith('The four shares'),True)
    page.click('#su [aria-label="Less for Wants"]');page.click('#su [aria-label="Less for Wants"]');ck('steppers update the total',V('#su-sum'),'Adds up to 100%.');page.click('#su-go');until("document.querySelectorAll('.card').length===3")
    ck('three accounts, blank one left out',J("[...document.querySelectorAll('.card b')].map(b=>b.textContent).sort()"),['Car <b>loan</b>','Checking','Credit card'])
    ck('net worth starts from real balances',V('#k-nw'),'−$2,700')
    ck('paycheck repeats, none logged yet',[V('#recl .rrow b'),J("document.querySelectorAll('#pt tr[data-ed]').length")],['Paycheck',0])
    ck('targets saved',J("['needs','wants','savings','invest'].map(k=>document.querySelector('#t-'+k).value)"),['60','20','10','10'])
    # tour
    ck('tour starts',until("document.querySelector('#tour').open"),True);seen=[]
    for i in range(5):
      seen.append(V('#tour-h'));r=J("(()=>{const c=document.querySelector('#tour-c').getBoundingClientRect(),s=document.querySelector('#tour-s').getBoundingClientRect();return{in:c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight,clear:c.bottom<=s.top||c.top>=s.bottom}})()")
      ck(f'pointer {i+1} on screen, not covering its target',r,{'in':True,'clear':True});page.click('#tour-go')
    ck('five different pointers',len(set(seen)),5);ck('tour ends',is_open('#tour'),False);W(600)
    # checklist
    ck('checklist counts',V('#chk-n'),'3 of 5 done');page.click('[data-chk=exp]');fr.fill('#e-desc','Rent');fr.fill('#e-amt','100');T('#f-exp .pri');until("document.querySelector('#chk-n').textContent==='4 of 5 done'")
    ck('expense ticks off',V('#chk-n'),'4 of 5 done');page.click('[data-chk=bk]');T('#bk-cp');W(2200);T('#bk-c');ck('checklist leaves when finished',until("document.querySelector('#chk').hidden"),True)
    W(800);fr=go();until("document.querySelector('#lock').hidden");W(1000);ck('nothing pops up next time',[is_open('#su'),is_open('#tour')],[False,False])
    page.click('[data-go=me]');page.set_viewport_size({'width':320,'height':568});page.click('#me-tour');ck('tour can be replayed',is_open('#tour'),True)
    ck('first target in view on a small phone',J("(()=>{const s=document.querySelector('#tour-s').getBoundingClientRect(),c=document.querySelector('#tour-c').getBoundingClientRect();return s.top>=0&&s.bottom<=innerHeight&&c.top>=0&&c.bottom<=innerHeight&&(c.bottom<=s.top||c.top>=s.bottom)})()"),True);page.click('#tour-x')
    # a phone: our sheets, never the system pickers
    ph=br.new_context(viewport={'width':390,'height':760},has_touch=True,is_mobile=True);ph.set_default_timeout(5000);m=ph.new_page();m.on('pageerror',lambda e:errs.append('phone '+str(e)[:300]))
    m.goto('http://localhost:8080/');m.wait_for_selector('#au-e');m.fill('#au-e','new@example.com');m.fill('#au-p','velvet otter lantern quilt');m.tap('#au-go');m.wait_for_selector('#lk-p1',state='visible');m.fill('#lk-p1','maple tugboat crimson fern');m.tap('#lk-go');m.wait_for_selector('#lock',state='hidden');m.wait_for_timeout(900)
    def tapc(sel):
      m.locator(sel).scroll_into_view_if_needed();b=m.locator(sel).bounding_box();m.touchscreen.tap(b['x']+b['width']/2,b['y']+b['height']/2);m.wait_for_timeout(350)
    pop=lambda: m.evaluate("(()=>{const d=document.querySelector('#dd');if(!d)return null;const r=d.getBoundingClientRect();return [d.className.includes('sheet'),Math.round(innerHeight-r.bottom),Math.round(r.width)]})()")
    m.tap('#nv-add');tapc('#e-cat');ck('phone dropdown is a bottom sheet',pop(),[True,0,390]);m.tap('#dd [data-i="1"]');ck('phone picks from the sheet',[m.input_value('#e-cat'),pop()],['wants',None])
    tapc('#e-date');ck('phone calendar is a sheet',pop(),[True,0,390]);m.tap('#dd [data-cm="-1"]');lab=m.text_content('#dd .ch b');m.touchscreen.tap(195,60);m.wait_for_timeout(350);ck('tap outside closes only the sheet',[pop(),m.evaluate("document.querySelector('#add').open")],[None,True])
    m.tap('#add-x');m.tap('#meb');tapc('#al');ck('setting outside a label opens too',pop(),[True,0,390]);m.tap('#dd [data-i="1"]');ck('auto-lock changed from the sheet',m.evaluate("document.querySelector('#al').value"),'15');ph.close()
    ck('no script or page errors',errs,[])
    print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print('errors:',errs[:5])
finally:
  mock.terminate();web.terminate()

sys.exit(1 if F else 0)
