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
    br=pw.chromium.launch();ctx=br.new_context(viewport={"width":1280,"height":900});ctx.set_default_timeout(5000);page=ctx.new_page()
    errs=[];page.on("pageerror",lambda e:errs.append("uncaught "+str(e)[:300]))
    page.on("console",lambda m:errs.append("console "+m.text[:300]) if m.type=="error" else None);hosts=set();ctx.on("request",lambda r:hosts.add(r.url.split("/")[2]) if r.url.startswith("http") else None)
    def go(pg=None):
      pg=pg or page;pg.goto("http://localhost:8080/");pg.wait_for_timeout(2500);return pg.main_frame
    fr=go()
    J=lambda s,a=None: fr.evaluate(s,a)
    T=lambda s: J(f"document.querySelector({json.dumps(s)}).click()")
    V=lambda s: J(f"document.querySelector({json.dumps(s)}).textContent.trim()")
    W=lambda ms=700: page.wait_for_timeout(ms)
    def until(cond,n=30):
      for i in range(n):
        W(500)
        if J(cond): return True
      return False
    num=lambda t: float(re.sub(r'[^0-9.\-−]','',t).replace('−','-') or 'nan')
    card=lambda name: J("n=>{const c=[...document.querySelectorAll('.card')].find(c=>c.querySelector('b')?.textContent===n);return c?c.querySelector('.num').textContent:null}",name)
    tab=lambda t: (T('#nv-add'),T(f".tabs button[data-t={t}]"))
    def view(v): J("v=>{location.hash='#/'+v}",v);W(150)
    today=J("(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()")
    td=datetime.date.fromisoformat(today);ds=lambda n:(td+datetime.timedelta(days=n)).isoformat()
    def setv(sel,val): J("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}",[sel,val])
    def sel_label(sel,label): fr.select_option(sel,label=label)
    def acct(name,typ,bal):
      tab('acct');fr.fill('#a-name',name);fr.select_option('#a-type',typ);fr.fill('#a-bal',str(bal));T('#f-acct .pri');W(500)
    def ex(desc,amt,cat=None,frm=None,to=None,rep=None,date=None):
      tab('exp');
      if date: setv('#e-date',date)
      fr.fill('#e-desc',desc);fr.fill('#e-amt',str(amt))
      if cat: fr.select_option('#e-cat',cat)
      if frm: sel_label('#e-from',frm)
      if to: sel_label('#e-to',to)
      if rep: fr.select_option('#e-rep',rep)
      T('#f-exp .pri');W(900);setv('#e-date',today)
    rows=lambda: J("document.querySelectorAll('#xt tr[data-ed]').length")
    row=lambda txt: J("t=>[...document.querySelectorAll('#xt tr[data-ed]')].filter(r=>r.textContent.includes(t)).length",txt)
    def edit_row(tbl,txt):
      J("([b,t])=>[...document.querySelectorAll(b+' tr[data-ed]')].find(r=>r.textContent.includes(t)).querySelector('td.a').click()",[tbl,txt]);W(400)

    typ=lambda i: J("s=>document.querySelector(s).type",i)
    def eye(i): J("s=>document.querySelector(s).parentElement.querySelector('.eye')?.click()",i)
    # A. account + passphrase
    vis=lambda i: J("s=>{const e=document.querySelector(s);return !!e&&e.getClientRects().length>0}",i)
    lvl=lambda i: J("s=>document.querySelector(s)?.dataset.l",i)
    def rate(i,t): fr.fill(i,t);return lvl(i+'-st')
    ck('no strength bar or suggestion when signing in',[vis('#au-p-st'),vis('#au-p-sg')],[False,False])
    T('#au-sw');fr.fill('#au-e','qa@example.com');ck('suggestion offered when creating account',vis('#au-p-sg'),True)
    T('#au-p-sg');ck('suggested account password is strong and shown',[lvl('#au-p-st'),J("document.querySelector('#au-p').type")],['4','text'])
    for t,w in [('password','1'),('P@ssw0rd123!','1'),('aaaaaaaaaaaa','1'),('abcdefgh12345678','1'),('qwertyuiop','1'),('Summer2026!','1'),('qa@example.com','1'),('budget budget budget budget','1'),('kT9#vQ2m$Lx7!pZ4','4'),('jozfuv-3hetvo-Qamtix','4')]: ck('rates '+t,rate('#au-p',t),w)
    fr.fill('#au-e','qa@example.com');fr.fill('#au-p','velvet otter lantern quilt');T('#au-go');until("document.querySelector('#lk-go').textContent==='Create passphrase'")
    T('#lk-p1-sg');s1=fr.input_value('#lk-p1');T('#lk-p1-sg');s2=fr.input_value('#lk-p1')
    ck('suggests six different words',[len(s1.split('-')),s1!=s2],[6,True]);ck('fills both boxes',fr.input_value('#lk-p2')==s2,True)
    ck('suggestion rated strong and visible',[lvl('#lk-p1-st'),J("document.querySelector('#lk-p1').type")],['4','text']);ck('suggesting does not submit',J("document.querySelector('#lock').hidden"),False)
    ck('whole suggestion readable',V('#lk-p1-sv')==s2,True);eye('#lk-p1');ck('hiding it hides the readable copy',[vis('#lk-p1-sv'),V('#lk-p1-sv')],[False,'']);eye('#lk-p1')
    ck('three common words are not strong',rate('#lk-p1','sun moon star') in '12',True)
    fr.fill('#lk-p1','maple tugboat crimson fern');fr.fill('#lk-p2','maple tugboat crimson fern');T('#lk-go');ck('create passphrase',until("document.querySelector('#lock').hidden"),True)
    ck('new account is offered setup',until("document.querySelector('#su').open"),True);T('#su-x');W(400);ck('setup can be skipped',J("document.querySelectorAll('dialog[open]').length"),0)
    ck('empty state shown',J("document.querySelector('#empty').classList.contains('show')"),True)
    # B. accounts
    acct('Checking','checking',1000);acct('Savings','savings',5000);acct('Brokerage','invest',2000);acct('Card','credit',200);acct('Loan','loan',3000)
    ck('net worth after accounts',V('#k-nw'),'$4,800');ck('card shows owed',card('Card'),'$200.00');ck('loan owed',card('Loan'),'$3,000.00')
    ck('empty state hidden',J("document.querySelector('#empty').classList.contains('show')"),False)
    tab('acct');ck('account label switches for debts',(fr.select_option('#a-type','credit'),V('#a-bl'))[1],'Amount owed now')
    ck('paycheck deposit list excludes debts',J("[...document.querySelectorAll('#p-to option')].map(o=>o.textContent).join()"),'Not tracked,Checking,Savings,Brokerage')
    # C. paycheck auto-calc
    tab('pay');fr.fill('#p-gross','3000');fr.fill('#p-tax','750');ck('net auto from tax',J("document.querySelector('#p-net').value"),'2250')
    fr.fill('#p-net','2300');ck('tax auto from net',J("document.querySelector('#p-tax').value"),'700')
    fr.fill('#p-tax','750');sel_label('#p-to','Checking');T('#f-pay .pri');W(900)
    ck('take-home KPI',V('#k-net'),'$2,250');ck('checking after pay',card('Checking'),'$3,250.00')
    ck('paycheck row',J("document.querySelector('#pt').textContent.includes('$2,250.00')&&document.querySelector('#pt').textContent.includes('25.0%')"),True)
    tab('pay');T('#p-last');ck('same as last fills',J("document.querySelector('#p-gross').value+'/'+document.querySelector('#p-net').value"),'3000/2250')
    for i in ['#p-gross','#p-tax','#p-net']: fr.fill(i,'')
    # D. expenses with auto-sorting
    tab('exp');fr.fill('#e-desc','Rent');ck('auto-sort rent',J("document.querySelector('#e-cat').value"),'needs');ck('hint',('Needs' in V('#e-hint')),True)
    tab('exp');fr.fill('#e-desc','Netflix');ck('auto-sort netflix',J("document.querySelector('#e-cat').value"),'wants')
    tab('exp');fr.fill('#e-desc','Transfer to HYSA');ck('auto-sort savings',J("document.querySelector('#e-cat').value"),'savings');ck('auto target savings acct',J("document.querySelector('#e-to').selectedOptions[0].textContent"),'Savings')
    tab('exp');fr.fill('#e-desc','Credit card payment');ck('auto-sort transfer',J("document.querySelector('#e-cat').value"),'xfer');tab('exp');fr.fill('#e-desc','')
    ex('Rent',1200,frm='Checking');ex('Netflix',15,frm='Card')
    ex('Transfer to HYSA',300,frm='Checking',to='Savings');ex('Roth IRA',200,frm='Checking');ex('Credit card payment',100,cat='xfer',frm='Checking',to='Card')
    ex('Car loan payment',250,cat='needs',frm='Checking',to='Loan')
    ck('checking',card('Checking'),'$1,200.00');ck('savings',card('Savings'),'$5,300.00');ck('brokerage (auto invest target)',card('Brokerage'),'$2,200.00')
    ck('card owed',card('Card'),'$115.00');ck('loan owed',card('Loan'),'$2,750.00');ck('net worth',V('#k-nw'),'$5,835')
    ck('spent excludes transfer',V('#k-sp'),'$1,965');ck('left to assign',V('#k-left'),'$285');ck('saved+invested',V('#k-rate'),'22%')
    ck('needs bucket',V('#b-needs-a'),'$1,450');ck('needs over target',V('#b-needs-n'),'$325 over target');ck('wants bucket',V('#b-wants-a'),'$15')
    ck('donut total',J("document.querySelector('#donut .d-v').textContent"),'$1,965')
    ck('sankey labels',J("['Gross pay','Taxes','Take-home','Needs','Wants','Savings','Investments','Unassigned'].every(t=>document.querySelector('#sk').textContent.includes(t))"),True)
    ck('expense rows',rows(),6)
    T('#xf button[data-f=xfer]');ck('transfer filter',rows(),1);T('#xf button[data-f=needs]');ck('needs filter',rows(),2);T('#xf button[data-f=all]')
    view('activity');fr.fill('#xq','rent');J("document.querySelector('#xq').dispatchEvent(new Event('input'))");ck('search',rows(),1);fr.fill('#xq','');J("document.querySelector('#xq').dispatchEvent(new Event('input'))")
    tab('exp');fr.fill('#e-desc','Rent');ck('past entry fills amount',J("document.querySelector('#e-amt').value"),'1200');tab('exp');fr.fill('#e-desc','');fr.fill('#e-amt','')
    tab('exp');fr.fill('#e-desc','Nothing');T('#f-exp .pri');W(400);ck('validation blocks empty amount',rows(),6);tab('exp');fr.fill('#e-desc','')
    tab('exp');fr.fill('#e-desc','Snacks');fr.fill('#e-amt','5');fr.press('#e-amt','Enter');W(900);ck('Enter key adds',row('Snacks'),1);ck('checking after snacks',card('Checking'),'$1,195.00')
    # E. edit + undo
    edit_row('#xt','Netflix');ck('edit dialog opens',J("document.querySelector('#ed').open"),True);fr.fill('#ed-amt','20');fr.select_option('#ed-from',label='Checking');T('#ed-s');W(800)
    ck('edit moved charge off card',card('Card'),'$100.00');ck('edit charged checking',card('Checking'),'$1,175.00')
    T('#undo');W(900);ck('undo edit card',card('Card'),'$115.00');ck('undo edit checking',card('Checking'),'$1,195.00')
    edit_row('#xt','Snacks');fr.fill('#ed-amt','');T('#ed-s');W(300);ck('edit validation',V('#ed-e'),'Add a description and an amount.');T('#ed-c')
    prevm=(td.replace(day=1)-datetime.timedelta(days=1)).isoformat()
    edit_row('#xt','Snacks');setv('#ed-date',prevm);T('#ed-s');W(800);ck('moved to last month',row('Snacks'),0)
    T('#prev');W(500);ck('shows in last month',row('Snacks'),1);ck('last month take-home',V('#k-net'),'$0');T('#next');W(500)
    # F. delete + undo
    J("[...document.querySelectorAll('#xt tr[data-ed]')].find(r=>r.textContent.includes('Rent')).querySelector('[data-del]').click()");W(800)
    ck('delete rent',card('Checking'),'$2,395.00');T('#undo');W(900);ck('undo delete',card('Checking'),'$1,195.00')
    # G. IOUs
    tab('owed');fr.fill('#o-who','Alex');fr.fill('#o-amt','50');fr.fill('#o-note','Tickets');fr.press('#o-note','Enter');W(800)
    ck('outstanding',V('#o-tot'),'$50.00')
    J("document.querySelector('#ot select').value=[...document.querySelector('#ot select').options].find(o=>o.textContent==='Savings').value");W(100)
    T("#next");W(300);T("#prev");W(500)  # force a full redraw
    ck('deposit choice survives redraw',J("document.querySelector('#ot select').selectedOptions[0].textContent"),'Savings')
    J("document.querySelector('[data-rep]').click()");W(900);ck('repaid outstanding',V('#o-tot'),'$0.00');ck('repaid into savings',card('Savings'),'$5,350.00')
    edit_row('#ot','Alex');J("document.querySelector('#ed-paid').checked=false");T('#ed-s');W(800);ck('un-repay',V('#o-tot'),'$50.00');ck('savings after un-repay',card('Savings'),'$5,300.00')
    # H. targets
    J("document.querySelector('.seg button[data-m=amt]').click()");W(800);all4=lambda:J("['needs','wants','savings','invest'].map(k=>document.querySelector('#t-'+k).value+document.querySelector('#b-'+k+'-u').textContent)");ck('one switch moves every target to $',all4(),['1125$','675$','225$','225$']);J("document.querySelector('.seg button[data-m=pct]').click()");W(600);ck('and back to the same percentages',all4(),['50%','30%','10%','10%']);J("document.querySelector('.seg button[data-m=amt]').click()");W(600);ck('% to $ conversion',J("document.querySelector('#t-savings').value"),'225')
    setv('#t-savings','400');W(800);ck('flat target note',V('#b-savings-n'),'$100 still to move this month');ck('flat label',V('#b-savings-t'),'of $400 flat')
    J("document.querySelector('.seg button[data-m=pct]').click()");W(800);ck('$ to % conversion',J("document.querySelector('#t-savings').value"),'18')
    ck('targets sum warning',('adjust to 100%' in V('#b-sum')),True)
    setv('#t-savings','10');W(600)
    # I. recurring
    ex('Gym',10,cat='wants',frm='Checking',rep='weekly',date=ds(-15));W(1500)
    gyms=J("[...document.querySelectorAll('#xt tr[data-ed]')].filter(r=>r.textContent.includes('Gym')).length")+0
    exp_dates=[ds(-15),ds(-8),ds(-1)];inmonth=sum(1 for d in exp_dates if d[:7]==today[:7])
    ck('weekly backfill count (this month)',gyms,inmonth)
    ck('rule listed',J("document.querySelectorAll('.rrow').length"),1)
    nxt=(td+datetime.timedelta(days=6));ck('next date',('next '+nxt.strftime('%b')+' '+str(nxt.day)) in V('#recl'),True)
    ck('checking after gym (3 weeks)',card('Checking'),'$1,165.00')
    J("document.querySelector('[data-tog]').click()");W(800);ck('paused',J("document.querySelectorAll('.rrow.off').length"),1)
    J("document.querySelector('[data-tog]').click()");W(1200);ck('resume does not backfill',card('Checking'),'$1,165.00')
    J("document.querySelector('.rrow b').click()");W(400);ck('rule edit opens',V('#ed-t'),'Edit repeating entry')
    setv('#ed-next',ds(-3));T('#ed-s');W(1500);ck('next date in past logs missed one',card('Checking'),'$1,155.00')
    J("document.querySelector('.rrow b').click()");W(400);fr.fill('#ed-amt','12');T('#ed-s');W(800)
    ck('rule amount edited',('$12.00' in V('#recl')),True)
    tab('pay');fr.fill('#p-gross','1000');fr.fill('#p-net','800');sel_label('#p-to','Checking');fr.select_option('#p-rep','monthly');setv('#p-date',today);T('#f-pay .pri');W(2000)
    ck('repeating paycheck logged today',card('Checking'),'$1,955.00');ck('two rules',J("document.querySelectorAll('.rrow').length"),2)
    ck('generated marker',J("document.querySelector('#pt').textContent.includes('↻')"),True)
    # J. account edit, delete, undo
    J("[...document.querySelectorAll('.card')].find(c=>c.querySelector('b').textContent==='Checking').querySelector('[data-ed]').click()");W(400)
    fr.fill('#ed-bal','999.99');T('#ed-s');W(800);ck('set balance',card('Checking'),'$999.99')
    J("[...document.querySelectorAll('.card')].find(c=>c.querySelector('b').textContent==='Brokerage').querySelector('[data-ed]').click()");W(400)
    T('#ed-d');W(200);ck('delete needs 2nd tap',J("document.querySelector('#ed').open"),True);T('#ed-d');W(800);ck('account deleted',card('Brokerage'),None)
    T('#undo');W(900);ck('account restored',card('Brokerage'),'$2,200.00')
    # K. trends
    ck('trend line drawn',J("!!document.querySelector('#tr-nw polyline')"),True);ck('trend bars drawn',J("document.querySelectorAll('#tr-sp rect').length>0"),True)
    T('.rng button[data-r=\"12\"]');W(400);ck('range toggle',J("document.querySelector('.rng button[data-r=\"12\"]').getAttribute('aria-pressed')"),'true')
    # M. month nav
    T('#next');W(400);ck('next month empty take-home',V('#k-net'),'$0');T('#prev');W(400)
    nw_before=V('#k-nw')
    # L. security
    T('#lockf');W(500);ck('locked',J("!document.querySelector('#lock').hidden"),True);ck('data hidden when locked',V('#k-nw'),'$0')
    # show/hide passphrase
    ck('every password box has an eye',J("[...document.querySelectorAll('input[type=password]')].filter(i=>!i.parentElement.querySelector('.eye')).map(i=>i.id)"),[])
    ck('no strength bar when unlocking',[vis('#lk-p1-st'),vis('#lk-p1-sg')],[False,False])
    fr.fill('#lk-p1','peek at me');ck('passphrase starts hidden',typ('#lk-p1'),'password')
    eye('#lk-p1');ck('eye shows passphrase',[typ('#lk-p1'),fr.input_value('#lk-p1')],['text','peek at me'])
    ck('eye does not submit',V('#lk-err'),'');ck('eye label flips',J("document.querySelector('#lk-p1').parentElement.querySelector('.eye')?.getAttribute('aria-label')"),'Hide passphrase')
    eye('#lk-p1');ck('eye hides again',typ('#lk-p1'),'password');eye('#lk-p1')
    fr.fill('#lk-p1','nope nope nope');T('#lk-go');until("document.querySelector('#lk-err').textContent");ck('wrong pass',V('#lk-err'),'That passphrase did not work.')
    fr.fill('#lk-p1','maple tugboat crimson fern');fr.press('#lk-p1','Enter');until("document.querySelector('#lock').hidden");W(1500);ck('unlock restores',V('#k-nw'),nw_before);ck('hidden again after unlock',typ('#lk-p1'),'password')
    T('#cpb');T('#cp-n-sg');ck('suggests a new passphrase',[lvl('#cp-n-st'),fr.input_value('#cp-n')==fr.input_value('#cp-n2'),fr.input_value('#cp-o')],['4',True,'']);T('#cp-c');T('#cpb');ck('reopening clears the strength bar',vis('#cp-n-st'),False)
    fr.fill('#cp-o','wrong');fr.fill('#cp-n','zebra cobalt muffin harbor');fr.fill('#cp-n2','zebra cobalt muffin harbor');T('#cp-s');until("document.querySelector('#cp-e').textContent");ck('change pass needs current',V('#cp-e'),'Current passphrase is not right.')
    fr.fill('#cp-o','maple tugboat crimson fern');fr.fill('#cp-n2','mismatch!!');T('#cp-s');W(300);ck('change pass mismatch',V('#cp-e'),'The new passphrases do not match.')
    eye('#cp-n');ck('eye works in change passphrase',[typ('#cp-n'),typ('#cp-o')],['text','password'])
    fr.fill('#cp-n2','zebra cobalt muffin harbor');T('#cp-s');until("!document.querySelector('#cp').open");ck('pass changed',V('#toast').startswith('Passphrase changed'),True);W(200);ck('hidden again after dialog closes',typ('#cp-n'),'password')
    fr=go();ck('remembered after change',J("document.querySelector('#lock').hidden"),True)
    T('#bkb');T('#bk-cp');W(2500);bk=J("document.querySelector('#bk-x').value");ck('backup made',len(bk)>500,True);T('#bk-c')
    ck('backup has no readable data',any(w in bk for w in ['Checking','Rent','Netflix','Alex']),False)
    T('#clear');W(200);T('#clear');until("document.querySelectorAll('.card').length===0",60);ck('clear all',V('#k-nw'),'$0');ck('rules cleared',J("document.querySelectorAll('.rrow').length"),0)
    T('#bkb');fr.fill('#bk-t',bk);fr.fill('#bk-p','maple tugboat crimson fern');T('#bk-r');until("document.querySelector('#bk-e').textContent");ck('restore needs pass at backup time',V('#bk-e'),'That passphrase does not open this backup.')
    fr.fill('#bk-p','zebra cobalt muffin harbor');T('#bk-r');until("!document.querySelector('#bk').open",90);W(2500);ck('restore net worth',V('#k-nw'),nw_before)
    ck('restore did not duplicate repeats',J("document.querySelectorAll('.rrow').length"),2)
    fr.fill('#bk-t','{"hello":1}') if False else None
    T('#bkb');fr.fill('#bk-t','not a backup');T('#bk-r');W(500);ck('rejects junk',V('#bk-e'),'That is not a backup from this tracker.');T('#bk-c')
    # one tab at a time
    shown=lambda: J("[...document.querySelectorAll('[data-v]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.v)")
    for v in ('activity','plan','accounts','me','overview'):
      T(f'[data-go={v}]');W(120);ck('tab '+v,[shown(),J("[...document.querySelectorAll('[aria-current]')].map(e=>e.dataset.go)")],[[v],[v]])
    page.go_back();W(150);ck('Back returns to last tab',shown(),['me']);ck('month switcher hidden on My account',vis('#mon'),False)
    ck('My account shows who and backup date',[V('#me-em'),'Last backup' in V('#me-bk')],['qa@example.com',True]);view('activity')
    T('#av [data-s=paychecks]');ck('activity switches lists',[vis('#expenses'),vis('#paychecks')],[False,True]);T('#av [data-s=expenses]');view('overview')
    ck('latest shows this month, tap to edit',J("document.querySelectorAll('#ov-r .rc[data-ed]').length")>0,True)
    # our own dropdown and steppers
    tab('exp');opts=lambda: J("[...document.querySelectorAll('#dd [role=option]')].map(o=>o.textContent)")
    page.click('#e-cat');ck('dropdown opens our list',opts(),['Needs','Wants','Savings','Investments','Transfer / card payment'])
    page.click('#dd >> text=Savings');ck('picking sets it, closes, and updates the form',[J("document.querySelector('#e-cat').value"),opts(),vis('#e-tow')],['savings',[],True])
    page.press('#e-cat','Enter');page.keyboard.press('Home');page.keyboard.press('ArrowDown');page.keyboard.press('Enter');ck('keyboard picks',J("document.querySelector('#e-cat').value"),'wants')
    page.press('#e-cat','Space');page.keyboard.type('inv');page.keyboard.press('Enter');ck('typing jumps to a match',J("document.querySelector('#e-cat').value"),'invest')
    page.press('#e-cat','Enter');page.keyboard.press('Escape');ck('Escape closes only the list',[opts(),J("document.querySelector('#add').open")],[[],True])
    page.click('#e-cat');page.click('#add-h');ck('clicking away closes the list',opts(),[])
    # calendar
    dv=lambda i='#e-date': fr.input_value(i)
    setv('#e-date','2026-03-15');page.click('#e-date');ck('calendar opens on the right month',[V('#dd .ch b'),V('#dd [aria-pressed=true]')],['Mar 2026','15'])
    page.click('#dd [data-d="2026-03-20"]');ck('picks a day and closes',[dv(),J("!!document.querySelector('#dd')")],['2026-03-20',False])
    page.press('#e-date','Alt+ArrowDown');page.keyboard.press('ArrowDown');page.keyboard.press('ArrowRight');page.keyboard.press('PageUp');page.keyboard.press('Enter');ck('keyboard moves by week, day, month',dv(),'2026-02-28')
    page.click('#e-date');page.click('#dd [data-cm="-1"]');page.click('#dd [data-cm="-1"]');ck('months cross the year',V('#dd .ch b'),'Dec 2025');page.click('#dd .cf button');ck('Today button',dv(),today)
    page.click('#e-date');page.keyboard.press('Escape');ck('Escape leaves the window open',[J("!!document.querySelector('#dd')"),J("document.querySelector('#add').open")],[False,True])
    page.click('#e-date');J("(()=>{const y=scrollY;scrollBy(0,80);if(scrollY===y)scrollBy(0,-80)})()");W(250);ck('page scrolling behind keeps the calendar open',J("!!document.querySelector('#dd')"),True);page.keyboard.press('Escape')
    # suggestions from past entries
    page.fill('#e-desc','');page.click('#e-desc');page.keyboard.type('net');ck('suggests past entries',opts(),['Netflix']);page.keyboard.press('ArrowDown');page.keyboard.press('Enter');ck('suggestion fills the form',[fr.input_value('#e-desc'),opts(),J("document.querySelector('#add').open")],['Netflix',[],True])
    # nothing left for the browser to draw
    ck('no browser tooltips or suggestion lists',J("document.querySelectorAll('[title],svg title,[list]').length"),0)
    ck('checkbox, select, date and number are ours',J("['#lk-rem','#e-cat','#e-date','#e-amt'].map(s=>getComputedStyle(document.querySelector(s)).appearance)"),['none','none','none','textfield'])
    page.click('#e-from');ck('list holds account names',len(opts())>1,True);T('#lockf');W(300);ck('lock empties the list',J("!!document.querySelector('#dd')"),False)
    fr.fill('#lk-p1','zebra cobalt muffin harbor');T('#lk-go');until("document.querySelector('#lock').hidden");W(500)
    view('plan');tv=lambda: J("document.querySelector('#t-wants').value");b4=float(tv());page.click('[aria-label="More for Wants"]');W(400);up=float(tv());page.click('[aria-label="Less for Wants"]');W(400);ck('target steps up and back',[up-b4,float(tv())-b4],[5.0,0.0]);view('overview')
    page.hover('#meb');ck('our tooltip',V('#tip'),'My account');page.mouse.move(5,400)
    # auto-lock, and nothing left on top of the lock screen
    age=lambda h: J("h=>{const k=Object.keys(localStorage).find(k=>k.startsWith('bt-seen:'));localStorage.setItem(k,Date.now()-h*36e5)}",h)
    J("document.querySelector('#ov-r .rc').click()");ck('edit window open',J("document.querySelector('#ed').open"),True)
    J("(()=>{const r=Date.now;Date.now=()=>r()+2*36e5})()");J("document.dispatchEvent(new Event('visibilitychange'))");W(300)
    ck('locks after an hour idle',vis('#lock'),True);ck('edit window closed and emptied',[J("document.querySelectorAll('dialog[open]').length"),V('#ed-f')],[0,''])
    fr=go();ck('still locked after reopening',until("document.querySelector('#lk-go').textContent==='Unlock'&&!document.querySelector('#lk-f').hidden"),True)
    fr.fill('#lk-p1','zebra cobalt muffin harbor');T('#lk-go');until("document.querySelector('#lock').hidden");W(500);age(2);fr=go();ck('closed too long: asks for passphrase',until("!document.querySelector('#lk-f').hidden"),True)
    fr.fill('#lk-p1','zebra cobalt muffin harbor');T('#lk-go');until("document.querySelector('#lock').hidden");view('me');fr.select_option('#al','0');W(200);age(50);fr=go();ck('Never keeps it unlocked',until("document.querySelector('#lock').hidden",10),True)
    view('overview')
    # load rules: only own files + the sync server; the allowed address must match config.js
    src=lambda f:open(os.path.join(APP,f),encoding='utf-8').read()
    proj=re.search(r'supabaseUrl: "(https://[^"]+)"',src('config.js')).group(1);csp=re.search(r'Content-Security-Policy" content="([^"]+)"',src('index.html')).group(1)
    ck('load rules allow exactly this Supabase project',re.search(r'connect-src ([^;]+)',csp).group(1),f"'self' {proj} {proj.replace('https','wss')}")
    ck('no inline script allowed',re.search(r'script-src ([^;]+)',csp).group(1),"'self'")
    ck('nothing contacted but the app and sync server',sorted(hosts),['127.0.0.1:8081','localhost:8080'])
    ck('bundled fonts load',J("document.fonts.ready.then(()=>[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family.replace(/\"/g,'')).filter((x,i,a)=>a.indexOf(x)===i).sort())"),['Instrument Sans','Sofia Sans Condensed'])
    ck('no script or page errors',errs,[])
    ck('stranger address is blocked',J("fetch('https://example.com/').then(()=>'allowed',()=>'blocked')"),'blocked')
    print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails];print('errors:',errs[:5])
finally:
  mock.terminate();web.terminate()

sys.exit(1 if F else 0)
