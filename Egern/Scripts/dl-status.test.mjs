import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import schedule from './dl-farm.js';
import widget from './dl-widget.js';
const source=readFileSync(new URL('./dl-farm.js',import.meta.url),'utf8');
const totals=Function(source.split('export default')[0]+';return totals')();
test('累计跨轮递增，旧版只迁移同名记录，换号重置',()=>{
  let old={username:'a',tot:{xp:15}};
  for(let i=1;i<=500;i++){
    const tot=totals(old,'1',{gained:3,gemsGained:1,streakSaved:2},'a');
    assert.deepEqual(tot,{xp:15+i*3,gems:i,streak:i*2}); old={account:'1',tot};
  }
  assert.equal(totals(old,'2',{},'a').xp,0);
  assert.equal(totals({account:'2',tot:{xp:'5'}},'2',{gained:1}).xp,1);
});
test('默认关闭、连续停用只写一次、错误保留历史',async()=>{
  let data=JSON.stringify({account:'1',tot:{xp:18}}),writes=0;
  const storage={get:k=>k==='dl_stat'?data:null,set(k,v){writes++;data=v}};
  for(const mode of [undefined,'','{{mode}}','off','bad']) await schedule({storage,env:{DL_MODE:mode}});
  assert.equal(writes,1);assert.equal(JSON.parse(data).mode,'off');
  await schedule({storage,env:{DL_MODE:'xp'}});
  assert.equal(JSON.parse(data).tot.xp,18);
});
test('只读取统计，401 优先，旧异常不回显',async()=>{
  const keys=[];
  const w=await widget({storage:{get(k){keys.push(k);return JSON.stringify({mode:'xp',msg:'HTTP 401 private',at:Date.now()})}}});
  assert.deepEqual(keys,['dl_stat']);assert.match(JSON.stringify(w),/401/);assert.doesNotMatch(JSON.stringify(w),/private|Token 就绪/);
});
