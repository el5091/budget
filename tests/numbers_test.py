# Sums in number boxes, the paycheck form with a split and deductions, and targets that must not turn into 0.
import datetime,sys
from playwright.sync_api import sync_playwright
from harness import WEB,serve,keep_options_open
serve()
LAST_MONTH=(datetime.date.today().replace(day=1)-datetime.timedelta(1)).strftime('%b')
SIGN='velvet otter lantern quilt';PHRASE='maple tugboat crimson fern'
P=F=0;fails=[]
def ck(name,got,want):
    global P,F
    if got==want: P+=1
    else: F+=1;fails.append(f"{name}: got {got!r} want {want!r}")
SHOTS=sys.argv[1] if len(sys.argv)>1 else None
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch();c=b.new_context(viewport={'width':1100,'height':900});keep_options_open(c);c.set_default_timeout(6000);p=c.new_page();errs=[];p.on('pageerror',lambda e:errs.append(str(e)[:300]))
    W=lambda ms=250:p.wait_for_timeout(ms);J=lambda s,a=None:p.evaluate(s,a);T=lambda s:J("s=>document.querySelector(s).click()",s)
    val=lambda s:p.input_value(s);label=lambda s:J("s=>document.querySelector(s).selectedOptions[0].textContent",s);err=lambda:p.inner_text('#add-e')
    shot=lambda n:SHOTS and p.screenshot(path=f'{SHOTS}/N-{n}.png')
    def write(s,text): p.click(s);p.press(s,'Control+a');p.keyboard.type(text)
    def tab(t): T('#nv-add');T(f'.tabs [data-t={t}]')
    def account(n,t,bal): tab('acct');p.fill('#a-name',n);p.select_option('#a-type',t);p.fill('#a-bal',bal);T('#f-acct .pri');W(500)
    p.goto(WEB);p.click('#au-sw');p.fill('#au-e','n@example.com');p.fill('#au-p',SIGN);p.click('#au-go');p.wait_for_selector('#lk-p2');p.fill('#lk-p1',PHRASE);p.fill('#lk-p2',PHRASE);p.press('#lk-p2','Enter');p.wait_for_selector('#su[open]');p.click('#su-x');W(500)

    # sums
    account('Chase','checking','=1000+500');account('Ally','savings','(2+3)*100');account('Discover','savings','0')
    ck('sums set the opening balances',[x in p.evaluate("document.querySelector('#accounts').textContent") for x in ('$1,500.00','$500.00')],[True,True])
    tab('exp');p.fill('#e-desc','Lunch');write('#e-amt','=12.50+8');ck('answer shows while typing',p.inner_text('#calc'),'= 20.5');shot('answer')
    p.keyboard.press('Tab');ck('and replaces the sum',[val('#e-amt'),p.locator('#calc').count()],['20.5',0])
    write('#e-amt','1500.50');p.keyboard.press('Tab');ck('a plain number stays as typed',val('#e-amt'),'1500.50')
    write('#e-amt','=f1+g2');ck('letters do not go in',val('#e-amt'),'=1+2')
    write('#e-amt','=(12321*123123)/23123 + 12312');p.keyboard.press('Tab');ck('brackets',val('#e-amt'),'77917.61')
    write('#e-amt','5/0');p.keyboard.press('Enter');W();ck('nonsense is refused, not saved as 0',[J("document.querySelector('#add').open"),err()],[True,'Can’t work out “5/0”. Use numbers with + − × ÷.'])
    write('#e-amt','10/3');p.keyboard.press('Enter');W(700);ck('Enter works it out and saves cents','$3.33' in J("document.querySelector('#xt').textContent"),True)
    J("document.querySelector('#xt [data-ed] td.a').click()");W();write('#ed-amt','3.33*2');T('#ed-s');W(600);ck('edit window too','$6.66' in J("document.querySelector('#xt').textContent"),True)

    # paycheck: the four amounts fill each other in
    tab('pay');ck('nothing to copy yet',J("document.querySelector('#p-last').hidden"),True)
    write('#p-gross','3000+476.62');write('#p-net','2291.13');ck('taxes follow, from a sum still in the box',val('#p-tax'),'1185.49')
    write('#p-ded','200+85.49');ck('deductions come out of the taxes',[val('#p-tax'),val('#p-net')],['900','2291.13']);p.keyboard.press('Tab')
    ck('rate counts taxes only','Tax rate 25.9%' in p.inner_text('#p-hint'),True)
    write('#p-tax','800');ck('typing taxes moves take-home',val('#p-net'),'2391.13');write('#p-net','2291.13');ck('and back',val('#p-tax'),'900')

    # where it goes
    p.select_option('#p-to',label='Chase');ck('one account, nothing else',[p.locator('#p-spl select').count(),p.is_visible('#p-snote')],[1,False]);shot('single')
    p.click('#p-sadd');ck('splitting offers an account not used yet',[label('#p-s0-to')!='Chase',label('#p-to')],[True,'Chase']);ck('ready to type how much',J("document.activeElement.id"),'p-s0-v')
    p.select_option('#p-s0-to',label='Ally');write('#p-s0-v','100*2');ck('the rest is worked out live',p.inner_text('#p-snote'),'$2,091.13 the rest')
    p.select_option('#p-s0-to',label='Chase');ck('picking an account twice trades places',[label('#p-s0-to'),label('#p-to')],['Chase','Ally'])
    p.select_option('#p-to',label='Chase');ck('from the other side too',[label('#p-s0-to'),label('#p-to')],['Ally','Chase'])
    p.click('#p-sadd');ck('third account',label('#p-s1-to'),'Discover');ck('no more accounts to add',p.is_visible('#p-sadd'),False)
    write('#p-s1-v','5000');ck('too much is said at once',p.inner_text('#p-snote'),'$2,908.87 too much');write('#p-s1-v','10');T('[data-row="1"] [data-spu="pct"]');ck('percent',p.inner_text('#p-snote'),'$1,862.02 the rest');shot('split')
    p.click('.spm [data-spx]');ck('removing the last account leaves the rest to the one above',[label('#p-to'),p.locator('#p-parts .spr').count()],['Discover',1])
    p.select_option('#p-to',label='Chase');T('#f-pay .pri');W(800)
    cards=J("document.querySelector('#accounts').textContent");ck('money lands in both',['$3,584.47' in cards,'$700.00' in cards],[True,True])
    row=J("document.querySelector('#pt').textContent");ck('row shows both parts',['$900.00' in row,'$285.49 taken out' in row],[True,True]);ck('which banks got paid',J("[...document.querySelectorAll('#skb span')].map(e=>e.textContent)"),['Take-home went to','Chase $2,091','Ally $200']);ck('flow has deductions','Taken out' in J("document.querySelector('#sk').textContent"),True)
    tab('pay');T('#p-last');ck('fill in from last',[val('#p-'+x) for x in ('gross','tax','ded','net','s0-v')],['3476.62','900','285.49','2291.13','200']);p.click('#add-x')
    J("document.querySelector('#pt [data-ed] td.a').click()");W();write('#ed-ded','0');ck('edit: no deductions puts them back in taxes',[val('#ed-tax'),val('#ed-net')],['1185.49','2291.13']);shot('edit');T('#ed-s');W(600);ck('saved without','deductions' in J("document.querySelector('#pt').textContent"),False)

    month=lambda n:J("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).querySelector('.cm').textContent",n)
    ck('cards say only what moved',[month('Chase'),month('Ally'),month('Discover')],['This month+$2,091 in−$7 out','This month+$200 in','This monthNo change']);T('#prev');W();ck('and name another month',month('Chase'),LAST_MONTH+'No change');T('#next');W()

    # targets
    J("location.hash='#/plan'");W();T('#pv [data-s=plans]');write('#t-needs','');p.keyboard.press('Tab');W(400);ck('emptied target keeps its value',val('#t-needs'),'50')
    write('#t-needs','20+25');p.keyboard.press('Tab');W(400);ck('sum in a target',[val('#t-needs'),'95%' in J("document.querySelector('[data-v=plan]').textContent")],['45',True])
    write('#t-needs','0');p.keyboard.press('Tab');W(400);ck('a typed 0 counts',val('#t-needs'),'0')
    T('#lockf');W();ck('locking leaves nothing behind',[val('#p-gross'),J("document.querySelectorAll('#p-parts .spr').length"),p.locator('#calc').count()],['',0,0])

    # phones have no + on the number pad
    d={k:v for k,v in pw.devices['iPhone 17'].items() if k!='default_browser_type'}
    c2=b.new_context(**d);keep_options_open(c2);c2.set_default_timeout(6000);p=c2.new_page();p.on('pageerror',lambda e:errs.append(str(e)[:300]))
    p.goto(WEB);p.fill('#au-e','n@example.com');p.fill('#au-p',SIGN);p.tap('#au-go');p.wait_for_selector('#lk-p1');p.fill('#lk-p1',PHRASE);p.tap('#lk-go');p.wait_for_selector('#lock',state='hidden');W(900)
    p.tap('#nv-add');W();p.fill('#e-desc','Phone sum');p.tap('#e-amt');ck('keys appear',p.locator('#calc button:visible').count(),6);p.keyboard.type('12');p.tap('#calc [data-key="+"]');p.keyboard.type('3');p.tap('#calc [data-key="×"]');p.keyboard.type('2')
    ck('keys type into the box',[val('#e-amt'),p.inner_text('#calc output')],['12+3×2','= 18']);ck('and it keeps the cursor',J("document.activeElement.id"),'e-amt');shot('phone')
    ck('strip is on screen',J("(()=>{const r=document.querySelector('#calc').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()"),True)
    p.tap('#f-exp .pri');W(700);ck('saved by touch','$18.00' in J("document.querySelector('#xt').textContent"),True)
    p.tap('#nv-add');T('.tabs [data-t=pay]');W();p.fill('#p-net','1000');p.tap('#p-sadd');W();p.fill('#p-s0-v','250')
    for w in (320,375,402):
      p.set_viewport_size({'width':w,'height':800});W(200);ck(f'split fits {w}px',J("[...document.querySelectorAll('#f-pay input,#f-pay select,#f-pay button,#calc')].every(e=>{const r=e.getBoundingClientRect();return !r.width||(r.left>=0&&r.right<=innerWidth)})"),True);J("document.activeElement.blur()");shot(f'phone-split-{w}')
    ck('no page errors',errs,[])
except Exception as e:
  import traceback
  F+=1;fails.append('stopped: '+str(e)[:400]+' at '+str([l.lineno for l in traceback.extract_tb(e.__traceback__) if 'numbers_test' in l.filename]))
print(f"\nRESULT {P} passed, {F} failed");[print(' -',f) for f in fails]
sys.exit(1 if F else 0)
