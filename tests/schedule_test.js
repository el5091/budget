// Unit tests for the repeating-entry schedule math, pulled straight out of app.js.
process.env.TZ='America/New_York';
const fs=require('fs'),path=require('path');
const js=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const grabFn=name=>{const i=js.indexOf('function '+name);let d=0,j=js.indexOf('{',i);for(;j<js.length;j++){if(js[j]==='{')d++;else if(js[j]==='}'&&--d===0)break}return js.slice(i,j+1)};
const line=re=>js.match(re)[0];
const T=(()=>{return eval(["const pad=n=>String(n).padStart(2,'0');",line(/const ymd=.*?;\n/),line(/const pd=.*?;\n/),line(/const addD=.*?;\n/),grabFn('nextAfter'),line(/const recNext=.*?;\n/),grabFn('bankOff'),grabFn('early'),'({nextAfter,recNext,addD,early})'].join('\n'))})();
const {nextAfter,recNext,addD,early}=T;let fail=0,n=0;const eq=(a,b,m)=>{n++;if(a!==b){fail++;console.log('FAIL',m,'got',a,'want',b)}};
const gen=(r,to)=>{const out=[];let d=r.last||addD(r.start,-1);for(let i=0;i<500;i++){const x=nextAfter(r,d);if(!x||x>to)break;out.push(x);d=x}return out};
eq(gen({freq:'monthly',start:'2026-01-31',day:31},'2026-05-31').join(),'2026-01-31,2026-02-28,2026-03-31,2026-04-30,2026-05-31','monthly 31st');
eq(gen({freq:'monthly',start:'2028-01-30',day:30},'2028-03-30').join(),'2028-01-30,2028-02-29,2028-03-30','leap Feb');
eq(gen({freq:'monthly',start:'2026-12-15',day:15},'2027-02-15').join(),'2026-12-15,2027-01-15,2027-02-15','year wrap');
eq(gen({freq:'semi',start:'2026-01-10'},'2026-03-01').join(),'2026-01-15,2026-02-01,2026-02-15,2026-03-01','semi from mid-month');
eq(gen({freq:'weekly',start:'2026-03-02'},'2026-03-23').join(),'2026-03-02,2026-03-09,2026-03-16,2026-03-23','weekly across DST');
eq(gen({freq:'biweekly',start:'2026-10-23'},'2026-12-04').join(),'2026-10-23,2026-11-06,2026-11-20,2026-12-04','biweekly across DST');
eq(gen({freq:'biweekly',start:'2026-12-25'},'2027-01-22').join(),'2026-12-25,2027-01-08,2027-01-22','biweekly year wrap');
eq(nextAfter({freq:'biweekly',start:'2026-10-23'},'2026-11-10'),'2026-11-20','biweekly mid-cycle');
eq(recNext({freq:'monthly',start:'2026-12-20',day:20,last:'2026-12-20'}),'2027-01-20','recNext after last');
for(const f of ['weekly','biweekly','semi','monthly']){const g=gen({freq:f,start:'2025-01-31',day:31},'2026-12-31');eq(g.every((x,i)=>!i||x>g[i-1])&&new Set(g).size===g.length,true,f+' strictly increasing')}
eq(gen({freq:'weekly',start:'2025-01-01'},'2025-12-31').length,53,'53 Wednesdays in 2025');
eq(gen({freq:'semi',start:'2025-01-01'},'2025-12-31').length,24,'24 semi-monthly');
for(const [d,w,m] of [['2026-12-25','2026-12-24','Christmas on a Friday'],['2027-01-01','2026-12-31',"New Year's Day"],['2026-11-26','2026-11-25','Thanksgiving'],['2026-11-27','2026-11-27','the day after is a workday'],['2026-09-07','2026-09-04','Labor Day, back over the weekend'],['2026-08-15','2026-08-14','Saturday'],['2026-08-16','2026-08-14','Sunday'],['2026-07-03','2026-07-03','Saturday holiday does not move the Friday'],['2027-07-05','2027-07-02','Sunday holiday observed Monday'],['2026-05-25','2026-05-22','Memorial Day'],['2026-05-18','2026-05-18','ordinary Monday'],['2027-01-18','2027-01-15','MLK Day'],['2026-10-12','2026-10-09','Columbus Day'],['2026-06-19','2026-06-18','Juneteenth']])eq(early(d),w,m);
console.log(`${n-fail}/${n} schedule checks passed`);process.exit(fail?1:0);
