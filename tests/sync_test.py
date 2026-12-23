import os,sys,json,subprocess,shutil,time,re,datetime
HERE=os.path.dirname(os.path.abspath(__file__));APP=os.path.join(os.path.dirname(HERE),'dist');SITE=os.path.join(HERE,'.site')
def stage(site=SITE,test_config=True):
    shutil.rmtree(site,ignore_errors=True);shutil.copytree(APP,site,ignore=shutil.ignore_patterns('tests','.git','*.zip'))
    if test_config: shutil.copy(os.path.join(HERE,'config.test.js'),os.path.join(site,'config.js'))
    else:  # an unconfigured copy, independent of whatever the real config.js holds
        open(os.path.join(site,'config.js'),'w').write('window.BT_CONFIG={supabaseUrl:"https://YOUR-PROJECT-ID.supabase.co",supabaseKey:"YOUR-PUBLISHABLE-KEY"};\n')
    csp=os.path.join(site,'index.html');h=open(csp,encoding='utf-8').read();host='https://cpuojrqilhcbiqeergga.supabase.co';assert host in h;open(csp,'w',encoding='utf-8').write(h.replace(host,'http://127.0.0.1:8081'))  # let the page reach the stand-in server
from playwright.sync_api import sync_playwright
stage();NOCONF=os.path.join(HERE,'.site-noconf');stage(NOCONF,False)
mock=subprocess.Popen(['node',os.path.join(HERE,'mock-server.js')]);web=subprocess.Popen(['python3','-m','http.server','8080','-d',SITE],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
web2=subprocess.Popen(['python3','-m','http.server','8082','-d',NOCONF],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.5)
P=F=0;fails=[]
def ck(n,g,w):
    global P,F
    if g==w:P+=1
    else:F+=1;fails.append(f'{n}: got {g!r} want {w!r}')
try:
 with sync_playwright() as pw:
  br=pw.chromium.launch();errs=[]
  def dev():
    c=br.new_context(viewport={'width':1100,'height':900},accept_downloads=True);p=c.new_page();p.on('pageerror',lambda e:errs.append(str(e)[:200]));p.goto('http://localhost:8080/');p.wait_for_timeout(2500);return c,p
  J=lambda p,s,a=None:p.evaluate(s,a)
  T_=lambda p,s:J(p,f"document.querySelector({json.dumps(s)}).click()")
  V=lambda p,s:J(p,f"document.querySelector({json.dumps(s)}).textContent.trim()")
  def until(p,cond,n=30):
    for i in range(n):
      p.wait_for_timeout(400)
      if J(p,cond):return True
    return False
  card=lambda p,n:J(p,"n=>{const c=[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n);return c?c.querySelector('.num').textContent:null}",n)
  hidden="document.querySelector('#lock').hidden"
  def add_exp(p,desc,amt):T_(p,'#nv-add');p.fill('#e-desc',desc);p.fill('#e-amt',str(amt));T_(p,'#f-exp .pri');p.wait_for_timeout(500)
  # config missing
  c0=br.new_context();p0=c0.new_page();p0.goto('http://localhost:8082/');p0.wait_for_timeout(1500)
  ck('unconfigured copy explains setup',J(p0,"!document.querySelector('#lk-cfg').hidden"),True);c0.close()
  # device A: create account + passphrase
  cA,A=dev();ck('starts at sign-in',J(A,"!document.querySelector('#au-f').hidden"),True)
  T_(A,'#au-sw');A.fill('#au-e','me@example.com');A.fill('#au-p','short');T_(A,'#au-go');ck('password length check',V(A,'#au-err'),'Use at least 12 characters.')
  A.fill('#au-p','velvet otter lantern quilt');T_(A,'#au-go')
  ck('account created → passphrase screen',until(A,"document.querySelector('#lk-go').textContent==='Create passphrase'"),True)
  ck('shows who is signed in',V(A,'#who'),'me@example.com')
  A.fill('#lk-p1','maple tugboat crimson fern');A.fill('#lk-p2','maple tugboat crimson fern');T_(A,'#lk-go');until(A,hidden);until(A,"document.querySelector('#su').open");T_(A,'#su-x');A.wait_for_timeout(300)
  T_(A,'#nv-add');T_(A,'.tabs button[data-t=acct]');A.fill('#a-name','Checking');A.fill('#a-bal','1000');T_(A,'#f-acct .pri');A.wait_for_timeout(400)
  add_exp(A,'Groceries',50)
  ck('A synced status',until(A,"document.querySelector('#sync').textContent.includes('synced')"),True)
  ck('server holds only ciphertext',('Groceries' in json.dumps(J(A,"fetch('http://127.0.0.1:8081/dump').then(r=>r.json())"))) ,False)
  # device B: sign in, wrong account password, then unlock
  cB,B=dev();B.fill('#au-e','me@example.com');B.fill('#au-p','wrong password!');T_(B,'#au-go');until(B,"document.querySelector('#au-err').textContent");ck('wrong account password',V(B,'#au-err'),'That email or password is not right.')
  B.fill('#au-p','velvet otter lantern quilt');T_(B,'#au-go');ck('B asks for passphrase',until(B,"document.querySelector('#lk-go').textContent==='Unlock'"),True)
  B.fill('#lk-p1','maple tugboat crimson fern');T_(B,'#lk-go');until(B,hidden)
  B.wait_for_timeout(500);ck('second device is not asked to set up again',J(B,"document.querySelector('#su').open"),False)
  ck('B sees A data',until(B,"document.querySelector('#xt').textContent.includes('Groceries')"),True);ck('B balance',card(B,'Checking'),'$950.00')
  add_exp(A,'Gas',30);ck('live A→B',until(B,"document.querySelector('#xt').textContent.includes('Gas')"),True)
  # offline on B
  cB.set_offline(True);B.wait_for_timeout(300);ck('offline status',until(B,"document.querySelector('#sync').textContent.startsWith('Offline')"),True)
  add_exp(B,'Coffee offline',4);ck('queued count shown',V(B,'#sync'),'Offline · 1 change waiting');ck('B balance offline',card(B,'Checking'),'$916.00')
  A.wait_for_timeout(3000);ck('A does not see it yet',J(A,"document.querySelector('#xt').textContent.includes('Coffee offline')"),False)
  # reload while offline: app shell from cache, data from device, remembered unlock
  B.reload();B.wait_for_timeout(3000);ck('opens offline',J(B,"!!document.querySelector('#k-nw')"),True);ck('unlocked offline',until(B,hidden),True)
  ck('offline data intact',until(B,"document.querySelector('#xt').textContent.includes('Coffee offline')"),True);ck('pending survives reload',until(B,"document.querySelector('#sync').textContent.includes('1 change waiting')"),True)
  # conflict: same entry edited on both while B offline
  J(B,"[...document.querySelectorAll('#xt tr[data-ed]')].find(r=>r.textContent.includes('Groceries')).querySelector('td.a').click()");B.fill('#ed-amt','60');T_(B,'#ed-s');B.wait_for_timeout(300)
  J(A,"[...document.querySelectorAll('#xt tr[data-ed]')].find(r=>r.textContent.includes('Groceries')).querySelector('td.a').click()");A.fill('#ed-amt','70');T_(A,'#ed-s');A.wait_for_timeout(1500)
  cB.set_offline(False);J(B,"window.dispatchEvent(new Event('online'))")
  ck('back online syncs',until(B,"document.querySelector('#sync').textContent.includes('synced')",40),True)
  ck('A gets offline entry',until(A,"document.querySelector('#xt').textContent.includes('Coffee offline')",40),True)
  until(A,"false",8)
  gA=J(A,"[...document.querySelectorAll('#xt tr')].find(r=>r.textContent.includes('Groceries')).textContent");gB=J(B,"[...document.querySelectorAll('#xt tr')].find(r=>r.textContent.includes('Groceries')).textContent")
  ck('conflict converges (last to sync wins)',('$60.00' in gA,'$60.00' in gB),(True,True))
  ck('balances agree',card(A,'Checking')==card(B,'Checking'),True)
  # repeating entry on both devices: no duplicates
  import datetime;start=(datetime.date.today()-datetime.timedelta(days=15)).isoformat()
  J(A,"d=>{const e=document.querySelector('#e-date');e.value=d}",start);T_(A,'#nv-add');A.fill('#e-desc','Gym');A.fill('#e-amt','10');A.select_option('#e-rep','weekly');T_(A,'#f-exp .pri');A.wait_for_timeout(2500)
  B.reload();B.wait_for_timeout(4000);until(B,hidden);B.wait_for_timeout(2500);A.wait_for_timeout(2000)
  cnt=lambda p:J(p,"[...document.querySelectorAll('#xt tr[data-ed]')].filter(r=>r.textContent.includes('Gym')).length")
  dump=J(A,"fetch('http://127.0.0.1:8081/dump').then(r=>r.json())");gym_ids=[r['id'] for r in dump if r['coll']=='exp' and r['id'].startswith('r')]
  ck('no duplicate repeats (server)',len(gym_ids),len(set(gym_ids)));ck('same count both devices',cnt(A),cnt(B))
  # backup download (desktop path) and passphrase change on A; B keeps working
  T_(A,'#bkb');
  with A.expect_download() as dl: T_(A,'#bk-dl')
  path=dl.value.path();bk=open(path).read();ck('backup file downloaded',json.loads(bk)['app'],'budget-tracker-backup');ck('backup filename',dl.value.suggested_filename.startswith('budget-backup-'),True);T_(A,'#bk-c')
  T_(A,'#cpb');A.fill('#cp-o','maple tugboat crimson fern');A.fill('#cp-n','zebra cobalt muffin harbor');A.fill('#cp-n2','zebra cobalt muffin harbor');T_(A,'#cp-s');until(A,"!document.querySelector('#cp').open")
  B.wait_for_timeout(3000);ck('B asks again after a change on A',until(B,"!"+hidden),True);B.fill('#lk-p1','zebra cobalt muffin harbor');T_(B,'#lk-go');ck('B opens with the new passphrase',until(B,hidden),True)
  # sign out on B wipes the device copy; signing back in needs the new passphrase
  T_(B,'#sob');B.wait_for_timeout(200);T_(B,'#sob');B.wait_for_timeout(2500)
  ck('signed out → sign-in screen',until(B,"!document.querySelector('#au-f').hidden"),True)
  ck('device copy wiped',J(B,"indexedDB.databases().then(d=>d.map(x=>x.name).filter(n=>n.startsWith('bt-sync')).length)"),0)
  B.fill('#au-e','me@example.com');B.fill('#au-p','velvet otter lantern quilt');T_(B,'#au-go');until(B,"document.querySelector('#lk-go').textContent==='Unlock'")
  B.fill('#lk-p1','maple tugboat crimson fern');T_(B,'#lk-go');until(B,"document.querySelector('#lk-err').textContent");ck('old passphrase rejected',V(B,'#lk-err'),'That passphrase did not work.')
  B.fill('#lk-p1','zebra cobalt muffin harbor');T_(B,'#lk-go');ck('new passphrase works',until(B,hidden),True);ck('data back after re-sign-in',until(B,"document.querySelector('#xt').textContent.includes('Coffee offline')"),True)
  # second account sees nothing of the first
  cC,C=dev();T_(C,'#au-sw');C.fill('#au-e','someone@else.com');C.fill('#au-p','velvet otter lantern quilt');T_(C,'#au-go');ck('other account starts fresh',until(C,"document.querySelector('#lk-go').textContent==='Create passphrase'"),True)
  # erase everything from A's lock screen → B is sent to create
  T_(A,'#lockf');A.wait_for_timeout(300);T_(A,'#lk-reset');A.wait_for_timeout(200);T_(A,'#lk-reset')
  ck('A erased',until(A,"document.querySelector('#lk-go').textContent==='Create passphrase'",40),True)
  ck('B follows erase',until(B,"!document.querySelector('#lock').hidden&&document.querySelector('#lk-go').textContent==='Create passphrase'",40),True)
  # restore the downloaded backup into the erased account
  A.fill('#lk-p1','zebra cobalt muffin harbor');A.fill('#lk-p2','zebra cobalt muffin harbor');T_(A,'#lk-go');until(A,hidden)
  T_(A,'#bkb');A.set_input_files('#bk-f',path);A.fill('#bk-p','maple tugboat crimson fern');T_(A,'#bk-r');until(A,"!document.querySelector('#bk').open",60)
  ck('restore after erase',until(A,"document.querySelector('#xt').textContent.includes('Coffee offline')"),True)
  ck('setup steps aside once data is restored',until(A,"!document.querySelector('#su').open"),True)
  print(f'\nRESULT {P} passed, {F} failed');[print(' -',f) for f in fails];print('page errors:',errs[:5])
  br.close()
finally:
  for x in (mock,web,web2):x.terminate()

sys.exit(1 if F else 0)
