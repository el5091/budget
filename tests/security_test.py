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
import urllib.request
API='http://127.0.0.1:8081';U='http://localhost:8080/';SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern';PHRASE2='zebra cobalt muffin harbor'
def call(p,b=None): return json.loads(urllib.request.urlopen(urllib.request.Request(API+p,json.dumps(b).encode() if b is not None else None,{'content-type':'application/json'})).read())
dump=lambda uid: [x for x in call('/dump') if x['uid']==uid]
def srv(uid,coll,id,data,deleted=False): call('/upsert',{'uid':uid,'rows':[{'coll':coll,'id':id,'data':data,'deleted':deleted}]})
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
def part(name,f):
    global F
    try: f()
    except Exception as e: F+=1;fails.append(f"{name} stopped: {str(e)[:260]!r}")
try:
  with sync_playwright() as pw:
    br=pw.chromium.launch();errs=[];today=datetime.date.today().isoformat()
    def device():
      c=br.new_context(viewport={'width':1100,'height':900});c.set_default_timeout(6000);p=c.new_page();p.on('pageerror',lambda e:errs.append(str(e)[:200]));p.goto(U);p.wait_for_selector('#au-sw');return p
    shown=lambda p: p.evaluate("!document.querySelector('#lock').hidden")
    def opened(p): p.wait_for_selector('#lock',state='hidden');p.wait_for_timeout(900);p.evaluate("(()=>{if(document.querySelector('#su').open)document.querySelector('#su-x').click()})()");p.wait_for_timeout(300)
    def new(em):
      p=device();p.click('#au-sw');p.fill('#au-e',em);p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');opened(p);return p,p.evaluate("JSON.parse(localStorage.getItem('mock-session')).uid")
    def signin(em,phrase=PHRASE):
      p=device();p.fill('#au-e',em);p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#au-f',state='hidden')
      if phrase: p.fill('#lk-p1',phrase);p.click('#lk-go');opened(p)
      return p
    def add(p,d,a): p.click('#nv-add');p.fill('#e-desc',d);p.fill('#e-amt',a);p.click('#f-exp .pri');p.wait_for_timeout(1000)
    rows=lambda p: p.evaluate("document.querySelector('#xt').textContent")
    note=lambda p: p.evaluate("(()=>{const e=document.querySelector('#bad');return e&&!e.hidden?e.textContent.trim():''})()")

    def records():
      p,u=new('r@example.com');add(p,'RealRent','1200');add(p,'RealCoffee','5');ck('no warning normally',note(p),'')
      srv(u,'exp','forged',{'date':today,'desc':'FORGED','amt':999,'cat':'wants'});p.wait_for_timeout(2300)
      ck('unencrypted record refused',['FORGED' in rows(p),'RealRent' in rows(p)],[False,True]);ck('and never signed as ours','ct' in [x for x in dump(u) if x['id']=='forged'][0]['data'],False);ck('user is told','1 entry' in note(p),True)
      srv(u,'exp','forged',None,True);p.wait_for_timeout(2300);ck('warning clears once it is gone',note(p),'')
      real=[x for x in dump(u) if x['coll']=='exp' and x['data']];srv(u,'exp',real[0]['id'],real[1]['data']);p.wait_for_timeout(2300);p.reload();opened(p)
      ck('swapped record hidden and reported',['RealRent' in rows(p),'RealCoffee' in rows(p),'1 entry' in note(p)],[False,True,True]);p.evaluate("document.querySelector('#lockb').click()");ck('warning not shown on the lock screen',note(p),'')
    def shapes():
      # sealed with the real key but malformed, as a buggy or old version might have written it
      p,u=new('m@example.com');add(p,'GoodOne','7');n=len(errs)
      p.evaluate("""async uid=>{const op=n=>new Promise(r=>{const q=indexedDB.open(n);q.onsuccess=()=>r(q.result)}),k=await new Promise(async r=>{const q=(await op('bt-keys')).transaction('k').objectStore('k').getAll();q.onsuccess=()=>r(q.result[0])}),b=u=>btoa(String.fromCharCode(...new Uint8Array(u)));
       const bad={exp:[{date:20261222,desc:5,amt:'x'},{date:'2026-99-99',desc:'a',amt:1},{date:'%s',desc:'b',amt:{}}],pay:[{date:null,net:5}],rec:[{kind:'exp',freq:'weekly',start:'soon',t:{}},{kind:'exp',freq:'never',start:'2026-01-01',t:{}},{kind:'exp',freq:'weekly',start:'2026-01-01'}],owed:[{who:'x',amt:1,date:7}],acct:[{name:{},type:'checking',open:1}]},rows=[];
       for(const c in bad)for(const [i,o] of bad[c].entries()){const id='bad'+i,iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(c+'/'+id)},k,new TextEncoder().encode(JSON.stringify(o)));rows.push({coll:c,id,data:{v:1,iv:b(iv),ct:b(ct)},deleted:false})}
       await fetch('http://127.0.0.1:8081/upsert',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({uid,rows})})}"""%today,u)
      p.wait_for_timeout(2300);p.reload();opened(p);ck('malformed records break nothing',[errs[n:],'GoodOne' in rows(p)],[[],True]);ck('and are counted','9 entries' in note(p),True)
      add(p,'StillWorks','3');ck('app still usable','StillWorks' in rows(p),True)
    def cursor():
      # someone already typing in the second box must stay there, or a password lands in the readable email box
      c=br.new_context();c.set_default_timeout(6000);p=c.new_page()
      p.add_init_script("addEventListener('DOMContentLoaded',()=>{for(const [w,b] of [['#au-f','#au-p'],['#lk-l2','#lk-p2']]){const f=()=>{if(!document.querySelector(w).hidden)document.querySelector(b).focus()};f();new MutationObserver(f).observe(document.querySelector(w),{attributes:true,attributeFilter:['hidden']})}})")
      p.goto(U);p.wait_for_selector('#au-p');p.wait_for_timeout(250);ck('cursor stays in the password box',p.evaluate("document.activeElement.id"),'au-p')
      p.click('#au-sw');p.fill('#au-e','cur@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.wait_for_timeout(250);ck('and in the second passphrase box',p.evaluate("document.activeElement.id"),'lk-p2');c.close()
    def lostkey():
      p,u=new('k@example.com');add(p,'KeepMe','42');b=signin('k@example.com');ck('second device reads it','KeepMe' in rows(b),True)
      srv(u,'vault','meta',None,True);p.wait_for_timeout(2500)
      ck('missing key record: no new passphrase offered',[p.inner_text('#lk-go'),p.is_visible('#lk-p2'),'KeepMe' in rows(p)],['Unlock',False,False])
      c=signin('k@example.com',None);c.wait_for_timeout(1200);ck('a new device cannot start over by accident',[c.is_visible('#lk-p1'),'missing' in c.inner_text('#lk-msg')],[False,True]);ck('but can choose to',c.is_visible('#lk-reset'),True)
      p.fill('#lk-p1','not the right one');p.click('#lk-go');p.wait_for_timeout(1500);ck('wrong passphrase does not repair',[x for x in dump(u) if x['id']=='meta'][0]['data'],None)
      p.fill('#lk-p1',PHRASE);p.click('#lk-go');opened(p);p.wait_for_timeout(1000);ck('repaired from this device',['KeepMe' in rows(p),bool([x for x in dump(u) if x['id']=='meta'][0]['data'])],[True,True])
      c.wait_for_timeout(2500);c.fill('#lk-p1',PHRASE);c.click('#lk-go');opened(c);ck('new device works again','KeepMe' in rows(c),True)
      # a real "erase everything" must still lead to a fresh start, here and on the other device
      c.evaluate("document.querySelector('#lockb').click()");c.click('#lk-reset');c.click('#lk-reset');c.wait_for_selector('#lk-p2');ck('erase still starts over',c.inner_text('#lk-go'),'Create passphrase');p.wait_for_timeout(3500);ck('other device follows',p.inner_text('#lk-go'),'Create passphrase')
    def rekey():
      a,u=new('c@example.com');add(a,'Shared','9');b=signin('c@example.com');off=signin('c@example.com');off.context.set_offline(True)
      a.evaluate("document.querySelector('#cpb').click()");a.fill('#cp-o',PHRASE);a.fill('#cp-n',PHRASE2);a.fill('#cp-n2',PHRASE2);a.click('#cp-s');a.wait_for_selector('#cp',state='hidden');b.wait_for_timeout(4000)
      ck('this device stays open',shown(a),False);a.reload();opened(a);ck('and is remembered after reopening','Shared' in rows(a),True)
      ck('other device locks',[shown(b),'Shared' in rows(b)],[True,False]);ck('its saved key is gone',b.evaluate("new Promise(r=>{const q=indexedDB.open('bt-keys');q.onsuccess=()=>{const g=q.result.transaction('k').objectStore('k').getAll();g.onsuccess=()=>r(g.result.length)}})"),0)
      b.fill('#lk-p1',PHRASE);b.click('#lk-go');b.wait_for_timeout(1500);ck('old passphrase refused',shown(b),True);b.fill('#lk-p1',PHRASE2);b.click('#lk-go');opened(b);ck('new one opens it','Shared' in rows(b),True)
      off.context.set_offline(False);off.wait_for_timeout(4000);ck('offline device locks once back online',shown(off),True)
    def rules():
      p=device();p.click('#au-sw');p.fill('#au-e','edwardson@example.com')
      def why(v):
        p.fill('#au-p',v);p.click('#au-go');p.wait_for_timeout(120);return p.inner_text('#au-err')
      for v,w in [('Tr4!pz','at least 12'),('password','at least 12'),('MyPassword2026!','common'),('P@ssw0rd!!2026x','common'),('letmein-please-99','common'),('Monkey2026!!!','common'),('qwerTigers#4491','keyboard'),('zxcvBn!!88Tango','keyboard'),('Falcons-1234-Go','sequence'),('abcdeTango!77q','sequence'),('Tangooooo!!77qz','repeat'),('xxxxTango!!77qz','repeat'),('edwardson-Blue7!','email'),('sun moon star','easy to guess'),('blue blue blue blue','easy to guess')]: ck('sign-up refuses '+v,w in why(v),True)
      ck('nothing was created',p.is_visible('#au-p'),True);p.fill('#au-p','qwerTigers#4491');ck('reason shown while typing','keyboard' in p.inner_text('#au-p-tx'),True);p.fill('#au-p','');ck('rules shown up front','12' in p.inner_text('#au-p-ru'),True)
      bad=p.evaluate("(()=>{const i=document.querySelector('#au-p'),t=document.querySelector('#au-p-tx'),g=document.querySelector('#au-p-sg'),b=[];for(let n=0;n<400;n++){g.click();if(!/^(Good|Strong)/.test(t.textContent))b.push(i.value+': '+t.textContent)}return b})()");ck('every suggestion passes',bad[:3],[])
      for v in ['kT9#vQ2m$Lx7!pZ4','jozfuv-3hetvo-Qamtix','property liberty overstuffed gazebo']: p.fill('#au-p',v);ck('accepts '+v,p.inner_text('#au-p-tx').split('.')[0] in ('Good','Strong'),True)
      p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2')
      for v,w in [('password','at least 12'),('qwer asdf zxcv 99','keyboard'),(SIGN,'different')]: p.fill('#lk-p1',v);p.fill('#lk-p2',v);p.click('#lk-go');p.wait_for_timeout(120);ck('passphrase refuses '+v,w in p.inner_text('#lk-err'),True)
      p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.click('#lk-go');opened(p);p.evaluate("document.querySelector('#cpb').click()");p.fill('#cp-o',PHRASE)
      for v,w in [('password1234567','common'),(PHRASE,'different')]: p.fill('#cp-n',v);p.fill('#cp-n2',v);p.click('#cp-s');p.wait_for_timeout(900);ck('change refuses '+v,w in p.inner_text('#cp-e'),True)
    for n,f in (('cursor',cursor),('records',records),('shapes',shapes),('lostkey',lostkey),('rekey',rekey),('rules',rules)): part(n,f)
    ck('no page errors',errs,[])
    print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
finally: mock.terminate();web.terminate()
sys.exit(1 if F else 0)
