// Stand-in for Supabase: accounts + one records table, server clock decides order.
import http from 'node:http';let quotes={};const asked=[],users={},rows=new Map();let seq=0;
const stamp=()=>{const d=new Date();seq=(seq+1)%1000;return d.toISOString().replace('Z','').slice(0,23)+String(seq).padStart(3,'0')+'+00:00'};
// Postgres jsonb hands keys back shortest first, not in the order they were sent
const jsonb=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort((a,b)=>a.length-b.length||(a<b?-1:1)).map(k=>[k,jsonb(v[k])])):v;
http.createServer((q,s)=>{s.setHeader('access-control-allow-origin','*');s.setHeader('access-control-allow-headers','*');s.setHeader('access-control-allow-methods','*');
 if(q.method==='OPTIONS'){s.end();return}let b='';q.on('data',c=>b+=c);q.on('end',()=>{const u=new URL(q.url,'http://x'),j=b?JSON.parse(b):{},send=(o,c=200)=>{s.writeHead(c,{'content-type':'application/json'});s.end(JSON.stringify(o))};
  if(u.pathname==='/signup'){if(users[j.email])return send({error:'User already registered'},400);users[j.email]={pw:j.pw,uid:'u'+Object.keys(users).length};return send({uid:users[j.email].uid,email:j.email})}
  if(u.pathname==='/signin'){const x=users[j.email];if(!x||x.pw!==j.pw)return send({error:'Invalid login credentials'},400);return send({uid:x.uid,email:j.email})}
  if(u.pathname==='/upsert'){for(const r of j.rows)rows.set(j.uid+'|'+r.coll+'|'+r.id,{uid:j.uid,coll:r.coll,id:r.id,data:jsonb(r.data),deleted:r.deleted,updated_at:stamp()});return send({ok:1})}
  if(u.pathname==='/pull'){const uid=u.searchParams.get('uid'),since=u.searchParams.get('since')||'';return send([...rows.values()].filter(r=>r.uid===uid&&r.updated_at>=since).sort((a,b)=>a.updated_at<b.updated_at?-1:1).slice(0,1000).map(({uid,...r})=>r))}
  if(u.pathname==='/setquotes'){quotes=j;return send({ok:1})}
  if(u.pathname==='/prices'){asked.push(j.symbols);if(quotes.fail)return send({error:quotes.fail},500);const q={},bad=[];for(const s of j.symbols)if(quotes[s])q[s]=quotes[s];else bad.push(s);return send({q,bad})}
  if(u.pathname==='/asked')return send(asked);
  if(u.pathname==='/dump')return send([...rows.values()]);
  send({error:'nope'},404)})}).listen(Number(process.env.PORT));
