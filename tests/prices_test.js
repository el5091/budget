// The Supabase price fetcher (supabase/functions/prices), run here with a stand-in for Deno and for the network.
const fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','supabase','functions','prices','index.ts'),'utf8');
let handler,env={SUPABASE_URL:'https://proj.supabase.co',FINNHUB_KEY:'secret-key'},calls=[],up={},n=0,bad=0;
const ok=(m,got,want)=>{n++;if(JSON.stringify(got)!==JSON.stringify(want)){bad++;console.log('FAIL',m,'got',JSON.stringify(got),'want',JSON.stringify(want))}};
const res=(o,s=200)=>new Response(typeof o==='string'?o:JSON.stringify(o),{status:s});
const fakeFetch=async(u,o={})=>{u=String(u);calls.push({u,h:o.headers||{}});if(u.endsWith('/auth/v1/user'))return o.headers.authorization==='Bearer good'?res({id:'u1'}):res({},401);const s=new URL(u).searchParams.get('symbol');return s in up?(typeof up[s]==='function'?up[s]():res(up[s])):res({c:0,d:null,dp:null,pc:0,t:0})};
new Function('Deno','fetch',src)({env:{get:k=>env[k]},serve:h=>{handler=h}},fakeFetch);
const ask=async(body,{tok='good',method='POST',origin='https://el5091.github.io'}={})=>{calls=[];const r=await handler(new Request('https://proj.supabase.co/functions/v1/prices',{method,headers:{origin,apikey:'pub',...(tok?{authorization:'Bearer '+tok}:{})},...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{})}));const t=await r.text();return{s:r.status,h:r.headers,t,j:t?JSON.parse(t):null}};
(async()=>{
 up={AAPL:{c:200.5,pc:198,t:1766600000},'BRK.B':{c:480,pc:481,t:1766600000}};
 let r=await ask({symbols:['AAPL','BRK.B','ZZZZ']});
 ok('prices come back',r.j,{q:{AAPL:{p:200.5,pc:198,t:1766600000},'BRK.B':{p:480,pc:481,t:1766600000}},bad:['ZZZZ']});
 ok('key goes in a header, never the address',[calls.some(c=>c.u.includes('secret-key')),calls[1].h['X-Finnhub-Token']],[false,'secret-key']);
 ok('key and user never sent back',/secret-key|u1/.test(r.t),false);
 ok('nothing about the user goes to the price service',calls.slice(1).every(c=>c.u.startsWith('https://finnhub.io/')&&Object.keys(c.h).join()==='X-Finnhub-Token'),true);
 ok('only our site may read it',r.h.get('access-control-allow-origin'),'https://el5091.github.io');
 r=await ask({symbols:['AAPL']},{tok:''});ok('signed out refused',[r.s,calls.length],[401,0]);
 r=await ask({symbols:['AAPL']},{tok:'pub'});ok('public key alone refused',[r.s,calls.filter(c=>c.u.includes('finnhub')).length],[401,0]);
 for(const b of [{},{symbols:'AAPL'},{symbols:[]},{symbols:['A&token=x']},{symbols:['../x']},{symbols:[1]},{symbols:Array.from({length:31},(_,i)=>'A'+i)},'not json'])ok('refuses '+JSON.stringify(b).slice(0,40),(await ask(b)).s,400);
 r=await ask({symbols:['AAPL','AAPL']});ok('asks once per symbol',calls.length,2);
 up.AAPL=()=>res('busy',429);r=await ask({symbols:['AAPL']});ok('busy is reported',[r.s,r.j.error],[429,'busy']);
 up.AAPL=()=>res('no',401);r=await ask({symbols:['AAPL']});ok('refused key is reported',[r.s,r.j.error],[500,'key']);
 up.AAPL=()=>{throw new Error('boom secret-key')};r=await ask({symbols:['AAPL']});ok('outage is reported without details',[r.s,r.j],[502,{error:'down'}]);
 up.AAPL={c:'<b>1</b>',pc:1};r=await ask({symbols:['AAPL']});ok('nonsense price is not passed on',r.j,{q:{},bad:['AAPL']});
 env.FINNHUB_KEY='';r=await ask({symbols:['AAPL']});ok('missing key is reported',[r.s,r.j.error],[500,'key']);
 r=await ask(null,{method:'OPTIONS',tok:''});ok('preflight',[r.s,/authorization/.test(r.h.get('access-control-allow-headers'))],[204,true]);
 r=await ask(null,{method:'GET'});ok('only POST',r.s,405);
 console.log(`${n-bad}/${n} price fetcher checks passed`);process.exit(bad?1:0)})();
