# My account: private sorting words, clearing data, the tour. Also: saving one entry must not reopen the others.
import json,sys,urllib.request
from playwright.sync_api import sync_playwright
from harness import API,WEB,serve
serve()
SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern'
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
COUNT="const d=SubtleCrypto.prototype.decrypt;window.opened=0;SubtleCrypto.prototype.decrypt=function(...a){window.opened++;return d.apply(this,a)}"
try:
  with sync_playwright() as pw:
    c=pw.chromium.launch().new_context(viewport={'width':390,'height':844});c.set_default_timeout(8000);c.add_init_script(COUNT);p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:300]))
    J=p.evaluate;W=p.wait_for_timeout;T=lambda s:J("s=>document.querySelector(s).click()",s)
    p.goto(WEB);p.click('#au-sw');p.fill('#au-e','p@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2')
    p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.press('#lk-p2','Enter');p.wait_for_selector('#su[open]');p.click('#su-x');W(500)
    T('#sample');p.wait_for_function("document.querySelectorAll('#xt tr').length>10");W(1500)
    ck('repaid money goes to the most used account unless you pick another',J("[...document.querySelectorAll('#ot select')].map(s=>s.selectedOptions[0].textContent)"),['Everyday checking']*2)
    J("(()=>{const s=document.querySelector('#ot select');s.selectedIndex=[...s.options].findIndex(o=>o.text==='Bills checking')})()")
    def describe(text): T('#nv-add');T('.tabs [data-t=exp]');p.fill('#e-desc',text);return p.inner_text('#e-hint')
    def add(text,amount): hint=describe(text);p.fill('#e-amt',amount);p.press('#e-amt','Enter');W(500);return hint

    add('First','5');J("opened=0");add('Second','6');W(2000)
    ck('saving one entry opens none of the others again',J('opened'),0);ck('it is on the list','Second' in J("document.querySelector('#xt').textContent"),True)

    ck('your pick stays when the list redraws',J("[...document.querySelectorAll('#ot select')].map(s=>s.selectedOptions[0].textContent)"),['Bills checking','Everyday checking'])

    ck('a shop the app does not know',describe('Wegmans'),'');p.click('#add-x')
    J("location.hash='#/me'");p.fill('#sw-needs','Wegmans, tops , wegmans');p.press('#sw-needs','Tab');W(1500)
    ck('words are tidied',p.input_value('#sw-needs'),'wegmans, tops')
    ck('your word sorts',describe('WEGMANS big shop'),'Auto-sorted into Needs — keyword “wegmans”');p.click('#add-x')
    ck('fits the phone',J("document.documentElement.scrollWidth<=innerWidth"),True)
    stored=json.loads(urllib.request.urlopen(API+'/dump').read())
    ck('words were saved',[r['id'] for r in stored if r['id']=='words'],['words']);ck('but the server cannot read them','wegmans' in json.dumps(stored).lower(),False)
    p.reload();p.wait_for_selector('#lock',state='hidden');W(800);ck('words survive a reload',p.input_value('#sw-needs'),'wegmans, tops')
    ck('after reopening, Add still suggests the most used account',J("['#e-from','#p-to'].map(i=>document.querySelector(i).selectedOptions[0].textContent)"),['Everyday checking']*2)
    T('#lockb');W(300);ck('locking empties them',p.input_value('#sw-needs'),'');p.fill('#lk-p1',PHRASE);p.press('#lk-p1','Enter');p.wait_for_selector('#lock',state='hidden');W(800)
    p.fill('#sw-needs','');p.press('#sw-needs','Tab');W(500);T('#toast button');W(500);ck('Undo brings them back',p.input_value('#sw-needs'),'wegmans, tops')

    T('#nv-add');T('.tabs [data-t=exp]');p.select_option('#e-from',label='Bills checking');p.click('#add-x')
    for i in range(8): add(f'Bill {i}','7')
    ck('your own pick stays',J("document.querySelector('#e-from').selectedOptions[0].textContent"),'Bills checking')

    ck('a suggestion follows the account used most',J("document.querySelector('#p-to').selectedOptions[0].textContent"),'Bills checking')

    T('#me-tour');ck('tour opens',p.is_visible('#tour-c'),True)
    for _ in range(5): p.click('#tour-go')
    ck('tour ends',J("document.querySelector('#tour').open"),False)

    before=J("document.querySelectorAll('#xt tr').length");T('#clear');ck('clearing asks first',J("document.querySelector('#clear').textContent"),'Tap again to erase everything')
    W(4300);ck('and backs off',J("document.querySelector('#clear').textContent"),'Clear all data');ck('nothing was cleared',J("document.querySelectorAll('#xt tr').length"),before)
    T('#clear');T('#clear');W(1500);ck('two taps clear',J("document.querySelector('#xt').textContent"),'No expenses this month.')
    ck('no page errors',errs,[])
except Exception as e: F+=1;fails.append('stopped: '+str(e)[:400])
print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
sys.exit(1 if F else 0)
