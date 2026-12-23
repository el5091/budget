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
# Owed to me and Where the money sits: nothing overlaps, and the bars match the words under them.
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
PHRASE='maple tugboat crimson fern'
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();ctx=br.new_context(viewport={'width':1280,'height':900},color_scheme='dark');ctx.set_default_timeout(6000);p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:200]))
    J=lambda s,a=None:p.evaluate(s,a);W=lambda ms=400:p.wait_for_timeout(ms);T=lambda s:J("s=>document.querySelector(s).click()",s)
    p.goto('http://localhost:8080/');p.click('#au-sw');p.fill('#au-e','look@example.com');p.fill('#au-p','velvet otter lantern quilt');p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');p.wait_for_selector('#su-go');W(600)
    J("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    def acct(n,t,b):
      T('#nv-add');T('.tabs button[data-t=acct]');p.fill('#a-name',n);p.select_option('#a-type',t);p.fill('#a-bal',b);T('#f-acct .pri');W(500)
      J("document.querySelector('#add').open&&document.querySelector('#add').close()")
    for a in [('Chase','checking','4370'),('Ally','savings','29646'),('Fidelity','invest','70190')]: acct(*a)
    ck('no debts, no debt bar',J("document.querySelector('#debt')?.getClientRects().length??0"),0)
    acct('Card','credit','8423')
    T('#nv-add');T('.tabs button[data-t=owed]');p.fill('#o-who','Ira');p.fill('#o-amt','1234567.81');T('#f-owed .pri');W(700);J("document.querySelector('#add').open&&document.querySelector('#add').close()")
    J("location.hash='#/accounts'");W(400)
    for w in (320,390,600,820,900,1024,1280,1600):
      p.set_viewport_size({'width':w,'height':900});W(150)
      r=J("""()=>{const R=document.createRange();R.selectNodeContents(document.querySelector('#o-tot'));const a=R.getBoundingClientRect(),b=document.querySelector('.ow table').getBoundingClientRect();
        return [a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom,a.right<=innerWidth,document.documentElement.scrollWidth<=innerWidth]}""")
      ck(f'{w}px: total clear of the table, on screen, no sideways scroll',r,[False,True,True])
    for w in (320,1280):
      p.set_viewport_size({'width':w,'height':900});W(150)
      ck(f'{w}px: tab order, by eye and by keyboard',J("(()=>{const a=[...document.querySelectorAll('#nv a,#nv button')],n=e=>e.dataset.go||'add';return [a.map(n).join(),[...a].sort((x,y)=>x.getBoundingClientRect().left-y.getBoundingClientRect().left).map(n).join()]})()"),['overview,activity,plan,accounts,invest,add']*2)
    p.set_viewport_size({'width':1280,'height':900});p.hover('#ot tr[data-ed] td.a');W(200)
    ck('hover only lightens the orange',J("(()=>{const c=getComputedStyle(document.querySelector('#ot tr[data-ed]')).backgroundColor;return /^rgba\\(255, 255, 255, 0\\.\\d+\\)$/.test(c)?'light':c})()"),'light')
    # small phone: nothing crushed or clipped
    p.set_viewport_size({'width':320,'height':700});T('#nv-add');T('.tabs button[data-t=pay]');T('#p-sadd');W(200)
    w=lambda s:J("s=>document.querySelector(s).getBoundingClientRect().width",s)
    ck('split account name has room at 320px',w('#p-s0-to')>=200,True);ck('date has room at 320px',w('#p-date')>=200,True);J("document.querySelector('#add').close()")
    p.set_viewport_size({'width':1280,'height':900});J("location.hash='#/plan'");W(300)
    ck('% / $ switch is compact and beside the heading',J("(()=>{const s=document.querySelector('#buckets .seg').getBoundingClientRect(),h=document.querySelector('#buckets h2').getBoundingClientRect();return [s.width<90,s.left>=h.right,s.top<h.bottom]})()"),[True,True,True]);J("location.hash='#/accounts'");W(200)
    ck('shares add up to 100',J("[...document.querySelector('#alab').textContent.matchAll(/(\\d+)%/g)].reduce((s,m)=>s+ +m[1],0)"),100)
    ck('debts are not in the assets legend',J("document.querySelector('#alab').textContent.includes('Debts')"),False)
    ck('both totals named',J("[document.querySelector('#have').textContent,document.querySelector('#owe').textContent]"),['What you have $104,206','What you owe $8,423'])
    sc=lambda:J("(()=>{const w=s=>[...document.querySelectorAll(s+' div')].reduce((t,e)=>t+e.getBoundingClientRect().width,0);return +(w('#debt')/w('#alloc')).toFixed(2)})()")
    ck('debt bar is to the same scale',sc(),0.08)
    acct('House','loan','200000');J("location.hash='#/accounts'");W(300);ck('still to scale when debts are larger',[sc(),J("document.querySelector('#debt').getBoundingClientRect().right<=innerWidth")],[2.0,True])
    T('#lockb');ck('locking empties both bars',J("['alloc','debt','have','owe'].map(i=>document.getElementById(i).textContent+document.getElementById(i).children.length).join()"),'0,0,0,0')
    ck('no page errors',errs,[]);print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
except Exception as e:
  F+=1;print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print(' - stopped:',str(e)[:400])
  import traceback;print(' - at',[l.lineno for l in traceback.extract_tb(e.__traceback__) if 'layout_test' in l.filename])
finally: mock.terminate();web.terminate()
sys.exit(1 if F else 0)
