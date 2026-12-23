// Test-only remote with the same interface as the Supabase one.
(function(){const API='http://127.0.0.1:8081';let s=null;try{s=JSON.parse(localStorage.getItem('mock-session')||'null')}catch(e){}
 const call=async(p,body)=>{const r=await fetch(API+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw new Error(j.error);return j};
 window.BT_REMOTE={
  async session(){return s},
  async signIn(email,pw){s=await call('/signin',{email,pw});localStorage.setItem('mock-session',JSON.stringify(s));return s},
  async signUp(email,pw){s=await call('/signup',{email,pw});localStorage.setItem('mock-session',JSON.stringify(s));return s},
  async signOut(){s=null;localStorage.removeItem('mock-session')},
  async upsert(rows){await call('/upsert',{uid:s.uid,rows})},
  async prices(symbols){try{return await call('/prices',{symbols})}catch(e){e.code=e.message;throw e}},
  async pull(since){const r=await fetch(`${API}/pull?uid=${encodeURIComponent(s.uid)}&since=${encodeURIComponent(since||'')}`);return r.json()},
  subscribe(cb){const t=setInterval(cb,1500);return()=>clearInterval(t)}}})();
