// node bench.mjs /path/to/Tools [rounds]. No network, no credentials.
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import * as newGp from './gp-bullish.js';
import newDl from './dl-widget.js';
const root=process.argv[2],rounds=+(process.argv[3]||5),rev='b990efa065e4202c12a749b62f6738b7981df41f';
if(!root||!(rounds>=1)) throw Error('usage: node bench.mjs /path/to/Tools [rounds]');
const baseline=async name=>import('data:text/javascript;base64,'+execFileSync('git',['-C',root,'show',`${rev}:Egern/Scripts/${name}.js`]).toString('base64'));
const oldGp=await baseline('gp-bullish'),oldDl=(await baseline('dl-widget')).default;
// Normalize otherwise variable-length synthetic grant epochs; performance.now stays real.
Date.now=()=>1893456000000; Math.random=()=>0.125;
async function stock(mod,step){
 const pages=Array.from({length:8},(_,p)=>JSON.stringify({totalPages:8,items:Array.from({length:200},(_,i)=>({SECURITY_CODE:1+(step*p+i),CURRENT_PRICE:10,extra:'x'.repeat(256)}))}));
 const latency=2,db=new Map(); let requests=0,active=0,maxFlight=0;
 async function call(url){requests++;maxFlight=Math.max(maxFlight,++active);await new Promise(r=>setTimeout(r,latency));active--;const u=new URL(url);
 const text=u.pathname==='/api/login'?'{"success":true,"token":"mock","is_admin":true}':u.pathname==='/api/holdings'?pages[+u.searchParams.get('page')-1]:JSON.stringify({prices:Object.fromEntries(u.searchParams.get('codes').split(',').map(c=>[c,{price:11,change_pct:0}]))});return {status:200,text:async()=>text};}
 const ctx={storage:db,http:{get:call,post:call},env:{GP_SITE:'https://mock.invalid',GP_USER:'mock',GP_PASS:'mock',GP_DAYS:'0'}};const I=mod.__internals,cfg=I.readEnv(ctx);const start=performance.now(),data=await I.loadData(ctx,cfg),ms=performance.now()-start;
 const raw=db.get('gp-bullish:v1:'+I.cacheKey(cfg));assert.deepEqual(I.freshData(ctx,cfg).list,data.list);return {ms,requests,maxFlight,bytes:Buffer.byteLength(raw),list:data.list};
}
async function dl(fn){let reads=0;const ctx={widgetFamily:'systemSmall',storage:{get(k){reads++;return k==='dl_stat'?'{"mode":"xp","tot":{"xp":120,"gems":30,"streak":7}}':null;}}};const start=performance.now();let view;for(let i=0;i<300;i++)view=await fn(ctx);delete view.refreshAfter;return {ms:performance.now()-start,reads,view};}
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)].toFixed(1);
for(const scenario of ['overlap','distinct','DL-small']){const f=scenario==='DL-small'?()=>dl(oldDl):()=>stock(oldGp,scenario==='overlap'?10:200),g=scenario==='DL-small'?()=>dl(newDl):()=>stock(newGp,scenario==='overlap'?10:200);const A=[],B=[];let a,b;
 for(let i=-1;i<rounds;++i){if(i%2){b=await g();a=await f();}else{a=await f();b=await g();}assert.deepEqual(a.list??a.view,b.list??b.view);if(i>=0){A.push(a.ms);B.push(b.ms);}}
 console.log(scenario,`median(ms) ${median(A)} -> ${median(B)}`,scenario==='DL-small'?`storage reads ${a.reads} -> ${b.reads}`:`rows ${a.list.length}, requests ${a.requests} -> ${b.requests}, maxFlight ${a.maxFlight} -> ${b.maxFlight}, cache UTF8 bytes ${a.bytes} -> ${b.bytes}`);
}
