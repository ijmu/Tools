/** Egern 看多标的 · 对齐公开 app.js?v=138 的默认持仓视图。
 * 保留 GP_SITE/USER/PASS/DAYS/SORT/MAX、尺寸和刷新周期。缓存仍以 v1 解析，
 * 新结果按站点和账号隔离；未绑定账号的旧缓存仅供已授权行匹配行情。
 */
const NS = 'gp-bullish:v1:';
const DEFAULT_SITE = 'https://gp.xsian.top';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 200;

// ─── 颜色（light / dark 动态色） ───
const dyn = (light, dark) => ({ light, dark });
const C = {
  ink: dyn('#132C42', '#F1F6FC'),
  sub: dyn('#5C6E82', '#A6B6CA'),
  dim: dyn('#8496A8', '#7C8FA6'),
  line: dyn('#E2E9F2', '#243347'),
  gold: dyn('#B07808', '#FFD166'),
  goldBg: dyn('#FFF2D2', '#41320E'),
  red: dyn('#D03A3A', '#FF8B72'),
  redBg: dyn('#FFE7E2', '#42201B'),
  green: dyn('#12885A', '#5CD69B'),
  purple: dyn('#6B4FC0', '#B49BFF'),
  purpleBg: dyn('#EDE7FF', '#2C2350'),
  glass: dyn('#FFFFFFB8', '#FFFFFF1A'),
};

function bg() {
  return {
    type: 'linear',
    colors: [dyn('#FFF1F0', '#2A0E10'), dyn('#F4F0FF', '#140F26'), dyn('#EEF6FF', '#07121F')],
    stops: [0, 0.52, 1],
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  };
}

// 交易时段（本地时区 9:15 ~ 15:25，工作日）→ 5 分钟节奏，否则 30 分钟
function tradingNow(now) {
  const day = now.getDay();
  const hm = now.getHours() * 60 + now.getMinutes();
  return day >= 1 && day <= 5 && hm >= 555 && hm <= 925;
}
const cadenceMs = (now) => (tradingNow(now) ? 5 : 30) * 60 * 1000;
function refreshAfter() {
  const now = new Date();
  return new Date(now.getTime() + cadenceMs(now)).toISOString();
}

// ─── DSL helpers ───
function T(text, o) {
  o = o || {};
  const font = { size: o.size == null ? 11 : o.size };
  if (o.weight) font.weight = o.weight;
  if (o.mono) font.family = 'Menlo';
  const n = { type: 'text', text: String(text == null ? '' : text), font, maxLines: o.lines == null ? 1 : o.lines };
  if (o.color) n.textColor = o.color;
  if (o.min != null) n.minScale = o.min;
  if (o.w != null) n.width = o.w;
  if (o.align) n.textAlign = o.align;
  return n;
}

function S(children, o) {
  o = o || {};
  const n = { type: 'stack', direction: o.dir || 'row', children: children.filter(Boolean) };
  if (o.gap != null) n.gap = o.gap;
  if (o.pad) n.padding = o.pad;
  if (o.bg) n.backgroundColor = o.bg;
  if (o.radius != null) n.borderRadius = o.radius;
  if (o.align) n.alignItems = o.align;
  if (o.w != null) n.width = o.w;
  if (o.h != null) n.height = o.h;
  if (o.flex != null) n.flex = o.flex;
  return n;
}

const SP = (len) => (len == null ? { type: 'spacer' } : { type: 'spacer', length: len });

function chip(label, fg, bgColor) {
  return S([T(label, { size: 8, weight: 'bold', color: fg })], {
    pad: [1, 3, 1, 3],
    bg: bgColor,
    radius: 3,
    align: 'center',
  });
}

function symbol(name, size, color) {
  const n = { type: 'image', src: 'sf-symbol:' + name, width: size, height: size };
  if (color) n.color = color;
  return n;
}
// ─── 配置读取 ───
function readEnv(ctx) {
  const e = (ctx && ctx.env) || {};
  const pick = (...keys) => {
    for (const k of keys) {
      const v = e[k];
      if (v != null && String(v).trim() && !String(v).includes('{{')) return String(v).trim();
    }
    return '';
  };
  let site = pick('GP_SITE', 'SITE', 'gp_site') || DEFAULT_SITE;
  site = site.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(site)) site = 'https://' + site;
  return {
    site,
    user: pick('GP_USER', 'USERNAME', 'USER', 'gp_user'),
    pass: pick('GP_PASS', 'PASSWORD', 'PASS', 'gp_pass'),
    sort: (pick('GP_SORT') || 'date').toLowerCase(),
    max: parseInt(pick('GP_MAX'), 10),
    days: (() => {
      const v = parseInt(pick('GP_DAYS'), 10);
      return isNaN(v) ? 7 : v; // 0 = 不过滤
    })(),
  };
}

function storeGet(ctx, key) {
  try {
    const v = ctx && ctx.storage ? ctx.storage.get(NS + key) : null;
    return v == null ? null : v;
  } catch (e) {
    return null;
  }
}

function storeSet(ctx, key, val) {
  try {
    if (ctx && ctx.storage) ctx.storage.set(NS + key, val);
  } catch (e) {}
}

// ─── HTTP ───
function headers(cfg, extra) {
  return Object.assign(
    {
      'User-Agent': UA,
      Referer: cfg.site + '/',
      Origin: cfg.site,
      Accept: 'application/json, text/plain, */*',
    },
    extra || {}
  );
}

// 与浏览器保持相同 JSON body；认证失败不重发表单，也不展示原始错误正文。
async function httpJson(ctx,cfg,path,opts={}) {
  const url=cfg.site+path, h=headers(cfg,opts.headers);
  const req={headers:h,timeout:opts.timeout||15000};
  let resp;
  if(opts.body!=null) {
    h['Content-Type']='application/json'; req.body=JSON.stringify(opts.body);
    resp=await ctx.http.post(url,req);
  } else resp=await ctx.http.get(url,req);
  const status = resp && resp.status;
  let text = '';
  try {
    text = await resp.text();
  } catch (e) {}
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (e) {}
  const err = new Error(status ? 'HTTP ' + status + ' · ' + path.split('?')[0] : '网络请求失败');
  err.status = status;
  if (!resp || !status || status < 200 || status >= 300) throw err;
  if (!json || typeof json !== 'object') throw new Error('站点未返回有效 JSON');
  return json;
}

function scope(cfg) { return encodeURIComponent(cfg.site) + ':' + encodeURIComponent(cfg.user); }
function cacheKey(cfg) { return 'heavy:' + scope(cfg) + ':' + cfg.days; }
function grantKey(cfg) { return 'grant:' + scope(cfg); }
function invalidate(ctx,cfg) { storeSet(ctx,grantKey(cfg),''); storeSet(ctx,cacheKey(cfg),''); }
function bindGrant(ctx,cfg,p) {
  const role=JSON.stringify([p.admin,p.fields.slice().sort()]);
  let old;
  try { old=JSON.parse(storeGet(ctx,grantKey(cfg))); } catch(_) {}
  if(!old || old.role!==role || !old.epoch) {
    old={role,epoch:String(Date.now())+':'+Math.random()};
    storeSet(ctx,grantKey(cfg),JSON.stringify(old));
  }
  return JSON.stringify(old);
}
function stop(msg) { const e = new Error(msg); e.noCache = true; return e; }
function denied(e) { return e.noCache || [400,401,403,404,408,429].includes(e.status); }
function profile(j, token, cfg) {
  if (j.username && j.username !== cfg.user) throw stop('会话与当前账号不符');
  return { token, admin: j.is_admin === true || j.is_admin === 1, fields: Array.isArray(j.fields) ? j.fields : [] };
}
async function session(ctx, cfg) {
  const key = 'session:' + scope(cfg), saved = storeGet(ctx,key);
  if (saved) {
    try {
      const j = await httpJson(ctx,cfg,'/api/verify',{headers:{Authorization:'Bearer '+saved}});
      if (j.success === false) throw stop('会话无效');
      return profile(j,saved,cfg);
    } catch(e) { if(e.status !== 401) throw e; storeSet(ctx,key,''); invalidate(ctx,cfg); }
  }
  // 登录及设备确认走网站正常流程；不主动获取公网 IP，不回显响应体。
  let j = await httpJson(ctx,cfg,'/api/login',{body:{username:cfg.user,password:cfg.pass,public_ip:''}});
  if (!j.success && j.pending && j.req_id) {
    const id = encodeURIComponent(j.req_id);
    for (let i=0; i<8 && !(j.success && j.token); i++) {
      await new Promise(r=>setTimeout(r,2000));
      j = await httpJson(ctx,cfg,'/api/login_status?req_id='+id+'&_t='+Date.now());
      if(j.pending === false && !j.success) throw stop('登录未获批准');
    }
  }
  if (!j.success || typeof j.token !== 'string' || !j.token) throw stop('登录未成功；如需设备确认，请在网页端处理');
  const p = profile(j,j.token,cfg); storeSet(ctx,key,j.token); return p;
}
function num(v) { return (typeof v==='number' || (typeof v==='string' && v.trim())) && Number.isFinite(Number(v)) ? Number(v) : null; }
function padCode(v) { const s=String(v == null ? '' : v).trim(); return /^\d{1,6}$/.test(s) ? s.padStart(6,'0') : ''; }
function visible(p,cols,k) {
  if (p.admin) return true;
  const fields = k === 'QUALITY_PICK' || !Array.isArray(cols) || !cols.length ? p.fields : cols;
  return fields.includes('ALL') || fields.includes(k);
}
function flag(v,fallback) {
  if(v===1 || v===true || v==='1' || v==='true') return true;
  if(v===0 || v===false || v==='0' || v==='false') return false;
  return v == null && fallback;
}
function project(it,cols,p) {
  const code=it && padCode(it.SECURITY_CODE);
  if(!code) return null;
  const show=k=>visible(p,cols,k), get=k=>show(k)?it[k]:null;
  const score=num(get('FINANCIAL_SCORE')), change=show('CHANGE_RATIO_VAL')?it.CHANGE_TYPE:null;
  const quality=show('QUALITY_PICK') && flag(it.IS_QUALITY_PICK, num(it.SIGNAL_SCORE)>=4 || (score>=90 && ['增持','新进'].includes(change)));
  const strong=show('QUALITY_PICK') && it.SIGNAL_LEVEL==='强烈看多';
  const heavy=show('QUALITY_PICK') && flag(it.IS_HEAVY_QUALITY,(quality || strong || it.SIGNAL_LEVEL==='看多') && score>=62 && show('CHANGE_RATIO_VAL') && num(it.CHANGE_RATIO_VAL ?? it.HOLD_RATIO_CHANGE)>=1);
  const price=num(get('CURRENT_PRICE'));
  const date=String(get('NOTICE_DATE') || '').trim();
  const rest=date.slice(4), year=/^\d{4}/.test(date)?date.slice(0,4):'';
  const end=/[一1]/.test(rest)?'03-31':/[中半2]/.test(rest)?'06-30':/[三3]/.test(rest)?'09-30':/[年4]/.test(rest)?'12-31':'';
  const notice=/^\d{4}-\d{2}-\d{2}/.test(date)?date.slice(0,10):year&&end?year+'-'+end:'';
  const cost=num(get('REPORT_PRICE')), open=num(get('NOTICE_OPEN_PRICE'));
  const lag=cost>0 && open>0 ? (open-cost)/cost*100 : null;
  const highControl=show('HOLD_NUM') && num(it.FREE_HOLDNUM_RATIO)>=10;
  const flowShare=p.admin && change==='新进';
  const ratio=num(it.CHANGE_RATIO_VAL);
  const chgRatio=!p.admin ? null : flowShare ? (num(it.FREE_HOLDNUM_RATIO) || (ratio>0?ratio:null)) : ratio;
  return {
    code,name:String(it.SECURITY_NAME_ABBR||code),price,pct:null,cost,
    pnl:num(get('CURRENT_PNL_RATIO')),open,noticePnl:num(get('NOTICE_PNL_RATIO')),
    chgRatio,flowShare,chgType:change||'',industry:String(get('INDUSTRY')||''),notice,
    tags:{heavy,highControl}, lag:lag==null?'':lag>=5?'抢跑':Math.abs(lag)<=1.5?'同频':'',
    canQuote:price!=null,held:num(get('HOLD_NUM'))>0,
  };
}
async function visitHoldings(ctx,cfg,p,accept) {
  const headers={Authorization:'Bearer '+p.token};
  for(let page=1;;page++) {
    const path='/api/holdings?page='+page+'&pageSize='+PAGE_SIZE+'&tab=all&search=&timeFilter=latest&sortCol=NOTICE_DATE&sortOrder=desc&filters=%7B%7D&onlyBullish=0&onlyHeavyQuality=1&_t='+Date.now();
    const j=await httpJson(ctx,cfg,path,{headers});
    if (!Array.isArray(j.items)) throw new Error('持仓响应格式不正确');
    for(const it of j.items) accept(it,j.visibleColumns);
    if(page >= (num(j.totalPages)||1) || !j.items.length) break;
    if(page>=50) throw new Error('持仓分页超出组件上限');
  }
}
async function fetchHoldings(ctx,cfg,p) {
  const rows=[];
  await visitHoldings(ctx,cfg,p,(it,cols)=>{const r=project(it,cols,p);if(r) rows.push(r);});
  return rows;
}
async function fetchRealtime(ctx,cfg,p,codes) {
  const out={};
  for(let i=0;i<codes.length;i+=PAGE_SIZE){
    try {
      const j=await httpJson(ctx,cfg,'/api/realtime_price?codes='+codes.slice(i,i+PAGE_SIZE).join(',')+'&_t='+Date.now(),{headers:{Authorization:'Bearer '+p.token},timeout:8000});
      Object.assign(out,j.prices||{});
    } catch(e){if(denied(e)) throw e; /* 无行情时保留已授权的快照 */}
  }
  return out;
}

// 本地时区的「N 天前」日期串（YYYY-MM-DD）
function cutoffDate(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function dateValue(s) {
  const t = Date.parse(String(s || '').slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(t) ? t : 0;
}

function sortList(list, sort) {
  const arr = Array.isArray(list) ? list.slice() : [];   // 畸形入参 → 空表（不抛）
  const s = sort || 'pct';
  arr.sort((a, b) => {
    if (s === 'date') {
      const d = dateValue(b.notice) - dateValue(a.notice);
      if (d) return d;
      return (b.pct == null ? -999 : b.pct) - (a.pct == null ? -999 : a.pct);
    }
    if (s === 'pnl') {
      const p = (b.pnl == null || isNaN(b.pnl) ? -9999 : b.pnl) - (a.pnl == null || isNaN(a.pnl) ? -9999 : a.pnl);
      if (p) return p;
    }
    return (b.pct == null ? -999 : b.pct) - (a.pct == null ? -999 : a.pct);
  });
  return arr;
}

async function loadData(ctx,cfg) {
  let p=await session(ctx,cfg), rows,quotes,grant;
  const cut=cfg.days>0 ? cutoffDate(cfg.days) : '';
  for(let attempt=0;;attempt++) {
    try {
      grant=bindGrant(ctx,cfg,p);
      rows=[];
      const seen=new Set(), codes=[];
      await visitHoldings(ctx,cfg,p,(it,cols)=>{
        const code=it && padCode(it.SECURITY_CODE);
        if(!code || seen.has(code)) return;
        const r=project(it,cols,p);
        if(cut && r.notice && r.notice<cut) return;
        seen.add(code); rows.push(r);
        if(r.canQuote) codes.push(code);
      });
      quotes=await fetchRealtime(ctx,cfg,p,codes); break;
    } catch(e){
      if(e.status!==401 || attempt) throw e;
      storeSet(ctx,'session:'+scope(cfg),''); invalidate(ctx,cfg); p=await session(ctx,cfg);
    }
  }
  // 旧版 cache:site:days 无账号且混有看多集合，不直接当成新版结果。
  // 仅在当前账号已得到同一股票、同一正价格时复用短期同日涨幅，且明确标记缓存。
  const needPrevious=rows.some(r=>r.canQuote && r.price>0 && !(num(quotes[r.code]?.price)>0));
  const old=needPrevious && parseCache(storeGet(ctx,'cache:'+cfg.site+':'+cfg.days),cadenceMs(new Date()));
  const prev=new Map();
  if(old && new Date(old.at).toDateString()===new Date().toDateString()) for(const r of old.list) prev.set(r.code,r);
  let cachedQuote=false;
  for(const r of rows) {
    const q=quotes[r.code];
    if(r.canQuote && q && num(q.price)>0) {
      r.price=num(q.price); r.pct=num(q.change_pct);
      if(r.pnl!=null && r.cost>0 && r.held) r.pnl=Number(((r.price/r.cost-1)*100).toFixed(2));
      if(r.noticePnl!=null && r.open>0) r.noticePnl=Number(((r.price/r.open-1)*100).toFixed(2));
    } else if(r.canQuote && prev.has(r.code) && r.price>0 && prev.get(r.code).price===r.price && num(prev.get(r.code).pct)!=null){
      r.pct=num(prev.get(r.code).pct); cachedQuote=true;
    }
    delete r.canQuote; delete r.held;
  }
  const list=sortList(rows,cfg.sort), data={at:Date.now(),total:list.length,list,cachedQuote,grant};
  // Only omit known row defaults; historical readers treat these fields as absent.
  storeSet(ctx,cacheKey(cfg),JSON.stringify({...data,sparse:1},(k,v)=>
    Object.prototype.hasOwnProperty.call(ROW_DEFAULTS,k) && v===ROW_DEFAULTS[k] ? undefined : v)); return data;
}

// 缓存只在拉取失败时兜底：按站点隔离（换网址不串数据），且超过 3 小时视为过期不用
const ROW_DEFAULTS = {pct:null,cost:null,pnl:null,open:null,noticePnl:null,chgRatio:null,flowShare:false,chgType:'',industry:'',notice:'',lag:''};
const CACHE_TTL = 3 * 60 * 60 * 1000;

/* 纯函数：缓存原文 → 数据结构；坏 JSON / 结构不对 / 超过 ttl 一律 null（缓存坏不致崩） */
function parseCache(raw, ttl) {
  if (!raw) return null;
  let d = null;
  try { d = JSON.parse(raw); } catch (e) { return null; }
  if (!d || !Array.isArray(d.list) || !d.list.every(r=>r && typeof r==='object' && padCode(r.code) && typeof r.name==='string' && (r.notice==null || typeof r.notice==='string') && (r.cost==null || typeof r.cost==='number') && (r.chgRatio==null || typeof r.chgRatio==='number'))) return null;
  const at = Number(d.at) || 0;
  if (!(at>0) || at>Date.now()) return null;
  if (Number.isFinite(ttl) && Date.now() - at > ttl) return null;
  if(d.sparse===1) for(const r of d.list) for(const key in ROW_DEFAULTS) if(!(key in r)) r[key]=ROW_DEFAULTS[key];
  return { list: d.list, total: d.total || d.list.length, at, grant:d.grant, cachedQuote: !!d.cachedQuote, stale: false };
}

/* 新鲜窗口：缓存年龄小于一个刷新周期（交易 5min / 其余 30min）时直接复用，跳过网络 */
function freshData(ctx, cfg) {
  const raw = storeGet(ctx, cacheKey(cfg));
  const c = parseCache(raw, cadenceMs(new Date()));
  return c && c.grant && c.grant===storeGet(ctx,grantKey(cfg)) ? { list: sortList(c.list, cfg.sort), total: c.total, at: c.at, cachedQuote: c.cachedQuote, stale: false } : null;
}

function cachedData(ctx, cfg) {
  const raw = storeGet(ctx, cacheKey(cfg));
  const c = parseCache(raw, CACHE_TTL);
  return c && c.grant && c.grant===storeGet(ctx,grantKey(cfg)) ? { list: sortList(c.list, cfg.sort), total: c.total, at: c.at, cachedQuote: c.cachedQuote, stale: true } : null;
}// ─── 渲染层 ───
function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function clockOf(ms) {
  const d = new Date(ms);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtPrice(v) {
  const n = Number(v);
  if (!(n > 0)) return '—';
  return n >= 1000 ? n.toFixed(0) : n.toFixed(2);
}

function fmtPct(v) {
  if (v == null || isNaN(v)) return '—';
  const n = Number(v);
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
}

function pctColor(v) {
  if (v == null || isNaN(v) || Math.abs(Number(v)) < 0.005) return C.dim;
  return Number(v) > 0 ? C.red : C.green;
}

function fmtCost(v) {
  return v > 0 ? v.toFixed(2) : '—';
}

function fmtChg(it) {
  if (it.chgRatio == null || isNaN(it.chgRatio)) return it.chgType || '—';
  const n = it.chgRatio;
  if (it.flowShare) return '新进 占流通' + n.toFixed(2) + '%';
  return (it.chgType ? it.chgType + ' ' : '') + (n > 0 ? '+' : '') + n.toFixed(2) + '%';
}

// Layout follows the mobile site's field groups; never reserve a column for absent data.
function caption(text, size=9, color=C.sub) { return T(text,{size,color,min:0.83}); }
function quote(it,size) {
  const positive=Number(it.pct)>0, negative=Number(it.pct)<0;
  return S([T(fmtPct(it.pct),{size,weight:'semibold',color:pctColor(it.pct),mono:true})],{
    bg:positive?C.redBg:negative?dyn('#E2F4EB','#103C30'):C.glass,radius:5,pad:[1,4,1,4]});
}
// Three reading anchors for the medium portrait pair: identity, basis, today's quote.
function briefRow(it) {
  const row=nodes=>S(nodes,{gap:4,align:'center'});
  const left=[row([T(it.name,{size:13,weight:'bold',color:C.ink,min:.72}),caption(it.code,8,C.sub)])];
  const rec=[];
  if(it.notice) rec.push(caption('推荐 '+it.notice.slice(5),8.5));
  if(it.chgType||it.chgRatio!=null) rec.push(chip(fmtChg(it),C.purple,C.purpleBg));
  if(rec.length) left.push(row(rec));
  const right=[row([T(fmtPrice(it.price),{size:14,weight:'bold',mono:true,color:C.ink}),quote(it,10)])];
  const cost=[];if(it.cost>0) cost.push(caption('成本 '+fmtCost(it.cost),8.5));
  if(it.pnl!=null) cost.push(caption('成本收益 '+fmtPct(it.pnl),8.5,pctColor(it.pnl)));
  if(cost.length) right.push(row(cost));
  const line=row([S(left,{dir:'column',align:'start',gap:3}),SP(),S(right,{dir:'column',align:'end',gap:3})]);
  const extra=[];if(it.tags?.highControl) extra.push(chip('高控',C.gold,C.goldBg));
  if(it.noticePnl!=null) extra.push(caption('推荐后 '+fmtPct(it.noticePnl),8,pctColor(it.noticePnl)));
  return S([line,extra.length?row([...extra,SP()]):null],{dir:'column',gap:2,pad:[4,0,4,0]});
}
function itemView(it,size,detail,rich) {
  const small=size==='small', dense=!detail, fs=dense||small?10:13;
  const main=[T(it.name,{size:fs,weight:'bold',color:C.ink,min:0.72})];
  if(!small) main.push(caption(it.code,8.5,C.dim));
  main.push(SP());
  if(!small || detail) main.push(T(fmtPrice(it.price),{size:fs,weight:'semibold',color:C.ink,mono:true,min:0.85}));
  if(!small || dense) main.push(quote(it,dense?9:11));
  const lines=[S(main,{gap:4,align:'center'})];
  if(detail) {
    if(small) lines.push(S([caption(it.code,8),SP(),quote(it,9)],{align:'center'}));
    else {
      const meta=[];
      if(it.cost>0) meta.push(caption('成本 '+fmtCost(it.cost)));
      if(it.pnl!=null) meta.push(caption('成本收益 '+fmtPct(it.pnl),9,pctColor(it.pnl)));
      if(meta.length) meta.push(SP());
      if(it.chgType || it.chgRatio!=null) meta.push(chip(fmtChg(it),C.purple,C.purpleBg));
      if(meta.length && meta[meta.length-1].type==='spacer') meta.pop();
      if(meta.length) lines.push(S(meta,{gap:6,align:'center'}));
      if(rich) {
        const aux=[];
        if(it.notice) aux.push(caption('推荐 '+it.notice.slice(5),8.5));
        if(it.noticePnl!=null) aux.push(caption('推荐后 '+fmtPct(it.noticePnl),8.5,pctColor(it.noticePnl)));
        if(it.tags?.highControl) aux.push(chip('高控',C.gold,C.goldBg));
        if(size==='large' && it.lag) aux.push(caption(it.lag,8.5));
        if(size==='large' && it.industry) aux.push(caption(it.industry,8.5));
        if(aux.length) lines.push(S([...aux,SP()],{gap:5,align:'center'}));
      }
    }
  }
  const glass=detail && rich && !small;
  return S(lines,{dir:'column',gap:detail?2:0,...(glass?{bg:C.glass,radius:12,pad:[4,8,4,8]}:{})});
}
function widgetRoot(children) {
  return {type:'widget',padding:[8,11,8,11],gap:4,backgroundGradient:bg(),refreshAfter:refreshAfter(),children};
}
function buildWidget(data,size,cfg) {
  const small=size==='small', large=size==='large', cap=small?5:large?14:6;
  const list=data.list.slice(0,Math.min(cap,cfg.max>0?cfg.max:cap)), n=list.length,total=data.total??data.list.length;
  const count=(n<total?n+'/'+total:total)+'只';
  const top=[...(!small?[S([symbol('chart.line.uptrend.xyaxis',12,C.gold)],{bg:C.goldBg,radius:6,pad:[3,4,3,4]})]:[]),T('重仓绩优',{size:small?12:14,weight:'bold',color:C.ink}),SP(),caption((cfg.days?'近'+cfg.days+'天 · ':'')+count,small?8:9)];
  const state=data.stale?'缓存':data.cachedQuote?'涨幅缓存':'';
  if(size==='medium' && n>0 && n<=2) {
    const rows=[];list.forEach((it,i)=>{if(i) rows.push(S([],{h:1,bg:C.line}));rows.push(briefRow(it));});
    const title=S([S([],{w:3,h:13,bg:C.gold,radius:2}),...top.slice(1)],{align:'center',gap:5});
    const sort=({pct:'当日涨幅',pnl:'成本收益'})[cfg.sort]||'推荐日期';
    return widgetRoot([title,S(rows,{dir:'column',pad:[1,9,1,9],bg:C.glass,radius:12}),S([caption('按'+sort+'排序',8),SP(),caption((state?state+' · ':'')+'更新 '+clockOf(data.at),8,state?C.gold:C.sub)],{align:'center'})]);
  }
  if(!small) top.push(caption((state?state+' ':'')+clockOf(data.at),8.5,state?C.gold:C.dim));
  const children=[S(top,{gap:5,align:'center'})];
  if(small&&state) children.push(caption(state,8,C.gold));
  if(!n) return widgetRoot(children.concat(caption('当前筛选范围没有标的')));
  const detail=n<=(small?2:large?7:3), rich=n<=(large?5:2);
  const rows=[];
  list.forEach((it,i)=>{if(i&&detail&&(!rich||small)) rows.push(S([],{h:1,bg:C.line}));rows.push(itemView(it,size,detail,rich));});
  children.push(S(rows,{dir:'column',gap:detail?(rich?4:2):2}));
  return widgetRoot(children);
}

function buildMessage(title, msg, hint) {
  const children = [
    S(
      [
        symbol('exclamationmark.triangle.fill', 11, C.gold),
        T(title, { size: 12.5, weight: 'semibold', color: C.ink }),
      ],
      { gap: 4, align: 'center' }
    ),
    SP(2),
    T(msg || '未知错误', { size: 10, color: C.sub, lines: 4 }),
  ];
  if (hint) {
    children.push(SP(2));
    children.push(T(hint, { size: 8.5, color: C.dim, lines: 3 }));
  }
  return widgetRoot(children);
}

/* 供离线测试脚本调用（Egern 忽略多余导出） */
export const __internals = {
  readEnv, project, sortList, parseCache, freshData, cachedData, cacheKey, padCode,
  fetchHoldings, fetchRealtime, loadData, buildWidget, session,

};

// ─── 入口 ───
export default async function (ctx) {
  const family = String((ctx && ctx.widgetFamily) || 'systemMedium');
  const size = /small/i.test(family) ? 'small' : /large/i.test(family) ? 'large' : 'medium';
  const cfg = readEnv(ctx);
  try {
    if (!/^https?:\/\/[^/?#@\\\s]+(?:\/[^?#\\\s]*)?$/i.test(cfg.site)) {
      return buildMessage('站点地址无效', '请填写网站地址，不要在地址中附带账号、密码或查询参数。');
    }
    if (!cfg.user || !cfg.pass) {
      return buildMessage('未配置账号', '请在 Egern 模块设置里填写 网站 / 账号 / 密码。');
    }
    // 新鲜窗口内（见 freshData）直接用上次成功数据，重复刷新不再打网络
    const fresh = freshData(ctx, cfg);
    const data = fresh || (await loadData(ctx, cfg));
    return buildWidget(data, size, cfg);
  } catch (e) {
    if (denied(e)) invalidate(ctx,cfg);
    const cached = !denied(e) && cachedData(ctx, cfg);
    if (cached) return buildWidget(cached, size, cfg);
    return buildMessage('拿不到数据', e.noCache ? e.message : e.status ? '站点返回 HTTP ' + e.status : '网络异常或数据格式不符', '请检查网站和账号设置');
  }
}
