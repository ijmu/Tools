/** Egern 看多标的 · 对齐公开 app.js?v=138 的默认持仓视图。
 * 保留 GP_SITE/USER/PASS/DAYS/SORT/MAX、尺寸和刷新周期。缓存仍以 v1 解析，
 * 新结果按站点和账号隔离；未绑定账号的旧缓存仅供已授权行匹配行情。
 */
const NS = 'gp-bullish:v1:';
const DEFAULT_SITE = 'https://gp.xsian.top';
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PAGE_SIZE = 200;
const ROWS = { small: 8, medium: 6, large: 17 };

// ─── 颜色（light / dark 动态色） ───
const dyn = (light, dark) => ({ light, dark });
const C = {
  ink: dyn('#132C42', '#F1F6FC'),
  sub: dyn('#5C6E82', '#A6B6CA'),
  dim: dyn('#8496A8', '#7C8FA6'),
  line: dyn('#E2E9F2', '#243347'),
  panel: dyn('#FFFFFF', '#182338'),
  gold: dyn('#B07808', '#FFD166'),
  goldBg: dyn('#FFF2D2', '#41320E'),
  red: dyn('#D03A3A', '#FF8B72'),
  redBg: dyn('#FFE7E2', '#42201B'),
  green: dyn('#12885A', '#5CD69B'),
  purple: dyn('#6B4FC0', '#B49BFF'),
  purpleBg: dyn('#EDE7FF', '#2C2350'),
  glass: dyn('#FFFFFFB8', '#FFFFFF14'),
};

function bg() {
  return {
    type: 'linear',
    colors: [dyn('#FFFFFF', '#0F1A2E'), dyn('#F1F5FB', '#0B1425'), dyn('#E6EDF7', '#07101D')],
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
  if(!it || !padCode(it.SECURITY_CODE)) return null;
  const show=k=>visible(p,cols,k), get=k=>show(k)?it[k]:null;
  const score=num(get('FINANCIAL_SCORE')), change=show('CHANGE_RATIO_VAL')?it.CHANGE_TYPE:null;
  const quality=show('QUALITY_PICK') && flag(it.IS_QUALITY_PICK, num(it.SIGNAL_SCORE)>=4 || (score>=90 && ['增持','新进'].includes(change)));
  const strong=show('QUALITY_PICK') && it.SIGNAL_LEVEL==='强烈看多';
  const heavy=show('QUALITY_PICK') && flag(it.IS_HEAVY_QUALITY,(quality || strong || it.SIGNAL_LEVEL==='看多') && score>=62 && show('CHANGE_RATIO_VAL') && num(it.CHANGE_RATIO_VAL ?? it.HOLD_RATIO_CHANGE)>=1);
  const code=padCode(it.SECURITY_CODE), price=num(get('CURRENT_PRICE'));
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
async function fetchHoldings(ctx,cfg,p) {
  const rows=[],headers={Authorization:'Bearer '+p.token};
  for(let page=1;;page++) {
    const path='/api/holdings?page='+page+'&pageSize='+PAGE_SIZE+'&tab=all&search=&timeFilter=latest&sortCol=NOTICE_DATE&sortOrder=desc&filters=%7B%7D&onlyBullish=0&onlyHeavyQuality=1&_t='+Date.now();
    const j=await httpJson(ctx,cfg,path,{headers});
    if (!Array.isArray(j.items)) throw new Error('持仓响应格式不正确');
    for(const it of j.items){const row=project(it,j.visibleColumns,p); if(row) rows.push(row);}
    if(page >= (num(j.totalPages)||1) || !j.items.length) break;
    if(page>=50) throw new Error('持仓分页超出组件上限');
  }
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
      const map=new Map();
      for(const r of await fetchHoldings(ctx,cfg,p)) {
        if(cut && r.notice && r.notice<cut) continue;
        if(!map.has(r.code)) map.set(r.code,r); // 服务端按公告日期倒序
      }
      rows=Array.from(map.values());
      quotes=await fetchRealtime(ctx,cfg,p,rows.filter(x=>x.canQuote).map(x=>x.code)); break;
    } catch(e){
      if(e.status!==401 || attempt) throw e;
      storeSet(ctx,'session:'+scope(cfg),''); invalidate(ctx,cfg); p=await session(ctx,cfg);
    }
  }
  // 旧版 cache:site:days 无账号且混有看多集合，不直接当成新版结果。
  // 仅在当前账号已得到同一股票、同一正价格时复用短期同日涨幅，且明确标记缓存。
  const old=parseCache(storeGet(ctx,'cache:'+cfg.site+':'+cfg.days),cadenceMs(new Date()));
  const prev=new Map(old && new Date(old.at).toDateString()===new Date().toDateString()?old.list.map(r=>[r.code,r]):[]);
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
  storeSet(ctx,cacheKey(cfg),JSON.stringify(data)); return data;
}

// 缓存只在拉取失败时兜底：按站点隔离（换网址不串数据），且超过 3 小时视为过期不用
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

function tagChips(tags) {
  return S([
    tags && tags.highControl && chip('控',C.gold,C.goldBg),
    tags && tags.heavy && chip('绩',C.purple,C.purpleBg),
  ], {gap:2,align:'center'});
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

// 副行：成本价 / 收益率 / 调仓变动（各自按涨跌着色）
// 列宽表：代码/日期/成本/收益/调仓各自成列，不随 chip 数量与名称长度推移
const COL = {
  small: { chips: 0, name: 36, code: 25, date: 0, price: 34, pct: 47 },
  medium: { chips: 46, name: 48, code: 30, date: 38, price: 46, pct: 58, cost: 50, pnl: 58, chg: 78 },
  large: { chips: 46, name: 66, code: 36, date: 42, price: 54, pct: 66, cost: 56, pnl: 64, chg: 88 },
};

// tag 紧贴名称左侧，整组右对齐：名称右边缘固定 → 代码/日期列对齐
// 固定宽度列：Egern 的 text 不认 width，只能用 column stack + alignItems 锁列宽
function col(node, w, align) {
  if (!w) return node;
  return S([node], { dir: 'column', w: w, align: align || 'start' });
}

// tag 占固定列（左对齐），名称从固定 x 左对齐开始 —— 只动这两列，其余保持原样
function nameGroup(it, size, nameSize) {
  const c = COL[size] || COL.medium;
  return S(
    [
      col(S(tagChips(it.tags).children, { gap: 2, align: 'center' }), c.chips, 'start'),
      col(T(it.name, { size: nameSize, weight: 'semibold', color: C.ink, min: 0.8 }), c.name, 'start'),
    ],
    { gap: 4, align: 'center' }
  );
}

function metaNodes(it, size, withNotice, c) {
  const out = [];
  if (it.cost > 0) out.push(col(T('成本 ' + fmtCost(it.cost), { size: size, color: C.dim, mono: true }), c && c.cost, 'start'));
  if (it.pnl != null && !isNaN(it.pnl))
    out.push(col(T('收益 ' + fmtPct(it.pnl), { size: size, weight: 'semibold', color: pctColor(it.pnl) }), c && c.pnl, 'start'));
  const chg = fmtChg(it);
  if (chg !== '—') {
    // 幅度站点未下发（普通账号 CHANGE_RATIO_VAL 全为 null），按方向着色：增持/新进=红，减持=绿
    const chgColor =
      it.chgRatio != null && !isNaN(it.chgRatio)
        ? pctColor(it.chgRatio)
        : it.chgType === '减持'
        ? C.green
        : it.chgType
        ? C.red
        : C.dim;
    out.push(col(T('调仓 ' + chg, { size: size, weight: 'semibold', color: chgColor, min: 0.75 }), c && c.chg, 'start'));
  }
  return out;
}
function stockEntry(it, size, dual) {
  const c = COL[size] || COL.medium;
  if (size === 'small') {
    if (!dual) return stockRow(it, true);
    return S(
      [
        S(
          [
            col(T(it.name, { size: 9.5, weight: 'semibold', color: C.ink, min: 0.7 }), c.name, 'start'),
            col(T(it.code, { size: 7, color: C.dim, mono: true }), c.code, 'start'),
            SP(),
            col(T(fmtPrice(it.price), { size: 9.5, weight: 'semibold', color: C.ink, mono: true }), c.price, 'end'),
          ],
          { gap: 3, align: 'center' }
        ),
        S([pctPill(it, 8.5, c), SP()].concat(metaNodes(it, 7.5, false, c)), { gap: 3, align: 'center' }),
      ],
      { dir: 'column', gap: 2 }
    );
  }
  if (!dual) return stockRow(it, false);
  return S(
    [
      S(
        [
          nameGroup(it, size, 11.5),
          col(T(it.code, { size: 8, color: C.dim, mono: true }), c.code, 'start'),
          dateBadge(it, 8, c),
          SP(),
          col(T(fmtPrice(it.price), { size: 11.5, weight: 'semibold', color: C.ink, mono: true }), c.price, 'end'),
          pctPill(it, 11, c),
        ],
        { gap: 4, align: 'center' }
      ),
      S([col(null, c.chips + 4)].concat(metaNodes(it, 9, true, c)), { gap: 6, align: 'center' }),
    ],
    { dir: 'column', gap: 2 }
  );
}
function pctPill(it, size, c) {
  return col(
    S([T(fmtPct(it.pct), { size: size, weight: 'bold', color: '#FFFFFF', mono: true })], {
      bg: pctColor(it.pct),
      radius: 4,
      pad: [2, 5, 2, 5],
    }),
    c.pct,
    'end'
  );
}
function dateBadge(it, size, c) {
  if (!it.notice) return col(null, c && c.date);
  return col(
    S([symbol('calendar', size, C.dim), T(it.notice.slice(5), { size: size, color: C.dim, mono: true })], {
      gap: 2,
      align: 'center',
    }),
    c && c.date,
    'start'
  );
}
function stockRow(it, compact) {
  const c = compact ? COL.small : COL.medium;
  if (compact) {
    return S(
      [
        col(T(it.name, { size: 9.5, weight: 'semibold', color: C.ink, min: 0.7 }), c.name, 'start'),
        col(T(it.code, { size: 7.5, color: C.dim, mono: true }), c.code, 'start'),
        SP(),
        col(T(fmtPrice(it.price), { size: 9.5, weight: 'semibold', color: C.ink, mono: true }), c.price, 'end'),
        pctPill(it, 8.5, c),
      ],
      { gap: 3, align: 'center' }
    );
  }
  return S(
    [
      nameGroup(it, 'medium', 11.5),
      col(T(it.code, { size: 8, color: C.dim, mono: true }), c.code, 'start'),
      dateBadge(it, 8, c),
      SP(),
      col(T(fmtPrice(it.price), { size: 11.5, weight: 'semibold', color: C.ink, mono: true }), c.price, 'end'),
      pctPill(it, 11, c),
    ],
    { gap: 4, align: 'center' }
  );
}
function stockCard(it, three) {
  const c = COL.large;
  const main = S(
    [
      nameGroup(it, 'large', 15),
      col(T(it.code, { size: 9.5, color: C.dim, mono: true }), c.code, 'start'),
      SP(),
      col(T(fmtPrice(it.price), { size: 15, weight: 'semibold', color: C.ink, mono: true }), c.price, 'end'),
      pctPill(it, 12.5, c),
    ],
    { gap: 5, align: 'center' }
  );
  if (!three) {
    const right = [];
    if (it.notice) right.push(dateBadge(it, 9.5, c));
    if (it.industry) right.push(T('· ' + it.industry, { size: 9.5, color: C.dim, min: 0.7 }));
    const meta = metaNodes(it, 9.5, true, c).concat([SP()], right);
    return S([main, S([SP()].concat(meta), { gap: 5, align: 'center' })], {
      dir: 'column',
      gap: 5,
      pad: [10, 12, 10, 12],
      bg: C.glass,
      radius: 12,
    });
  }
  // 三行卡：主行 / 成本·收益·调仓 / 推荐日期·行业
  const foot = [];
  if (it.notice) foot.push(dateBadge(it, 9, c));
  if (it.noticePnl!=null) foot.push(T('推荐后 '+fmtPct(it.noticePnl),{size:9,color:pctColor(it.noticePnl)}));
  if (it.lag) foot.push(chip(it.lag,C.gold,C.goldBg));
  if (it.industry) foot.push(T('· ' + it.industry, { size: 9, color: C.dim, min: 0.7 }));
  return S(
    [main, S(metaNodes(it, 10, true, c), { gap: 8, align: 'center' }), S(foot, { gap: 3, align: 'center' })],
    { dir: 'column', gap: 5, pad: [10, 12, 10, 12], bg: C.glass, radius: 12 }
  );
}
function legend() {
  const sz = 8;
  const item = (label, name, fg, bgc) =>
    S([chip(label, fg, bgc), T(name, { size: sz, color: C.dim })], { gap: 2, align: 'center' });
  return S(
    [
      item('控', '高控', C.gold, C.goldBg),
      SP(10),
      item('绩', '重仓绩优', C.purple, C.purpleBg),
    ],
    { align: 'center', gap: 0 }
  );
}

function header(list, data, cfg) {
  const n = data.total || list.length;
  const count = (cfg.days > 0 ? '近' + cfg.days + '天 ' : '') + n + ' 只' + (data.stale ? ' · 缓存' : data.cachedQuote ? ' · 涨幅缓存' : '');
  return S(
    [
      symbol('chart.line.uptrend.xyaxis', 12, C.gold),
      T('重仓绩优', { size: 13.5, weight: 'bold', color: C.ink }),
      SP(),
      T(count, { size: 9, color: data.stale ? C.gold : C.sub, min: 0.8 }),
      SP(5),
      T(clockOf(data.at), { size: 9, color: C.dim, mono: true }),
    ],
    { gap: 5, align: 'center' }
  );
}

function widgetRoot(children) {
  return {
    type: 'widget',
    padding: [4, 12, 4, 12], // 上下留白一致：图例贴底、头部也贴顶
    gap: 3,
    backgroundGradient: bg(),
    refreshAfter: refreshAfter(),
    children,
  };
}

// 行数少时把行距撑开，避免大片留白；行数多时保持紧凑
function rowGapFor(size, n, rowH, hasLegend) {
  const H = size === 'large' ? 382 : 170;
  const fixed = 8 + 16.5 + 12 + (hasLegend ? 12.6 : 0); // padding + 头部 + widget 间隙 + 图例
  if (n <= 1) return 3;
  const g = Math.floor((H - fixed - n * rowH) / (n - 1));
  return Math.max(3, Math.min(8, g));
}

function buildWidget(data, size, cfg) {
  const limit = cfg.max > 0 ? cfg.max : ROWS[size] || ROWS.medium;
  const list = data.list.slice(0, limit);
  if (!list.length) return widgetRoot([header([],data,cfg), T('当前筛选范围没有标的', {color:C.sub})]);
  const hasLegend = size !== 'small';
  const useCards = size === 'large' && list.length <= 5;
  const dual = (size === 'small' || size === 'medium') && list.length <= 3;
  let body;
// 标的按正常间距紧凑排列，位置不被拉伸
  if (useCards) {
    const three = list.length <= 4;
    body = S(list.map((it) => stockCard(it, three)), { dir: 'column', gap: 10 });
  } else {
    const rowH = dual ? (size === 'small' ? 30 : 33.5) : 15.5;
    const gap = Math.max(2, Math.floor(rowGapFor(size, list.length, rowH, hasLegend) / 2));
    // 行间加 1pt 分隔线，列表更表格化
    const kids = [];
    list.forEach((it, i) => {
      if (i > 0) kids.push(S([], { h: 1, bg: C.line }));
      kids.push(stockEntry(it, size, dual));
    });
    body = S(kids, { dir: 'column', gap: gap });
  }
  // 头部 → 标的列表 → （弹性留白）→ 图例，图例固定左下角
  const children = [header(list, data, cfg), body, SP()];
  if (hasLegend) children.push(legend(size));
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
