# Importing a bank's CSV file: sorting, duplicates, balances, undo, locking, phone sizes and a big file.
import sys,time
from playwright.sync_api import sync_playwright
from harness import WEB,serve,keep_options_open
serve()
SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern'
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
SHOTS=sys.argv[1] if len(sys.argv)>1 else None
CSV='''Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #
DEBIT,12/20/2026,"BLUE LANTERN #12  ROCHESTER NY",-30.00,DEBIT_CARD,1325.00,,
DEBIT,12/19/2026,"BLUE LANTERN #40  ROCHESTER NY",-20.00,DEBIT_CARD,1355.00,,
DEBIT,12/18/2026,"NETFLIX.COM",-15.00,DEBIT_CARD,1375.00,,
DEBIT,12/17/2026,"ZQX<img src=x onerror=window.hacked=1>",-5.00,DEBIT_CARD,1390.00,,
DEBIT,12/16/2026,"Payment to Visa card ending 1234 12/16",-100.00,ACCT_XFER,1395.00,,
DEBIT,12/12/2026,"GREEN MARKET 0042",-40.00,DEBIT_CARD,1495.00,,
DEBIT,11/28/2026,"CORNER DELI",-10.00,DEBIT_CARD,1535.00,,
CREDIT,12/15/2026,"ACME PAYROLL",1000.00,ACH_CREDIT,1545.00,,
'''
f=lambda text,name='Chase1234_Activity.csv':{'name':name,'mimeType':'text/csv','buffer':text.encode()}
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch();c=b.new_context(viewport={'width':1100,'height':900});keep_options_open(c);c.set_default_timeout(8000);p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:300]))
    p.clock.set_system_time('2026-12-21T12:00:00')
    W=lambda ms=250:p.wait_for_timeout(ms);J=lambda s,a=None:p.evaluate(s,a);T=lambda s:J("s=>document.querySelector(s).click()",s);txt=lambda s:J("s=>document.querySelector(s).textContent",s)
    shot=lambda n:SHOTS and p.screenshot(path=f'{SHOTS}/I-{n}.png')
    def tab(t): T('#nv-add');T(f'.tabs [data-t={t}]')
    def account(n,t,bal): tab('acct');p.fill('#a-name',n);p.select_option('#a-type',t);p.fill('#a-bal',bal);T('#f-acct .pri');W(400)
    def expense(d,amt,cat,date): tab('exp');p.fill('#e-date',date);p.fill('#e-desc',d);p.fill('#e-amt',amt);p.select_option('#e-cat',cat);p.select_option('#e-from',label='Chase');T('#f-exp .pri');W(400)
    card=lambda n:J("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).textContent",n)
    names=lambda:J("[...document.querySelectorAll('#im-l .imr')].map(r=>r.querySelector('b').textContent)")
    row=lambda n,q:J("([n,q])=>{const r=[...document.querySelectorAll('#im-l .imr')].filter(r=>r.querySelector('b').textContent.includes(n)).map(r=>r.querySelector(q));return r.map(e=>!e?null:e.type==='checkbox'?e.checked:e.tagName==='SELECT'?e.selectedOptions[0].textContent:e.textContent)}",[n,q])
    heads=lambda:J("[...document.querySelectorAll('#im-l h3')].map(h=>h.textContent)")
    p.goto(WEB);p.click('#au-sw');p.fill('#au-e','n@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.press('#lk-p2','Enter');p.wait_for_selector('#su[open]');p.click('#su-x');W(500)
    account('Chase','checking','1500');account('Visa','credit','400');expense('Green Market','40','needs','2026-12-10');expense('Corner Deli','8','wants','2026-11-02')
    ck('before',['$1,452.00' in card('Chase'),'$400.00' in card('Visa')],[True,True])

    # looking it over
    J("location.hash='#/activity'");W();p.click('#expenses [data-import]');ck('nothing to import yet',[p.is_visible('#im-r'),p.is_visible('#im-go')],[False,False]);shot('empty')
    p.set_input_files('#im-f',f('hello'));W();ck('not a bank file','No transactions found' in txt('#im-e'),True)
    sent=[];p.on('request',lambda r:sent.append(r.post_data or ''))
    p.set_input_files('#im-f',f(CSV));p.wait_for_selector('#im-l .imr');ck('account from the file name',J("document.querySelector('#im-a').selectedOptions[0].textContent"),'Chase');shot('review')
    ck('groups',heads(),['Check these 3','Sorted for you 3','Money in 1','Already logged 1']);ck('readable name',row('Lantern','b'),['Blue Lantern #12 Rochester NY','Blue Lantern #40 Rochester NY'])
    ck('text from the file is only text',[J("window.hacked"),p.locator('#im-l img').count()],[None,0])
    ck('logged one is left out and says why',[row('Green Market','input'),'Green Market, Dec 10' in row('Green Market','small')[0]],[[False],True])
    ck('sorted like last time',[row('Corner Deli','select'),row('Corner Deli','small')],[['Wants'],['Nov 28 · like last time']]);ck('by keyword',row('Netflix','select'),['Wants'])
    ck('card payment is a transfer to the card',[row('Payment to Visa','select'),row('Payment to Visa','[data-im=to]')],[['Transfer / card payment'],['Visa']])
    ck('pay is offered as a paycheck',[row('Acme Payroll','input'),row('Acme Payroll','select')],[[True],['Paycheck']]);ck('button',txt('#im-go'),'Import 7 · $180.00 out, $1,000.00 in');p.click('#im-l .imr:has-text("Acme") label');ck('without it',txt('#im-go'),'Import 6 · $180.00')
    p.select_option('#im-c0','needs');ck('same shop follows',row('Lantern','select'),['Needs','Needs']);p.select_option('#im-c1','wants');p.select_option('#im-c0','savings');ck('but not one changed by hand',row('Lantern','select'),['Savings','Wants']);p.select_option('#im-c0','needs')
    p.click('#im-l .imr:has-text("Zqx") label');ck('untick',txt('#im-go'),'Import 5 · $175.00')
    ck('balance question',txt('#im-bq'),'Chase shows $1,452.00. Does that already count these expenses? The file ends at $1,325.00 on Dec 20.');ck('answers',[txt('#im-by'),txt('#im-bn')],['Yes, keep $1,452.00','No, make it $1,277.00'])
    p.click('#im-go');W();ck('must answer first',[J("document.querySelector('#im').open"),txt('#im-e')],[True,'Say whether Chase already counts these expenses.'])
    p.click('#im-by');p.click('#im-go');p.wait_for_selector('#im',state='hidden');W(500)
    ck('balances kept',['$1,452.00' in card('Chase'),'$400.00' in card('Visa')],[True,True]);ck('listed',[x in txt('#xt') for x in ('Blue Lantern #12','Netflix','$100.00','Zqx')],[True,True,True,False]);ck('toast','Imported 5 expenses' in txt('#toast'),True);shot('done')
    ck('sent only sealed',[any(sent),[x for x in sent if any(w in x.lower() for w in ('lantern','netflix','rochester'))]],[True,[]])
    p.click('#undo');W(600);ck('undo',['$1,452.00' in card('Chase'),'$400.00' in card('Visa'),'Netflix' in txt('#xt'),'Green Market' in txt('#xt')],[True,True,False,True])

    # again, letting the balances move
    p.click('#expenses [data-import]');p.set_input_files('#im-f',f(CSV));p.wait_for_selector('#im-l .imr');p.click('#im-l .imr:has-text("Acme") label');p.click('#im-bn');p.click('#im-go');p.wait_for_selector('#im',state='hidden');W(500)
    ck('balances move',['$1,272.00' in card('Chase'),'$300.00' in card('Visa')],[True,True])
    tab('exp');p.click('#f-exp [data-import]');ck('from the add window too',J("[document.querySelector('#add').open,document.querySelector('#im').open]"),[False,True])
    p.set_input_files('#im-f',f(CSV));p.wait_for_selector('#im-l .imr');ck('same file twice adds nothing',[heads(),txt('#im-go'),J("document.querySelector('#im-go').disabled"),p.is_visible('#im-b')],[['Money in 1','Already logged 7'],'Import 1 · $1,000.00 in',False,True])
    p.click('#im-sw');ck('swapped',[names()[0],heads(),txt('#im-go')],['Acme Payroll',['Check these 1','From your other accounts 1','Money back 6'],'Import 1 · $1,000.00']);p.click('#im-x')
    T('#expenses [data-import]');ck('closing forgets the file',[p.locator('#im-l .imr').count(),txt('#im-fn')],[0,'No file chosen'])

    # a card file with positive purchases
    p.set_input_files('#im-f',f('Date,Description,Amount\n12/14/2026,STARBUCKS 1,7.50\n12/13/2026,BOOK BARN,12\n12/12/2026,AUTOPAY PAYMENT - THANK YOU,-300\n','visa.csv'));p.wait_for_selector('#im-l .imr');ck('card purchases',names(),['Book Barn','Starbucks 1','Autopay Payment - Thank You']);ck('the payment came from checking',row('Autopay','[data-im=source]'),['Chase']);p.click('#im-l .imr:has-text("Autopay") label');ck('card balance goes up',txt('#im-bn'),'No, make it $319.50')
    p.select_option('#im-a',label='Chase');ck('other account, other question','Chase shows' in txt('#im-bq'),True)
    T('#lockf');W(400);ck('locking empties it',[J("document.querySelector('#im').open"),txt('#im-l'),txt('#im-bq'),J("document.querySelector('#im-f').files.length")],[False,'','',0])
    p.fill('#lk-p1',PHRASE);p.press('#lk-p1','Enter');p.wait_for_selector('#lock',state='hidden');W(600);ck('still there after unlocking','Netflix' in txt('#xt'),True)

    # sizes
    for w in (320,390,768):
      p.set_viewport_size({'width':w,'height':800});T('#expenses [data-import]');p.set_input_files('#im-f',f(CSV.replace('12/1','12/0'),'x.csv'));p.wait_for_selector('#im-l .imr');W()
      ck(f'fits {w}px',J("(()=>{const d=document.querySelector('#im').getBoundingClientRect();return [...document.querySelectorAll('#im input:not(.vh),#im select,#im button,#im .num')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.left<d.left||r.right>d.right)}).map(e=>e.id||e.className)})()"),[]);shot(f'w{w}');J("document.querySelector('#im').scrollTo(0,9999)");W();shot(f'w{w}-end');p.click('#im-x')
    p.set_viewport_size({'width':1100,'height':900})

    # a year of spending at once
    big='Date,Description,Amount\n'+''.join(f'{1+i%12:02d}/{1+i%28:02d}/2025,SHOP {"ABCDEFGHIJ"[i%10]}BC,-{i+1}.25\n' for i in range(1000))
    T('#expenses [data-import]');t=time.time();p.set_input_files('#im-f',f(big));p.wait_for_selector('#im-l .imr');p.click('#im-by');T('#im-go');p.wait_for_selector('#im',state='hidden',timeout=20000);took=time.time()-t
    ck('1000 rows take seconds',took<8,True);ck('synced',any(W(500) or 'synced' in p.inner_text('body') for _ in range(40)),True);print(f'1000 rows: {took:.1f}s')
    p.reload();p.wait_for_selector('#lock',state='hidden');W(1500);T('#expenses [data-import]');p.set_input_files('#im-f',f(big));p.wait_for_selector('#im-l .imr');ck('all saved',heads(),['Already logged 1000'])
    ck('no page errors',errs,[])
except Exception as e:
  import traceback
  F+=1;fails.append('stopped: '+str(e)[:500]+' at '+str([l.lineno for l in traceback.extract_tb(e.__traceback__) if 'import_test' in l.filename]))
print(f"\nRESULT {P} passed, {F} failed");[print(' -',x) for x in fails]
sys.exit(1 if F else 0)
