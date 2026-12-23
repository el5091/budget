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
# Investments: shares set the account balance, changes are right, and prices stay private and optional.
import json,urllib.request
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
PHRASE='maple tugboat crimson fern';API='http://127.0.0.1:8081'
def post(p,o): return json.load(urllib.request.urlopen(urllib.request.Request(API+p,json.dumps(o).encode(),{'content-type':'application/json'})))
def ts(day): return int(datetime.datetime.fromisoformat(day+'T15:00:00').timestamp())
def quotes(day,**q): post('/setquotes',{k.replace('_','.'):{'p':v[0],'pc':v[1],'t':ts(day)} for k,v in q.items()})
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();ctx=br.new_context(viewport={'width':1100,'height':900});ctx.set_default_timeout(6000);p=ctx.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:200]))
    J=lambda s,a=None:p.evaluate(s,a);W=lambda ms=500:p.wait_for_timeout(ms);T=lambda s:J("s=>document.querySelector(s).click()",s);V=lambda s:J("s=>document.querySelector(s).textContent.replace(/\\s+/g,' ').trim()",s)
    card=lambda n:J("n=>{const c=[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n);return c?c.querySelector('.num').textContent:null}",n)
    row=lambda s:J("s=>{const r=[...document.querySelectorAll('#iv-l .hr')].find(r=>r.querySelector('b').textContent===s);return r?r.textContent.replace(/\\s+/g,' ').trim():null}",s)
    asked=lambda:len(post('/asked',{}))
    def on(day,hm='12:00'):
      ctx.clock.set_fixed_time(f'{day}T{hm}:00');p.goto('http://localhost:8080/#/invest');p.reload();W(1500)
      if p.is_visible('#lk-p1'): p.fill('#lk-p1',PHRASE);p.click('#lk-go');p.wait_for_selector('#lock',state='hidden');W(1200)
    def add(sym,sh='',cost='',acct='Fidelity',counted=True,watch=False,price=None):
      if not J("document.querySelector('#add').open"): T('#nv-add')
      T('.tabs button[data-t=hold]');p.input_value('#h-sym')==sym or p.fill('#h-sym',sym);p.select_option('#h-kind','watch' if watch else 'own')
      if not watch:
        p.fill('#h-sh',sh);p.fill('#h-cost',cost);p.select_option('#h-acct',label=acct);acct=='Not tracked' or p.set_checked('#h-in',counted)
      if price: p.fill('#h-px',price)
      T('#f-hold .pri');W(700)
    def edit(sym,**f):
      J("s=>[...document.querySelectorAll('#iv-l .hr')].find(r=>r.querySelector('b').textContent===s).click()",sym);W(200)
      for k,v in f.items(): p.fill('#ed-'+k,v)
      T('#ed-s');W(700)
    quotes('2026-12-21',AAPL=(200,190),GOOG=(150,155),VTI=(300,300))
    ctx.clock.set_fixed_time('2026-12-21T12:00:00');p.goto('http://localhost:8080/');p.click('#au-sw');p.fill('#au-e','inv@example.com');p.fill('#au-p','velvet otter lantern quilt');p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');p.wait_for_selector('#su-go');W(500);J("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    for n,t,b in [('Chase','checking','1000'),('Fidelity','invest','10000')]:
      T('#nv-add');T('.tabs button[data-t=acct]');p.fill('#a-name',n);p.select_option('#a-type',t);p.fill('#a-bal',b);T('#f-acct .pri');W(400)
    p.click('[data-go=invest]');W(300);ck('tab opens',J("!document.querySelector('[data-v=invest]').hidden"),True);ck('no holdings, no lookups',asked(),0)
    # adding
    add('appl!','10');ck('bad symbol refused',V('#add-e')!='',True);add('AAPL','0');ck('shares needed',V('#add-e')!='',True)
    post('/setquotes',{'fail':'net'});add('AAPL','10','150');ck('before setup, says so (browsers hide the missing function)','not set up' in V('#add-e'),True);quotes('2026-12-21',AAPL=(200,190),GOOG=(150,155),VTI=(300,300))
    add('aapl','10','150');ck('already-counted shares leave the balance alone',card('Fidelity'),'$10,000.00');ck('row',row('AAPL'),'AAPL 10 shares · $200.00 $2,000.00 +$100.00 (+5.3%) today +$500.00 (+33.3%) since you bought')
    edit('AAPL',sh='5');ck('same-day fix of the count leaves the balance',[card('Fidelity'),'$500' not in row('AAPL')],['$10,000.00',True]);T('#undo');W(600)
    add('GOOG','4',counted=False);ck('new money raises the balance',card('Fidelity'),'$10,600.00');ck('no cost, no made-up gain','since you bought' in row('GOOG'),False);ck('down day','−$20.00 (−3.2%) today' in row('GOOG'),True)
    ck('cash and shares named','Cash $8,000.00' in V('#iv-l') and 'Shares $2,600.00' in V('#iv-l'),True);ck('totals',[V('#iv-v'),V('#iv-d')],['$2,600.00','+$80.00 (+3.2%) today'])
    T('#nv-add');T('.tabs button[data-t=hold]');p.select_option('#h-acct',label='Not tracked');ck('balance question only with an account',p.is_visible('#h-in'),False)
    add('NOPE','1');ck('unknown symbol explained','NOPE' in V('#add-e'),True);ck('and offers typing a price',p.is_visible('#h-px'),True);add('NOPE','2',counted=False,price='50');ck('typed price works',card('Fidelity'),'$10,700.00')
    add('VTI',watch=True);ck('watching is listed',row('VTI') is not None and '$300.00' in row('VTI'),True);ck('watching has no effect on balances',card('Fidelity'),'$10,700.00');add('VTI',watch=True);ck('not twice','already' in V('#add-e'),True);T('#add-x')
    # the market moves
    n0=asked();W(1600);ck('does not keep asking',asked()-n0,0)
    quotes('2026-12-22',AAPL=(210,200),GOOG=(160,150),VTI=(303,300));on('2026-12-22');ck('balance follows the market',card('Fidelity'),'$10,840.00');ck('checking unchanged',card('Chase'),'$1,000.00')
    ck('typed price kept when the service has none','$50.00' in row('NOPE'),True);ck('unknown one is pointed out','NOPE' in V('#iv-m'),True)
    ck('net worth follows',V('#k-nw'),'$11,840');ck('watched change','+1.0%' in row('VTI'),True);ck('gain over the week',V('#iv-g'),'+$140.00 this week');ck('line has both days',J("document.querySelectorAll('#iv-c circle').length"),2)
    # buy more, sell, fix
    add('AAPL','5','210');ck('buying from cash keeps the balance',card('Fidelity'),'$10,840.00');ck('average cost',row('AAPL').startswith('AAPL 15 shares · $210.00 $3,150.00') and '+$600.00 (+23.5%) since' in row('AAPL'),True)
    edit('AAPL',sell='20',sellp='210');ck('cannot sell more than you have',V('#ed-e')!='',True);T('#ed-c')
    edit('AAPL',sell='5',sellp='220');ck('sale money becomes cash',card('Fidelity'),'$10,890.00');ck('shares left',row('AAPL').startswith('AAPL 10 shares'),True)
    edit('AAPL',sh='11');ck('later change (dividend, split) raises the balance, not the cost',[card('Fidelity'),'+$610.00' in row('AAPL')],['$11,100.00',True]);T('#undo');W(600);ck('undo',row('AAPL').startswith('AAPL 10 shares'),True)
    edit('GOOG',sell='4',sellp='160');ck('sold out: gone from the list, money kept',[row('GOOG'),card('Fidelity')],[None,'$10,890.00'])
    # last trading day, failures, past months
    quotes('2026-12-24',AAPL=(215,210),VTI=(303,300));on('2026-12-26');ck('weekend says which day',' Dec 24' in row('AAPL') and 'today' not in row('AAPL'),True);ck('balance',card('Fidelity'),'$10,940.00')
    post('/setquotes',{'fail':'setup'});on('2026-12-27');ck('not set up is explained','not set up' in V('#iv-m'),True);ck('last prices stay',card('Fidelity'),'$10,940.00')
    post('/setquotes',{'fail':'busy'});T('#iv-r');W(600);ck('busy is explained','minute' in V('#iv-m'),True)
    quotes('2027-01-20',AAPL=(300,290),VTI=(303,300));on('2027-01-20');ck('January',V('#k-nw'),'$12,790');T('#prev');W(400);ck('chart keeps December as it was',J("[...document.querySelectorAll('#tr-nw .axv')].map(e=>e.textContent)"),['$11,940'])
    # editing the account sets the cash only
    J("location.hash='#/accounts'");J("[...document.querySelectorAll('.card')].find(c=>c.querySelector('b').textContent==='Fidelity').querySelector('[data-ed]').click()");W(200);p.fill('#ed-bal','20000');T('#ed-s');W(600);ck('balance can still be corrected',card('Fidelity'),'$20,000.00')
    # private
    d=json.dumps(post('/dump',{}));ck('tickers are never stored readable',[s in d for s in ('AAPL','GOOG','VTI','NOPE')],[False]*4)
    J("location.hash='#/invest'");T('#lockb');W(300);ck('locking empties the page',J("['iv-l','iv-c','iv-d','iv-g'].map(i=>document.getElementById(i).textContent).join('')"),'')
    n0=asked();ctx.clock.set_fixed_time('2027-01-21T12:00:00');W(1500);ck('no lookups while locked',asked()-n0,0)
    # sizes
    on('2027-01-21')
    for w in (320,390,768,1280):
      p.set_viewport_size({'width':w,'height':800});W(250);ck(f'{w}px fits',J("[document.documentElement.scrollWidth<=innerWidth,[...document.querySelectorAll('#nv a span')].every(e=>e.scrollWidth<=e.parentElement.clientWidth+1),[...document.querySelectorAll('.hr')].every(e=>e.scrollWidth<=e.clientWidth)]"),[True]*3)
    p.set_viewport_size({'width':1100,'height':900})
    J("location.hash='#/invest'");J("document.querySelector('#iv-l [data-del]').click()");W(500);ck('stop watching',row('VTI'),None)
    J("location.hash='#/me'");T('#clear');T('#clear');W(1500);J("location.hash='#/invest'");ck('clear all data clears these too',J("document.querySelectorAll('#iv-l .hr').length"),0)
    ck('no page errors',errs,[]);print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
except Exception as e:
  F+=1;print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print(' - stopped:',str(e)[:400])
  import traceback;print(' - at',[l.lineno for l in traceback.extract_tb(e.__traceback__) if 'invest_test' in l.filename])
finally: mock.terminate();web.terminate()
sys.exit(1 if F else 0)
