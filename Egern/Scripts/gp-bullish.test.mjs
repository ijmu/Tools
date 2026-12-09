// No network, third-party packages, real accounts or saved sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import widget,{__internals as I} from './gp-bullish.js';
const NS='gp-bullish:v1:', now=()=>Date.now();
const base={SECURITY_CODE:1,SECURITY_NAME_ABBR:'模拟甲',CURRENT_PRICE:10,REPORT_PRICE:8,CURRENT_PNL_RATIO:17,HOLD_NUM:10,IS_HEAVY_QUALITY:1,INDUSTRY:'模拟行业',CHANGE_RATIO_VAL:2,CHANGE_TYPE:'增持',NOTICE_DATE:'2026半年报'};
const admin={admin:true,fields:[]}, basic={admin:false,fields:[]};
function mock(edit=()=>undefined){
  const db=new Map(), calls=[], id=randomUUID();
  const ctx={storage:db,env:{GP_SITE:'https://widget.invalid',GP_USER:randomUUID(),GP_PASS:randomUUID(),GP_DAYS:'0'}};
  const call=async(method,url,opts)=>{
    const u=new URL(url),path=u.pathname; calls.push([path,u.searchParams,method]);
    assert.equal(u.origin,ctx.env.GP_SITE);
    if(path==='/api/login') {assert.equal(method,'post'); assert.equal(opts.headers['Content-Type'],'application/json'); const body=JSON.parse(opts.body); assert.ok(body.password===ctx.env.GP_PASS && body.username===ctx.env.GP_USER && body.public_ip==='');}
    else if(path!=='/api/login_status') assert.ok(opts.headers.Authorization==='Bearer '+id);
    const defs={'/api/login':{success:true,token:id,is_admin:true},'/api/verify':{success:true,is_admin:true},'/api/holdings':{items:[base],totalPages:1},'/api/realtime_price':{prices:{'000001':{price:12,change_pct:0}}}};
    const custom=edit(path,u.searchParams,id); if(custom instanceof Error)throw custom;
    const [status,body]=custom||[200,defs[path]]; if(!body)throw Error('unexpected request');
    return {status,text:async()=>typeof body==='string'?body:JSON.stringify(body)};
  };
  ctx.http={get:(...args)=>call('get',...args),post:(...args)=>call('post',...args)};
  return {ctx,db,calls,cfg:I.readEnv(ctx)};
}
function words(node){return [node.text,...(node.children||[]).map(words)].filter(Boolean).join('|');}
function age(m,dt){const k=NS+I.cacheKey(m.cfg), d=JSON.parse(m.db.get(k)); d.at-=dt;m.db.set(k,JSON.stringify(d));}
test('旧别名、默认、模板占位、0 天与数量设置',()=>{
  const c=I.readEnv({env:{SITE:'widget.invalid/',GP_USER:'{{GP_USER}}',USERNAME:'example',GP_MAX:'2',GP_DAYS:'0',GP_SORT:'PNL'}});
  assert.deepEqual([c.site,c.user,c.days,c.max,c.sort],['https://widget.invalid','example',0,2,'pnl']); assert.equal(I.readEnv({}).days,7);
});
test('默认重仓参数、分页、按代码去重、当日零涨幅和移动收益',async()=>{
  const m=mock((p,q)=>p==='/api/holdings'?[200,{totalPages:2,items:q.get('page')==='1'?[null,{},base]:[base,{...base,SECURITY_CODE:2,IS_HEAVY_QUALITY:0}]}]:undefined);
  const d=await I.loadData(m.ctx,m.cfg);assert.equal(d.total,2);assert.equal(d.list[0].code,'000001');assert.equal(d.list[0].pnl,50);assert.equal(d.list[0].pct,0);assert.equal(d.list[1].pct,null);assert.equal(d.list[1].tags.heavy,false);assert.equal(d.list[0].notice,'2026-06-30');
  assert.deepEqual(m.calls.map(r=>r[0]),['/api/login','/api/holdings','/api/holdings','/api/realtime_price']);
  for(const [,q] of m.calls.slice(1,3)) assert.deepEqual(['pageSize','tab','timeFilter','sortCol','sortOrder','filters','onlyBullish','onlyHeavyQuality'].map(k=>q.get(k)),['200','all','latest','NOTICE_DATE','desc','{}','0','1']);
  assert.equal(m.calls.at(-1)[1].get('codes'),'000001,000002');assert.ok(m.calls.at(-1)[1].has('_t'));
});
test('日期过滤先于行情请求；合法空集覆盖旧结果',async()=>{
  let old=false;const m=mock(p=>p==='/api/holdings'&&old?[200,{items:[{...base,NOTICE_DATE:'1999-01-01'}]}]:undefined);m.cfg.days=1;await I.loadData(m.ctx,m.cfg);old=true;const d=await I.loadData(m.ctx,m.cfg);assert.equal(d.total,0); assert.equal(m.calls.at(-1)[0],'/api/holdings');assert.equal(I.freshData(m.ctx,m.cfg).list.length,0);
});
test('重仓字段优先；允许字段内回退；无优质权限不打标签',()=>{
  const row={...base,IS_HEAVY_QUALITY:undefined,SIGNAL_LEVEL:'看多',FINANCIAL_SCORE:62,CHANGE_RATIO_VAL:1}; const tag=(r,p=admin)=>I.project(r,null,p).tags.heavy;
  assert.equal(tag(row),true);assert.equal(tag({...row,IS_HEAVY_QUALITY:'0'}),false);assert.equal(tag({...row,CHANGE_RATIO_VAL:null,HOLD_RATIO_CHANGE:1}),true);assert.equal(tag({...row,FINANCIAL_SCORE:61}),false);assert.equal(tag({...row,SIGNAL_LEVEL:'中性',SIGNAL_SCORE:4}),true);assert.equal(tag(base,basic),false);
});
test('visibleColumns 优先；普通账号看方向不看比例；隐藏价格不取行情',async()=>{
  const m=mock((p,q,id)=>p==='/api/login'?[200,{success:true,token:id,fields:['ALL']}]:p==='/api/holdings'?[200,{items:[base],visibleColumns:['CHANGE_RATIO_VAL']}]:undefined);
  const [r]=(await I.loadData(m.ctx,m.cfg)).list;assert.equal(r.chgType,'增持');assert.equal(r.chgRatio,null);assert.equal(r.price,null);assert.equal(r.pnl,null);assert.equal(r.industry,'');assert.equal(r.tags.heavy,true);assert.equal(m.calls.length,2);
});
test('不可见或缺失的收益/成本不从行情重建',async()=>{
  const m=mock(p=>p==='/api/holdings'?[200,{items:[{...base,CURRENT_PNL_RATIO:null}]}]:undefined);assert.equal((await I.loadData(m.ctx,m.cfg)).list[0].pnl,null);
});
test('旧缓存仅在当前授权且价格一致时复用涨幅，不导入旧标的/名称',async()=>{
  const m=mock(p=>p==='/api/realtime_price'?[503,{}]:undefined);m.db.set(NS+'cache:'+m.cfg.site+':0',JSON.stringify({at:now(),list:[{code:'000001',name:'旧名',price:10,pct:-2},{code:'000002',name:'旧行'}]}));
  const d=await I.loadData(m.ctx,m.cfg);assert.equal(d.total,1);assert.equal(d.list[0].pct,-2);assert.equal(d.cachedQuote,true);assert.equal(d.list[0].name,'模拟甲');
});
test('缓存新鲜窗口零网络；隔离账号和站点；三小时 TTL',async()=>{
  const m=mock();await widget(m.ctx);const n=m.calls.length;assert.match(words(await widget(m.ctx)),/模拟甲/);assert.equal(m.calls.length,n);assert.equal(I.freshData(m.ctx,{...m.cfg,user:randomUUID()}),null);assert.equal(I.freshData(m.ctx,{...m.cfg,site:'https://other.invalid'}),null);age(m,31*60000);assert.equal(I.freshData(m.ctx,m.cfg),null);assert.equal(I.cachedData(m.ctx,m.cfg).stale,true);age(m,3*3600000);assert.equal(I.cachedData(m.ctx,m.cfg),null);
});
test('网络故障允许缓存；403禁止回退也不重登；错误文本不含账户或正文',async()=>{
  let fail=0;const m=mock(p=>p==='/api/holdings'&&fail?[fail,{message:'DO_NOT_RENDER'}]:undefined);await widget(m.ctx);age(m,31*60000);fail=503;assert.match(words(await widget(m.ctx)),/缓存/);fail=403;const text=words(await widget(m.ctx));assert.match(text,/403/);assert.doesNotMatch(text,/模拟甲|DO_NOT_RENDER/);assert.ok(!text.includes(m.cfg.user));assert.equal(I.cachedData(m.ctx,m.cfg),null);assert.equal(m.calls.filter(x=>x[0]==='/api/login').length,1);
});
test('确认到权限降低后网络失败也不展示先前缓存',async()=>{
  let limited=false;const m=mock(p=>limited && p==='/api/verify'?[200,{fields:[]}]:limited && p==='/api/holdings'?[503,{}]:undefined);await widget(m.ctx);age(m,31*60000);limited=true;assert.doesNotMatch(words(await widget(m.ctx)),/模拟甲/);
});
test('401 最多重登一次；需要批准时只轮询状态',async()=>{
  let reads=0;const m=mock((p,q,id)=>p==='/api/holdings'&&!reads++?[401,{}]:p==='/api/login'?[200,{pending:true,req_id:'fixture'}]:p==='/api/login_status'?[200,{success:true,token:id,is_admin:true}]:undefined);
  const old=globalThis.setTimeout;try{globalThis.setTimeout=fn=>{fn();};assert.match(words(await widget(m.ctx)),/模拟甲/);}finally{globalThis.setTimeout=old;}
  assert.equal(m.calls.filter(x=>x[0]==='/api/login_status').length,2);assert.equal(m.calls.filter(x=>x[0]==='/api/login').length,2);
});
test('三种尺寸、无标签行、缓存排序与空数据消息',async()=>{
  const m=mock(p=>p==='/api/holdings'?[200,{items:[{...base,IS_HEAVY_QUALITY:0}]}]:undefined);let d=await I.loadData(m.ctx,m.cfg);for(const s of ['small','medium','large']){const w=I.buildWidget(d,s,m.cfg);assert.equal(w.type,'widget');assert.match(words(w),/模拟甲/);assert.doesNotMatch(words(w),/强烈看多|极力推荐/);}assert.match(words(I.buildWidget({...d,list:[],total:0},'medium',m.cfg)),/没有标的/);
  const rows=[{code:'A',notice:'2025-01-01',pct:-1,pnl:2},{code:'B',notice:'2026-01-01',pct:-2,pnl:null}]; for(const [mode,first] of [['date','B'],['pct','A'],['pnl','A']])assert.equal(I.sortList(rows,mode)[0].code,first);
});
test('损坏缓存、未来时间、安全错误展示、缺少设置时不联网',async()=>{
  for(const raw of ['{','null',JSON.stringify({at:now(),list:[null]}),JSON.stringify({at:now()+86400000,list:[]})])assert.equal(I.parseCache(raw,3600000),null);
  const m=mock(()=>[200,'DO_NOT_RENDER']);assert.doesNotMatch(words(await widget(m.ctx)),/DO_NOT_RENDER/);m.ctx.env.GP_PASS='';const n=m.calls.length;assert.match(words(await widget(m.ctx)),/未配置账号/);assert.equal(m.calls.length,n);
});
test('公告日与成本收益分别计算；高控、抢跑只从授权数据展示',async()=>{
  const row={...base,NOTICE_OPEN_PRICE:10,NOTICE_PNL_RATIO:14,FREE_HOLDNUM_RATIO:10};
  const m=mock(p=>p==='/api/holdings'?[200,{items:[row]}]:undefined),d=await I.loadData(m.ctx,m.cfg),r=d.list[0];
  assert.equal(r.pnl,50);assert.equal(r.noticePnl,20);assert.equal(r.tags.highControl,true);assert.equal(r.lag,'抢跑');assert.match(words(I.buildWidget(d,'large',m.cfg)),/推荐后 \+20.00%/);
  const hidden=I.project(row,['NOTICE_DATE'],basic);assert.equal(hidden.noticePnl,null);assert.equal(hidden.lag,'');assert.equal(hidden.tags.highControl,false);
});
test('设备拒绝不继续轮询、不请求持仓、不回显响应体',async()=>{
  const m=mock(p=>p==='/api/login'?[200,{pending:true,req_id:'fixture'}]:[403,{message:'DO_NOT_RENDER'}]);
  const old=globalThis.setTimeout;try{globalThis.setTimeout=fn=>fn();const v=words(await widget(m.ctx));assert.match(v,/403/);assert.doesNotMatch(v,/DO_NOT_RENDER/);}finally{globalThis.setTimeout=old;}
  assert.deepEqual(m.calls.map(c=>c[0]),['/api/login','/api/login_status']);
});
test('超过一页的行情代码按 200 拆分，坏响应保留持仓快照',async()=>{
  const m=mock((p,q)=>p==='/api/holdings'?[200,{items:Array.from({length:201},(_,i)=>({...base,SECURITY_CODE:i+1}))}]:p==='/api/realtime_price'?[200,'invalid JSON']:undefined);const d=await I.loadData(m.ctx,m.cfg);
  assert.deepEqual(m.calls.filter(c=>c[0]==='/api/realtime_price').map(c=>c[1].get('codes').split(',').length),[200,1]);assert.equal(d.total,201);assert.equal(d.list[0].price,10);assert.equal(d.list[0].pct,null);
});

test('截图同型双行：成本无固定宽度、日期可见、没有常驻图例',()=>{
  const row={name:'通富微电',code:'002156',price:42.58,pct:1.62,cost:44.10,pnl:-3.45,notice:'2026-12-03',chgType:'增持',tags:{heavy:true}};
  const w=I.buildWidget({list:[row,{...row,name:'风范股份'}],total:2,at:Date.now()},'medium',{days:7});
  assert.match(words(w),/成本 44.10/); assert.match(words(w),/推荐 12-03/);assert.match(words(w),/成本收益 -3.45%/);
  const visit=(n,fixed=false)=>{if(n.text==='成本 44.10') assert.equal(fixed,false);for(const c of n.children||[]) visit(c,fixed||!!n.width);};visit(w);
  assert.doesNotMatch(words(w),/高控/);
});

test('中卡简报：单面板分隔，左右按用途分组，页脚带排序时间',()=>{
 const r={name:'风范股份',code:'601700',cost:4.94,pnl:-2.02,price:4.84,pct:2.76,notice:'2026-12-05',chgType:'增持'};
 const w=I.buildWidget({list:[r,r],total:2,at:Date.now()},'medium',{days:7});
 const panel=w.children[1];assert.equal(panel.children.length,3);assert.equal(panel.children[1].height,1);
 const [left,,right]=panel.children[0].children[0].children;assert.match(words(left),/601700/);assert.match(words(left),/推荐 12-05/);assert.match(words(left),/增持/);assert.match(words(right),/成本 4.94/);assert.match(words(right),/成本收益 -2.02%/);assert.match(words(right),/\+2.76%/);assert.match(words(w.children[2]),/按推荐日期排序/);assert.match(words(w.children[2]),/更新/);
});
