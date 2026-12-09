import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from './xiaoliuren.js';
import * as W from './wannianli.js';
import * as H from './liuyao.js';
const D=86400000, epoch=Date.UTC(1900,0,31);
const parts=dt=>[dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate()];
const iso=dt=>dt.toISOString().slice(0,10);
function rng(s){return ()=>s=(Math.imul(s,1664525)+1013904223)>>>0;}
// Independent traversal: enumerate lunar dates in calendar order (no year search).
test('全部有效日逐日单调：闰月在本月之后，锚点两侧均不跳日',()=>{
 let off=0;
 for(let y=1900;y<=2100;y++){
  const bits=W.Lunar.info[y-1900];
  for(let m=1;m<=12;m++)for(const leap of ((bits&15)===m?[false,true]:[false])){
   const length=29+Number(Boolean(bits & (leap?65536:65536>>m)));
   for(let d=1;d<=length;d++){
    const date=new Date(epoch+D*off++), result=X.solarToLunar(...parts(date));
    if(result.year!==y||result.month!==m||result.day!==d||result.isLeap!==leap) assert.fail(iso(date));
    if(d===1||d===length)assert.equal(W.Lunar.l2s(y,m,d,leap),iso(date));
   }
  }
 }
 assert.deepEqual(X.solarToLunar(1900,1,1),X.solarToLunar(1900,1,31));
 assert.equal(off,73412);
});
test('2049 后与早期日期固定种子随机对拍、逆映射',()=>{
 const next=rng(31258);
 for(let i=0;i<2048;i++){
  const date=new Date(epoch+D*(next()%73412)),p=parts(date),x=X.solarToLunar(...p),w=W.Lunar.toObj(...p);
  assert.deepEqual([x.year,x.month,x.day,x.isLeap],[w.ly,w.lmo,w.ld,w.isLeap]);
  assert.equal(W.Lunar.l2s(w.ly,w.lmo,w.ld,w.isLeap),iso(date));
 }
});
test('日干支跨越负余数时仍是六十日周期',()=>{
 const next=rng(776);for(let i=0;i<800;i++){
  const k=(next()%120000)-60000,dt=new Date(Date.UTC(1900,0,1)+k*D),idx=((10+k)%60+60)%60;
  const g=W.getDayGanZhi(...parts(dt));assert.equal(g,W.GAN[idx%10]+W.ZHI[idx%12]);assert.equal(g,W.getDayGanZhi(...parts(new Date(+dt+60*D))));
 }
});
test('十二时辰交界 ±1 分钟、子时换日与刷新时间',()=>{
 for(let h=1;h<24;h+=2)for(const delta of [-1,0,1])for(const rollover of [false,true]){
  const t=new Date(2024,1,9,h,delta),cast=X.cast(t,rollover);assert.equal(cast.zhi,Math.floor((t.getHours()+1)/2)%12);
  const day=new Date(t);if(rollover&&day.getHours()===23)day.setDate(day.getDate()+1);
  assert.deepEqual(cast.lunar,X.solarToLunar(day.getFullYear(),day.getMonth()+1,day.getDate()));
  const next=X.nextShichenTime(t);assert.ok(next>t); assert.equal(next.getHours(),(delta<0?h:h+2)%24);assert.equal(next.getMinutes(),0);
 }
});
test('立春前后从节气年取年干；跨年节气结果不串',()=>{
 for(let y=1901;y<=2100;y++)for(const year of [y,4001-y]){
  const t=new Date(31556925974.7*(year-1900)+42467*60000+Date.UTC(1900,0,6,2,5)).getUTCDate();
  assert.equal(W.Lunar.termDay(year,2),t);assert.equal(W.termYearGan(year,2,t-1),W.GAN[(year-5)%10]);assert.equal(W.termYearGan(year,2,t),W.GAN[(year-4)%10]);
 }
});
test('4096 种六爻与旧表一致；交错判辞不串本卦',()=>{
 for(let code=0;code<4096;code++){
  const v=Array.from({length:6},(_,j)=>6+((code>>(2*j))&3)),idx=a=>H.TRIGRAM_IDX[a.map(x=>x%2).join('')],hi=idx(v.slice(3)),lo=idx(v.slice(0,3)),num=H.hexNumber(v);
  assert.equal(num,H.KING[hi][lo]);assert.equal(H.trigramDesc(v),'上'+H.TRIGRAM_NAME[hi]+H.TRIGRAM_NATURE[hi]+' 下'+H.TRIGRAM_NAME[lo]+H.TRIGRAM_NATURE[lo]);
  const moving=v.flatMap((x,i)=>H.isMoving(x)?[i]:[]);if(moving.length===1){const i=moving[0],b=H.toBian(v);assert.equal(H.verdict(num,H.hexNumber(b),moving,b,v).lines[0],H.lineLabel(i,v[i]===9)+'：'+H.HEX[num][4][i]);}
 }
});
test('三/六位色值均不泄入 SVG URI',()=>{const next=rng(938);for(let i=0;i<128;i++){const c=next().toString(16).padStart(8,'0');const svg=decodeURIComponent(H.svgHex([6,7,8,9,6,9],'#'+c.slice(0,3),'#'+c.slice(0,6)));assert.ok(!svg.includes('#'));assert.ok(svg.includes('rgb('));}});
test('新旧宜忌缓存均零额外请求，不持久化可推导来源',async()=>{
 const db=new Map(),storage={getJSON:k=>db.get(k),setJSON:(k,v)=>db.set(k,v)};let calls=0;
 for(let d=1;d<=20;d++){
  const http={get:async()=>{calls++;return {text:async()=>JSON.stringify([{year:2025,month:1,day:d,suit:'宜',avoid:'忌'}])}}};
  const key='yl_2025-01-'+String(d).padStart(2,'0');if(d%2)db.set(key,{yi:'宜',ji:'忌',src:'api'});
  const y=await W.getYiJi({http,storage},2025,1,d);assert.equal(y.src,d%2?'cache':'api');if(!(d%2))assert.deepEqual(db.get(key),{yi:'宜',ji:'忌'});
  assert.equal((await W.getYiJi({http,storage},2025,1,d)).src,'cache');
 }assert.equal(calls,10);
});
test('各月节交界的月干支与逐节扫描参考对拍',()=>{
 const dayOf=(y,n)=>new Date(31556925974.7*(y-1900)+W.Lunar.sTermInfo[n]*60000+Date.UTC(1900,0,6,2,5)).getUTCDate();
 function check(y,m,d,stem){const ts=Date.UTC(y,m-1,d);let mi=12;
  for(let n=2;n<=22;n+=2)if(ts>=Date.UTC(y,n/2,dayOf(y,n)))mi=n/2;
  const idx=2*(W.GAN.indexOf(stem)%5+1)%10;
  assert.equal(W.getMonthGanZhi(stem,y,m,d),W.GAN[(idx+mi-1)%10]+'寅卯辰巳午未申酉戌亥子丑'[mi-1]);
 }
 for(let y=1900;y<=2100;y++)for(let m=2;m<=12;m++)for(const delta of [-1,0,1])check(y,m,dayOf(y,2*(m-1))+delta,W.GAN[(y+m)%10]);
 for(const y of [1899,1900,2000,2100,2101])for(const [m,d] of [[1,1],[1,-2],[12,32],[2,30],[13,1]])check(y,m,d,'甲');
});
