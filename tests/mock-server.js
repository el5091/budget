// Stand-in for Supabase: accounts + one records table, server clock decides order.
import http from 'node:http';let quotes={},stocks={},market={};const looked=[];const searched=[];const asked=[],users={},codes={},rows=new Map();let seq=0,people=0,room=Infinity,oneCode=false,longest=Infinity;
const stamp=()=>{const d=new Date();seq=(seq+1)%1000;return d.toISOString().replace('Z','').slice(0,23)+String(seq).padStart(3,'0')+'+00:00'};
// Postgres jsonb hands keys back shortest first, not in the order they were sent
const CODE=()=>String(Math.floor(1e5+Math.random()*9e5)),find=uid=>Object.keys(users).find(e=>users[e].uid===uid);
// a password change ends every other session, like Supabase
const who=j=>{const e=find(j.uid);return e&&users[e].sessions.has(j.sid)?e:null},enter=(e,how)=>{const sid=CODE()+CODE();users[e].sessions.add(sid);return{uid:users[e].uid,email:e,sid,how}};
const jsonb=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort((a,b)=>a.length-b.length||(a<b?-1:1)).map(k=>[k,jsonb(v[k])])):v;
http.createServer((q,s)=>{s.setHeader('access-control-allow-origin','*');s.setHeader('access-control-allow-headers','*');s.setHeader('access-control-allow-methods','*');
 if(q.method==='OPTIONS'){s.end();return}let b='';q.on('data',c=>b+=c);q.on('end',()=>{const u=new URL(q.url,'http://x'),j=b?JSON.parse(b):{},send=(o,c=200)=>{s.writeHead(c,{'content-type':'application/json'});s.end(JSON.stringify(o))};
  if(u.pathname==='/signup'){if(users[j.email])return send({error:'User already registered'},400);users[j.email]={pw:j.pw,uid:'u'+people++,sessions:new Set()};return send(enter(j.email,'password'))}
  if(u.pathname==='/signin'){const x=users[j.email];if(!x||x.pw!==j.pw)return send({error:'Invalid login credentials'},400);return send(enter(j.email,'password'))}
  if(u.pathname==='/onecode'){oneCode=j.on;return send({ok:1})}
  if(u.pathname==='/longest'){longest=j.of??Infinity;return send({ok:1})}
  if(u.pathname==='/me'){const e=who(j);return e?send({uid:j.uid,email:e}):send({error:'signed out'},401)}
  if(u.pathname==='/invite'){users[j.email]={pw:null,uid:'u'+people++,sessions:new Set()};codes[j.email]={code:CODE(),type:'invite'};return send({ok:1})}
  if(u.pathname==='/recover'){if(users[j.email])codes[j.email]={code:CODE(),type:'reset'};return send({ok:1})}
  if(u.pathname==='/codes')return send(codes);
  if(u.pathname==='/room'){room=j.room??Infinity;return send({ok:1})}
  if(u.pathname==='/verify'){const c=codes[j.email];if(!c||c.code!==j.code||c.type!==j.type)return send({error:'Token has expired or is invalid'},403);delete codes[j.email];
   if(j.type!=='change')return send(enter(j.email,'otp'));
   const from=c.from,x=users[from];x.accepted=(x.accepted||0)+1;if(x.accepted<2&&!oneCode)return send({waiting:1});delete x.accepted;delete users[from];users[c.to]=x;return send(enter(c.to,'otp'))}
  // tests plant rows without a session; the app always names its own
  if(['/password','/email','/delete','/upsert'].includes(u.pathname)&&!(u.pathname==='/upsert'&&!('sid' in j))&&!who(j))return send({error:'signed out'},401);
  if(u.pathname==='/password'){const x=users[who(j)];if(x.pw===j.pw)return send({error:'New password should be different from the old password.'},422);x.pw=j.pw;x.sessions=new Set([j.sid]);return send({ok:1})}
  if(u.pathname==='/email'){const from=who(j);if(users[j.to])return send({error:'A user with this email address has already been registered'},422);for(const e of [from,j.to])codes[e]={code:CODE(),type:'change',from,to:j.to};return send({ok:1})}
  if(u.pathname==='/delete'){if(j.how!=='password')return send({error:'sign_in_again'},400);const e=who(j);for(const[k,r]of rows)if(r.uid===j.uid)rows.delete(k);delete users[e];return send({ok:1})}
  if(u.pathname==='/upsert'){if(j.rows.some(r=>JSON.stringify(r).length>longest))return send({error:'violates check constraint "records_size"'},400);if([...rows.values()].filter(r=>r.uid===j.uid).length+j.rows.length>room)return send({error:'storage_full'},400);for(const r of j.rows)rows.set(j.uid+'|'+r.coll+'|'+r.id,{uid:j.uid,coll:r.coll,id:r.id,data:jsonb(r.data),deleted:r.deleted,updated_at:stamp()});return send({ok:1})}
  if(u.pathname==='/pull'){const uid=u.searchParams.get('uid'),since=u.searchParams.get('since')||'';if(!who({uid,sid:u.searchParams.get('sid')}))return send({error:'signed out'},401);return send([...rows.values()].filter(r=>r.uid===uid&&r.updated_at>=since).sort((a,b)=>a.updated_at<b.updated_at?-1:1).slice(0,1000).map(({uid,...r})=>r))}
  if(u.pathname==='/setstocks'){stocks=j;return send({ok:1})}
  if(u.pathname==='/searched')return send(searched);
  if(u.pathname==='/search'){searched.push(j.text);if(stocks.fail)return send({error:'symbols'},400);return send({found:stocks[j.text]||[]})}
  if(u.pathname==='/setquotes'){quotes=j;return send({ok:1})}
  if(u.pathname==='/prices'){asked.push(j.symbols);if(quotes.fail)return send({error:quotes.fail},500);const q={},bad=[];for(const s of j.symbols)if(quotes[s])q[s]=quotes[s];else bad.push(s);return send({q,bad})}
  if(u.pathname==='/setmarket'){market=j;return send({ok:1})}
  if(u.pathname==='/looked')return send(looked);
  if(['/history','/news','/about'].includes(u.pathname)){const what=u.pathname.slice(1);looked.push([what,j.symbol,j.span||'']);if(market.fail)return send({error:market.fail},500);const all=market[what];if(!all)return send({error:what==='history'?'history':'old'},500);const got=all[what==='history'?j.symbol+' '+j.span:j.symbol];return send(what==='history'?{points:got||[]}:{[what]:got||(what==='news'?[]:{})})}
  if(u.pathname==='/asked')return send(asked);
  if(u.pathname==='/dump')return send([...rows.values()]);
  send({error:'nope'},404)})}).listen(Number(process.env.PORT));
