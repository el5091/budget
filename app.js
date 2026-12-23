{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fm=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}),f0=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}),fc=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1});
const money=n=>fm.format(n||0),m0=n=>f0.format(Math.round(n||0)),mc=n=>fc.format(n||0);
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const pd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addD=(s,n)=>{const d=pd(s);d.setDate(d.getDate()+n);return ymd(d)};
let nd=new Date(),today=ymd(nd);
let cur=today.slice(0,7);
function tick(){const n=new Date(),t=ymd(n);if(t!==today){const was=today.slice(0,7);nd=n;today=t;if(cur===was)cur=t.slice(0,7);for(const id of ['#e-date','#p-date','#o-date'])if($(id).value===addD(t,-1))$(id).value=t}}
const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const dlab=d=>d?`${MN[+d.slice(5,7)-1]} ${+d.slice(8,10)}`:'';
const days=d=>Math.round((pd(today)-pd(d))/864e5);
const CATS=[{k:'needs',n:'Needs',c:'var(--ink)'},{k:'wants',n:'Wants',c:'var(--v)'},{k:'savings',n:'Savings',c:'var(--g)'},{k:'invest',n:'Investments',c:'var(--vt)'}];
const CN=Object.fromEntries(CATS.map(c=>[c.k,c])),CNA={...CN,xfer:{k:'xfer',n:'Transfer',c:'transparent'}};
const TY={checking:['Checking','var(--ink)'],savings:['Savings','var(--g)'],invest:['Investment','var(--v)'],cash:['Cash','var(--vt)'],credit:['Credit card','var(--v)'],loan:['Loan','var(--v)'],other:['Other','var(--mute)']};
const LIAB=new Set(['credit','loan']),isL=a=>!!a&&LIAB.has(a.type);
const sw=t=>LIAB.has(t)?'<i style="background:none;box-shadow:inset 0 0 0 2px var(--v)"></i>':`<i style="background:${(TY[t]||TY.other)[1]}"></i>`;
const cchip=k=>{const c=CNA[k]||CATS[0];return `<span class="chip">${k==='xfer'?'<i style="background:none;box-shadow:inset 0 0 0 2px var(--mute)"></i>':`<i style="background:${c.c}"></i>`}${c.n}</span>`};
const FREQ={weekly:'Every week',biweekly:'Every 2 weeks',semi:'1st & 15th',monthly:'Every month'};
const RULES=[[/rent|mortgage|electric|rg&e|util|water|heat|insur|grocer|wegmans|aldi|tops|phone|internet|wifi|car pay|medical|doctor|pharm|gas\b|fuel|toll|childcare|vet\b/i,'needs'],[/netflix|spotify|hulu|disney|hbo|steam|game|restaur|dinner|lunch|bar\b|coffee|starbucks|doordash|uber eats|amazon|movie|concert|cloth|shoe|tcg|pokemon|gift|trip|hobby/i,'wants'],[/sav|emergency|hysa|rainy/i,'savings'],[/invest|401|ira|roth|brokerage|fidelity|vanguard|schwab|robinhood|crypto|etf|stock|index/i,'invest'],[/card payment|credit card|pay off|payoff|transfer|loan payment/i,'xfer']];
const S={acct:[],pay:[],exp:[],owed:[],cfg:[],rec:[],hold:[],mkt:[]};
const sum=(a,k)=>a.reduce((s,x)=>s+(+x[k]||0),0);
const tgt=()=>Object.assign({needs:50,wants:30,savings:10,invest:10},S.cfg.find(x=>x.id==='targets')||{});
const nid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let db=null,base='',mode='mem';const loaded=new Set();

/* storage — records are sealed with AES-GCM on this device. A random data key encrypts everything; the passphrase only wraps that key. */
const LK='budget-tracker-v1',TE=new TextEncoder(),TD=new TextDecoder();
let key=null,meta,uidk='local';const raw={},seq={};
const b64=u=>{u=new Uint8Array(u);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
const ub64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function pbk(pass){return crypto.subtle.importKey('raw',TE.encode(pass),'PBKDF2',false,['deriveKey','deriveBits'])}
async function derive(pass,salt,it){return crypto.subtle.deriveKey({name:'PBKDF2',salt:ub64(salt),iterations:it,hash:'SHA-256'},await pbk(pass),{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function deriveRaw(pass,salt,it){return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:ub64(salt),iterations:it,hash:'SHA-256'},await pbk(pass),256))}
const imp=r=>crypto.subtle.importKey('raw',r,{name:'AES-GCM'},false,['encrypt','decrypt']);
async function seal(o,ad,k=key){const iv=crypto.getRandomValues(new Uint8Array(12));const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:TE.encode(ad)},k,TE.encode(JSON.stringify(o)));return{v:1,iv:b64(iv),ct:b64(ct)}}
async function unseal(d,ad,k=key){const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:ub64(d.iv),additionalData:TE.encode(ad)},k,ub64(d.ct));return JSON.parse(TD.decode(pt))}
async function unwrap(pass,m){if(m.v===2){const o=await unseal(m.wk,'dek',await derive(pass,m.salt,m.it));return ub64(o.k)}return deriveRaw(pass,m.salt,m.it)}
async function wrapMeta(pass,r,extra){const salt=b64(crypto.getRandomValues(new Uint8Array(16))),it=600000;return{...extra,v:2,salt,it,wk:await seal({k:b64(r)},'dek',await derive(pass,salt,it))}}
const kidOf=m=>m&&(m.kid||m.salt),copyName=()=>'bt-vault:'+uidk; // the wrapped key is also kept on this device, in case the server's copy goes missing
let kidU=null,fix=null;
async function saveMeta(m){meta=m;kidU=kidOf(m);lsS(copyName(),JSON.stringify(m));await db.doc(`${base}/vault/meta`).set(m)}
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('bt-keys',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function kget(n){try{const d=await idb();return await new Promise(r=>{const q=d.transaction('k').objectStore('k').get(n);q.onsuccess=()=>r(q.result||null);q.onerror=()=>r(null)})}catch(e){return null}}
async function kset(n,v){try{const d=await idb();d.transaction('k','readwrite').objectStore('k').put(v,n)}catch(e){}}
async function kdel(n){try{const d=await idb();d.transaction('k','readwrite').objectStore('k').delete(n)}catch(e){}}
async function kwipe(){try{const d=await idb();await new Promise(r=>{const t=d.transaction('k','readwrite'),s=t.objectStore('k'),q=s.getAllKeys();q.onsuccess=()=>{for(const n of q.result)if(String(n).startsWith(`bt:${uidk}:`))s.delete(n)};t.oncomplete=t.onerror=t.onabort=()=>r()})}catch(e){}}
const remName=()=>`bt:${uidk}:${kidOf(meta)}`;
async function put(k,o){const i=S[k].findIndex(x=>x.id===o.id);if(i<0)S[k].push(o);else S[k][i]=o;render();if(!key||!db)return;
 const {id,...d}=o;await db.doc(`${base}/${k}/${id}`).set(await seal(d,`${k}/${id}`))}
const setCfg=p=>put('cfg',{...(S.cfg.find(x=>x.id==='setup')||{}),...p,id:'setup'});
async function del(k,id,undo=true){const o=S[k].find(x=>x.id===id);S[k]=S[k].filter(x=>x.id!==id);render();
 if(db)await db.doc(`${base}/${k}/${id}`).delete();
 if(undo&&o)toast('Deleted',()=>put(k,o))}
/* a record counts only if it opens with our key and has the right shape; anything else is hidden, counted and reported, never trusted */
const isD=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&ymd(pd(s))===s,optD=(...v)=>v.every(s=>!s||isD(s)),nums=(...v)=>v.every(x=>x==null||(typeof x!=='object'&&isFinite(x))),strs=(...v)=>v.every(x=>x==null||typeof x==='string');
const splits=v=>v==null||(Array.isArray(v)&&v.every(x=>!!x&&typeof x==='object'&&typeof x.to==='string'&&nums(x.amt,x.pct)));
const SHAPE={exp:o=>isD(o.date)&&nums(o.amt)&&strs(o.desc,o.cat,o.from,o.to),pay:o=>isD(o.date)&&nums(o.gross,o.tax,o.net)&&strs(o.src,o.to)&&splits(o.split),owed:o=>optD(o.date,o.paidDate)&&nums(o.amt)&&strs(o.who,o.note,o.to),acct:o=>nums(o.open)&&strs(o.name,o.type),
 rec:o=>isD(o.start)&&optD(o.last)&&Object.hasOwn(FREQ,o.freq)&&!!o.t&&typeof o.t==='object'&&nums(o.day,o.t.amt,o.t.gross,o.t.tax,o.t.net)&&strs(o.t.desc,o.t.src,o.t.cat,o.t.from,o.t.to)&&splits(o.t.split),cfg:o=>nums(o.needs,o.wants,o.savings,o.invest)&&strs(o.backup)};
/* hold: a stock you own or watch. mkt: 'last' (newest prices) and one closing record per day, for the line and past months */
const SYM=/^[A-Z][A-Z0-9.\-]{0,11}$/,isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
SHAPE.hold=o=>typeof o.sym==='string'&&SYM.test(o.sym)&&nums(o.sh,o.cost,o.base,o.off,o.rg)&&strs(o.acct)&&optD(o.since);
SHAPE.mkt=o=>o.q?isObj(o.q)&&nums(o.at)&&Object.values(o.q).every(x=>isObj(x)&&nums(x.p,x.pc,x.t)):isD(o.d)&&nums(o.v,o.g)&&isObj(o.a)&&nums(...Object.values(o.a));
const okRec=(k,o)=>!!o&&typeof o==='object'&&SHAPE[k](o),badN={};
function drawBad(){const n=key?Object.values(badN).reduce((a,b)=>a+b,0):0,e=$('#bad');e.hidden=!n;e.textContent=n?`${n} ${n>1?'entries':'entry'} could not be read, so ${n>1?'they are':'it is'} not counted. ${n>1?'They':'It'} may be damaged, or not saved by this app. Nothing was deleted. If something of yours is missing, restore a backup from My account.`:''}
async function applyRaw(k){if(!key||!raw[k])return;const n=(seq[k]=(seq[k]||0)+1),out=[];let bad=0;
 for(const {id,d} of raw[k]){if(!d)continue;let o=null;if(d.ct)try{o=await unseal(d,`${k}/${id}`)}catch(e){}
  if(okRec(k,o))out.push({...o,id});else{bad++;const was=S[k].find(x=>x.id===id);if(was)out.push(was)}}
 if(seq[k]!==n||!key)return;S[k]=out;badN[k]=bad;loaded.add(k);render();drawBad()}
function sync(t,c){$('#me-sy').textContent=t;const s=$('#sync');s.className=c||'';s.lastElementChild.textContent=t}

/* sync — an encrypted copy lives on this device (IndexedDB) with an outbox of unsent changes.
   The server only ever receives sealed records; it sorts them by its own clock, and the newest write wins. */
const wait=(p,ms)=>Promise.race([p,new Promise((_,r)=>setTimeout(()=>r(new Error('timeout')),ms))]);
function idbOpen(name){return new Promise((res,rej)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{const d=r.result;for(const s of ['rec','out','kv'])d.createObjectStore(s)};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
const idbReq=q=>new Promise((res,rej)=>{q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)});
function syncStore(remote,uid){
 let L,ever=false,lastPull='',flushing=false,again=false,pulling=false,pullAgain=false,unsub=null,timer=null,pending=0,state='';
 const mem=new Map(),out=new Map(),subs={},dsubs={},K=(c,i)=>c+'/'+i;
 const st=s=>L.transaction(s,'readwrite').objectStore(s);
 const parse=p=>{const a=p.split('/');return a};
 function status(){const on=navigator.onLine;pending=out.size;
  const t=on&&!ever?'Syncing…':!on?(pending?`Offline · ${pending} change${pending>1?'s':''} waiting`:'Offline · saved on this device'):state==='err'?'Sync paused — retrying':pending?'Syncing…':'Encrypted · synced';
  sync(t,!on||state==='err'?'err':pending?'':'on')}
 function emit(c){const docs=[];for(const r of mem.values())if(r.coll===c&&!r.deleted)docs.push({id:r.id,data:()=>r.data});
  for(const cb of subs[c]||[])cb({docs});
  for(const [key,cbs] of Object.entries(dsubs))if(key.startsWith(c+'/')){const r=mem.get(key);for(const cb of cbs)cb({exists:!!(r&&!r.deleted),data:()=>r&&r.data,metadata:{fromCache:!ever}})}}
 async function write(c,i,data,deleted){const k=K(c,i),r={coll:c,id:i,data:deleted?null:data,deleted,updated_at:(mem.get(k)||{}).updated_at||''};
  mem.set(k,r);out.set(k,{coll:c,id:i,data:r.data,deleted});emit(c);status();
  try{st('rec').put(r,k);st('out').put(out.get(k),k)}catch(e){}
  flush()}
 async function flush(){if(flushing){again=true;return}if(!out.size||!navigator.onLine)return status();flushing=true;
  try{while(out.size&&navigator.onLine){const items=[...out.entries()].slice(0,200),snap=items.map(([k,v])=>[k,JSON.stringify(v)]);
    await wait(remote.upsert(items.map(([,v])=>v)),20000);
    for(const [k,s] of snap)if(out.has(k)&&JSON.stringify(out.get(k))===s){out.delete(k);try{st('out').delete(k)}catch(e){}}
    state=''}
   await pull()}
  catch(e){state='err';setTimeout(flush,15000)}
  finally{flushing=false;status();if(again){again=false;flush()}}}
 async function pull(){if(pulling){pullAgain=true;return}if(!navigator.onLine){emitAll();return}pulling=true;
  try{for(let page=0;page<50;page++){const rows=await wait(remote.pull(lastPull),20000),ch=new Set();
    for(const r of rows){const k=K(r.coll,r.id);if(r.updated_at>lastPull)lastPull=r.updated_at;if(out.has(k))continue;
     const cur=mem.get(k);if(cur&&cur.updated_at===r.updated_at)continue;const v={coll:r.coll,id:r.id,data:r.data,deleted:!!r.deleted,updated_at:r.updated_at};mem.set(k,v);ch.add(r.coll);try{st('rec').put(v,k)}catch(e){}}
    try{st('kv').put(lastPull,'lastPull')}catch(e){}
    const done=rows.length<1000||page===49;state='';
    if(ever)for(const c of ch)emit(c);else if(done){ever=true;emitAll()} // judge what is there only once everything has arrived
    if(done)break}}
  catch(e){state='err'}
  finally{pulling=false;status();if(pullAgain){pullAgain=false;pull()}}}
 function emitAll(){const cs=new Set([...Object.keys(subs),...Object.keys(dsubs).map(k=>k.split('/')[0])]);for(const c of cs)emit(c)}
 return{
  async init(){L=await idbOpen('bt-sync-'+uid);
   for(const [k,v] of await Promise.all([idbReq(L.transaction('rec').objectStore('rec').getAllKeys()),idbReq(L.transaction('rec').objectStore('rec').getAll())]).then(([ks,vs])=>ks.map((k,i)=>[k,vs[i]])))mem.set(k,v);
   for(const [k,v] of await Promise.all([idbReq(L.transaction('out').objectStore('out').getAllKeys()),idbReq(L.transaction('out').objectStore('out').getAll())]).then(([ks,vs])=>ks.map((k,i)=>[k,vs[i]])))out.set(k,v);
   lastPull=(await idbReq(L.transaction('kv').objectStore('kv').get('lastPull')))||'';ever=!!lastPull},
  start(){status();flush();pull();
   try{unsub=remote.subscribe(()=>pull())}catch(e){}
   timer=setInterval(()=>{if(document.visibilityState==='visible'){flush();pull()}},30000);
   addEventListener('online',()=>{status();flush();pull()});addEventListener('offline',status);
   document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){flush();pull()}})},
  async wipe(){clearInterval(timer);if(unsub)try{unsub()}catch(e){};try{L.close()}catch(e){};await new Promise(r=>{const q=indexedDB.deleteDatabase('bt-sync-'+uid);q.onsuccess=q.onerror=q.onblocked=()=>r()})},
  doc(p){const a=parse(p),c=a[a.length-2],i=a[a.length-1];return{set:d=>write(c,i,d,false),delete:()=>write(c,i,null,true),
   onSnapshot(cb){(dsubs[K(c,i)]=dsubs[K(c,i)]||[]).push(cb);const r=mem.get(K(c,i));cb({exists:!!(r&&!r.deleted),data:()=>r&&r.data,metadata:{fromCache:!ever}})}}},
  collection(p){const a=parse(p),c=a[a.length-1];return{onSnapshot(cb){(subs[c]=subs[c]||[]).push(cb);emit(c)}}},
  get pending(){return out.size}}}

/* Supabase: sign-in, plus one table of sealed records that only their owner can read or write (see supabase-setup.sql) */
function supaRemote(cfg){const sb=supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey||cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'bt-auth'}});let uid=null;
 const fail=e=>{throw new Error(e.message||String(e))};
 return{
  async session(){const {data,error}=await sb.auth.getSession();if(error)fail(error);const u=data.session&&data.session.user;uid=u?u.id:null;return u?{uid:u.id,email:u.email}:null},
  async signIn(email,password){const {data,error}=await sb.auth.signInWithPassword({email,password});if(error)fail(error);uid=data.user.id;return{uid,email:data.user.email}},
  async signUp(email,password){const {data,error}=await sb.auth.signUp({email,password});if(error)fail(error);if(!data.session)return{confirm:true};uid=data.user.id;return{uid,email:data.user.email}},
  async signOut(){try{await sb.auth.signOut({scope:'local'})}catch(e){}},
  async upsert(rows){const {error}=await sb.from('records').upsert(rows.map(r=>({user_id:uid,coll:r.coll,id:r.id,data:r.data,deleted:r.deleted})),{onConflict:'user_id,coll,id'});if(error)fail(error)},
  async pull(since){let q=sb.from('records').select('coll,id,data,deleted,updated_at').order('updated_at',{ascending:true}).limit(1000);if(since)q=q.gte('updated_at',since);const {data,error}=await q;if(error)fail(error);return data||[]},
  async prices(symbols){const {data,error}=await sb.functions.invoke('prices',{body:{symbols}});if(!error)return data;const c=error.context,st=c&&c.status;let m='';try{m=(await c.json()).error}catch(e){}
   throw Object.assign(new Error('prices'),{code:st===404?'setup':['key','busy'].includes(m)?m:st?'down':'net'})},
  subscribe(cb){const ch=sb.channel('bt-records-'+uid).on('postgres_changes',{event:'*',schema:'public',table:'records',filter:`user_id=eq.${uid}`},()=>cb()).subscribe();return()=>sb.removeChannel(ch)}}}

let remote=null,store=null,acct=null;
async function boot(){go();render();if(self!==top)return lockUI('wait','For your safety, open this app in its own tab.');lockUI('wait');
 const cfg=window.BT_CONFIG||{};
 const ck=cfg.supabaseKey||cfg.supabaseAnonKey||'';if(!window.BT_REMOTE&&!(cfg.supabaseUrl&&ck&&!/YOUR-/.test(cfg.supabaseUrl+ck)))return lockUI('config');
 try{remote=window.BT_REMOTE||supaRemote(cfg)}catch(e){return lockUI('config','Could not start the sync library — check config.js.')}
 let s=null;try{s=await wait(remote.session(),6000)}catch(e){}
 if(!s){let last=null;try{last=JSON.parse(localStorage.getItem('bt-last-user')||'null')}catch(e){}
  if(last&&!navigator.onLine)s=last;else return lockUI('auth')}
 startStore(s)}
async function startStore(s){acct=s;uidk=s.uid;try{localStorage.setItem('bt-last-user',JSON.stringify(s))}catch(e){}
 $('#who').textContent=$('#me-em').textContent=s.email||'';lockUI('wait','Opening your budget…');
 store=syncStore(remote,s.uid);await store.init();db=store;base='u';mode='db';for(const k in S)S[k]=[];
 for(const k in S)db.collection(`${base}/${k}`).onSnapshot(x=>{raw[k]=x.docs.map(d=>({id:d.id,d:d.data()}));applyRaw(k)});
 db.doc(`${base}/vault/meta`).onSnapshot(x=>{if(!x.exists&&x.metadata&&x.metadata.fromCache){if(!navigator.onLine)lockUI('wait','You are offline. Connect once on this device to download your budget.');return}const m=x.exists?x.data():null;if(meta!==undefined&&JSON.stringify(m)===JSON.stringify(meta))return;meta=m;onMeta()});
 store.start();
 $('#store').textContent=`Everything is encrypted on this device with your passphrase before it syncs — your sync server only ever holds scrambled data. Works offline; changes upload when you are back online.`}
async function saveFile(name,text){const file=new File([text],name,{type:'application/json'});
 if(/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],title:'Budget backup'});return}
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}

/* show/hide eye on every password box; hides again whenever the box goes away */
function setEye(b,show){const i=b.previousElementSibling;i.type=show?'text':'password';b.setAttribute('aria-pressed',show);b.setAttribute('aria-label',(show?'Hide ':'Show ')+b.dataset.n);b.dataset.tip=b.getAttribute('aria-label')}
function hidePw(){for(const b of document.querySelectorAll('.eye'))setEye(b,false)}
for(const i of document.querySelectorAll('input[type=password]')){const name=i.parentElement.textContent.trim(),w=document.createElement('span'),b=document.createElement('button');
 i.setAttribute('aria-label',name);i.spellcheck=false;i.setAttribute('autocapitalize','off');i.setAttribute('autocorrect','off');
 w.className='pw';i.replaceWith(w);b.type='button';b.className='eye';b.dataset.n=i.id==='au-p'?'password':'passphrase';
 b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="sl" d="M4 4l16 16"/></svg>';
 w.append(i,b);setEye(b,false);b.onmousedown=e=>e.preventDefault();b.onclick=e=>{e.preventDefault();setEye(b,i.type==='password');stUpd()}}
for(const d of ['#cp','#bk'])$(d).addEventListener('close',hidePw);

/* strength bar + "Suggest a strong one", only where a password or passphrase is being created. All on-device. */
const WORDS=('acorn actor adobe agent album alley almond alpine amber anchor angle ankle antler apple apricot april apron arcade arch arena armor arrow artist ash aspen atlas atom attic august autumn avocado award axis badge badger bagel baker balcony ballad balloon bamboo banana banjo banner barber bark barley barn barrel basil basin basket batch bath battery bay beach beacon beam bean bear beard beaver bedroom beetle bell belt bench berry bicycle bike bingo birch bird biscuit bison blanket blaze blender blimp block blossom blouse blue board boat bobcat bolt bonfire bonnet bonus book boot border bottle boulder bounce bouquet bowl box bracket braid brain branch brass bread breeze brick bridge brisk broccoli bronze brook broom brother brown brush bubble bucket buckle buffalo bugle builder bulb bumper bunny burger burrow bus butter button cabin cable cactus cafe cake camel camera camp canal candle candy canoe canvas canyon captain caramel cargo carol carpet carrot carton cartoon castle cat cave cedar celery cello cement cereal chain chair chalk champion channel chapel chapter charm chart cheddar cheese cherry chess chest chicken chili chimney chip chisel chorus cider cinema circle circus citrus city clam clarinet classic clay clever cliff clock closet cloud clover clown coach coast coat cobalt cobbler cocoa coconut coffee coil coin comet comic compass concert condor cookie copper coral cork corn corner cottage cotton cougar country cousin cove cowboy coyote crab cradle crane crater crayon cream creek cricket crimson crisp crocus crown cruise crumb crystal cube cuckoo cup curtain curve cushion custard cycle cymbal daily dairy daisy dance dawn deck decoy deer delta denim dentist desert desk dessert diamond diary dice diesel digit dinghy dinner dock doctor dodo dolphin domino donkey donut door dove dragon drama drawer dream dress drift drill drum duck dune dusk dust eagle earth easel east echo eclipse editor eel eight elbow elder elegant elephant elk elm ember emerald emu engine envelope epic equator eraser escape evening ever exit expert fable fabric falcon family fancy farm farmer feast feather fence fern ferry festival fiddle field fig film finch finger fiord fire fish flag flame flamingo flask flavor fleet flint float flock flood floor flour flower flute fog folder folk forest fork fort fossil fountain fox frame freckle freight fresh friday fridge friend frog frost fruit fudge funnel galaxy gallery gallon game garage garden garlic garnet gate gazebo gecko gentle geyser giant ginger giraffe glacier glass glider globe glove glow glue goat goblet gold golf gondola goose gopher gorge granite grape graph grass gravel gravy green grid grill grove guava guest guide guitar gull gym habit hail hair hammer hammock hamster handle harbor harp harvest hat hawk hazel heart hedge helmet herb heron hill hippo hive hobby hockey holiday hollow honey hood hook horizon horn horse hotel hour house human hummus hungry hurdle husky hut iceberg icicle icon igloo iguana indigo ink inlet insect iris iron island ivory ivy jacket jaguar jam january jar jasmine jazz jeans jelly jersey jet jewel jigsaw jockey jogger journal judge juice july jumbo jungle juniper jury kangaroo karate kayak kernel kettle keyboard kidney kiosk kitchen kite kitten kiwi knee knight knot koala lab lace ladder ladle lady lagoon lake lamb lamp lantern laptop lark laser lasso latch latte laundry lava lavender lawn leaf leather lemon lentil leopard letter lettuce level library lilac lily lime linen lion lizard llama lobby lobster locket lodge logic lotus lounge lucky lumber lunar lunch lute lynx lyric macaw magnet magpie mailbox mammoth mango manor maple marble march margin marina marker market maroon marsh mask mason meadow medal melody melon memo mentor menu mermaid metal meteor middle midnight milk mill mineral minnow mint minute mirror mitten mocha model modern mole monday monkey moon moose morning mosaic moss motel moth motor mountain mouse muffin mug mulberry mule museum mushroom music mustard nacho napkin narrow navy nebula nectar needle neon nephew nest nickel night noble noodle north notebook novel nugget number nurse nutmeg oak oasis oat ocean octagon october octopus office olive omelet onion opal opera orange orbit orchard orchid organ origami osprey ostrich otter outlet oval oven owl oxygen oyster paddle page pail paint palace palette palm pancake panda panel panther papaya paper parade parcel park parrot parsley parsnip pasta pastry patch path patio peach peacock peanut pear pearl pebble pecan pedal pelican pencil penguin pepper perch petal phone photo piano pickle picnic picture pigeon pillow pilot pine pink pirate pistachio pizza planet plank plant plaza plum pocket podium poem poet polar polka pond pony popcorn poplar poppy porch port postcard potato potter powder prairie pretzel prism prize propeller puddle puffin pulley puma pumpkin puppet puppy purple puzzle pyramid quail quarry quartz queen quest quiche quiet quill quilt quinoa rabbit raccoon racket radar radio radish raft rain rainbow raisin rake ranch ranger raven reef referee reindeer relay relish remedy ribbon rice riddle ridge ring ripple river robin robot rocket rodeo roof rooster root rope rose rowboat royal ruby rudder rug ruler saddle saffron sage sail salad salmon salsa sand sandal sapling sapphire sardine satin saturn sauce sauna scarf scarlet school scooter scout sculptor seal season seed sequoia shadow shamrock shark shelf shell sherbet shield ship shoe shovel shrimp signal silk silver singer siren sister sketch ski skillet sky slate sled sleeve slipper sloth smoke snail snow soap soccer sock sofa solar sonnet soup south spark sparrow spatula spice spider spinach spiral sponge spoon spring spruce squash squid squirrel stable stadium stairs stamp star statue steam steel stem stereo stone stool storm story stove straw stream street string studio submarine sugar suitcase summer summit sun sunday sunset surf swallow swan sweater swing switch symbol syrup table tablet taco tadpole tailor talent tango tape tapir target tavern tea teacher temple tennis tent terrace theater thimble thistle throne thumb thunder ticket tide tiger tile timber toast toffee tomato topaz torch tornado tortoise toucan towel tower tractor trail train trampoline tray treasure tree triangle tripod trolley trombone trophy trout truck trumpet trunk tuba tugboat tulip tuna tundra tunnel turban turkey turnip turquoise turtle tutor twig twin ukulele umbrella uncle unicorn urchin utensil vacuum valley vanilla vase vault velvet vendor vest village vine vinegar violet violin visitor voice volcano voyage waffle wagon wallet walnut walrus wander warbler water wave weasel weather wedge west whale wheat wheel whisker whistle willow window winter wizard wolf wombat wood wool wreath wren yacht yarn yellow yogurt yonder zebra zephyr zigzag zinc zipper zucchini').split(' '),WSET=new Set(WORDS);
const COMMON='password passphrase passwort pass word secret letmein welcome admin login master iloveyou love qwerty qwertz azerty asdf zxcv monkey dragon football baseball basketball superman batman princess sunshine shadow michael jennifer jordan charlie thomas hunter killer trustno starwars pokemon computer internet google apple iphone samsung facebook money budget test hello whatever freedom ginger cookie changeme default access correcthorsebatterystaple hello123 abc123 joshua ashley nicole daniel jessica matthew andrew robert hannah amanda buster soccer hockey tigger pepper maggie bailey summer winter spring autumn mustang corvette ferrari harley yankees lakers cowboys eagles steelers liverpool arsenal chelsea barcelona juventus naruto pikachu minecraft fortnite roblox slipknot metallica blink182 matrix phoenix flower lovely purple orange banana chocolate butterfly angel jesus christ heaven blessed family forever secret1 mypass mypassword newpassword passcode administrator root user guest temp temporary system server windows microsoft linkedin twitter instagram netflix spotify whatsapp samsung1 zaq1zaq1 qazwsx 1q2w3e4r 1qaz2wsx asdfgh zxcvbn bitcoin dollar bank banking finance'.split(' ');
const ROWS=['qwertyuiop','asdfghjkl','zxcvbnm','poiuytrewq','lkjhgfdsa','mnbvcxz'];
const LEET={'@':'a','4':'a','8':'b','3':'e','1':'i','!':'i','0':'o','$':'s','5':'s','7':'t'};
/* Rough guessing difficulty in bits, on the low side: known words, your email, runs, years and repeats count for little. */
function pwBits(s,mine=[]){const t=s.toLowerCase(),n=t.replace(/[@48310!$57]/g,c=>LEET[c]),known=[...COMMON,...mine.filter(m=>m.length>1).map(m=>m.toLowerCase())].sort((a,b)=>b.length-a.length),seen=new Set();let b=0,i=0;
 const run=i=>{let k=1;const d=t.charCodeAt(i+1)-t.charCodeAt(i);if(Math.abs(d)<=1)while(i+k<t.length&&t.charCodeAt(i+k)-t.charCodeAt(i+k-1)===d)k++;
  for(const r of ROWS){let j=3;while(i+j<=t.length&&r.includes(t.slice(i,i+j)))j++;k=Math.max(k,j-1)}return k>2?k:0};
 while(i<t.length){let len=1,bits;const c=t[i],x=(t.slice(i).match(/^[a-z]+/)||[''])[0],r=run(i),
   w=WSET.has(x)&&!COMMON.includes(x)?null:known.find(w=>t.startsWith(w,i)||n.startsWith(w,i));
  if(w){len=w.length;bits=5}
  else if(WSET.has(x)){len=x.length;bits=Math.log2(WORDS.length)}
  else if(r){len=r;bits=4+Math.log2(r)}
  else if(/^(19|20)\d\d/.test(t.slice(i))){len=4;bits=5}
  else if(x){len=x.length;bits=/[^aeiouy]{5}/.test(x)?len*4:Math.min(len*4.7,12+len*.7)}
  else bits=/\d/.test(c)?3.3:/[\s.,_-]/.test(c)?2:5;
  if(/[A-Z]/.test(s.slice(i,i+len)))bits+=1;
  const k=t.slice(i,i+len);b+=seen.has(k)?Math.min(bits,.5):bits;seen.add(k);i+=len}
 return b}
const HARD='password passphrase passwort passcode letmein iloveyou trustno changeme welcome qazwsx correcthorsebattery'.split(' '),PADS=[...ROWS,'qazwsxedc','qwertzuiop','azertyuiop'];
const RUNS=new Set(PADS.flatMap(r=>[r.slice(0,4),...[...r].map((_,i)=>r.slice(i,i+5)).filter(x=>x.length===5)]).concat('1qaz','2wsx','3edc','1q2w','q1w2'));
/* what is wrong with a new password or passphrase, or '' if it may be used. Length and guessability, not forced symbols: those only produce Password1! */
function pwIssue(v,mine=[]){const t=v.toLowerCase(),flat=t.replace(/[^a-z0-9]/g,''),az=t.replace(/[^a-z]/g,''),un=t.replace(/[@48310!$57]/g,c=>LEET[c]).replace(/[^a-z]/g,'');
 if(v.length<12)return 'Use at least 12 characters.';
 if(HARD.some(w=>az.includes(w)||un.includes(w))||COMMON.includes(az)||COMMON.includes(flat))return 'That is based on a common password, which is guessed first.';
 if(mine.some(m=>m.length>3&&t.includes(m.toLowerCase())))return 'Leave your email or name out of it.';
 if([...RUNS].some(r=>t.includes(r)))return 'Avoid keyboard runs like qwer or asdf.';
 for(let i=0,k=1,d=0;i<t.length-1;i++){const s=t.charCodeAt(i+1)-t.charCodeAt(i),same=/[a-z]/.test(t[i])?/[a-z]/.test(t[i+1]):/\d/.test(t[i])&&/\d/.test(t[i+1]);
  k=Math.abs(s)===1&&same?(s===d?k+1:2):1;d=s;if(k>=(/\d/.test(t[i])||t.slice(i-2,i+2)==='abcd'?4:5))return 'Avoid sequences like 1234 or abcd.'}
 if(/(.)\1{3}/.test(t))return 'Avoid repeating the same character.';
 return pwLevel(pwBits(v,mine))<3?'Still easy to guess. Add another random word or two.':''}
let auPw='';const myNames=()=>{const e=(acct&&acct.email)||'';return e?[e,e.split('@')[0]]:[]};
const pwLevel=b=>b<28?1:b<42?2:b<55?3:4;
function suggest(){const lim=65536-65536%WORDS.length,a=new Uint16Array(1),o=[];while(o.length<6){crypto.getRandomValues(a);const w=WORDS[a[0]%WORDS.length];if(a[0]<lim&&!o.includes(w))o.push(w)}return o.join('-')}
const NEWPW=[{id:'au-p',on:()=>auMode==='up',mine:()=>{const e=$('#au-e').value.trim();return[e,e.split('@')[0]]},note:'Save it in your password manager.'},
 {id:'lk-p1',twin:'lk-p2',on:()=>lkMode==='create',mine:()=>myNames(),note:'Save it in your password manager before you continue — nobody can recover it.'},
 {id:'cp-n',twin:'cp-n2',on:()=>true,mine:()=>myNames(),note:'Save it in your password manager before you continue — nobody can recover it.'}];
for(const o of NEWPW){const i=$('#'+o.id),d=document.createElement('div');d.className='stw';
 d.innerHTML=`<div class="st" id="${o.id}-st" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p class="stx" id="${o.id}-ru">At least 12 characters. No common passwords, keyboard runs (qwer), sequences (1234) or your email.</p><p class="stx" id="${o.id}-tx" role="status"></p><p class="sgv" id="${o.id}-sv"></p><button type="button" class="sg" id="${o.id}-sg">Suggest a strong one</button>`;
 i.closest('label').after(d);i.setAttribute('aria-describedby',`${o.id}-ru ${o.id}-tx`);i.addEventListener('input',stUpd);
 $(`#${o.id}-sg`).onclick=()=>{o.sug=suggest();for(const x of [o.id,o.twin])if(x)$('#'+x).value=o.sug;setEye(i.nextElementSibling,true);stUpd()}}
$('#au-e').addEventListener('input',stUpd);
function stUpd(){for(const o of NEWPW){const v=$('#'+o.id).value,st=$(`#${o.id}-st`),tx=$(`#${o.id}-tx`);st.parentElement.hidden=!o.on();st.hidden=!v;if(!v)o.sug='';
 const no=v?pwIssue(v,o.mine()):'',l=!v?0:no?1:pwLevel(pwBits(v,o.mine()));$(`#${o.id}-ru`).hidden=!!v;st.dataset.l=l;
 const m=(no||['','','','Good','Strong'][l])+(v&&v===o.sug?'. '+o.note:'');if(tx.textContent!==m)tx.textContent=m;tx.hidden=!v;
 const sv=$(`#${o.id}-sv`),full=v&&v===o.sug&&$('#'+o.id).type==='text';sv.textContent=full?v:'';sv.hidden=!full}}

/* lock screen */
let lkMode='wait';
/* auto-lock: the last time you used the app is kept on this device; past the limit, the key is dropped */
let seenMem=0,touched=0;const lsG=k=>{try{return localStorage.getItem(k)}catch(e){return null}},lsS=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const alMin=()=>{const v=lsG('bt-lock:'+uidk);return v===null||!(+v>=0)?60:+v};
const idle=()=>{const m=alMin(),s=Math.max(seenMem,+lsG('bt-seen:'+uidk)||0);return m>0&&s>0&&Date.now()-s>m*6e4};
function touch(){const n=Date.now();if(n-touched<3000)return;touched=seenMem=n;lsS('bt-seen:'+uidk,n)}
function idleCheck(){if(key&&idle()){lock('Locked after a while without use. Enter your passphrase to continue.');return true}return false}
for(const ev of ['pointerdown','keydown'])document.addEventListener(ev,e=>{if(!key)return;if(idleCheck()){e.preventDefault();e.stopPropagation()}else touch()},true);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')idleCheck()});setInterval(idleCheck,10000);
function alUI(){const m=alMin();$('#al').value=m;$('#lk-rl').textContent='Stay unlocked on this device'+(m?` until it sits unused for ${{5:'5 minutes',15:'15 minutes',60:'1 hour',1440:'a day'}[m]||m+' minutes'}`:'')}
$('#al').onchange=()=>{lsS('bt-lock:'+uidk,$('#al').value);alUI();toast('Auto-lock updated for this device')};
/* the lock screen must be the only thing visible: close every window and empty what was typed or shown in it */
function hideAll(){popHide();tipHide();$('#pdc').innerHTML='';pdK='';for(const k in SP)SP[k].rows=[];spDraw('p');for(const d of document.querySelectorAll('dialog[open]'))d.close();$('#ed-f').innerHTML='';ed=null;closeSu();suSeen=false;$('#bk-x').value='';$('#toast').classList.remove('show');$('#toast').textContent='';
 for(const i of document.querySelectorAll('#add input:not([type=date])'))i.value='';$('#e-hint').textContent=''}
/* put the cursor in the first box, unless the person is already in another one */
const lkFocus=s=>setTimeout(()=>{const a=document.activeElement;if(!(a&&a.tagName==='INPUT'&&$('#lock').contains(a)&&a.getClientRects().length))$(s).focus()},50);
function lockUI(m,msg){if(m!==null){hideAll();alUI()}hidePw();lkMode=m;stUpd();const on=m!==null;$('#lock').hidden=!on;document.body.classList.toggle('locked',on);if(!on)return;
 $('#au-f').hidden=m!=='auth';$('#lk-cfg').hidden=m!=='config';$('#lk-acct').hidden=!(acct&&m!=='auth'&&m!=='config');
 $('#lk-f').hidden=!(m==='create'||m==='unlock');$('#lk-l2').hidden=m!=='create';$('#lk-reset').hidden=m!=='unlock'&&m!=='lost';$('#lk-err').textContent='';
 $('#lk-go').textContent=m==='create'?'Create passphrase':'Unlock';$('#lk-p1').autocomplete=m==='create'?'new-password':'current-password';
 $('#lk-msg').textContent=msg||(m==='config'?'This copy is not connected to a sync server yet.':m==='auth'?'':m==='wait'?'Connecting…':m==='create'?'Pick a passphrase. Everything is encrypted with it on your device before it is saved — nobody else can read it, and it cannot be recovered if you forget it.':'Enter your passphrase to decrypt your budget.');
 if(m==='auth'){auUI();lkFocus('#au-e')}
 else if(m==='create'||m==='unlock')lkFocus('#lk-p1')}
const sealedLeft=()=>Object.values(raw).some(l=>l.some(x=>x.d&&x.d.ct));
/* no key record: a brand-new account may pick a passphrase, but if encrypted entries exist a new one would make them unreadable for good */
function askUI(msg){fix=null;if(meta)return lockUI('unlock',msg);if(!sealedLeft()){try{localStorage.removeItem(copyName())}catch(e){}return lockUI('create',msg)}
 try{fix=JSON.parse(lsG(copyName())||'null')}catch(e){}
 if(fix)lockUI('unlock','Your key record is missing from the sync server, but this device kept a copy. Enter your passphrase to repair it.');
 else lockUI('lost','Your key record is missing from the sync server, so your entries can’t be opened here. They are still stored. Open the app on a device you already use and enter your passphrase there to repair it. If you have no such device, start over below and restore a backup.')}
async function onMeta(){
 if(key){if(meta&&kidOf(meta)===kidU)try{await unseal(meta.check,'check');return}catch(e){}
  if(meta)try{localStorage.removeItem(copyName())}catch(e){}
  return lock(meta?'Your passphrase was changed on another device. Enter the new one.':undefined)}
 if(!meta)return askUI();
 const k=await kget(remName());if(!k||idle())kwipe();else{try{await unseal(meta.check,'check',k);return unlocked(k)}catch(e){kwipe()}}
 askUI()}
async function unlocked(k){key=k;kidU=kidOf(meta);auPw='';lsS(copyName(),JSON.stringify(meta));touched=0;touch();lockUI(null);
 for(const x in S)applyRaw(x)}
function lock(msg){key=null;kwipe();for(const x in S)S[x]=[];for(const x in badN)delete badN[x];loaded.clear();render();drawBad();askUI(msg)}
$('#lk-f').onsubmit=async e=>{e.preventDefault();const p1=$('#lk-p1').value,p2=$('#lk-p2').value,err=$('#lk-err'),go=$('#lk-go');
 if(lkMode==='create'){const no=pwIssue(p1,myNames())||(p1===auPw?'Use something different from your account password.':'');if(no)return err.textContent=no;if(p1!==p2)return err.textContent='The two passphrases do not match.'}
 go.disabled=true;go.textContent=lkMode==='create'?'Securing…':'Unlocking…';
 try{let k;
  if(lkMode==='create'){const r=crypto.getRandomValues(new Uint8Array(32));k=await imp(r);await saveMeta(await wrapMeta(p1,r,{kid:nid(),check:await seal({ok:1},'check',k)}))}
  else{const m=meta||fix;let r;try{r=await unwrap(p1,m);k=await imp(r);await unseal(m.check,'check',k)}catch(x){go.disabled=false;go.textContent='Unlock';return err.textContent='That passphrase did not work.'}
   if(m.v!==2)await saveMeta(await wrapMeta(p1,r,{kid:nid(),check:m.check}));else if(!meta)await saveMeta(m)}
  if($('#lk-rem').checked)kset(remName(),k);$('#lk-p1').value=$('#lk-p2').value='';go.disabled=false;unlocked(k)}
 catch(x){go.disabled=false;lockUI(lkMode);$('#lk-err').textContent='Something went wrong — check your connection and try again.'}};
let rArm=0;$('#lk-reset').onclick=async()=>{const b=$('#lk-reset');if(Date.now()-rArm>5000){rArm=Date.now();b.textContent='This erases every entry for good. Tap again to confirm.';setTimeout(()=>b.textContent='Forgot it? Erase everything and start over',5000);return}
 b.disabled=true;if(db){for(const k in raw)for(const {id} of raw[k])try{await db.doc(`${base}/${k}/${id}`).delete()}catch(e){}try{await db.doc(`${base}/vault/meta`).delete()}catch(e){}}
 else try{for(const x of ['-vault','-data',''])localStorage.removeItem(LK+x)}catch(e){}
 meta=null;fix=null;try{localStorage.removeItem(copyName())}catch(e){}b.disabled=false;b.textContent='Forgot it? Erase everything and start over';lockUI('create')};
let auMode='in';
function auUI(){stUpd();$('#au-go').textContent=auMode==='in'?'Sign in':'Create account';$('#au-sw').textContent=auMode==='in'?'New here? Create your account':'Already have an account? Sign in';$('#au-p').autocomplete=auMode==='in'?'current-password':'new-password';
 $('#lk-msg').textContent=auMode==='in'?'Sign in to the account your devices sync through.':'Create the account your devices sync through. Your budget passphrase comes next — the two are separate.'}
$('#au-sw').onclick=()=>{auMode=auMode==='in'?'up':'in';$('#au-err').textContent='';auUI()};
$('#au-f').onsubmit=async e=>{e.preventDefault();const em=$('#au-e').value.trim(),pw=$('#au-p').value,err=$('#au-err'),go=$('#au-go');err.textContent='';
 if(!em||!pw)return err.textContent='Enter your email and password.';
 if(auMode==='up'){const no=pwIssue(pw,[em,em.split('@')[0]]);if(no)return err.textContent=no}
 if(!navigator.onLine)return err.textContent='You are offline — connect to sign in.';
 go.disabled=true;go.textContent=auMode==='in'?'Signing in…':'Creating…';
 try{const r=auMode==='in'?await remote.signIn(em,pw):await remote.signUp(em,pw);
  if(r.confirm){auMode='in';auUI();$('#lk-msg').textContent='Check your email and tap the confirmation link, then come back here and sign in.';return}
  if(auMode==='up')auPw=pw;$('#au-p').value='';startStore(r)}
 catch(x){err.textContent=/invalid login/i.test(x.message)?'That email or password is not right.':/already registered/i.test(x.message)?'That email already has an account — sign in instead.':x.message}
 finally{go.disabled=false;if(lkMode==='auth')auUI()}};
let soArm=0;async function signOut(btn){if(Date.now()-soArm>4000){soArm=Date.now();const n=store?store.pending:0;btn.textContent=n?`${n} change${n>1?'s':''} not synced yet will be lost — tap again`:'Tap again to sign out';setTimeout(()=>btn.textContent=btn.dataset.l,4000);return}
 await kwipe();try{localStorage.removeItem(copyName())}catch(e){}if(store)await store.wipe();if(remote)await remote.signOut();try{localStorage.removeItem('bt-last-user')}catch(e){}location.reload()}
for(const id of ['#sob','#lk-so']){const b=$(id);b.dataset.l=b.textContent;b.onclick=()=>signOut(b)}
$('#lockb').onclick=$('#lockf').onclick=()=>{lock();toast('Locked — this device will ask for your passphrase next time')};

/* change passphrase */
$('#cpb').onclick=()=>{for(const i of ['#cp-o','#cp-n','#cp-n2'])$(i).value='';$('#cp-e').textContent='';stUpd();$('#cp').showModal()};
$('#cp-c').onclick=()=>$('#cp').close();
$('#cp-s').onclick=async()=>{const o=$('#cp-o').value,n=$('#cp-n').value,e=$('#cp-e'),b=$('#cp-s');
 const no=pwIssue(n,myNames())||(n===o?'Pick something different from your current passphrase.':'');if(no)return e.textContent=no;if(n!==$('#cp-n2').value)return e.textContent='The new passphrases do not match.';
 b.disabled=true;b.textContent='Changing…';
 try{let r;try{r=await unwrap(o,meta);await unseal(meta.check,'check',await imp(r))}catch(x){return e.textContent='Current passphrase is not right.'}
  const kept=await kget(remName());await saveMeta(await wrapMeta(n,r,{kid:nid(),check:meta.check}));await kwipe();if(kept&&key)await kset(remName(),key); // a new kid makes every other device ask again
  $('#cp').close();toast('Passphrase changed — your other devices will ask for it')}
 catch(x){e.textContent='Could not save — check your connection and try again.'}
 finally{b.disabled=false;b.textContent='Change passphrase'}};

/* backup */
const bkText=async()=>JSON.stringify({app:'budget-tracker-backup',v:1,created:new Date().toISOString(),vault:{v:meta.v,salt:meta.salt,it:meta.it,wk:meta.wk,check:meta.check,kid:meta.kid},data:await seal(S,'backup')});
$('#bkb').onclick=()=>{$('#bk-x').hidden=true;$('#bk-x').value='';$('#bk-e').textContent='';$('#bk-t').value='';$('#bk-p').value='';$('#bk-f').value='';$('#bk-fn').textContent='No file chosen';$('#bk').showModal()};
$('#bk-f').onchange=e=>{$('#bk-fn').textContent=e.target.files[0]?e.target.files[0].name:'No file chosen'};
$('#bk-c').onclick=()=>$('#bk').close();
$('#bk-dl').onclick=async()=>{try{await saveFile(`budget-backup-${today}.json`,await bkText());setCfg({backup:today});toast('Backup ready — keep the file somewhere safe')}catch(x){$('#bk-e').textContent='The download was cancelled or blocked — try Copy backup text instead.'}};
$('#bk-cp').onclick=async()=>{const t=await bkText(),x=$('#bk-x');x.value=t;x.hidden=false;x.focus();x.select();setCfg({backup:today});
 try{await Promise.race([navigator.clipboard.writeText(t),sleep(1500).then(()=>{throw 0})]);toast('Backup copied — paste it into a note or file you keep')}catch(e){toast('Select the text in the box and copy it')}};
$('#bk-r').onclick=async()=>{const e=$('#bk-e'),b=$('#bk-r');e.textContent='';let txt=$('#bk-t').value.trim();const f=$('#bk-f').files[0];
 if(f)txt=await f.text();if(!txt)return e.textContent='Choose a backup file or paste the backup text.';
 let o;try{o=JSON.parse(txt);if(o.app!=='budget-tracker-backup')throw 0}catch(x){return e.textContent='That is not a backup from this tracker.'}
 b.disabled=true;b.textContent='Restoring…';
 try{let d;try{const k=await imp(await unwrap($('#bk-p').value,o.vault));d=await unseal(o.data,'backup',k)}catch(x){return e.textContent='That passphrase does not open this backup.'}
  let n=0,skip=0;for(const k in S)for(const it of Array.isArray(d[k])?d[k]:[]){if(!okRec(k,it)||typeof it.id!=='string'||!it.id){skip++;continue}
   if(k==='cfg'&&it.id==='setup'){await setCfg({...it,...getSetup()});continue} // keep this budget's own progress and last-backup date
   await put(k,it);n++}
  $('#bk').close();toast(`Restored ${n} entries${skip?` · skipped ${skip} damaged`:''}`)}
 finally{b.disabled=false;b.textContent='Restore'}};

/* derived */
const inM=d=>d&&d.slice(0,7)===cur;
/* a paycheck may be split: `split` lists what goes elsewhere, and `to` gets the rest */
const payTo=(p,id)=>(p.split||[]).reduce((s,x)=>s+(x.to===id?+x.amt||0:0),p.to===id?(+p.net||0)-sum(p.split||[],'amt'):0);
const payNames=p=>[p.to,...(p.split||[]).map(x=>x.to)].map(aname).filter(Boolean).join(' + ');
const splitOf=(split,net)=>(split||[]).map(x=>({to:x.to,amt:x.pct!=null?r2(net*x.pct/100):+x.amt||0}));
/* Shares and account balances. A holding is worth shares × price. `off` is the part of the account's typed-in balance
   that those shares account for, so balance = entries + (value − off): adding shares you already had changes nothing,
   and market moves do. Selling lowers `off` by the money received, which leaves that money in the account as cash.
   `base` is the value when added (stands in for `cost` when that is unknown); `rg` is gain already taken by selling. */
const pxRec=()=>S.mkt.find(x=>x.id==='last'),qt=s=>{const q=(pxRec()||{}).q;return q&&Object.hasOwn(q,s)&&q[s].p>0?q[s]:null};
const own=()=>S.hold.filter(h=>!h.watch),hval=h=>{const q=qt(h.sym);return !(h.sh>0)?0:r2(q?h.sh*q.p:+h.base||0)};
const hgain=h=>hval(h)-(h.cost!=null?+h.cost:+h.base||0)+(+h.rg||0);
const shares=id=>own().reduce((s,h)=>s+(h.acct===id?hval(h):0),0);
function market(id,upto){if(!upto||upto>=today)return own().reduce((s,h)=>s+(h.acct===id?hval(h)-(+h.off||0):0),0);
 let m=null;for(const x of S.mkt)if(x.d&&x.d<=upto&&(!m||x.d>m.d))m=x;return m&&Object.hasOwn(m.a,id)?+m.a[id]:0}
function bal(a,upto){const g=isL(a)?-1:1,ok=d=>!upto||(d&&d<=upto);let b=+a.open||0;
 for(const p of S.pay)if(ok(p.date))b+=g*payTo(p,a.id);
 for(const e of S.exp)if(ok(e.date)){if(e.from===a.id)b-=g*(+e.amt||0);if(e.to===a.id)b+=g*(+e.amt||0)}
 for(const o of S.owed)if(o.paid&&o.to===a.id&&ok(o.paidDate))b+=g*(+o.amt||0);return isL(a)?b:b+market(a.id,upto)}
const worth=upto=>S.acct.reduce((s,a)=>s+(isL(a)?-1:1)*bal(a,upto),0);
function mstats(mo){const P=S.pay.filter(p=>p.date&&p.date.slice(0,7)===mo),E=S.exp.filter(e=>e.date&&e.date.slice(0,7)===mo&&CN[e.cat]);const by={};for(const c of CATS)by[c.k]=sum(E.filter(e=>e.cat===c.k),'amt');
 return{P,E,g:sum(P,'gross'),t:sum(P,'tax'),n:sum(P,'net'),by,sp:CATS.reduce((s,c)=>s+by[c.k],0)}}
const month=()=>mstats(cur);
const aname=id=>S.acct.find(a=>a.id===id)?.name||'';
const ready=()=>mode==='local'||(mode==='db'&&loaded.size>=Object.keys(S).length);
const dflt=()=>{const c={};for(const e of S.exp)if(e.from&&!isL(S.acct.find(a=>a.id===e.from)))c[e.from]=(c[e.from]||0)+1;const top=Object.keys(c).filter(id=>S.acct.some(a=>a.id===id)).sort((x,y)=>c[y]-c[x])[0];
 return top||([...S.acct].filter(a=>a.type==='checking').sort((x,y)=>String(x.name).localeCompare(String(y.name)))[0]||S.acct.find(a=>!isL(a))||{}).id||''};

/* recurring */
function nextAfter(r,s){const d=pd(s);
 if(r.freq==='weekly'||r.freq==='biweekly'){const st=pd(r.start),step=r.freq==='weekly'?7:14;if(st>d)return r.start;const n=Math.floor(Math.round((d-st)/864e5)/step)+1;const x=new Date(st);x.setDate(x.getDate()+n*step);return ymd(x)}
 let y=d.getFullYear(),m=d.getMonth();
 for(let i=0;i<3;i++){const dim=new Date(y,m+1,0).getDate(),ds=r.freq==='semi'?[1,15]:[Math.min(+r.day||1,dim)];for(const dd of ds){const c=new Date(y,m,Math.min(dd,dim));if(c>d)return ymd(c)}m++;if(m>11){m=0;y++}}
 return null}
const recNext=r=>nextAfter(r,r.last||addD(r.start,-1));
/* direct deposit skips weekends and bank holidays: the money comes on the business day before. (The Fed doesn't move a Saturday holiday; a Sunday one is observed on Monday.) */
function bankOff(s){const d=pd(s),m=d.getMonth()+1,n=d.getDate(),w=d.getDay(),k=Math.ceil(n/7),md=m*100+n;if(w===0||w===6)return true;
 const fixed=x=>x===101||x===619||x===704||x===1111||x===1225;if(fixed(md))return true;if(w===1){const y=pd(addD(s,-1));if(fixed((y.getMonth()+1)*100+y.getDate()))return true}
 return(w===1&&((m===1&&k===3)||(m===2&&k===3)||(m===5&&n>24)||(m===9&&k===1)||(m===10&&k===2)))||(w===4&&m===11&&k===4)}
function early(s){while(bankOff(s))s=addD(s,-1);return s}
const payday=(r,x)=>x&&r.adj?early(x):x;
/* paychecks that vary are never logged alone: Overview asks once the day comes, oldest first */
const due=()=>S.rec.filter(r=>r.kind==='pay'&&r.vary&&r.active!==false&&r.start).map(r=>({r,x:recNext(r)})).filter(q=>q.x&&payday(q.r,q.x)<=today).sort((a,b)=>a.x.localeCompare(b.x));
function dueCount(){let n=0;for(const {r} of due()){let d=r.last||addD(r.start,-1);for(let i=0;i<60;i++){d=nextAfter(r,d);if(!d||payday(r,d)>today)break;n++}}return n}
let recBusy=false;
async function runRec(){if(recBusy||!key||!ready())return;recBusy=true;
 try{for(const r of [...S.rec]){if(r.active===false||!r.start||r.vary)continue;let d=r.last||addD(r.start,-1),n=0;
  while(n<400){const x=nextAfter(r,d),when=payday(r,x);if(!x||when>today)break;const k=r.kind==='pay'?'pay':'exp',id=`r${r.id}_${x.replace(/-/g,'')}`;
   if(!S[k].some(o=>o.id===id))await put(k,{...r.t,...(r.t.split?{split:splitOf(r.t.split,+r.t.net||0)}:{}),id,date:when,rec:r.id});d=x;n++}
  if(n)await put('rec',{...r,last:d})}}finally{recBusy=false}}
function drawRec(){
 setH($('#recl'),!S.rec.length?'<p class="mute">Nothing repeats yet. When you add an expense or paycheck, choose how often under Repeats.</p>':[...S.rec].sort((a,b)=>String(recNext(a)).localeCompare(String(recNext(b)))).map(r=>{const t=r.t||{},nx=payday(r,recNext(r)),amt=r.kind==='pay'?t.net:t.amt;
  return `<div class="rrow${r.active===false?' off':''}" data-ed="rec:${esc(r.id)}"><b>${esc(r.kind==='pay'?(t.src||'Paycheck'):t.desc)}</b><span class="num" style="font-size:22px">${r.vary?'Varies':(r.kind==='pay'?'+':'')+money(amt)}</span><button data-tog="${esc(r.id)}">${r.active===false?'Resume':'Pause'}</button>
  <span class="m mute">${esc(FREQ[r.freq]||'')} · ${r.active===false?'paused':nx?(r.vary&&nx<=today?'waiting on Overview':'next '+dlab(nx)):''} · ${r.kind==='pay'?'paycheck':esc((CNA[t.cat]||CATS[0]).n)}${t.from?' · from '+esc(aname(t.from)):''}${payNames(t)?' · to '+esc(payNames(t)):''}</span></div>`}).join(''))}

/* sankey */
function drawSk(){const svg=$('#sk'),w=Math.max(280,svg.clientWidth||600);let M=month();const ghost=!M.g&&!M.sp,ske=$('#ske');
 ske.hidden=!ghost;if(ghost){ske.textContent=ready()?'Log a paycheck or expense to see where this month’s money goes.':'Loading…';M={g:100,t:22,n:78,sp:78,by:{needs:40,wants:20,savings:10,invest:8}}}
 const short=Math.max(0,M.sp-M.n),un=Math.max(0,M.n-M.sp);
 const N=[];if(M.g)N.push({id:'g',c:0,v:M.g,n:'Gross pay',f:'var(--ink)'});if(M.t)N.push({id:'t',c:1,v:M.t,n:'Taxes',f:'url(#hat)',l:'var(--g)'});if(M.n)N.push({id:'h',c:1,v:M.n,n:'Take-home',f:'var(--ink)'});
 if(short>.005)N.push({id:'s',c:1,v:short,n:'From balances',f:'var(--v)'});
 for(const c of CATS)if(M.by[c.k])N.push({id:c.k,c:2,v:M.by[c.k],n:c.n,f:c.c});
 if(un>.005)N.push({id:'u',c:2,v:un,n:'Unassigned',f:'var(--line)'});
 const L=[];if(M.t)L.push(['g','t',M.t]);if(M.n)L.push(['g','h',M.n]);
 let hr=M.n;for(const c of CATS){const v=M.by[c.k];if(!v)continue;const a=Math.min(v,hr);if(a>.005){L.push(['h',c.k,a]);hr-=a}if(v-a>.005)L.push(['s',c.k,v-a])}
 if(un>.005)L.push(['h','u',un]);
 const H=Math.round(Math.min(460,Math.max(w<560?360:280,w*.56))),gap=24,nw=12,lw=w<560?112:150;
 const xs=[0,Math.round((w-lw-nw)*.46),w-lw-nw];const cols=[0,1,2].map(c=>N.filter(n=>n.c===c)).filter(c=>c.length);
 const tot=Math.max(...cols.map(c=>c.reduce((s,n)=>s+n.v,0))),mx=Math.max(...cols.map(c=>c.length));
 const k=(H-gap*(mx-1))/tot;
 for(const c of cols){const ch=c.reduce((s,n)=>s+n.v*k,0)+gap*(c.length-1);let y=(H-ch)/2;for(const n of c){n.x=xs[n.c];n.y=y;n.h=Math.max(2,n.v*k);n.o=0;n.i=0;y+=n.v*k+gap}}
 const B=Object.fromEntries(N.map(n=>[n.id,n]));let p='',r='';
 for(const [a,b,v] of L){const s=B[a],t=B[b];if(!s||!t)continue;const hh=v*k,y0=s.y+s.o,y1=t.y+t.i;s.o+=hh;t.i+=hh;const x0=s.x+nw,x1=t.x,m=(x0+x1)/2;
  p+=`<path d="M${x0},${y0}C${m},${y0} ${m},${y1} ${x1},${y1}L${x1},${y1+hh}C${m},${y1+hh} ${m},${y0+hh} ${x0},${y0+hh}Z" fill="${ghost?'var(--line)':t.l||t.f}" opacity="${ghost?.6:t.id==='u'?.9:.3}"/>`}
 for(const n of N){if(ghost){r+=`<rect x="${n.x}" y="${n.y}" width="${nw}" height="${n.h}" rx="2" fill="var(--line)"/>`;continue}r+=`<rect x="${n.x}" y="${n.y}" width="${nw}" height="${n.h}" rx="2" fill="${n.f}"${n.id==='u'?' stroke="var(--g)" stroke-dasharray="3 3"':''}/>`;
  const ly=n.y+n.h/2;r+=`<text x="${n.x+nw+8}" y="${ly-3}" class="sk-n">${n.n}</text><text x="${n.x+nw+8}" y="${ly+14}" class="sk-v">${m0(n.v)}</text>`}
 svg.setAttribute('viewBox',`0 0 ${w} ${H}`);svg.style.height=H+'px';
 svg.innerHTML=`<defs><pattern id="hat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--g)"/><rect width="2.5" height="6" fill="var(--bg)"/></pattern></defs>${p}${r}`}

/* our own lists, calendar and suggestions — the real <select> / <input type=date> stays in charge of the value, label and
   typing; #dd is drawn over it. On touch it slides up from the bottom, and those controls ignore direct taps (see the CSS)
   so the phone never opens its own picker. */
let pS=null,pK='',pY=0,pI=0,pM='',ddKey='',ddKeyT=0,mute=false,swallow=false;const coarse=matchMedia('(pointer:coarse)'),PICK='select,input[type=date]';
const dd=document.createElement('div');dd.id='dd';dd.setAttribute('popover','manual');
const popName=s=>{const l=s.closest('label');return s.getAttribute('aria-label')||(l?(l.firstElementChild!==s?l.firstElementChild:l.firstChild).textContent:'')};
const longD=s=>{const d=pd(s);return `${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()]}, ${dlab(s)}, ${d.getFullYear()}`};
function popShow(s,k){if(s.disabled||s.readOnly||(k==='sel'&&!s.options.length))return;popHide();pS=s;pK=k;pY=s.getBoundingClientRect().top;(s.closest('dialog')||document.body).append(dd); // inside an open window, or it could not be tapped
 const sheet=coarse.matches&&k!=='sug';dd.className=k+(s.closest('#add')?' dk':'')+(sheet?' sheet':'');dd.setAttribute('role',k==='cal'?'dialog':'listbox');dd.setAttribute('aria-label',popName(s));
 if(k==='cal'){pI=s.value||today;pM=pI.slice(0,7)}else pI=k==='sel'?Math.max(0,s.selectedIndex):-1;
 popDraw();if(dd.showPopover)dd.showPopover();s.setAttribute('aria-expanded','true');s.setAttribute('aria-controls','dd');if(sheet&&document.activeElement)document.activeElement.blur();popPlace();if(k!=='cal')popAt(pI)}
function popPlace(){dd.removeAttribute('style');if(dd.classList.contains('sheet'))return;
 const r=pS.getBoundingClientRect(),below=innerHeight-r.bottom-14,above=r.top-14;if(pK!=='cal')dd.style.minWidth=r.width+'px';const h=dd.scrollHeight+2,up=h>below&&above>below;
 dd.style.maxHeight=pK==='cal'?'none':Math.min(320,up?above:below)+'px';dd.style.left=Math.max(8,Math.min(r.left,innerWidth-dd.offsetWidth-8))+'px';dd.style.top=Math.max(8,Math.min(innerHeight-dd.offsetHeight-8,up?r.top-6-dd.offsetHeight:r.bottom+6))+'px'}
const sugs=()=>{const q=pS.value.trim().toLowerCase();return q?[...new Set([...$('#'+pS.dataset.list).options].map(o=>o.value))].filter(v=>v.toLowerCase().includes(q)&&v.toLowerCase()!==q).slice(-6).reverse():[]};
function popDraw(){const head=dd.classList.contains('sheet')&&pK==='sel'?`<p class="ph">${esc(popName(pS))}</p>`:'';
 if(pK!=='cal'){dd.innerHTML=head+(pK==='sel'?[...pS.options].map(o=>[o.textContent,o.selected]):sugs().map(v=>[v,false])).map(([t,on],i)=>`<div role="option" id="dd-${i}" data-i="${i}" aria-selected="${on}">${esc(t)}</div>`).join('');return}
 const [y,m]=pM.split('-').map(Number),n=new Date(y,m,0).getDate(),lead=new Date(y,m-1,1).getDay(),min=pS.min||'',off=d=>min&&d<min,cells=[];
 for(let i=1-lead;i<=n||(i-1+lead)%7;i++)cells.push(ymd(new Date(y,m-1,i)));
 dd.innerHTML=`<div class="ch"><button type="button" data-cm="-1" tabindex="-1" aria-label="Previous month">‹</button><b aria-live="polite">${MN[m-1]} ${y}</b><button type="button" data-cm="1" tabindex="-1" aria-label="Next month">›</button></div><div class="cg">${['S','M','T','W','T','F','S'].map(d=>`<span aria-hidden="true">${d}</span>`).join('')}${cells.map(d=>`<button type="button" tabindex="-1" data-d="${d}" id="dd-${d}" class="${d.slice(0,7)!==pM?'out ':''}${d===today?'now ':''}${d===pI?'at':''}" aria-label="${longD(d)}" aria-pressed="${d===pS.value}"${off(d)?' disabled':''}>${+d.slice(8)}</button>`).join('')}</div><div class="cf"><button type="button" tabindex="-1" data-d="${today}"${off(today)?' disabled':''}>Today</button></div>`;
 pS.setAttribute('aria-activedescendant','dd-'+pI)}
function popAt(i){pI=i;const L=[...dd.querySelectorAll('[data-i]')];L.forEach((o,j)=>o.classList.toggle('at',j===i));if(L[i]){L[i].scrollIntoView({block:'nearest'});pS.setAttribute('aria-activedescendant',L[i].id)}}
function calAt(d){if(pS.min&&d<pS.min)d=pS.min;pI=d;pM=d.slice(0,7);popDraw()}
function popHide(){if(!pS)return;for(const a of ['aria-expanded','aria-controls','aria-activedescendant'])pS.removeAttribute(a);pS=null;try{dd.hidePopover()}catch(e){}dd.innerHTML='';dd.remove()}
function popPick(v){const s=pS,k=pK;if(k==='sug')v=dd.querySelector(`[data-i="${v}"]`).textContent;popHide();if(!s||(k==='sel'?s.selectedIndex===v:s.value===v))return;
 if(k==='sel')s.selectedIndex=v;else s.value=v;mute=true;for(const t of ['input','change'])s.dispatchEvent(new Event(t,{bubbles:true}));mute=false}
document.addEventListener('pointerdown',e=>{swallow=false;if(pS&&!dd.contains(e.target)&&e.target!==pS){swallow=dd.classList.contains('sheet');popHide()}},true);
document.addEventListener('mousedown',e=>{if(swallow){e.preventDefault();e.stopPropagation()}},true); // or the window behind would take it as a tap outside itself
document.addEventListener('mousedown',e=>{if(coarse.matches||e.button)return;const s=e.target.closest(PICK);if(!s)return;
 if(s.tagName==='SELECT'){e.preventDefault();s.focus();if(pS===s)popHide();else popShow(s,'sel')}else if(pS!==s)popShow(s,'cal')});
document.addEventListener('click',e=>{if(swallow){swallow=false;e.preventDefault();e.stopPropagation();return} // the tap that closed a sheet does nothing else
 if(!coarse.matches){if(e.target.matches('input[type=date]'))e.preventDefault();return}
 if(dd.contains(e.target))return;const l=e.target.closest('label');let c=l&&l.control&&l.control.matches(PICK)?l.control:null;
 if(!c&&!l)c=[...e.target.querySelectorAll(PICK)].find(x=>{const r=x.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom});
 if(c){e.preventDefault();e.stopPropagation();popShow(c,c.tagName==='SELECT'?'sel':'cal')}},true);
dd.addEventListener('mousedown',e=>e.preventDefault());
dd.addEventListener('click',e=>{const m=e.target.closest('[data-cm]'),d=e.target.closest('[data-d]'),o=e.target.closest('[data-i]');if(m){pM=mAdd(pM,+m.dataset.cm);popDraw()}else if(d)popPick(d.dataset.d);else if(o)popPick(+o.dataset.i)});
dd.addEventListener('mousemove',e=>{const o=e.target.closest('[data-i]');if(o&&+o.dataset.i!==pI)popAt(+o.dataset.i)});
document.addEventListener('input',e=>{const t=e.target;if(mute)return;if(t.dataset&&t.dataset.list){popHide();pS=t;const any=sugs().length;pS=null;if(any)popShow(t,'sug')}else if(t===pS&&pK==='cal'&&t.value)calAt(t.value)});
document.addEventListener('keydown',e=>{const t=e.target,k=e.key;if(e.defaultPrevented||!t.matches)return;
 if(!pS){if(!t.matches(PICK))return;const sel=t.tagName==='SELECT';if(k===' '||k==='F4'||(sel&&k==='Enter')||(e.altKey&&(k==='ArrowDown'||k==='ArrowUp'))){e.preventDefault();e.stopPropagation();popShow(t,sel?'sel':'cal')}return}
 const stop=()=>{e.preventDefault();e.stopPropagation()};if(k==='Tab')return popHide();if(k==='Escape'){stop();return popHide()}
 if(pK==='cal'){const mv={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[k];if(mv){stop();calAt(addD(pI,mv))}else if(k==='PageUp'||k==='PageDown'){stop();const mo=mAdd(pI.slice(0,7),k==='PageUp'?-1:1);calAt([mo+pI.slice(7),mEnd(mo)].sort()[0])}else if(k==='Enter'||k===' '){stop();popPick(pI)}return}
 const n=dd.querySelectorAll('[data-i]').length;if(k==='ArrowDown'){stop();popAt(Math.min(n-1,pI+1))}else if(k==='ArrowUp'){stop();popAt(Math.max(0,pI-1))}
 else if(k==='Enter'){if(pI<0)return popHide();stop();popPick(pI)}
 else if(pK==='sel'){stop();if(k===' ')popPick(pI);else if(k==='Home')popAt(0);else if(k==='End')popAt(n-1);
  else if(k.length===1){ddKey=Date.now()-ddKeyT>800?k:ddKey+k;ddKeyT=Date.now();const i=[...dd.querySelectorAll('[data-i]')].findIndex(o=>o.textContent.toLowerCase().startsWith(ddKey.toLowerCase()));if(i>=0)popAt(i)}}},true);
document.addEventListener('focusout',e=>{if(e.target===pS&&!dd.classList.contains('sheet'))popHide()});
addEventListener('resize',()=>{if(pS&&pK!=='sug')popHide()});document.addEventListener('scroll',e=>{if(pS&&!dd.contains(e.target)&&!dd.classList.contains('sheet')&&Math.abs(pS.getBoundingClientRect().top-pY)>1)popHide()},true); // only if the box itself moved, not the page behind a window

/* tooltips — anything with data-tip */
const tip=document.createElement('div');tip.id='tip';tip.setAttribute('popover','manual');tip.setAttribute('aria-hidden','true');document.body.append(tip);
function tipHide(){tip.textContent='';try{tip.hidePopover()}catch(e){}}
function tipFor(t){const o=t.closest&&t.closest('[data-tip]');if(!o||coarse.matches)return tipHide();tip.textContent=o.dataset.tip;if(!tip.showPopover)return;tip.showPopover();const r=o.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
 tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';tip.style.top=(r.top-h-8<8?r.bottom+8:r.top-h-8)+'px'}
document.addEventListener('mouseover',e=>tipFor(e.target));document.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))tipFor(e.target)});for(const ev of ['pointerdown','focusout','scroll'])document.addEventListener(ev,tipHide,true);

/* − / + for targets: 5 points of a percent target, $10 of a flat one */
const stepper=(attrs,name)=>`<span class="stp"><button type="button" data-stp="-1" aria-label="Less for ${name}">−</button><input type="number" min="0" step="1" inputmode="decimal" ${attrs}><button type="button" data-stp="1" aria-label="More for ${name}">+</button></span>`;
document.addEventListener('click',e=>{const b=e.target.closest('[data-stp]');if(!b)return;const i=b.parentElement.querySelector('input'),pct=i.max==='100',v=(+i.value||0)+b.dataset.stp*(pct?5:10);
 i.value=r2(Math.max(0,pct?Math.min(100,v):v));for(const t of ['input','change'])i.dispatchEvent(new Event(t,{bubbles:true}))});

/* split editor, used by setup (su), the paycheck form (p), the edit window (ed) and the payday card (pd).
   The main account select is #<key>-to and gets whatever the rows leave over. */
const SP={},mine=()=>S.acct.filter(a=>!isL(a));
SP.p={rows:[],net:()=>+$('#p-net').value||0};SP.ed={rows:[],net:()=>+($('#ed-net')||{}).value||0};SP.pd={rows:[],net:()=>+($('#pd-net')||{}).value||0};
SP.su={rows:[],net:()=>+($('#su-net')||{}).value||0,ac:()=>su?suFilled().filter(r=>!LIAB.has(r.type)).map(r=>({id:r.id,name:r.name||TY[r.type][0]})):[]};
const spBox=k=>`<div class="spl full" id="${k}-spl"></div>`,spFrom=v=>(v||[]).map(x=>x.pct!=null?{to:x.to,v:x.pct,u:'pct'}:{to:x.to,v:x.amt,u:'amt'}),spUsed=k=>SP[k].rows.filter(r=>r.to||+r.v>0);
function spSet(k,rows){SP[k].rows=rows;spDraw(k)}
function spDraw(k){const el=$(`#${k}-spl`);if(!el)return;const A=(SP[k].ac||mine)(),R=SP[k].rows;for(const r of R)if(!A.some(a=>a.id===r.to))r.to='';
 el.hidden=A.length<2&&!R.length;
 el.innerHTML=R.map((r,i)=>`<div class="spr"><select id="${k}-s${i}-to" data-sp="${k}:${i}:to" aria-label="Part of it goes to"><option value="">Choose account</option>${A.map(a=>`<option value="${esc(a.id)}"${a.id===r.to?' selected':''}>${esc(a.name)}</option>`).join('')}</select><input id="${k}-s${i}-v" data-sp="${k}:${i}:v" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" aria-label="How much" value="${esc(r.v)}"><span class="sgu"><button type="button" data-spu="${k}:${i}:amt" aria-label="Dollars" aria-pressed="${r.u!=='pct'}">$</button><button type="button" data-spu="${k}:${i}:pct" aria-label="Percent of the check" aria-pressed="${r.u==='pct'}">%</button></span><button type="button" class="x" data-spx="${k}:${i}" aria-label="Remove this part">×</button></div>`).join('')+`<button type="button" class="sg" id="${k}-sadd" data-spa="${k}">${R.length?'Split with another account':'Split across accounts'}</button><p class="mute" id="${k}-snote"></p>`;spNote(k)}
const spOut=k=>spUsed(k).map(r=>r.u==='pct'?{to:r.to,pct:+r.v}:{to:r.to,amt:r2(+r.v)});
const spSum=(k,net)=>sum(splitOf(spOut(k),net),'amt');
function spNote(k){const e=$(`#${k}-snote`);if(!e)return;const s=$(`#${k}-to`),o=s&&s.selectedOptions[0],n=SP[k].net();e.textContent=!SP[k].rows.length?'':`${s&&s.value?o.textContent:'The part that is not tracked'} gets the rest${n?': '+money(n-spSum(k,n)):''}`}
function spBad(k,net){const U=spUsed(k),main=($(`#${k}-to`)||{}).value,ids=[main,...U.map(r=>r.to)].filter(Boolean);
 if(U.some(r=>!r.to))return 'Choose an account for each part of the split.';if(U.some(r=>!(+r.v>0)))return 'Enter how much goes to each part of the split.';
 if(new Set(ids).size<ids.length)return 'Each account can only be in the split once.';
 return U.reduce((s,r)=>s+(r.u==='pct'?+r.v:0),0)>100||(net>0&&spSum(k,net)>net+.005)?'The split adds up to more than the take-home.':''}
const spAt=(e,a)=>{const b=e.target.closest(`[data-${a}]`);return b?b.dataset[a].split(':'):null};
for(const ev of ['input','change'])document.addEventListener(ev,e=>{const q=spAt(e,'sp');if(q)SP[q[0]].rows[q[1]][q[2]]=e.target.value;const m=(e.target.id||'').match(/^(su|p|ed|pd)-/);if(m)spNote(m[1])});
document.addEventListener('click',e=>{const u=spAt(e,'spu'),x=spAt(e,'spx'),n=spAt(e,'spa');
 if(u){SP[u[0]].rows[u[1]].u=u[2];spDraw(u[0])}else if(x){SP[x[0]].rows.splice(+x[1],1);spDraw(x[0])}else if(n){SP[n[0]].rows.push({to:'',v:'',u:'amt'});spDraw(n[0])}});

/* payday card */
let pdK='';
function drawPd(){const el=$('#pdc'),q=key&&ready()?due()[0]:null;if(!q){el.hidden=true;if(pdK){el.innerHTML='';pdK=''}return}
 const {r,x}=q,A=mine(),k=[r.id,x,...A.map(a=>a.id+a.name)].join('|');el.hidden=false;if(k===pdK)return;pdK=k;
 const w=payday(r,x),t=r.t||{},more=dueCount()-1,wd=pd(x).getDay();
 el.innerHTML=`<h2>Payday. How much came in?</h2><p class="mute">${esc(t.src||'Paycheck')} for ${dlab(x)}${w!==x?`, paid ${dlab(w)} because ${dlab(x)} is a ${wd===0||wd===6?'weekend':'bank holiday'}`:''}.${more>0?` ${more} more to enter after this.`:''}</p>
 <div class="pdf"><label>Take-home<input id="pd-net" type="number" step="0.01" min="0" inputmode="decimal" placeholder="${+t.net?`about ${esc(t.net)}`:'0.00'}"></label><label>Before taxes (optional)<input id="pd-gross" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00"></label><label>Date it arrived<input id="pd-date" type="date" value="${w}"></label><label>Goes into<select id="pd-to"><option value="">Not tracked</option>${A.map(a=>`<option value="${esc(a.id)}"${a.id===t.to?' selected':''}>${esc(a.name)}</option>`).join('')}</select></label>${spBox('pd')}</div>
 <p class="neg" id="pd-e" role="alert"></p><div class="row"><button type="button" class="pri" id="pd-go">Add paycheck</button><button type="button" id="pd-skip">Skip this one</button></div>`;
 spSet('pd',spFrom(t.split));
 $('#pd-go').onclick=async()=>{const net=r2(+$('#pd-net').value||0),g=r2(+$('#pd-gross').value||0),date=$('#pd-date').value,m=!(net>0)?'Enter how much came in.':g&&g<net?'Before taxes should be more than take-home.':!date||date>today?'Pick the day it arrived.':spBad('pd',net);if(m)return $('#pd-e').textContent=m;
  const split=splitOf(spOut('pd'),net),id=`r${r.id}_${x.replace(/-/g,'')}`,to=$('#pd-to').value;$('#pd-go').disabled=true; // same id on every device, so answering twice can't count twice
  await put('pay',{id,date,src:t.src||'',gross:g||net,tax:g?r2(g-net):0,net,to,...(split.length?{split}:{}),rec:r.id});await put('rec',{...r,last:x});
  toast(`Paycheck added · ${money(net)} take-home`,async()=>{await del('pay',id,false);await put('rec',r)})};
 $('#pd-skip').onclick=async()=>{await put('rec',{...r,last:x});toast('Skipped',()=>put('rec',r))}}

/* buckets */
$('#bars').innerHTML=CATS.map(c=>`<div class="brow"><div class="t"><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span><span class="num" id="b-${c.k}-a">$0</span> <span class="mute" id="b-${c.k}-t"></span></span></div>
 <div class="pct">${stepper(`id="t-${c.k}" aria-label="${c.n} target"`,c.n)}<span class="mute" id="b-${c.k}-u">%</span></div>
 <div class="trk"><div class="f" id="b-${c.k}-f" style="background:${c.c}"></div><div class="tk" id="b-${c.k}-k"></div></div>
 <p class="mute" id="b-${c.k}-n" style="grid-column:1/-1;font-size:14px"></p></div>`).join('');
function drawBk(M){const T=tgt(),L=2*Math.PI*72;let off=0,s='';
 if(!M.sp)s=`<circle cx="100" cy="100" r="72" fill="none" stroke="var(--line)" stroke-width="22"/>`;
 else for(const c of CATS){const v=M.by[c.k];if(!v)continue;const len=v/M.sp*L,g=len>4?2:0;s+=`<circle cx="100" cy="100" r="72" fill="none" stroke="${c.c}" stroke-width="22" stroke-dasharray="${len-g} ${L-len+g}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;off+=len}
 $('#donut').innerHTML=s+`<text x="100" y="104" text-anchor="middle" class="d-v">${m0(M.sp)}</text><text x="100" y="126" text-anchor="middle" class="d-l">spent</text>`;
 const tv=CATS.map(c=>tval(T,c.k,M.n)),mx=Math.max(1,...tv,...CATS.map(c=>M.by[c.k]));
 CATS.forEach((c,i)=>{const a=M.by[c.k],t=tv[i],inp=$(`#t-${c.k}`),fl=T['m_'+c.k]==='amt',has=fl||M.n>0;if(document.activeElement!==inp)inp.value=T[c.k];
  inp.max=fl?'':'100';$(`#b-${c.k}-u`).textContent=fl?'$':'%';
  $(`#b-${c.k}-a`).textContent=m0(a);$(`#b-${c.k}-t`).textContent=has?`of ${m0(t)}${fl?' flat':''}`:'';
  $(`#b-${c.k}-f`).style.width=(a/mx*100)+'%';const kk=$(`#b-${c.k}-k`);kk.style.left=`calc(${t/mx*100}% - 1px)`;kk.style.display=has?'':'none';
  const n=$(`#b-${c.k}-n`),d=t-a,save=c.k==='savings'||c.k==='invest';n.className='mute';
  if(!has)n.textContent='Add a paycheck to see what this comes to, or switch to $ amounts.';
  else if(save)n.textContent=d>0?`${m0(d)} still to move this month`:`Target hit${d<0?`, ${m0(-d)} extra`:''}`;
  else if(d>=0)n.textContent=`${m0(d)} left — about ${m0(d/Math.max(1,daysLeft()))} a day`;
  else{n.textContent=`${m0(-d)} over target`;n.className='neg'}});
 document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed',CATS.every(c=>(T['m_'+c.k]==='amt')===(b.dataset.m==='amt'))));
 const plan=tv.reduce((a,b)=>a+b,0),bs=$('#b-sum'),allPct=CATS.every(c=>T['m_'+c.k]!=='amt'),ps=CATS.reduce((s,c)=>s+(T['m_'+c.k]==='amt'?0:+T[c.k]||0),0);bs.className='mute';
 if(allPct&&ps!==100){bs.textContent=`Targets add up to ${ps}% — adjust to 100%.`;bs.className='neg'}
 else if(!M.n)bs.textContent=allPct?'Targets are shares of take-home — add a paycheck to see amounts.':`Flat targets: ${m0(plan)} a month. Percent targets fill in once a paycheck is logged.`;
 else if(plan>M.n+.5){bs.textContent=`Targets plan ${m0(plan)} — ${m0(plan-M.n)} more than take-home.`;bs.className='neg'}
 else bs.textContent=`Targets plan ${m0(plan)} of ${m0(M.n)} take-home${M.n-plan>.5?` · ${m0(M.n-plan)} unplanned`:''}.`}
function tval(T,k,n){return T['m_'+k]==='amt'?+T[k]||0:n*(+T[k]||0)/100}
/* % or $ for every target at once. `was` remembers both sides, so switching there and back changes nothing. */
function setUnits(amt){const T=tgt(),fl=k=>T['m_'+k]==='amt',ks=CATS.map(c=>c.k);if(ks.every(k=>fl(k)===amt))return;
 const lastPay=[...S.pay].sort((a,b)=>b.date.localeCompare(a.date))[0],n=month().n||(lastPay?mstats(lastPay.date.slice(0,7)).n:0),v=k=>+T[k]||0;
 if(amt){const pct={};for(const k of ks){pct[k]=fl(k)?(n?Math.round(v(k)/n*100):0):v(k);if(!fl(k))T[k]=Math.round(n*v(k)/100)}T.was={pct,amt:Object.fromEntries(ks.map(k=>[k,v(k)]))};if(!n)toast('Enter a dollar amount for each bucket')}
 else{const w=T.was,all=ks.every(fl),tot=ks.reduce((s,k)=>s+v(k),0),base=n||tot;
  if(all&&w&&w.pct&&w.amt&&ks.every(k=>+w.amt[k]===v(k)))for(const k of ks)T[k]=+w.pct[k]||0;
  else if(base){const ex=ks.map(k=>fl(k)?v(k)/base*100:v(k)),out=ex.map(Math.round);if(Math.abs(ex.reduce((s,x)=>s+x,0)-100)<.5){let off=100-out.reduce((s,x)=>s+x,0);while(off){const g=ex.map((x,i)=>(x-out[i])*Math.sign(off)),i=g.indexOf(Math.max(...g));out[i]+=Math.sign(off);off-=Math.sign(off)}}ks.forEach((k,i)=>T[k]=Math.min(100,out[i]))}
  delete T.was}
 for(const k of ks)T['m_'+k]=amt?'amt':'pct';T.id='targets';put('cfg',T)}
function daysLeft(){if(cur!==today.slice(0,7))return 1;const [y,m]=cur.split('-').map(Number);return new Date(y,m,0).getDate()-nd.getDate()+1}
for(const c of CATS)$(`#t-${c.k}`).addEventListener('change',e=>{const T=tgt(),v=Math.max(0,+e.target.value||0);T[c.k]=T['m_'+c.k]==='amt'?Math.round(v*100)/100:Math.min(100,v);T.id='targets';put('cfg',T)});

/* trends */
let trR=6;
const mAdd=(mo,n)=>{let [y,m]=mo.split('-').map(Number);m+=n;while(m<1){m+=12;y--}while(m>12){m-=12;y++}return `${y}-${pad(m)}`};
const mEnd=mo=>{const [y,m]=mo.split('-').map(Number);return ymd(new Date(y,m,0))};
function trData(){const dates=[...S.pay.map(p=>p.date),...S.exp.map(e=>e.date)].filter(Boolean).sort();if(!dates.length&&!S.acct.length)return null;
 let first=mAdd(cur,-(trR-1));const f0=dates[0]?dates[0].slice(0,7):cur;if(f0>first)first=f0;if(first>cur)first=cur;
 const out=[];for(let mo=first;mo<=cur;mo=mAdd(mo,1)){const end=mo===today.slice(0,7)?today:mEnd(mo),st=mstats(mo);out.push({mo,nw:worth(end>today?today:end),...st})}
 return out}
const nice=x=>{const e=10**Math.floor(Math.log10(x)),f=x/e;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e};
function scale(lo,hi){const st=nice((hi-lo)/3||1);return[Math.floor(lo/st)*st,Math.ceil(hi/st)*st,st]}
function axis(w,h,pl,lo,hi,st){const t=[];for(let v=lo;v<=hi+st/1e6;v+=st){const y=h-24-(v-lo)/(hi-lo||1)*(h-44);t.push(`<line x1="${pl}" x2="${w}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${pl-8}" y="${y+4}" text-anchor="end" class="ax">${mc(v)}</text>`)}return t.join('')}
function drawTr(){const D=trData(),a=$('#tr-nw'),b=$('#tr-sp');
 if(!D||!D.length){$('#tr-h').textContent='Trends';$('#tr-sub').textContent='Trends fill in as you log paychecks and expenses across months.';a.innerHTML=b.innerHTML='';a.style.height=b.style.height='0';return}
 const d0=D[0],dl=D[D.length-1],ch=dl.nw-d0.nw,inc=D.filter(x=>x.n);
 $('#tr-h').textContent=D.length<2?'Trends':`Net worth ${ch>=0?'up':'down'} ${m0(Math.abs(ch))} since ${MN[+d0.mo.slice(5)-1]}`;
 $('#tr-sub').textContent=inc.length?`Average month: ${m0(sum(inc,'n')/inc.length)} take-home · ${m0(sum(D,'sp')/D.length)} spent · ${Math.round(D.reduce((s,x)=>s+x.by.savings+x.by.invest,0)/Math.max(1,sum(inc,'n'))*100)}% saved or invested.`:'Log paychecks to see averages.';
 const lbl=(x,i,n)=>n>8&&i%2&&i!==n-1?'':MN[+x.mo.slice(5)-1];
 {const w=Math.max(280,a.clientWidth||500),h=240,pl=52,vs=D.map(x=>x.nw);let lo=Math.min(...vs),hi=Math.max(...vs);const pdg=(hi-lo)*.15||Math.abs(hi)*.1||100;let st;[lo,hi,st]=scale(lo-pdg,hi+pdg);
  const X=i=>D.length<2?pl+(w-pl)/2:pl+12+i*(w-pl-40)/(D.length-1),Y=v=>h-24-(v-lo)/(hi-lo)*(h-44);
  const pts=D.map((x,i)=>`${X(i)},${Y(x.nw)}`).join(' ');
  a.setAttribute('viewBox',`0 0 ${w} ${h}`);a.style.height=h+'px';
  a.innerHTML=axis(w,h,pl,lo,hi,st)+`<polygon points="${X(0)},${h-24} ${pts} ${X(D.length-1)},${h-24}" fill="var(--v)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--v)" stroke-width="3" stroke-linejoin="round"/>`+
   D.map((x,i)=>`<circle cx="${X(i)}" cy="${Y(x.nw)}" r="${i===D.length-1?5:3.5}" fill="${i===D.length-1?'var(--v)':'var(--bg)'}" stroke="var(--v)" stroke-width="2"/><text x="${X(i)}" y="${h-4}" text-anchor="middle" class="ax">${lbl(x,i,D.length)}</text>`).join('')+
   `<text x="${Math.min(X(D.length-1),w-4)}" y="${Y(dl.nw)-12}" text-anchor="end" class="axv">${m0(dl.nw)}</text>`}
 {const w=Math.max(280,b.clientWidth||500),h=240,pl=52;let hi,st;[,hi,st]=scale(0,Math.max(1,...D.map(x=>Math.max(x.sp,x.n)))*1.05);
  const step=(w-pl)/D.length,bw=Math.min(40,step*.6),X=i=>pl+step*i+step/2,Y=v=>h-24-v/hi*(h-44);
  b.setAttribute('viewBox',`0 0 ${w} ${h}`);b.style.height=h+'px';
  b.innerHTML=axis(w,h,pl,0,hi,st)+D.map((x,i)=>{let y=h-24,s='';for(const c of CATS){const v=x.by[c.k];if(!v)continue;const hh=v/hi*(h-44);y-=hh;s+=`<rect x="${X(i)-bw/2}" y="${y}" width="${bw}" height="${Math.max(1,hh-1)}" fill="${c.c}" data-tip="${MN[+x.mo.slice(5)-1]} ${c.n}: ${m0(v)}"/>`}
   return s+(x.n?`<circle cx="${X(i)}" cy="${Y(x.n)}" r="5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2.5" data-tip="Take-home ${m0(x.n)}"/>`:'')+`<text x="${X(i)}" y="${h-4}" text-anchor="middle" class="ax">${lbl(x,i,D.length)}</text>`}).join('')}}
document.querySelectorAll('.rng button[data-r]').forEach(b=>b.onclick=()=>{trR=+b.dataset.r;document.querySelectorAll('.rng button[data-r]').forEach(x=>x.setAttribute('aria-pressed',x===b));drawTr()});

/* accounts */
let spA='';
const TR={checking:0,savings:1,invest:2,cash:3,other:4,credit:5,loan:6};
function setOpts(s,html){if(s.dataset.h!==html){s.dataset.h=html;s.innerHTML=html}}
function fillSel(s,list,none,def){const v=s.value;setOpts(s,`<option value="">${none}</option>`+list.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''));const want=v&&list.some(a=>a.id===v)?v:(!s.dataset.t&&def)||'';if(s.value!==want)s.value=want}
/* whole percentages that always add up to 100 */
function pcts(v){const t=v.reduce((s,x)=>s+x,0);if(!(t>0))return v.map(()=>0);const ex=v.map(x=>x/t*100),out=ex.map(Math.floor);let left=100-out.reduce((s,x)=>s+x,0);
 for(const i of ex.map((x,i)=>i).sort((a,b)=>(ex[b]-out[b])-(ex[a]-out[a]))){if(left--<=0)break;out[i]++}return out}
function drawAc(){const A=S.acct.map(a=>({...a,b:bal(a)})).sort((x,y)=>(TR[x.type]??5)-(TR[y.type]??5)||String(x.name).localeCompare(String(y.name))),as=A.filter(a=>!isL(a)),li=A.filter(isL),pos=as.filter(a=>a.b>0),tp=sum(pos,'b'),debt=sum(li,'b');
 $('#k-nw').textContent=(sum(as,'b')-debt<0?'−':'')+m0(Math.abs(sum(as,'b')-debt));
 // what you have and what you owe: two bars on one scale, so their lengths can be compared
 const bad=li.filter(a=>a.b>0),td=sum(bad,'b'),top=Math.max(tp,td)||1,seg=(L,bg)=>L.map(a=>`<div data-tip="${esc(a.name)} · ${m0(a.b)}" style="width:${a.b/top*100}%;${bg(a)}"></div>`).join('');
 $('#alloc').innerHTML=seg(pos,a=>`background:${(TY[a.type]||TY.other)[1]}`);$('#debt').innerHTML=seg(bad,()=>'');$('#debt').hidden=$('#owe').hidden=!bad.length;
 $('#have').innerHTML=pos.length?`What you have <b>${m0(tp)}</b>`:'';$('#owe').innerHTML=bad.length?`What you owe <b>${m0(td)}</b>`:'';
 const bt={};for(const a of pos)bt[a.type]=(bt[a.type]||0)+a.b;
 const ts=Object.entries(bt),pc=pcts(ts.map(x=>x[1]));
 $('#alab').innerHTML=ts.map(([t,v],i)=>`<span class="chip">${sw(t)}${(TY[t]||TY.other)[0]} ${m0(v)} · ${pc[i]}%</span>`).join('');
 setH($('#cards'),A.length?A.map(a=>{const l=isL(a),inM2=d=>inM(d);
  const add=S.pay.reduce((s,p)=>s+(inM2(p.date)?payTo(p,a.id):0),0)+sum(S.exp.filter(e=>e.to===a.id&&inM2(e.date)),'amt')+sum(S.owed.filter(o=>o.paid&&o.to===a.id&&inM2(o.paidDate)),'amt'),out=sum(S.exp.filter(e=>e.from===a.id&&inM2(e.date)),'amt');
  return `<div class="card"><div class="row"><span class="chip">${sw(a.type)}${esc((TY[a.type]||TY.other)[0])}</span><button data-ed="acct:${esc(a.id)}">Edit</button></div><b>${esc(a.name)}</b>${l?'<span class="mute" style="font-size:13px;margin-bottom:-6px">Owed</span>':''}<p class="num${(l&&a.b>0)||(!l&&a.b<0)?' neg':''}">${money(a.b)}</p><p class="mute" style="font-size:14px">This month: ${l?`+${m0(out)} charged · −${m0(add)} paid`:`+${m0(add)} in · −${m0(out)} out`}</p>${shares(a.id)>0?`<p class="mute" style="font-size:14px">Shares ${m0(shares(a.id))} · Cash ${m0(a.b-shares(a.id))}</p>`:''}</div>`}).join(''):`<p class="mute">No accounts yet. Add checking, savings, investment, credit card and loan accounts with the Add account button.</p>`);
 fillSel($('#e-from'),S.acct,'Not tracked',dflt());fillSel($('#p-to'),mine(),'Not tracked',dflt());const ak=mine().map(a=>a.id+a.name).join('|');if(ak!==spA){spA=ak;spDraw('p')}fillSel($('#h-acct'),mine(),'Not tracked',(S.acct.find(a=>a.type==='invest')||{}).id);hKind();showTo()}
/* investments */
let ivR=7,pxBusy=false,pxTry=0,pxErr='',pxBad=[];
const PXE={setup:'Automatic prices are not set up yet, so these are the last ones saved. You can type prices in: tap a stock.',key:'The price key is missing or was not accepted. Check FINNHUB_KEY in Supabase.',busy:'Too many lookups in the last minute. Try again in a minute.',down:'The price service is not answering. Showing the last prices.',net:'Could not reach the price service. Showing the last prices.'};
const sg=n=>(n<0?'−':'+')+money(Math.abs(n)),delta=(d,from)=>`<span class="${d<0?'neg':d>0?'up':''}">${sg(d)}${from>0?` (${d<0?'−':'+'}${Math.abs(d/from*100).toFixed(1)}%)`:''}</span>`,shn=n=>String(+(+n).toFixed(6));
async function fetchPx(syms){const r=await wait(remote.prices(syms),20000),q={};for(const s of syms){const x=r&&r.q&&Object.hasOwn(r.q,s)?r.q[s]:null;if(x&&+x.p>0&&isFinite(x.p))q[s]={p:p4(x.p),pc:p4(+x.pc>0?x.pc:x.p),t:+x.t||0}}return q}
/* a browser can't see the reply of a function that isn't there, only that the call failed; if no price ever came, it was never set up */
const pxWhy=e=>e.code==='net'&&navigator.onLine&&!(pxRec()||{}).at?'setup':PXE[e.code]?e.code:'net';
const p4=n=>+(+n).toFixed(4);
const putQ=(q,at)=>put('mkt',{id:'last',at:at||(pxRec()||{}).at||0,q:{...(pxRec()||{}).q,...q}});
async function refreshPx(force){const syms=[...new Set(S.hold.filter(h=>h.watch||h.sh>0).map(h=>h.sym))].sort();
 if(!key||!ready()||pxBusy||!syms.length||!remote||!remote.prices||document.visibilityState!=='visible')return;
 if(!force&&Math.abs(Date.now()-Math.max((pxRec()||{}).at||0,pxTry))<9e5)return; // every 15 minutes at most
 pxBusy=true;pxTry=Date.now();drawIv();
 try{const q=await fetchPx(syms);if(!key)return;pxErr='';pxBad=syms.filter(s=>!q[s]);await putQ(q,Date.now())}catch(e){pxErr=PXE[pxWhy(e)]}finally{pxBusy=false;if(key)drawIv()}}
function snapDay(){if(!key||!ready())return;const id='d'+today.replace(/-/g,''),was=S.mkt.find(x=>x.id===id),H=own();if(!was&&!H.length)return;
 const a={};for(const h of H)if(h.acct)a[h.acct]=r2((a[h.acct]||0)+hval(h)-(+h.off||0));
 const n={id,d:today,v:r2(H.reduce((s,h)=>s+hval(h),0)),g:r2(H.reduce((s,h)=>s+hgain(h),0)),a},f=o=>JSON.stringify([o.v,o.g,Object.entries(o.a).sort()]);if(!was||f(was)!==f(n))put('mkt',n)}
function pxDay(q){const d=q&&q.t?ymd(new Date(q.t*1000)):today;return d===today?'today':'on '+dlab(d)}
function drawIv(){const H=own().filter(h=>h.sh>0),Wt=S.hold.filter(h=>h.watch),v=H.reduce((s,h)=>s+hval(h),0),pv=H.reduce((s,h)=>{const q=qt(h.sym);return s+(q?h.sh*(q.pc||q.p):hval(h))},0);
 const any=key&&(H.length||Wt.length),newest=[...H,...Wt].map(h=>qt(h.sym)).filter(q=>q&&q.t).sort((x,y)=>y.t-x.t)[0];
 $('#iv-e').hidden=!!any;$('#iv-b').hidden=!any;$('#iv-v').textContent=money(v);$('#iv-d').innerHTML=H.length?`${delta(v-pv,pv)} ${pxDay(newest)}`:'';
 const L=pxRec(),bad=pxBad.filter(s=>S.hold.some(h=>h.sym===s&&(h.watch||h.sh>0)));$('#iv-m').textContent=[pxErr,bad.length?`No price found for ${bad.join(', ')}. Tap it to type one in.`:''].filter(Boolean).join(' ');
 $('#iv-r').disabled=pxBusy;$('#iv-r').textContent=pxBusy?'Checking…':'Refresh prices';$('#iv-t').textContent=any&&L&&L.at?`Prices checked ${ymd(new Date(L.at))===today?'':dlab(ymd(new Date(L.at)))+', '}${new Date(L.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}. Only ticker symbols are looked up, never your shares or balances.`:'';
 const rowH=h=>{const q=qt(h.sym),x=hval(h),c=h.cost!=null?+h.cost:null;return `<div class="hr" data-ed="hold:${esc(h.id)}"><b>${esc(h.sym)}</b> <span class="mute">${shn(h.sh)} share${+h.sh===1?'':'s'}${q?` · ${money(q.p)}`:''}</span> <span class="num">${money(x)}</span> <span class="hd1">${q?`${delta(h.sh*(q.p-(q.pc||q.p)),h.sh*(q.pc||q.p))} ${pxDay(q)}`:'No price yet'}</span> <span class="hd2">${c!=null?`${delta(x-c,c)} since you bought`:'<span class="mute">Tap to add what you paid</span>'}</span></div>`};
 const by={};for(const h of H)(by[h.acct]=by[h.acct]||[]).push(h);
 $('#iv-l').innerHTML=!any?'':Object.entries(by).map(([id,L])=>{const a=S.acct.find(x=>x.id===id),s=L.reduce((t,h)=>t+hval(h),0),cash=a?bal(a)-s:0;
  return `<div class="hg"><div class="hgt"><h3>${a?esc(a.name):'Not in an account'}</h3><p class="mute">${a?`Shares ${money(s)} · Cash ${cash<-.005?'−':''}${money(Math.abs(cash))}`:'Not counted in net worth'}</p></div>${L.sort((x,y)=>hval(y)-hval(x)).map(rowH).join('')}</div>`}).join('')+
  (Wt.length?`<div class="hg"><div class="hgt"><h3>Watching</h3><p class="mute">Not yours, just followed</p></div>${Wt.sort((x,y)=>x.sym<y.sym?-1:1).map(h=>{const q=qt(h.sym);return `<div class="hr w"><b>${esc(h.sym)}</b> <span class="num">${q?money(q.p):'—'}</span> <span class="hd1">${q?`${delta(q.p-(q.pc||q.p),q.pc||q.p)} ${pxDay(q)}`:'No price yet'}</span> <button class="x" data-del="hold:${esc(h.id)}" aria-label="Stop watching ${esc(h.sym)}">×</button></div>`}).join('')}</div>`:'');
 drawIvC(any&&H.length)}
function drawIvC(on){const c=$('#iv-c'),g=$('#iv-g'),from=addD(today,-ivR),D=on?S.mkt.filter(x=>x.d&&x.d>=from&&x.d<=today).sort((a,b)=>a.d<b.d?-1:1):[];$('#iv-cw').hidden=!on;
 if(D.length<2){c.innerHTML='';c.style.height='0';g.innerHTML=on?'<span class="mute">Your line starts today and grows each day you open the app.</span>':'';return}
 const z=D[D.length-1];g.innerHTML=`${delta(z.g-D[0].g)} ${D[0].d>addD(from,1)&&ivR>7?`since ${dlab(D[0].d)}`:{7:'this week',30:'this month',365:'this year'}[ivR]}`;
 const w=Math.max(260,c.clientWidth||600),h=220,pl=58,vs=D.map(x=>+x.v);let lo=Math.min(...vs),hi=Math.max(...vs),st;const m=(hi-lo)*.15||hi*.05||1;[lo,hi,st]=scale(Math.max(0,lo-m),hi+m);
 const t0=+pd(D[0].d),t1=+pd(z.d),X=x=>pl+12+(+pd(x.d)-t0)/(t1-t0)*(w-pl-40),Y=x=>h-24-(x.v-lo)/(hi-lo||1)*(h-44),pts=D.map(x=>`${X(x)},${Y(x)}`).join(' ');
 c.setAttribute('viewBox',`0 0 ${w} ${h}`);c.style.height=h+'px';
 c.innerHTML=axis(w,h,pl,lo,hi,st)+`<polygon points="${X(D[0])},${h-24} ${pts} ${X(z)},${h-24}" fill="var(--v)" opacity=".12"/><polyline points="${pts}" fill="none" stroke="var(--v)" stroke-width="3" stroke-linejoin="round"/>`+
  (D.length<=31?D:[z]).map(x=>`<circle cx="${X(x)}" cy="${Y(x)}" r="${x===z?5:3.5}" fill="${x===z?'var(--v)':'var(--bg)'}" stroke="var(--v)" stroke-width="2" data-tip="${dlab(x.d)} · ${money(x.v)}"/>`).join('')+
  `<text x="${X(D[0])}" y="${h-4}" class="ax">${dlab(D[0].d)}</text><text x="${X(z)}" y="${h-4}" text-anchor="end" class="ax">${dlab(z.d)}</text>`}
document.querySelectorAll('#iv-rng button').forEach(b=>b.onclick=()=>{ivR=+b.dataset.iv;document.querySelectorAll('#iv-rng button').forEach(x=>x.setAttribute('aria-pressed',x===b));drawIv()});
$('#iv-r').onclick=()=>refreshPx(true);
document.addEventListener('visibilitychange',()=>refreshPx());
function hKind(){const w=$('#h-kind').value==='watch';for(const e of document.querySelectorAll('.hown'))e.hidden=w;$('#h-inw').hidden=w||!$('#h-acct').value}
$('#h-kind').onchange=$('#h-acct').onchange=hKind;
$('#h-sym').addEventListener('input',()=>{$('#h-pxw').hidden=true;$('#h-px').value='';addErr('')});
let hBusy=false;
$('#f-hold').onsubmit=async e=>{e.preventDefault();if(hBusy)return;const sym=$('#h-sym').value.trim().toUpperCase(),w=$('#h-kind').value==='watch',n=+(+$('#h-sh').value||0).toFixed(6),per=+$('#h-cost').value||0,typed=+$('#h-px').value||0,id=$('#h-acct').value,inn=$('#h-in').checked;
 if(!SYM.test(sym))return addErr('Enter a ticker symbol, like AAPL.');if(!w&&!(n>0))return addErr('Enter how many shares you have.');
 if(w&&S.hold.some(h=>h.sym===sym&&(h.watch||h.sh>0)))return addErr(`${sym} is already on your list.`);
 const all=new Set(S.hold.filter(h=>h.watch||h.sh>0).map(h=>h.sym));if(!all.has(sym)&&all.size>=30)return addErr('The list holds up to 30 different stocks.');
 let q=null,why='';if(typed>0)q={p:typed,pc:typed,t:0};else{hBusy=true;addErr('Looking up the price…');try{q=(await fetchPx([sym]))[sym]||null;if(!q)why=`No price found for ${sym}. Check the symbol, or type its price.`}catch(x){const c=pxWhy(x);why=c==='setup'?'Automatic prices are not set up yet. Type its price for now.':PXE[c].split('. ')[0]+'. You can type its price for now.'}finally{hBusy=false}
  if(!key||!$('#add').open)return}
 if(!q){addErr(why);$('#h-pxw').hidden=false;return}
 await putQ({[sym]:q});const v=r2(n*q.p),a=S.acct.find(x=>x.id===id);let was=null,h;
 if(w)h={id:nid(),sym,watch:true,sh:0};
 else{const cash=a?Math.max(0,bal(a)-shares(id)):0,off=inn&&a?Math.min(v,r2(cash)):0;was=own().find(x=>x.sym===sym&&x.acct===id&&x.sh>0);
  h=was?{...was,sh:+(+was.sh+n).toFixed(6),base:r2((+was.base||0)+v),off:r2((+was.off||0)+off)}:{id:nid(),sym,acct:id,sh:n,base:v,off,in:inn&&!!a,since:today};
  if(was?was.cost!=null:per>0)h.cost=r2((was?+was.cost:0)+(per>0?n*per:v))}
 await put('hold',h);const seen=S.hold.find(x=>x.watch&&x.sym===sym);if(!w&&seen)await del('hold',seen.id,false);
 addErr('');$('#add').close();for(const i of ['sym','sh','cost','px'])$('#h-'+i).value='';$('#h-pxw').hidden=true;toast(w?`Watching ${sym}`:`${sym} added`,()=>was?put('hold',was):del('hold',h.id,false))};
/* a corrected count, cost or price, or a sale */
function holdEdit(o,v){if(!(v.sh>0))return 'Shares must be more than zero. To close it out, fill in the sale instead.';if(v.sell>v.sh)return `You only have ${shn(v.sh)} to sell.`;if(v.sell>0&&!(v.sellp>0))return 'Enter the price you sold at.';
 // a new count on the day it was added is a typing fix, so the balance stays; later it is real (reinvested dividends, a split), so the balance moves and what you paid does not
 const q=qt(o.sym),n={...o,sh:v.sh},k=v.sh/o.sh,fix=o.since===today,same=o.cost!=null&&v.cps===+(o.cost/o.sh).toFixed(4);
 if(fix){n.base=r2((+o.base||0)*k);if(o.in&&k!==1)n.off=r2((+o.off||0)+(v.sh-o.sh)*(q?q.p:0))}
 if(!(v.cps>0))delete n.cost;else if(!same||(fix&&k!==1))n.cost=r2(v.sh*v.cps);
 if(v.sell>0){const f=v.sell/n.sh,got=r2(v.sell*v.sellp);n.rg=r2((+n.rg||0)+got-(n.cost!=null?n.cost:n.base)*f);if(n.cost!=null)n.cost=r2(n.cost*(1-f));n.base=r2(n.base*(1-f));n.off=r2((+n.off||0)-got);n.sh=+(n.sh-v.sell).toFixed(6)}
 return n}
function showTo(){const c=$('#e-cat').value,L=S.acct.filter(isL),w=$('#e-tow'),s=$('#e-to');
 const md=!S.acct.length?null:c==='savings'||c==='invest'?'into':c==='xfer'?'xfer':L.length?'pay':null;w.hidden=!md;if(!md){s.value='';return}
 $('#e-tol').textContent=md==='into'?'Moves into':md==='xfer'?'To account':'Pays down (optional)';
 const list=md==='pay'?L:S.acct,def=md==='into'?(S.acct.find(a=>a.type===(c==='savings'?'savings':'invest'))||{}).id:'',v=s.value;
 setOpts(s,`<option value="">${md==='pay'?'Nothing':'Not tracked'}</option>`+list.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''));const same=s.dataset.c===c;s.dataset.c=c;const want=same&&v&&list.some(a=>a.id===v)?v:(def||'');if(s.value!==want)s.value=want}

/* tables */
let xf='all';
function drawX(){const q=$('#xq').value.trim().toLowerCase();const R=S.exp.filter(e=>inM(e.date)&&(xf==='all'||e.cat===xf)&&(!q||String(e.desc).toLowerCase().includes(q))).sort((a,b)=>b.date.localeCompare(a.date));
 setH($('#xt'),R.length?R.map(e=>{const ac=[aname(e.from),e.to?'→ '+aname(e.to):''].filter(Boolean).join(' ');
  return `<tr data-ed="exp:${esc(e.id)}"><td class="m">${dlab(e.date)}${e.rec?' ↻':''}</td><td class="a"><b>${esc(e.desc)}</b></td><td class="m">${cchip(e.cat)}</td><td class="m mute">${esc(ac)}</td><td class="r b"><b>${money(e.amt)}</b></td><td class="r z"><button class="x" data-del="exp:${esc(e.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`}).join(''):`<tr><td colspan="6" class="mute">No expenses${xf!=='all'||q?' match':''} this month.</td></tr>`);
 $('#x-tot').textContent=R.length?`${R.length} entries · ${money(sum(R,'amt'))} ·`:'';
 const h=[...new Set(S.exp.map(e=>e.desc))].slice(-60);$('#e-hist').innerHTML=h.map(d=>`<option value="${esc(d)}">`).join('')}
function drawP(M){const R=[...M.P].sort((a,b)=>b.date.localeCompare(a.date));
 setH($('#pt'),R.length?R.map(p=>`<tr data-ed="pay:${esc(p.id)}"><td class="m">${dlab(p.date)}${p.rec?' ↻':''}</td><td class="a"><b>${esc(p.src||'Paycheck')}</b></td><td class="r m"><span class="mo">Gross </span>${money(p.gross)}</td><td class="r m"><span class="mo">Taxes </span>${money(p.tax)}</td><td class="r b"><b>${money(p.net)}</b></td><td class="r m">${p.gross?(p.tax/p.gross*100).toFixed(1)+'%':'—'}</td><td class="m mute">${payNames(p)?'<span class="mo">→ </span>':''}${esc(payNames(p))}</td><td class="r z"><button class="x" data-del="pay:${esc(p.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`).join(''):`<tr><td colspan="8" class="mute">No paychecks logged this month.</td></tr>`);
 const Y=S.pay.filter(p=>p.date&&p.date.slice(0,4)===cur.slice(0,4)),g=sum(Y,'gross'),t=sum(Y,'tax');
 $('#p-ytd').textContent=Y.length?`${cur.slice(0,4)} so far: ${m0(g)} gross · ${m0(t)} taxes (${g?(t/g*100).toFixed(1):0}%) · ${m0(sum(Y,'net'))} take-home ·`:''}
const setH=(el,h)=>{if(el._h!==h){el._h=h;el.innerHTML=h}};
function drawO(){const keep={};document.querySelectorAll('#ot select').forEach(x=>keep[x.id]=x.value);const R=[...S.owed].sort((a,b)=>(a.paid?1:0)-(b.paid?1:0)||String(a.date).localeCompare(String(b.date)));const op=R.filter(o=>!o.paid);
 $('#o-tot').textContent=money(sum(op,'amt'));
 const old=op.filter(o=>o.date&&days(o.date)>30);$('#o-sub').textContent=op.length?`${op.length} open${old.length?` · ${old.length} older than 30 days`:''} · tap one to edit`:'Nobody owes you anything.';
 const A=S.acct.filter(a=>!isL(a)),dch=dflt(),opts=A.map(a=>`<option value="${esc(a.id)}"${a.id===dch?' selected':''}>${esc(a.name)}</option>`).join('');
 setH($('#ot'),R.length?R.map(o=>{const d=o.date?days(o.date):0;return `<tr class="${o.paid?'paid':''}" data-ed="owed:${esc(o.id)}"><td class="a"><b>${esc(o.who)}</b></td><td class="m">${esc(o.note)}</td><td class="r b"><b>${money(o.amt)}</b></td><td class="m">${o.paid?'':d<=0?'Today':d+' days'}</td><td class="w">${o.paid?`Repaid ${dlab(o.paidDate)}${o.to?' → '+esc(aname(o.to)):''}`:`<span style="display:inline-flex;gap:6px;flex-wrap:wrap">${A.length?`<select id="rto-${esc(o.id)}" aria-label="Deposit into">${opts}</select>`:''}<button data-rep="${esc(o.id)}">Mark repaid</button></span>`}</td><td class="r z"><button class="x" data-del="owed:${esc(o.id)}" aria-label="Delete">×</button></td><td class="br"></td></tr>`}).join(''):`<tr><td colspan="6" class="mute">Lent someone money? Tap Add IOU to track it.</td></tr>`);
 for(const [id,v] of Object.entries(keep)){const x=document.getElementById(id);if(x&&[...x.options].some(o=>o.value===v))x.value=v}}

/* overview: buckets at a glance, latest entries */
function drawOv(M){const T=tgt();
 setH($('#ov-b'),CATS.map(c=>{const v=M.by[c.k],t=tval(T,c.k,M.n),over=t>0&&v>t&&(c.k==='needs'||c.k==='wants');
  return `<div class="ob"><div><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span><b class="num${over?' neg':''}">${m0(v)}</b>${t?` <span class="mute">of ${m0(t)}</span>`:''}</span></div><div class="trk"><div class="f" style="background:${c.c};width:${t?Math.min(100,v/t*100):v?100:0}%"></div></div></div>`}).join(''));
 const R=[...M.P.map(p=>({k:'pay',id:p.id,d:p.date,n:p.src||'Paycheck',s:'Paycheck',a:'+'+money(p.net)})),...S.exp.filter(e=>inM(e.date)).map(e=>({k:'exp',id:e.id,d:e.date,n:e.desc,s:(CNA[e.cat]||CATS[0]).n,a:money(e.amt)}))].sort((x,y)=>y.d.localeCompare(x.d)).slice(0,6);
 setH($('#ov-r'),R.length?R.map(r=>`<div class="rc" data-ed="${r.k}:${esc(r.id)}"><span><b>${esc(r.n)}</b><small>${dlab(r.d)} · ${esc(r.s)}</small></span><span class="num">${r.a}</span></div>`).join(''):'<p class="mute">Nothing logged this month.</p>')}

/* first-time setup — balances, paycheck, targets. Nothing is saved until the end; locking discards the draft. */
const getSetup=()=>S.cfg.find(x=>x.id==='setup')||{},noData=()=>!S.acct.length&&!S.pay.length&&!S.exp.length&&!S.rec.length&&!S.owed.length;
const PERMO={weekly:52/12,biweekly:26/12,semi:2,monthly:1};
let su=null,suSeen=false;
const suTypes=t=>Object.entries(TY).map(([k,x])=>`<option value="${k}"${k===t?' selected':''}>${x[0]}</option>`).join('');
const suRow=(name,type)=>({id:nid(),name,type,bal:''});
function openSu(){suSeen=true;const d=pd(today);d.setDate(d.getDate()+((5-d.getDay()+7)%7||7));const T=tgt();
 su={step:1,ok:{},rows:[suRow('Checking','checking'),suRow('Savings','savings'),suRow('Credit card','credit')],pay:{vary:'1',adj:true,net:'',gross:'',freq:'biweekly',next:ymd(d),to:'',rows:[]},t:Object.fromEntries(CATS.map(c=>[c.k,T['m_'+c.k]==='amt'?0:+T[c.k]]))};
 drawSu();if(!$('#su').open)$('#su').showModal()}
const suFilled=()=>su.rows.filter(r=>String(r.bal).trim()!=='');
function suRead(){if(!su)return;
 if(su.step===1)for(const r of su.rows)for(const f of ['name','type','bal']){const e=document.getElementById(`su-${f}-${r.id}`);if(e)r[f]=e.value}
 if(su.step===2){for(const f of ['vary','net','gross','freq','next','to']){const e=$('#su-'+f);if(e)su.pay[f]=e.value}su.pay.adj=$('#su-adj').checked;su.pay.rows=SP.su.rows}
 if(su.step===3)for(const c of CATS)su.t[c.k]=Math.max(0,+$('#su-t-'+c.k).value||0)}
function drawSu(){const n=su.step,p=su.pay;$('#su-n').textContent=`Step ${n} of 3`;$('#su-st').dataset.l=n;$('#su-e').textContent='';
 $('#su-h').textContent=['','What do you have right now?','When do you get paid?','How do you want to split it?'][n];
 $('#su-p').textContent=['','Enter today’s balances, so your budget starts from real numbers. Leave any you don’t have blank. For cards and loans, enter what you owe.',p.vary?'On payday, the app asks how much came in. Nothing is logged until you answer.':'The same paycheck is added on its own every payday.','Pick a share of your take-home for each bucket. You can change these any time in Plan.'][n];
 $('#su-x').textContent=n===1?'Skip setup':'Finish now';$('#su-bk').hidden=n===1;$('#su-sk').hidden=n===1;$('#su-go').textContent=n===3?'Finish':'Continue';
 $('#su-b').innerHTML=n===1?su.rows.map(r=>`<div class="sur"><label>Account<input id="su-name-${r.id}" value="${esc(r.name)}" autocomplete="off"></label><label>Type<select id="su-type-${r.id}" data-su="type">${suTypes(r.type)}</select></label><label><span>${LIAB.has(r.type)?'You owe now':'Balance now'}</span><input id="su-bal-${r.id}" type="number" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(r.bal)}"></label><button type="button" class="x" data-su="rm" data-id="${r.id}" aria-label="Remove ${esc(r.name||'account')}">×</button></div>`).join('')+'<div class="row"><button type="button" data-su="add">Add another account</button><button type="button" class="sg" data-su="restore">I have a backup to restore</button></div>'
  :n===2?`<div class="edf"><label class="full">Amount<select id="su-vary"><option value="1"${p.vary?' selected':''}>It varies</option><option value=""${p.vary?'':' selected'}>Same every time</option></select></label><label${p.vary?' class="full"':''}>${p.vary?'Typical take-home (optional, a guess is fine)':'Take-home per check'}<input id="su-net" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00" value="${esc(p.net)}"></label>${p.vary?'':`<label>Before taxes (optional)<input id="su-gross" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00" value="${esc(p.gross)}"></label>`}<label>How often<select id="su-freq">${Object.entries(FREQ).map(([k,x])=>`<option value="${k}"${k===p.freq?' selected':''}>${x}</option>`).join('')}</select></label><label>Next payday<input id="su-next" type="date" min="${addD(today,1)}" value="${esc(p.next)}"></label><label class="full">Goes into<select id="su-to"><option value="">Not tracked</option>${(p.to&&suFilled().some(r=>r.id===p.to)?0:p.to=(suFilled().find(r=>r.type==='checking')||suFilled().find(r=>!LIAB.has(r.type))||{}).id||'',suFilled().filter(r=>!LIAB.has(r.type)).map(r=>`<option value="${r.id}"${r.id===p.to?' selected':''}>${esc(r.name||TY[r.type][0])}</option>`).join(''))}</select></label>${spBox('su')}<label class="ck"><input type="checkbox" id="su-adj"${p.adj?' checked':''}>Paid a day early when payday is a weekend or bank holiday</label></div>`
  :CATS.map(c=>`<div class="sut"><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span class="mute" id="su-a-${c.k}"></span><span class="pc">${stepper(`id="su-t-${c.k}" max="100" aria-label="${c.n}, percent of take-home" value="${su.t[c.k]}"`,c.n)}%</span></div>`).join('')+'<p id="su-sum" class="mute"></p>';
 if(n===2)spSet('su',p.rows);if(n===3)suSum();$('#su').scrollTop=0}
function suSum(){suRead();const t=CATS.reduce((s,c)=>s+su.t[c.k],0),m=su.ok[2]?(+su.pay.net||0)*PERMO[su.pay.freq]:0;
 for(const c of CATS)$('#su-a-'+c.k).textContent=m?`about ${m0(m*su.t[c.k]/100)} a month`:'';
 const e=$('#su-sum');e.textContent=t===100?'Adds up to 100%.':`Adds up to ${t}% — ${t<100?`${r2(100-t)}% left to place`:`${r2(t-100)}% too much`}.`;e.className=t===100?'mute':'neg'}
$('#su-b').addEventListener('input',()=>{if(su&&su.step===3)suSum()});
$('#su-b').addEventListener('change',e=>{if(su&&e.target.id==='su-vary'){suRead();drawSu();return}if(su&&e.target.dataset.su==='type')e.target.closest('.sur').querySelectorAll('label span')[0].textContent=LIAB.has(e.target.value)?'You owe now':'Balance now'});
$('#su-b').addEventListener('click',e=>{const b=e.target.closest('button[data-su]');if(!b)return;suRead();
 if(b.dataset.su==='add'){su.rows.push(suRow('','checking'));drawSu();$(`#su-name-${su.rows[su.rows.length-1].id}`).focus()}
 else if(b.dataset.su==='rm'){su.rows=su.rows.filter(r=>r.id!==b.dataset.id);drawSu()}
 else{closeSu();$('#bkb').click()}});
function suBad(){suRead();const p=su.pay;
 if(su.step===1)return suFilled().length?'':'Enter at least one balance, or skip setup for now.';
 if(su.step===2)return !p.vary&&!(+p.net>0)?'Enter your take-home amount, or skip this step.':!p.vary&&+p.gross&&+p.gross<+p.net?'Before taxes should be more than take-home.':!p.next||p.next<=today?'Pick a date after today — today’s balances already include past paychecks.':spBad('su',+p.net||0);
 return CATS.reduce((s,c)=>s+su.t[c.k],0)===100?'':'The four shares need to add up to 100%.'}
$('#su-go').onclick=()=>{const m=suBad();if(m)return $('#su-e').textContent=m;su.ok[su.step]=true;if(su.step===3)return suDone();su.step++;drawSu()};
$('#su-bk').onclick=()=>{suRead();su.step--;drawSu()};
$('#su-sk').onclick=()=>{su.ok[su.step]=false;if(su.step===3)return suDone();su.step++;drawSu()};
$('#su-x').onclick=()=>suDone();
$('#su').addEventListener('cancel',e=>e.preventDefault());
function closeSu(){su=null;$('#su-b').innerHTML='';if($('#su').open)$('#su').close()}
async function suDone(){if(!su)return;const d=su,split=d.ok[2]?spOut('su'):[];if(d.step===1)d.ok={};closeSu();
 if(d.ok[1])for(const r of d.rows)if(String(r.bal).trim()!=='')await put('acct',{id:r.id,name:r.name.trim()||TY[r.type][0],type:r.type,open:r2(+r.bal||0)});
 if(d.ok[2]){const p=d.pay,net=r2(+p.net||0),g=p.vary?0:r2(+p.gross||0);await put('rec',{id:nid(),kind:'pay',freq:p.freq,start:p.next,day:+p.next.slice(8),t:{src:'Paycheck',gross:g||net,tax:g?r2(g-net):0,net,to:p.to,...(split.length?{split}:{})},...(p.vary?{vary:true}:{}),adj:p.adj,active:true})}
 if(d.ok[3]){const T={...tgt(),...d.t,id:'targets'};for(const c of CATS)T['m_'+c.k]='pct';await put('cfg',T)}
 await setCfg({done:today});if(!key)return;location.hash='#/overview';
 if(d.ok[1]){toast('Your budget is ready');if(!getSetup().tour)setTimeout(()=>{if(key)startTour()},500)}}

/* starter checklist */
function drawChk(){const st=getSetup(),on=key&&ready(),empty=noData();
 const I=[['acct','Add your accounts',S.acct.length],['pay','Set up your paycheck',S.pay.length||S.rec.some(r=>r.kind==='pay')],['plan','Choose your targets',S.cfg.some(x=>x.id==='targets')],['exp','Log your first expense',S.exp.length],['bk','Save a backup',st.backup]],n=I.filter(x=>x[2]).length;
 $('#chk').hidden=!(on&&(empty||(!st.hide&&n<I.length)));$('#chk-n').textContent=`${n} of ${I.length} done`;$('#chk-hide').hidden=empty;$('#empty').classList.toggle('show',!!on&&empty);
 setH($('#chk-l'),I.map(([k,t,d])=>`<button data-chk="${k}"${d?' disabled':''}><i aria-hidden="true">${d?'✓':''}</i><span>${t}${d?'<span class="vh"> — done</span>':''}</span></button>`).join(''));
 if(on&&empty&&!st.done&&!suSeen){suSeen=true;setTimeout(()=>{if(key&&noData()&&!getSetup().done)openSu()},0)}
 else if(su&&(!empty||st.done))closeSu()}
$('#chk-l').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.chk;if(k==='acct')noData()?openSu():openAdd('acct');else if(k==='plan')location.hash='#/plan';else if(k==='bk')$('#bkb').click();else openAdd(k)};
$('#chk-hide').onclick=()=>{setCfg({hide:true});toast('Checklist hidden',()=>setCfg({hide:false}))};
$('#chk-tour').onclick=$('#me-tour').onclick=()=>startTour();

/* tour — points at the real buttons, one at a time */
const TOUR=[['#k-nw','Your whole picture','Everything you own minus what you owe. It moves on its own as you log things.'],['#nv-add','Log it here','Expenses, paychecks, money you lent and new accounts. Bills can repeat, so you only enter them once.'],['[data-go=activity]','See and fix entries','Every expense and paycheck. Tap one to edit it.'],['[data-go=plan]','Stay on target','How much is left in each bucket this month, and your trends.'],['#meb','Your account','Backups, auto-lock and your passphrase. Save a backup once a month.']];
let tr=0;
function startTour(){location.hash='#/overview';go();tr=0;if(!$('#tour').open)$('#tour').showModal();drawTour()}
function drawTour(){const [s,h,t]=TOUR[tr];if(tr===0)$(s).scrollIntoView({block:'center'});const r=$(s).getBoundingClientRect(),c=$('#tour-c'),sp=$('#tour-s'),g=6,W=innerWidth,H=innerHeight;
 $('#tour-h').textContent=h;$('#tour-t').textContent=t;$('#tour-n').textContent=`${tr+1} of ${TOUR.length}`;$('#tour-go').textContent=tr===TOUR.length-1?'Done':'Next';$('#tour-bk').hidden=!tr;
 Object.assign(sp.style,{left:r.left-g+'px',top:r.top-g+'px',width:r.width+2*g+'px',height:r.height+2*g+'px'});
 const cw=c.offsetWidth,ch=c.offsetHeight,below=r.top+r.height/2<H/2;c.style.left=Math.max(12,Math.min(W-cw-12,r.left+r.width/2-cw/2))+'px';c.style.top=Math.max(12,Math.min(H-ch-12,below?r.bottom+18:r.top-ch-18))+'px'}
$('#tour-go').onclick=()=>{if(tr===TOUR.length-1)return $('#tour').close();tr++;drawTour()};
$('#tour-bk').onclick=()=>{tr--;drawTour()};$('#tour-x').onclick=()=>$('#tour').close();
$('#tour').addEventListener('close',()=>{if(key&&!getSetup().tour)setCfg({tour:today})});
addEventListener('resize',()=>{if($('#tour').open)drawTour()});

/* views — one tab at a time; the address (#/plan) remembers which, so Back works */
const VIEWS=['overview','activity','plan','invest','accounts','me'];
function go(){const v=location.hash.slice(2),n=VIEWS.includes(v)?v:'overview';
 for(const e of document.querySelectorAll('[data-v]'))e.hidden=e.dataset.v!==n;
 for(const e of document.querySelectorAll('[data-go]'))if(e.dataset.go===n)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current');
 $('#mon').hidden=n==='me'||n==='invest';if(n==='invest')drawIv();scrollTo(0,0)}
addEventListener('hashchange',go);
function showList(s){for(const b of document.querySelectorAll('#av button')){b.setAttribute('aria-pressed',b.dataset.s===s);$('#'+b.dataset.s).hidden=b.dataset.s!==s}}
$('#av').onclick=e=>{const b=e.target.closest('button');if(b)showList(b.dataset.s)};
function openAdd(t){document.querySelector(`.tabs button[data-t="${t}"]`).click();const d=$('#add');if(!d.open)d.showModal();if(matchMedia('(pointer:fine)').matches)$({exp:'#e-desc',pay:'#p-src',owed:'#o-who',acct:'#a-name',hold:'#h-sym'}[t]).focus()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-add]');if(b)openAdd(b.dataset.add)});
$('#add-x').onclick=()=>$('#add').close();$('#add').addEventListener('mousedown',e=>{if(e.target===$('#add')){const r=$('#add').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('#add').close()}});
const addErr=m=>{$('#add-e').textContent=m};

function render(){tick();const [y,m]=cur.split('-');$('#mlabel').innerHTML=`${MN[+m-1]} <span class="yl">${y}</span><span class="ys">’${y.slice(2)}</span>`;const M=month();
 $('#k-net').textContent=m0(M.n);$('#k-sp').textContent=m0(M.sp);const lf=M.n-M.sp,kl=$('#k-left');kl.textContent=(lf<0?'−':'')+m0(Math.abs(lf));kl.className='num'+(lf<0?' neg':'');
 $('#k-rate').textContent=M.n?Math.round((M.by.savings+M.by.invest)/M.n*100)+'%':'—';
 drawAc();drawSk();drawBk(M);drawTr();drawX();drawP(M);drawO();drawRec();drawPd();drawIv();drawOv(M);drawChk();const sb=S.cfg.find(x=>x.id==='setup');$('#me-bk').textContent=`One encrypted file with everything in it. ${sb&&sb.backup?`Last backup: ${dlab(sb.backup)}, ${sb.backup.slice(0,4)}.`:'You have not made one yet.'}`;
 if(key&&!recBusy&&ready())setTimeout(runRec,0);if(key&&ready()&&S.hold.length)setTimeout(()=>{snapDay();refreshPx()},0)}

/* forms */
for(const id of ['#e-date','#p-date','#o-date'])$(id).value=today;
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.tabs button').forEach(x=>x.setAttribute('aria-selected',x===b));addErr('');document.querySelectorAll('.frm').forEach(f=>f.classList.toggle('on',f.id==='f-'+b.dataset.t))});
let catTouched=false;
for(const id of ['#e-from','#e-to','#p-to'])$(id).addEventListener('change',e=>e.target.dataset.t=1);
$('#e-cat').onchange=()=>{catTouched=true;showTo()};
$('#a-type').onchange=()=>{$('#a-bl').textContent=LIAB.has($('#a-type').value)?'Amount owed now':'Current balance'};
$('#e-desc').oninput=()=>{const d=$('#e-desc').value.trim(),h=$('#e-hint');if(!d){h.textContent='';return}
 const past=[...S.exp].reverse().find(e=>String(e.desc).toLowerCase()===d.toLowerCase());let cat,why;
 if(past){cat=past.cat;why='matched your past entry';if(!$('#e-amt').value)$('#e-amt').value=past.amt;if(past.from)$('#e-from').value=past.from}
 else for(const [re,c] of RULES){const m=d.match(re);if(m){cat=c;why=`keyword “${m[0]}”`;break}}
 if(cat&&!catTouched){$('#e-cat').value=cat;showTo();if(past&&past.to)$('#e-to').value=past.to;h.innerHTML=`Auto-sorted into <b>${CNA[cat].n}</b> — ${esc(why)}`}else if(!cat)h.textContent=''};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function addRule(kind,freq,start,t,more){const r={id:nid(),kind,freq,start,day:+start.slice(8),t,active:true,...more};
 if(more&&start<=today){await put('pay',{...t,...(t.split?{split:splitOf(t.split,t.net)}:{}),id:`r${r.id}_${start.replace(/-/g,'')}`,date:start,rec:r.id});r.last=start} // the check just entered counts as typed; the rule covers the ones after it
 await put('rec',r);for(let i=0;i<50&&recBusy;i++)await sleep(100);await runRec();const nx=payday(r,recNext(S.rec.find(x=>x.id===r.id)||r));return nx}
$('#f-exp').onsubmit=async e=>{e.preventDefault();const amt=+$('#e-amt').value,desc=$('#e-desc').value.trim();if(!desc||!(amt>0))return addErr('Add a description and an amount');
 const cat=$('#e-cat').value,date=$('#e-date').value||today,t={desc,amt,cat,from:$('#e-from').value,to:$('#e-tow').hidden?'':$('#e-to').value},rep=$('#e-rep').value;addErr('');$('#add').close();
 $('#e-desc').value='';$('#e-amt').value='';$('#e-hint').textContent='';catTouched=false;$('#e-rep').value='';$('#e-to').dataset.c='';
 if(rep){const nx=await addRule('exp',rep,date,t);toast(`${desc} repeats ${FREQ[rep].toLowerCase()}${nx?' — next '+dlab(nx):''}`)}
 else{put('exp',{id:nid(),date,...t});toast(`Added ${money(amt)} to ${CNA[cat].n}`)}};
let last='net';const pv=id=>+$(id).value||0,r2=n=>Math.round(n*100)/100;
$('#p-rep').addEventListener('change',()=>{$('#p-rx').hidden=!$('#p-rep').value});
function payHint(){spNote('p');const g=pv('#p-gross'),t=pv('#p-tax'),n=pv('#p-net'),T=tgt();if(!g&&!n){$('#p-hint').textContent='Enter gross plus either taxes or take-home — the other fills itself.';return}
 $('#p-hint').innerHTML=`${g?`Effective rate <b>${(t/g*100).toFixed(1)}%</b> · `:''}Targets from this check: `+CATS.map(c=>T['m_'+c.k]==='amt'?`${c.n} ${m0(T[c.k])}/mo flat`:`${c.n} ${m0(n*(+T[c.k]||0)/100)}`).join(' · ')}
$('#p-gross').oninput=()=>{const g=pv('#p-gross');if(last==='net'&&$('#p-net').value)$('#p-tax').value=r2(g-pv('#p-net'));else if($('#p-tax').value)$('#p-net').value=r2(g-pv('#p-tax'));payHint()};
$('#p-tax').oninput=()=>{last='tax';$('#p-net').value=r2(pv('#p-gross')-pv('#p-tax'));payHint()};
$('#p-net').oninput=()=>{last='net';if($('#p-gross').value)$('#p-tax').value=r2(pv('#p-gross')-pv('#p-net'));payHint()};
$('#p-last').onclick=()=>{const p=[...S.pay].sort((a,b)=>a.date.localeCompare(b.date)).pop();if(!p)return addErr('No paycheck logged yet');$('#p-src').value=p.src||'';$('#p-gross').value=p.gross;$('#p-tax').value=p.tax;$('#p-net').value=p.net;if(p.to)$('#p-to').value=p.to;spSet('p',spFrom(p.split));payHint()};
$('#f-pay').onsubmit=async e=>{e.preventDefault();const g=pv('#p-gross'),t=pv('#p-tax'),n=pv('#p-net');if(!(n>0))return addErr('Add at least a take-home amount');const no=spBad('p',n);if(no)return addErr(no);
 const date=$('#p-date').value||today,sp=spOut('p'),rep=$('#p-rep').value,tm={src:$('#p-src').value.trim(),gross:g||n,tax:g?t:0,net:n,to:$('#p-to').value,...(sp.length?{split:rep?sp:splitOf(sp,n)}:{})},more={adj:$('#p-adj').checked,...($('#p-vary').checked?{vary:true}:{})};addErr('');$('#add').close();
 for(const i of ['#p-gross','#p-tax','#p-net'])$(i).value='';$('#p-rep').value='';$('#p-rx').hidden=true;$('#p-vary').checked=false;spSet('p',[]);payHint();
 if(rep){const nx=await addRule('pay',rep,date,tm,more);toast(`Paycheck repeats ${FREQ[rep].toLowerCase()}${nx?' — next '+dlab(nx):''}`)}
 else{put('pay',{id:nid(),date,...tm});toast(`Paycheck added · ${money(n)} take-home`)}};
$('#f-owed').onsubmit=e=>{e.preventDefault();const who=$('#o-who').value.trim(),amt=+$('#o-amt').value;if(!who||!(amt>0))return addErr('Add a name and an amount');
 put('owed',{id:nid(),who,amt,date:$('#o-date').value||today,note:$('#o-note').value.trim(),paid:false});addErr('');$('#add').close();$('#o-who').value=$('#o-amt').value=$('#o-note').value='';toast(`${who} owes you ${money(amt)}`)};
$('#f-acct').onsubmit=e=>{e.preventDefault();const name=$('#a-name').value.trim();if(!name)return addErr('Name the account');
 put('acct',{id:nid(),name,type:$('#a-type').value,open:+$('#a-bal').value||0});addErr('');$('#add').close();$('#a-name').value=$('#a-bal').value='';toast(`${name} added`)};

/* edit dialog */
const FL={date:['Date','date'],desc:['Description','text',1],amt:['Amount','num'],cat:['Bucket','cat'],from:['Paid from','acct',1],to:['Moves into or pays down','acct',1],src:['Source','text',1],gross:['Gross','num'],tax:['Taxes + deductions','num'],net:['Take-home','num'],
 who:['Who','text'],note:['For','text'],paid:['Paid back','check'],paidDate:['Paid back on','date'],name:['Name','text',1],type:['Type','type'],bal:['Balance right now','num'],freq:['Repeats','freq'],next:['Next date','date'],active:['Active — keep logging this','check'],sh:['Shares','any'],cps:['Paid per share','any'],pnow:['Price now','any',1],sell:['Sell this many','any'],sellp:['Sale price','any'],split:['','split'],vary:['The amount varies — ask me each payday','check'],adj:['Paid a day early before weekends and bank holidays','check']};
const SPEC={exp:['date','desc','amt','cat','from','to'],pay:['date','src','gross','tax','net','to','split'],owed:['who','amt','date','note','paid','paidDate','to'],acct:['name','type','bal'],hold:['sh','cps','pnow','sell','sellp'],recexp:['desc','amt','cat','from','to','freq','next','active'],recpay:['src','gross','tax','net','to','split','freq','next','vary','adj','active']};
const TTL={exp:'Edit expense',pay:'Edit paycheck',owed:'Edit IOU',acct:'Edit account',hold:'Edit shares',rec:'Edit repeating entry'};
let ed=null;
function fieldHTML(f,v){const [lab,t,full]=FL[f],id='ed-'+f,opt=(o,l)=>`<option value="${esc(o)}"${String(v??'')===String(o)?' selected':''}>${esc(l)}</option>`;
 if(t==='split')return spBox('ed');
 if(t==='check')return `<label class="ck"><input type="checkbox" id="${id}"${v?' checked':''}>${lab}</label>`;
 let inp;if(t==='cat')inp=`<select id="${id}">${Object.values(CNA).map(c=>opt(c.k,c.k==='xfer'?'Transfer / card payment':c.n)).join('')}</select>`;
 else if(t==='acct')inp=`<select id="${id}">${opt('','Not tracked')}${S.acct.map(a=>opt(a.id,a.name)).join('')}</select>`;
 else if(t==='type')inp=`<select id="${id}">${Object.entries(TY).map(([k,x])=>opt(k,x[0])).join('')}</select>`;
 else if(t==='freq')inp=`<select id="${id}">${Object.entries(FREQ).map(([k,x])=>opt(k,x)).join('')}</select>`;
 else inp=`<input id="${id}" type="${t==='num'||t==='any'?'number':t}"${t==='num'?' step="0.01" inputmode="decimal"':t==='any'?' step="any" min="0" inputmode="decimal"':''} value="${esc(v??'')}">`;
 return `<label${full?' class="full"':''}>${lab}${inp}</label>`}
function openEd(k,id){const o=S[k].find(x=>x.id===id);if(!o)return;const sk=k==='rec'?'rec'+(o.kind==='pay'?'pay':'exp'):k,fields=SPEC[sk];
 const src=k==='rec'?{...o.t,freq:o.freq,active:o.active!==false,next:recNext(o),vary:!!o.vary,adj:!!o.adj}:k==='acct'?{...o,bal:r2(bal(o))}:k==='hold'?{sh:shn(o.sh),cps:o.cost!=null?+(o.cost/o.sh).toFixed(4):'',pnow:(qt(o.sym)||{}).p||'',sell:'',sellp:(qt(o.sym)||{}).p||''}:o;
 ed={k,id,o,fields};$('#ed-t').textContent=k==='hold'?o.sym:TTL[k];$('#ed-e').textContent='';$('#ed-d').textContent='Delete';
 $('#ed-f').innerHTML=fields.map(f=>fieldHTML(f,src[f])).join('');if(fields.includes('split'))spSet('ed',spFrom(src.split));
 $('#ed-n').textContent=k==='hold'?`${aname(o.acct)?`Money from a sale stays in ${aname(o.acct)} as cash. `:''}Bought more? Use Add stock with the same symbol. Change the share count here for reinvested dividends or a split.`:k==='acct'?(isL(o)?'Set what you owe right now; past entries stay as they are.':'Set the actual balance right now, for interest, market moves or anything you did not log. Past entries stay as they are.'):k==='rec'?'Changes apply from the next date on; entries already logged stay as they are. A next date in the past logs the missed ones.':o.rec?'This was logged by a repeating entry — edits change only this one.':'';
 if(k==='pay'||sk==='recpay'){const up=()=>{$('#ed-net').value=r2((+$('#ed-gross').value||0)-(+$('#ed-tax').value||0));spNote('ed')};$('#ed-gross').oninput=up;$('#ed-tax').oninput=up}
 if(k==='acct'){const ty=$('#ed-type'),lb=ty.closest('.edf').querySelectorAll('label')[2];const f=()=>lb.firstChild.textContent=LIAB.has(ty.value)?'Amount owed right now':'Balance right now';ty.onchange=f;f()}
 $('#ed').showModal()}
$('#ed-c').onclick=()=>$('#ed').close();
$('#ed-s').onclick=()=>{if(!ed)return;const {k,o,fields}=ed,v={};
 const hasSp=fields.includes('split'),sp=hasSp?spOut('ed'):[],no=hasSp?spBad('ed',+$('#ed-net').value||0):'';if(no)return $('#ed-e').textContent=no;
 for(const f of fields){const el=$('#ed-'+f),t=FL[f][1];if(t==='split')continue;v[f]=t==='check'?el.checked:t==='num'?r2(+el.value||0):t==='any'?+(+el.value||0).toFixed(6):el.value.trim()}
 let n;
 if(k==='exp'){if(!v.desc||!(v.amt>0))return $('#ed-e').textContent='Add a description and an amount.';n={...o,...v}}
 else if(k==='pay'){if(!(v.net>0))return $('#ed-e').textContent='Take-home must be more than zero.';n={...o,...v};delete n.split;if(sp.length)n.split=splitOf(sp,v.net)}
 else if(k==='owed'){if(!v.who||!(v.amt>0))return $('#ed-e').textContent='Add a name and an amount.';n={...o,...v};if(n.paid&&!n.paidDate)n.paidDate=today;if(!n.paid){delete n.paidDate}}
 else if(k==='hold'){n=holdEdit(o,v);if(typeof n==='string')return $('#ed-e').textContent=n;const q=qt(o.sym);if(v.pnow>0&&v.pnow!==(q&&q.p))putQ({[o.sym]:{p:v.pnow,pc:v.pnow,t:0}})}
 else if(k==='acct'){n={...o,name:v.name||o.name,type:v.type};n.open=r2(v.bal-bal({...n,open:0}))}
 else{const {freq,active,next,vary,adj,...t}=v;if(o.kind!=='pay'&&(!t.desc||!(t.amt>0)))return $('#ed-e').textContent='Add a description and an amount.';if(o.kind==='pay'&&!vary&&!(t.net>0))return $('#ed-e').textContent='Take-home must be more than zero.';
  n={...o,t:{...o.t,...t},active,freq};if(o.kind==='pay'){n.vary=vary;n.adj=adj;delete n.t.split;if(sp.length)n.t.split=sp}const nx=next||recNext(o)||today;if(freq!==o.freq||nx!==recNext(o)){n.start=nx;n.day=+nx.slice(8);n.last=addD(nx,-1)}}
 put(k,n);$('#ed').close();toast('Saved',()=>put(k,o))};
let edArm=0;$('#ed-d').onclick=()=>{if(!ed)return;if(Date.now()-edArm>4000){edArm=Date.now();$('#ed-d').textContent=ed.k==='acct'?'Tap again — entries keep their history':'Tap again to delete';return}
 edArm=0;del(ed.k,ed.id);$('#ed').close()};

/* row actions */
document.addEventListener('click',e=>{
 const sg=e.target.closest('.seg button');if(sg)return setUnits(sg.dataset.m==='amt');
 const t=e.target.closest('[data-del],[data-rep],[data-tog]');
 if(t){if(t.dataset.del){const [k,id]=t.dataset.del.split(':');del(k,id)}
  else if(t.dataset.tog){const r=S.rec.find(x=>x.id===t.dataset.tog);if(r){const on=r.active===false,n={...r,active:on};if(on){const L=r.last||addD(r.start,-1);if(L<today)n.last=today}put('rec',n);toast(on?`Resumed — next ${dlab(recNext(n))||'soon'}`:'Paused — nothing will be logged until you resume')}}
  else{const o=S.owed.find(x=>x.id===t.dataset.rep);if(!o)return;const s=document.getElementById('rto-'+o.id);put('owed',{...o,paid:true,paidDate:today,to:s?s.value:''});toast(`${o.who} paid you back ${money(o.amt)}`,()=>put('owed',{...o}))}
  return}
 const r=e.target.closest('[data-ed]');if(r&&(r.tagName==='BUTTON'||!e.target.closest('button,select,input,a'))){const [k,id]=r.dataset.ed.split(':');openEd(k,id)}});
$('#prev').onclick=()=>{cur=mAdd(cur,-1);render()};
$('#next').onclick=()=>{cur=mAdd(cur,1);render()};
document.querySelectorAll('#xf button').forEach(b=>b.onclick=()=>{xf=b.dataset.f;document.querySelectorAll('#xf button').forEach(x=>x.setAttribute('aria-pressed',x===b));drawX()});
$('#xq').oninput=()=>drawX();
let tt;function toast(msg,undo){const t=$('#toast');t.innerHTML=`<span>${esc(msg)}</span>`+(undo?'<button id="undo">Undo</button>':'');if(t.showPopover){try{t.hidePopover()}catch(e){}t.showPopover()}t.classList.add('show');if(undo)$('#undo').onclick=()=>{undo();t.classList.remove('show')};clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),5000)}
let armed=0;$('#clear').onclick=async()=>{if(Date.now()-armed>4000){armed=Date.now();$('#clear').textContent='Tap again to erase everything';setTimeout(()=>$('#clear').textContent='Clear all data',4000);return}
 armed=0;$('#clear').textContent='Clear all data';for(const k of ['rec','exp','pay','owed','hold','mkt','acct'])for(const o of [...S[k]])await del(k,o.id,false);toast('All entries cleared')};

/* sample */
$('#sample').onclick=async()=>{$('#sample').disabled=true;const pm=mAdd(cur,-1),td=cur===today.slice(0,7)?nd.getDate():28,D=(mo,n)=>`${mo}-${pad(Math.min(n,mo===cur?td:28))}`;
 const A=[['Everyday checking','checking',2400],['Bills checking','checking',2200],['High-yield savings','savings',8200],['Brokerage','invest',14500],['Roth IRA','invest',6100],['Rewards card','credit',0],['Car loan','loan',9800]].map(([name,type,open])=>({id:nid(),name,type,open}));
 for(const a of A)await put('acct',a);
 for(const mo of [pm,cur])for(const d of [1,15]){if(mo===cur&&td<d)continue;await put('pay',{id:nid(),date:`${mo}-${pad(d)}`,src:'Employer payroll',gross:3100,tax:742.6,net:2357.4,to:A[d===1?0:1].id})}
 const X=[['Rent',1350,'needs',1,-1,1],['Wegmans groceries',164.2,'needs',5,-1,4],['RG&E electric',96.4,'needs',1,-1,6],['Phone bill',65,'needs',1,-1,8],['Car loan payment',310,'needs',1,6,10],['Gas',48,'needs',5,-1,12],['Dinner out',72.8,'wants',5,-1,7],['Concert tickets',120,'wants',5,-1,9],['Coffee',23.5,'wants',0,-1,11],['Credit card payment',380,'xfer',0,5,14],['Transfer to HYSA',400,'savings',0,2,2],['Roth IRA contribution',300,'invest',0,4,2],['Brokerage auto-invest',200,'invest',0,3,16]];
 for(const mo of [pm,cur])for(const [desc,amt,cat,f,t,d] of X)await put('exp',{id:nid(),date:D(mo,d),desc,amt,cat,from:A[f].id,to:t<0?'':A[t].id});
 await put('rec',{id:nid(),kind:'exp',freq:'monthly',start:`${pm}-03`,day:3,t:{desc:'Netflix',amt:15.49,cat:'wants',from:A[5].id,to:''},active:true});
 for(const o of [{who:'Marcus',amt:60,date:D(cur,5),note:'Concert ticket',paid:false},{who:'Jess',amt:35,date:D(pm,20),note:'Dinner split',paid:false},{who:'Sam',amt:200,date:D(pm,2),note:'Moving truck',paid:true,paidDate:D(pm,18),to:A[0].id}])await put('owed',{id:nid(),...o});
 await runRec();$('#sample').disabled=false;toast('Sample data loaded — clear it any time in My account')};

for(const f of document.querySelectorAll('form.frm,#lk-f,#au-f')){const h=f.onsubmit;if(!h)continue;const run=()=>h({preventDefault(){}});f.onsubmit=e=>e.preventDefault();
 const b=f.querySelector('button[type=submit],button:not([type])');if(b){b.type='button';b.addEventListener('click',run)}
 f.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type!=='checkbox'){e.preventDefault();run()}})}
const ro=new ResizeObserver(()=>{drawSk();drawTr();drawIv()});ro.observe($('#sk'));ro.observe($('#tr-nw'));ro.observe($('#iv-cw'));
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js').catch(()=>{});
boot();
setInterval(()=>{const t=today;tick();if(t!==today)render();else refreshPx()},60000);
}
