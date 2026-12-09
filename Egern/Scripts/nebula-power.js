/* [组C优化 2026-12-04] ①提速：排行榜请求与模型表请求并行（原串行，Cookie 模式省一个 RTT）；缓存层新增 Egern ctx.storage 持久化（键仍为 nebula_power_cache，$persistentStore/内存兜底保留），跨刷新可真正回放。
 * ②健壮性：HTTP 4xx 立即失败、不再换通道重试；数值解析统一 numOr0 兜底（额度/价格/余额畸形值不再向 UI 泄漏 NaN，额度非法视为不限量）。
 * ③computeSubsidy 对 null / 非数组 data 防御；fmtPower/fmtCny 非有限数返回 '0'；删未用色板 C.card/C.danger 与 computeSubsidy.lbUsed 死键。
 * ④env（NEBULA_*）、缓存键、组件结构、刷新节奏（nextRefresh 10min）均不变；cacheRead/cacheWrite/numOr0 进 __internals 供测试。
 */
/**
 * 星云AI 电力补贴 · Egern 独立小组件脚本（generic）
 *
 * 【用途 / 调用入口】
 * 展示官网模型、电价、补贴与今日用量排行；当前 Egern/Modules 下没有对应模块文件。
 * 手动添加 generic 脚本后，在小组件画廊中选择 nebula-power。
 *
 * 【环境变量】
 * NEBULA_TOP：显示数量，默认 Medium 4 / Large 6。
 * NEBULA_SORT：usage（默认）/ smart / power / price。
 * NEBULA_COOKIE：可选，仅用于显示个人余额与电力包剩余；不得写入仓库、日志或公开配置。
 *
 * 【刷新 / 缓存】
 * 刷新时间由 nextRefresh() 按脚本既有规则计算；模型列表使用 nebula_power_cache 本地缓存兜底。
 *
 * 【数据来源】
 * 公开模型接口：POST https://ai.ipix.ink/guest/models，返回模型、补贴、价格、上下文及汇率。
 * 补贴有效性按日期、北京时间时段和额度字段判断；能力分由当前接口数据动态计算。
 * 电价单位为 ⚡/100K tokens（1M = ×10），金额按接口 rmb_rate 换算。
 *
 * 【维护边界】
 * 本文件为独立脚本。接口字段变化时需同时核对补贴口径、缓存兜底和展示字段；
 * 不得借注释整理改动评分、价格换算、个人数据请求或 Widget DSL。
 */

const MODELS_API = 'https://ai.ipix.ink/guest/models';
const USAGE_API = 'https://ai.ipix.ink/user/usage';
const LEADERBOARD_API = 'https://ai.ipix.ink/user/leaderboard';
const CNY_PER_POWER = 0.01; // 兜底单价；实际以接口 rmb_rate 为准

/* 能力分（0-100）：**不内置模型名单** —— 全部按本次接口数据 + 模型名当场算，
 * 管理员上新立即生效，不需要改脚本。
 * ① 官网原价 price（不含补贴价）在本次列表内对数归一：站点定价 = 管理员给的市场定位（70 分）
 * ② 同族代次：家族内按 主版本.次版本 排名，最新 +14 / 次新 +8 / 其余 +3（新一代可越上一代旗舰）
 * ③ 档位词：Ultra·Max·Pro·Plus +8 / 标准 0 / Flash·Turbo -8 / Lite·Mini·Nano -12 / Exp·Preview -4
 * ④ 描述与上下文微调：万亿参数 +6、旗舰 +4、轻量·极速 -4、context ≥ 1M +4 */
/** 任意输入 → 有限数（畸形一律 0，金额/用量不允许 NaN 进 UI） */
const numOr0 = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const TIER_WORDS = [[/Ultra|Max|Pro|Plus|Opus/i, 8], [/Flash|Turbo|Air/i, -8], [/Lite|Mini|Nano/i, -12], [/Exp|Preview/i, -4]];
const tierScore = (name) => TIER_WORDS.reduce((s, [re, w]) => (re.test(name) ? s + w : s), 0);
const familyOf = (name) => String(name).split(/[-_ ]/)[0].replace(/\d+.*$/, '') || String(name);
const verOf = (name) => { const m = String(name).match(/(\d+)(?:\.(\d+))?/); return m ? Number(m[1]) * 100 + Number(m[2] || 0) : 0; };

/** 单模型打分。ref = 原价归一基准（本次列表最大原价的对数），rankBonus = 同族代次加成表 */
function scoreModel(m, ref, rankBonus) {
  const name = String((m && m.display_name) || '');
  const desc = String((m && m.description) || '');
  let s = ref > 0 ? (70 * Math.log(1 + Math.max(0, numOr0(m && m.price)))) / ref : 35;
  s += (rankBonus && rankBonus[name]) || 3;
  s += tierScore(name);
  if (/万亿|2\.4T|2\.8万亿|7430 亿|千亿/.test(desc)) s += 6;
  if (/旗舰|最强|第一|Opus/.test(desc)) s += 4;
  if (/轻量|高速|极速|更快/.test(desc)) s -= 4;
  if (Number((m && m.context_limit) || 0) >= 1000000) s += 4;
  return Math.max(0, Math.min(100, Math.round(s)));
}

/** 由「本次接口返回的模型表」生成评分函数：基准、家族代次全部取自数据本身 */
function capabilityScorer(list) {
  const ref = Math.log(1 + list.reduce((v, m) => Math.max(v, numOr0(m && m.price)), 1));
  const fams = Object.create(null);
  for (const m of list) {
    const f = familyOf(m && m.display_name);
    (fams[f] = fams[f] || []).push(m);
  }
  const rankBonus = {};
  for (const f in fams) {
    fams[f].slice()
      .sort((a, b) => (verOf(b.display_name) - verOf(a.display_name)) || (tierScore(b.display_name) - tierScore(a.display_name)))
      .forEach((m, i) => { rankBonus[m.display_name] = i ? (i === 1 ? 8 : 3) : 14; });
  }
  return (m) => scoreModel(m, ref, rankBonus);
}

/** 展示排序：usage=今日用量榜（默认，用量降序）· smart=综合分（能力50%+人气30%+补贴20%）
 *  power=纯能力优先 · price=省钱优先（有效电价升序）。
 *  除 usage 外，可用度分层最优先：生效档 > 时段内但额度耗尽 > 时段外。 */
function displayRows(rows, mode) {
  const arr = (rows || []).slice();
  const byName = (a, b) => String(a.m.display_name).localeCompare(String(b.m.display_name));
  const tier = (a, b) => (mode === 'usage'
    ? (b.useRaw - a.useRaw) || (a.eff - b.eff) || byName(a, b)
    : ((b.usable - a.usable)
      || (mode === 'price' ? (a.eff - b.eff) || (b.depthEff - a.depthEff) : mode === 'power' ? (b.cap - a.cap) || (a.eff - b.eff) : (b.score - a.score) || (a.eff - b.eff))
      || byName(a, b)));
  return arr.sort(tier);
}

/* ============================ 时间（纯算术时区，不依赖 Intl） ============================ */

const pad2 = (n) => String(n).padStart(2, '0');

/** 北京时间快照：Date.now() 是绝对时间，+8h 后用 getUTC* 读取即为北京时间 */
function bjNow(ms) {
  const d = new Date((ms == null ? Date.now() : ms) + 8 * 3600 * 1000);
  const ymd = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  return { ymd, hm, full: `${ymd} ${hm}:${pad2(d.getUTCSeconds())}`, h: d.getUTCHours(), mi: d.getUTCMinutes() };
}

/* ============================ 补贴判定 ============================ */

/** 把 discount_end 归一化成可比字符串；10 位 = 当天 23:59:59 */
function normEnd(end) {
  let s = String(end).replace('T', ' ').trim();
  if (s.length <= 10) return s + ' 23:59:59';
  if (s.length < 19) s += ':00';
  return s.slice(0, 19);
}

/** 结束时间是否已过（与前端 _discountEndExpired 同逻辑） */
function endExpired(end, nowFull) {
  if (!end) return false;
  return nowFull.slice(0, 19) > normEnd(end);
}

/** 每日时段判定；跨零点环绕处理；只有一端有值时该段不生效 */
function inDailyWindow(hm, ds, de) {
  if (!ds || !de) return true;
  if (ds <= de) return ds <= hm && hm <= de;
  return hm >= ds || hm <= de;
}

/** 补贴是否处于生效态（不含额度判断） */
function subsidyActive(m, now) {
  if (!m || m.discount_price == null) return false;
  if (m.discount_start && now.ymd < String(m.discount_start).slice(0, 10)) return false;
  if (endExpired(m.discount_end, now.full)) return false;
  if (!inDailyWindow(now.hm, m.discount_daily_start, m.discount_daily_end)) return false;
  return true;
}

/** 额度状态：discount_quota 为空 = 不限量 */
function quotaState(m) {
  const q0 = m.discount_quota == null ? null : Number(m.discount_quota);
  const q = q0 != null && Number.isFinite(q0) ? q0 : null;   // 非法额度视为未配置（不限量）
  const used = numOr0(m.discount_used);
  if (q == null) return { unlimited: true, total: null, used, left: null, depleted: false };
  const left = Math.max(0, q - used);
  return { unlimited: false, total: q, used, left, depleted: left <= 0 };
}

/** 当前实际电价（补贴生效则用 discount_price） */
function effPrice(m, active) {
  const base = numOr0(m.price);
  if (active && m.discount_price != null) {
    const dp = Number(m.discount_price);
    if (Number.isFinite(dp)) return dp;   // 补贴价畸形（非数字）→ 回退原价
  }
  return base;
}

/** 补贴力度（0~1） */
function depth(m) {
  const p = numOr0(m.price);
  const dp = Number(m.discount_price);
  if (!p || m.discount_price == null || !isFinite(dp)) return 0;
  return Math.max(0, (p - dp) / p);
}

/** 每日时段标签；无时段返回 '' */
function windowLabel(m) {
  if (m.discount_daily_start && m.discount_daily_end) return `${m.discount_daily_start}-${m.discount_daily_end}`;
  return '';
}

/** 下一个即将开启的补贴时段（用于无补贴时的提示） */
function nextWindow(rows, now) {
  let best = null;
  for (const r of rows) {
    const ds = r.m.discount_daily_start, de = r.m.discount_daily_end;
    if (!ds || !de) continue;
    if (inDailyWindow(now.hm, ds, de)) continue;
    if (now.hm < ds) {
      const mins = hmToMin(ds) - hmToMin(now.hm);
      if (!best || mins < best.mins) best = { mins, ds, de, name: r.m.display_name };
    }
  }
  return best;
}
const hmToMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

/* ============================ HTTP 垫片 v2 ============================
 * Egern 真实 API（对社区实机组件核实）：ctx.http.get(url, {timeout}) → Response，
 * 必须再 await res.text() / res.json()。post 同构。
 * 这里按优先级依次尝试：ctx.http(url,init) → ctx.http({url,...}) → $httpClient 回调 → fetch，
 * 全部失败时抛出带各通道死因的聚合错误（会显示在小组件上，便于远程排障）。
 * ========================================================================== */

async function readBody(res) {
  if (res == null) return '';
  if (typeof res === 'string') return res;
  if (typeof res.text === 'function') return String(await res.text());
  if (typeof res.json === 'function') { try { return JSON.stringify(await res.json()); } catch (_) { return ''; } }
  if (typeof res.body === 'string') return res.body;
  if (typeof res.data === 'string') return res.data;
  if (res.data && typeof res.data === 'object') return JSON.stringify(res.data);
  try { return JSON.stringify(res); } catch (_) { return ''; }
}

function bodyText(b) {
  if (b == null) return '';
  if (typeof b === 'string') return b;
  if (typeof b.text === 'string') return b.text;
  if (typeof b.body === 'string') return b.body;
  try { return JSON.stringify(b); } catch (_) { return ''; }
}

/** 统一请求：opts = {url, method, headers, body, expect(json)->bool, prefer(上次成功通道), budget(总预算ms)}
 *  成功返回 {status, text, json, via(通道名)} */
async function httpJson(ctx, opts) {
  const method = (opts.method || 'GET').toUpperCase();
  const lower = method.toLowerCase();
  const headers = Object.assign({ 'User-Agent': 'Egern/nebula-power' }, opts.headers || {});
  const init = { method, headers, timeout: 5000 };
  if (opts.body != null) init.body = opts.body;
  const url = opts.url;

  const errs = [];
  const attempts = [];
  const h = ctx && ctx.http;
  if (h && typeof h[lower] === 'function') {
    attempts.push(['ctx.http(url,init)', async () => {
      const res = await h[lower](url, init);
      return { status: (res && (res.status || res.statusCode)) || 0, text: await readBody(res) };
    }]);
    attempts.push(['ctx.http({url,...})', async () => {
      const res = await h[lower](Object.assign({ url }, init));
      return { status: (res && (res.status || res.statusCode)) || 0, text: await readBody(res) };
    }]);
  }
  const client = typeof globalThis.$httpClient !== 'undefined' ? globalThis.$httpClient : null;
  if (client && typeof client[lower] === 'function') {
    attempts.push(['$httpClient', () => new Promise((resolve, reject) => {
      let settled = false;
      const fin = (r) => { if (!settled) { settled = true; resolve(r); } };
      const rej = (e) => { if (!settled) { settled = true; reject(e instanceof Error ? e : new Error(String(e))); } };
      const timer = typeof setTimeout === 'function' ? setTimeout(() => rej(new Error('超时')), 5000) : null;
      try {
        client[lower]({ url, headers, body: opts.body }, (err, resp, body) => {
          if (timer) clearTimeout(timer);
          if (err) return rej(err);
          fin({ status: (resp && (resp.status || resp.statusCode)) || 0, text: bodyText(body) });
        });
      } catch (e) { if (timer) clearTimeout(timer); rej(e); }
    })]);
  }
  if (typeof fetch === 'function') {
    attempts.push(['fetch', async () => {
      const res = await fetch(url, { method, headers, body: opts.body });
      return { status: res.status, text: await res.text() };
    }]);
  }
  // 上次成功的通道提到最前（省去逐个试错，小部件进程的渲染窗口很宝贵）
  if (opts.prefer) {
    const i = attempts.findIndex(([n]) => n === opts.prefer);
    if (i > 0) attempts.unshift(...attempts.splice(i, 1));
  }
  const deadline = Date.now() + (opts.budget || 9000);
  for (const [name, run] of attempts) {
    if (Date.now() > deadline - 1200) { errs.push(name + ': 跳过(超预算)'); continue; }
    let r;
    try { r = await run(); } catch (e) { errs.push(name + ': ' + (e && e.message ? e.message : String(e))); continue; }
    if (r.status >= 400 && r.status < 500) {   // 4xx：服务端明确拒绝，换通道/重试都不会更好 → 立即失败
      errs.push(name + ': HTTP ' + r.status);
      break;
    }
    let j = null;
    try { j = JSON.parse(r.text); } catch (_) { /* 非 JSON */ }
    if (j != null && opts.expect && !opts.expect(j)) {
      const d = j && j.detail ? ' detail=' + String(j.detail).slice(0, 60) : '';
      errs.push(name + ': HTTP ' + r.status + d);
      continue;
    }
    if (j == null && r.status >= 400) { errs.push(name + ': HTTP ' + r.status); continue; }
    return { status: r.status, text: r.text, json: j, via: name };
  }
  const msg = errs.length ? errs.join(' | ') : '无可用通道（ctx.http/$httpClient/fetch 均缺失）';
  throw new Error(String(msg).slice(0, 150));
}

/* ============================ 持久缓存（ctx.storage → $persistentStore → 内存兜底） ============================ */

const STORE_KEY = 'nebula_power_cache';
let _memCache = null;

function cacheRead(ctx) {
  try {
    const st = ctx && ctx.storage;
    let c = null;
    if (st && typeof st.getJSON === 'function') c = st.getJSON(STORE_KEY);
    else if (st && typeof st.get === 'function') { const raw = st.get(STORE_KEY); c = raw ? JSON.parse(raw) : null; }
    if (c && c.json) { _memCache = c; return c; }
  } catch (_) { /* 存储坏就当没有 */ }
  try {
    const ps = typeof globalThis.$persistentStore !== 'undefined' ? globalThis.$persistentStore : null;
    if (ps && typeof ps.read === 'function') {
      const raw = ps.read(STORE_KEY);
      const c = raw ? JSON.parse(raw) : null;
      if (c && c.json) { _memCache = c; return c; }
    }
  } catch (_) {}
  return _memCache;
}
function cacheWrite(ctx, c) {
  _memCache = c;
  let ok = false;
  try {
    const st = ctx && ctx.storage;
    if (st && typeof st.setJSON === 'function') ok = !!st.setJSON(STORE_KEY, c);
    else if (st && typeof st.set === 'function') ok = !!st.set(STORE_KEY, JSON.stringify(c));
  } catch (_) {}
  try {
    const ps = typeof globalThis.$persistentStore !== 'undefined' ? globalThis.$persistentStore : null;
    if (ps && typeof ps.write === 'function') ok = !!ps.write(JSON.stringify(c), STORE_KEY) || ok;
  } catch (_) {}
  return ok;
}

/* ============================ 取数 ============================ */

/** 今日用量原始值（"当前使用量"）：有平台排行榜（Cookie 模式）用真实 tokens，
 *  否则用接口公开的 discount_used —— 补贴池今日消耗，就是全站今天在这个模型上的真实用票。 */
function usageMap(lbModels, rows) {
  const out = {};
  if (Array.isArray(lbModels) && lbModels.length) {
    for (const it of lbModels) { if (!it) continue; const v = Number(it.tokens || it.credit || 0); if (it.model && v > 0) out[it.model] = v; }
    return out;
  }
  for (const it of rows || []) {
    const v = Number((it && it.discount_used) || 0);
    const key = (it && (it.id || it.display_name)) || '';
    if (key && v > 0) out[key] = v;
  }
  return out;
}

/** 用量 → 人气分 0-100（对数刻度，只作 smart 模式的次要项） */
function popularityMap(raw) {
  const vals = raw || {};
  let max = 0;
  for (const k in vals) { const v = Number(vals[k]); if (Number.isFinite(v) && v > max) max = v; }
  const out = {};
  const L = Math.log(1 + Math.max(max, 1));
  for (const k in vals) {
    const v = Number(vals[k]);
    if (!Number.isFinite(v) || v <= 0) continue;   // 畸形/零值不进人气表（原实现会产生 NaN）
    out[k] = Math.max(1, Math.min(100, Math.round(100 * Math.log(1 + v) / L)));
  }
  return out;
}

/** 纯计算：接口 JSON → 汇总结构（不碰网络）。lb = 平台模型排行榜（可选，Cookie 模式才有） */
function computeSubsidy(json, now, lb, prevJson) {
  // 防御：丢掉 null 条目，并给缺名字的模型补 id 作显示名 —— 否则卡片上会出现 undefined
  const src = json && typeof json === 'object' ? json : {};   // 畸形响应（null 等）按空表处理
  const rawList = src.data || src.models;
  const list = (Array.isArray(rawList) ? rawList : [])
    .filter((m) => m && (m.display_name || m.id))
    .map((m) => (m.display_name ? m : Object.assign({}, m, { display_name: String(m.id) })));
  const rate = typeof src.rmb_rate === 'number' && src.rmb_rate > 0 ? src.rmb_rate : CNY_PER_POWER;
  const useMap = usageMap(lb, list);       // 原始今日用量
  const popMap = popularityMap(useMap);    // 对数归一 0-100（smart 模式用）
  const useUnit = (Array.isArray(lb) && lb.length) ? 'tk' : '⚡';
  const capOf = capabilityScorer(list);   // 评分基准取本次列表自身：新老模型同一标度
  // 新模型：与上一次成功拉取的名单对比（管理员上新即刻标出，无需改脚本、无需重新推送）
  const prevList = prevJson && (prevJson.data || prevJson.models);
  const prevNames = new Set((Array.isArray(prevList) ? prevList : []).map(x => x && x.display_name));
  const newNames = prevNames.size ? list.map((m) => m && m.display_name).filter((n) => n && !prevNames.has(n)) : [];

  const rows = [];
  for (const m of list) {
    const q = quotaState(m);
    const timeOk = subsidyActive(m, now);
    const price = effPrice(m, timeOk);
    const pop = popMap[m.id] != null ? popMap[m.id]
      : (popMap[m.display_name] != null ? popMap[m.display_name] : 0);
    const useRaw = useMap[m.id] != null ? useMap[m.id]
      : (useMap[m.display_name] != null ? useMap[m.display_name] : 0);
    const cap = capOf(m);
    // 实扣价只看时段：额度池耗尽不改实扣价（实账单证实，计数器到 quota 封顶只是记账）
    const active = timeOk;
    const depthEff = depth(m);
    rows.push({
      m, q, timeOk, active, price,
      hasSubsidy: m.discount_price != null,
      isNew: newNames.indexOf(m.display_name) >= 0,
      useRaw,
      useTxt: useRaw > 0 ? (useUnit === 'tk' ? fmtPower(useRaw) + ' tk' : '⚡' + fmtPower(useRaw)) : '',
      depth: depthEff,
      depthEff,
      eff: price,
      cap, pop,
      usable: timeOk ? 2 : 0,
      score: Math.round((0.5 * cap + 0.3 * pop + 0.2 * Math.round(depthEff * 100)) * 10) / 10,
    });
  }
  // 排序：有效电价升序 → 补贴力度降序 → 名称（展示序由 displayRows 定）
  rows.sort((a, b) => (a.eff - b.eff) || (b.depth - a.depth) || String(a.m.display_name).localeCompare(String(b.m.display_name)));
  const subsidised = rows.filter((r) => r.hasSubsidy);
  const activeRows = subsidised.filter((r) => r.active);
  const best = rows[0] || null;
  const deepest = subsidised.slice().sort((a, b) => b.depth - a.depth)[0] || null;
  const siteCount = rows.filter((r) => r.timeOk).length; // 官网「补贴生效中」口径：只看时段
  const usedN = rows.filter((r) => r.useRaw > 0).length; // 今日有用量的模型数
  return { rows, subsidised, activeRows, deepest, best, rate, total: rows.length, siteCount, usedN, useUnit, newNames, newCount: newNames.length };
}

// Only fields read by pricing, scoring, and the widget enter persistent storage.
const MODEL_FIELDS = 'id display_name description context_limit price group discount_price discount_start discount_end discount_daily_start discount_daily_end discount_quota discount_used'.split(' ');
function modelForCache(row) {
  if (!row || typeof row !== 'object') return null;
  const result = {};
  for (const key of MODEL_FIELDS) if (row[key] !== undefined) result[key] = row[key];
  return result;
}
/** 公开补贴数据：实时优先；失败回放上次成功缓存（标「缓存 HH:MM」），冷启动全挂才抛错。
 *  lbP = 平台模型排行榜 Promise（可选，Cookie 模式才有；与模型请求并行，没有就用人气代理） */
async function loadSubsidy(ctx, now, lbP) {
  const memo = cacheRead(ctx);
  // 排行榜请求已在 renderWidget 先发出，这里拿到模型响应后再等它 → 两个请求真正并行
  const settleLb = () => (lbP && typeof lbP.then === 'function' ? lbP : Promise.resolve(lbP));
  try {
    const res = await httpJson(ctx, {
      url: MODELS_API, method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'public' }),
      expect: (j) => !!(j && (j.data || j.groups)),
      prefer: memo && memo.tr,
      budget: 9000,
    });
    const json = res.json || JSON.parse(res.text);
    const list = json.data || json.models || [];
    const prev = memo && memo.json;   // 上一轮名单：用于标出本次新上架的模型
    const lb = await settleLb();
    // 官网给了空表（维护 / 接口改版）：不覆盖缓存、直接回放上次数据，别把空表写进去
    if (!list.length && prev) {
      const out = computeSubsidy(prev, now, lb);
      out.fromCache = true;
      out.staleAt = memo.t;
      out.err = '官网模型表为空';
      return out;
    }
    if (Array.isArray(list) && list.length) cacheWrite(ctx, { t: Date.now(), tr: res.via, json: { rmb_rate: json.rmb_rate, data: list.map(modelForCache) } });
    return computeSubsidy(json, now, lb, prev);
  } catch (e) {
    if (memo && memo.json) {
      const lb = await settleLb().catch(() => null);
      const out = computeSubsidy(memo.json, now, lb);
      out.fromCache = true;
      out.staleAt = memo.t;
      out.err = e && e.message;
      return out;
    }
    throw e;
  }
}

/** 私有数据（可选）：塞入会话 Cookie 后读你自己的余额 / 电力包 */
async function loadUsage(ctx, cookie) {
  if (!cookie) return null;
  try {
    const res = await httpJson(ctx, {
      url: USAGE_API,
      headers: { Cookie: cookie, Accept: 'application/json' },
      expect: (j) => j && (j.usage || j.packs_remaining != null) && !j.detail,
    });
    const u = (res.json && (res.json.usage || res.json)) || {};
    return {
      remaining: numOr0(u.packs_remaining),
      packCount: numOr0(u.active_packs_count),
      balance: numOr0(u.balance),
      balancePay: !!u.balance_pay_enabled,
    };
  } catch (_) { return null; }
}

/** 平台模型排行榜（可选，需 Cookie）：[{model, tokens, requests, credit}]，给综合分当人气项 */
async function loadLeaderboard(ctx, cookie) {
  if (!cookie) return null;
  try {
    const res = await httpJson(ctx, {
      url: LEADERBOARD_API,
      headers: { Cookie: cookie, Accept: 'application/json' },
      expect: (j) => j && Array.isArray(j.models) && !j.detail,
      budget: 6000,
    });
    return (res.json && res.json.models) || null;
  } catch (_) { return null; }
}

/* ============================ 格式化 ============================ */

function fmtPower(n) {
  const v = Number(n || 0);
  if (!isFinite(v)) return '0';   // NaN/Infinity 不进 UI
  if (v === 0) return '0';
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + 'W';
  if (v >= 1000) return (Math.round(v / 100) / 10) + 'K';
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 100) / 100);
}
function fmtCny(n) {
  const v = Number(n || 0);
  if (!isFinite(v)) return '0';
  if (v === 0) return '0';
  if (v >= 0.001) return String(Math.round(v * 1000) / 1000);
  return String(Number(v.toPrecision(2)));
}
const pct = (d) => Math.round(d * 100);

/* ============================ 视图 ============================ */

const C = {
  bg: { light: '#FFFFFF', dark: '#101018' },
  primary: { light: '#111114', dark: '#FFFFFF' },
  secondary: { light: '#5F5F6B', dark: '#A6A6B8' },
  tertiary: { light: '#9A9AA5', dark: '#6C6C80' },
  accent: { light: '#1F7A38', dark: '#3FD06A' },   // 电力绿（站点同色 #1F7A38）
  gold: { light: '#9A6B00', dark: '#FFD60A' },     // 补贴金
  warn: { light: '#B25000', dark: '#FF9F0A' },
};
const T = (text, o) => Object.assign({ type: 'text', text: String(text) }, o || {});

function header(sub) {
  return {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
    children: [
      { type: 'image', src: 'sf-symbol:bolt.fill', width: 12, height: 12, color: C.gold },
      T('星云电力', { font: { size: 'subheadline', weight: 'bold' }, textColor: C.primary, maxLines: 1 }),
      { type: 'spacer' },
      T(sub, { font: { size: 'caption2' }, textColor: C.secondary, textAlign: 'right', maxLines: 1, minScale: 0.6 }),
    ],
  };
}

function foot(parts) {
  return {
    type: 'stack', direction: 'row', alignItems: 'center', gap: 4,
    children: parts.map((p, i) => T(p, {
      font: { size: 'caption2' }, textColor: C.tertiary,
      maxLines: 1, minScale: 0.6, ...(i ? { textAlign: 'right' } : {}),
    })).reduce((acc, el) => (acc.length ? acc.concat([{ type: 'spacer' }, el]) : [el]), []),
  };
}

/** 补贴/价格一行。mode='usage' 时行首带名次、右侧显示今日用量（排行榜口径） */
function rowLine(r, wide, first, mode, idx) {
  const m = r.m;
  const isUse = mode === 'usage';
  const priceColor = r.active ? C.gold : C.tertiary;
  const kids = [
    T((r.isNew ? '新 ' : '') + (isUse ? `${(idx || 0) + 1}. ` : (first ? '首推 ' : '')) + m.display_name, { font: { size: 'footnote', weight: 'semibold' }, textColor: r.active ? C.primary : C.secondary, maxLines: 1, minScale: 0.65 }),
    { type: 'spacer' },
  ];
  if (isUse) {
    kids.push(T(r.useTxt || '0', { font: { size: 'caption2', weight: 'semibold' }, textColor: r.active ? C.accent : C.tertiary, maxLines: 1, minScale: 0.7 }));
  } else if (wide) {
    kids.push(T(windowLabel(m) || '全天', { font: { size: 'caption2' }, textColor: C.tertiary, maxLines: 1 }));
  }
  kids.push(T(`⚡${fmtPower(r.eff)}`, { font: { size: 'footnote', weight: 'heavy' }, textColor: priceColor, maxLines: 1 }));
  kids.push(T(`-${pct(r.depthEff)}%`, { font: { size: 'caption2', weight: 'semibold' }, textColor: r.active ? C.accent : C.tertiary, maxLines: 1 }));
  if (wide) {
    // 额度池只是信息位：耗尽（计数封顶）不改实扣价，黄字提示「池满」即可
    const qt = r.q.unlimited ? '∞' : (r.q.depleted ? '池满' : '剩' + fmtPower(r.q.left));
    const ratio = r.q.total ? r.q.left / r.q.total : 1;
    kids.push(T(qt, { font: { size: 'caption2' }, textColor: r.q.depleted || ratio < 0.15 ? C.warn : C.tertiary, maxLines: 1 }));
  }
  return { type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: kids };
}

function subsidyRowList(data, disp, limit, wide, mode) {
  // usage 榜：今日用量降序，且**不按模型组去重** —— 同组里多个模型都有人用，就该各自占位
  if (mode === 'usage') {
    const ul = disp.filter((r) => r.useRaw > 0);
    if (ul.length) return ul.slice(0, limit).map((r, i) => rowLine(r, wide, i === 0, mode, i));
  }
  // 非 usage 模式，或接口没给用量时：回退「补贴/价格」口径
  // 计数与官网一致：时段内就算「补贴中」（含额度耗尽的档，黄字标出）
  let list = disp.filter((r) => r.timeOk);
  if (!list.length) list = disp.filter((r) => r.hasSubsidy && !r.q.depleted);
  const seen = {};
  list = list.filter((r) => {
    const g = r.m.group || r.m.display_name;
    if (seen[g]) return false;
    seen[g] = true;
    return true;
  });
  return list.slice(0, limit).map((r, i) => rowLine(r, wide, i === 0, mode, i));
}

/* ============================ 入口 ============================ */

async function renderWidget(ctx) {
  ctx = ctx || {};
  const env = ctx.env || {};
  const fam = ctx.widgetFamily || 'systemSmall';
  const now = bjNow();

  let data = null, usage = null, err = null;
  const lbP = env.NEBULA_COOKIE ? loadLeaderboard(ctx, env.NEBULA_COOKIE) : null;   // 与模型表请求并行
  try {
    data = await loadSubsidy(ctx, now, lbP);
  } catch (e) { err = e && e.message ? e.message : String(e); }
  if (data && env.NEBULA_COOKIE) usage = await loadUsage(ctx, env.NEBULA_COOKIE);

  const refreshAfter = nextRefresh();

  if (!data) {
    return {
      type: 'widget', refreshAfter, padding: 14, gap: 4, backgroundColor: C.bg,
      children: [
        header('离线'),
        T('补贴数据获取失败', { font: { size: 'footnote', weight: 'semibold' }, textColor: C.primary, maxLines: 1 }),
        T(String(err || '未知错误'), { font: { size: 'caption2' }, textColor: C.secondary, maxLines: 2, minScale: 0.7 }),
        { type: 'spacer' },
        foot(['将在 10 分钟后重试', 'ai.ipix.ink']),
      ],
    };
  }

  const orderRaw = String(env.NEBULA_SORT || 'usage').toLowerCase();
  const order = ['usage', 'smart', 'power', 'price'].includes(orderRaw) ? orderRaw : 'usage';
  const disp = displayRows(data.rows, order);
  const best = disp[0] || data.best;
  const onN = data.siteCount != null ? data.siteCount : data.activeRows.length; // 官网口径：时段内即计数（含耗尽档）
  const subN = data.subsidised.length;
  const deep = data.deepest;
  if (!best) {
    // 空模型表且没有历史缓存：给一张明确的「暂无数据」卡，别再往下解引用（原来会抛 TypeError 整块崩）
    return {
      type: 'widget', refreshAfter, padding: 14, gap: 4, backgroundColor: C.bg,
      children: [
        header('暂无数据'),
        T('官网模型表是空的', { font: { size: 'footnote', weight: 'semibold' }, textColor: C.primary, maxLines: 1 }),
        T('可能正在维护或接口改版，10 分钟后自动重试', { font: { size: 'caption2' }, textColor: C.secondary, maxLines: 2, minScale: 0.7 }),
        { type: 'spacer' },
        foot(['无缓存可回放', 'ai.ipix.ink']),
      ],
    };
  }
  const cheapest = best.m.display_name;
  const priceTxt = `⚡${fmtPower(best.eff)}`;
  const win = windowLabel(best.m);
  const next = nextWindow(data.subsidised, now);
  const usageParts = [];
  if (usage) {
    usageParts.push(`余额 ⚡${fmtPower(usage.remaining)}`, `${usage.packCount} 包`);
    if (usage.balance > 0) usageParts.push(`¥${fmtCny(usage.balance)}`);
  }

  /* ---------- 锁屏 ---------- */
  if (fam === 'accessoryInline') {
    return {
      type: 'widget', refreshAfter,
      children: [T(`星云 ${best.active ? '补贴 ' + priceTxt : priceTxt} ${cheapest}`,
        { font: { size: 'caption1', weight: 'semibold' }, textColor: C.gold, maxLines: 1, minScale: 0.8 })],
    };
  }
  if (fam === 'accessoryCircular') {
    return {
      type: 'widget', refreshAfter, padding: 2, gap: 0,
      children: [
        T(fmtPower(best.eff), { font: { size: 'headline', weight: 'heavy' }, textColor: C.gold, textAlign: 'center', maxLines: 1, minScale: 0.5 }),
        T(onN ? `补贴 ${onN}` : '无补贴', { font: { size: 'caption2' }, textColor: C.secondary, textAlign: 'center', maxLines: 1, minScale: 0.6 }),
      ],
    };
  }
  if (fam === 'accessoryRectangular') {
    return {
      type: 'widget', refreshAfter, gap: 1,
      children: [
        {
          type: 'stack', direction: 'row', alignItems: 'center', gap: 5, children: [
            T('星云电力', { font: { size: 'caption1', weight: 'bold' }, textColor: C.primary, maxLines: 1 }),
            { type: 'spacer' },
            T(onN ? `补贴中 ${onN} 档` : '当前无补贴', { font: { size: 'caption1' }, textColor: onN ? C.accent : C.secondary, maxLines: 1 }),
          ],
        },
        T(`${cheapest} ${priceTxt}${best.active ? ' -' + pct(best.depth) + '%' : ''}`,
          { font: { size: 'caption2' }, textColor: C.secondary, maxLines: 1, minScale: 0.65 }),
      ],
    };
  }

  /* ---------- 主屏 ---------- */
  const isSmall = fam === 'systemSmall';
  const isLarge = fam === 'systemLarge';
  const wide = isLarge;
  const topN = Number(env.NEBULA_TOP || 0) || (isLarge ? 6 : 4);

  const subParts = [];
  if (data.fromCache) subParts.push(`缓存 ${bjNow(data.staleAt).hm}`);
  subParts.push(order === 'usage'
    ? `用量榜 ${data.usedN}`
    : (onN ? `补贴中 ${onN}` : (subN ? `补贴 ${subN} 档待启` : '无补贴')));
  if (data.newCount) subParts.push(`新 ${data.newCount}`);
  const children = [header(subParts.join(' · '))];

  if (isSmall) {
    const isUse = order === 'usage';
    children.push(
      { type: 'spacer', length: 2 },
      T(cheapest, { font: { size: 'title3', weight: 'heavy' }, textColor: best.active ? C.gold : C.primary, maxLines: 1, minScale: 0.55 }),
      {
        type: 'stack', direction: 'row', alignItems: 'baseline', gap: 5, children: [
          T(isUse ? (best.useTxt || priceTxt) : priceTxt, { font: { size: 'headline', weight: 'heavy' }, textColor: isUse ? C.accent : C.primary, maxLines: 1 }),
          T(isUse ? '今日用量' : '/100K', { font: { size: 'caption2' }, textColor: C.tertiary, maxLines: 1 }),
          { type: 'spacer' },
          best.active
            ? T(`-${pct(best.depth)}%`, { font: { size: 'caption1', weight: 'semibold' }, textColor: C.accent, maxLines: 1 })
            : T(`¥${fmtCny(best.eff * data.rate)}/100K`, { font: { size: 'caption2' }, textColor: C.tertiary, maxLines: 1 }),
        ],
      },
      T(isUse
        ? `原 ⚡${fmtPower(best.m.price)}${best.hasSubsidy ? (best.active ? ` · 补贴 ⚡${fmtPower(best.m.discount_price)}` : ' · 补贴待启') : ' · 无补贴'}`
        : (best.active ? `原 ⚡${fmtPower(best.m.price)}${win ? ' · ' + win : ' · 全天'}` : (next ? `下一档 ${next.ds}-${next.de} ${next.name}` : '全天无补贴时段')),
        { font: { size: 'caption2' }, textColor: C.secondary, maxLines: 1, minScale: 0.65 }),
      { type: 'spacer' },
      foot(isUse ? [`${data.usedN} 个在用`, now.hm]
        : (deep ? [`最深-${pct(deep.depth)}%`, usageParts.length ? usageParts[0] : `${data.total} 模型`] : [`${data.total} 模型`, now.hm]))
    );
  } else {
    children.push({ type: 'spacer', length: 2 });
    children.push(...subsidyRowList(data, disp, topN, wide, order));
    children.push({ type: 'spacer' });
    const footParts = [];
    if (usage) footParts.push(`⚡${fmtPower(usage.remaining)}`, `${usage.packCount} 包`);
    footParts.push(`¥${fmtCny(data.rate)}/⚡`);
    footParts.push(`${now.hm} 北京`);
    children.push(foot(footParts));
  }

  return {
    type: 'widget',
    padding: isSmall ? [12, 13, 12, 13] : [14, 16, 14, 16],
    gap: isSmall ? 4 : 5,
    backgroundColor: C.bg,
    refreshAfter,
    children,
  };
}

/** 每 10 分钟一刻刷新（补贴时段最多按半小时粒度变化，10 分钟足够且省电） */
function nextRefresh() {
  const ms = Date.now();
  const step = 10 * 60 * 1000;
  return new Date(Math.floor(ms / step) * step + step + 5000).toISOString();
}

/* 供离线测试脚本调用（Egern 忽略多余导出） */
export const __internals = {
  bjNow, normEnd, endExpired, inDailyWindow, subsidyActive, quotaState,
  effPrice, depth, windowLabel, nextWindow, fmtPower, fmtCny, loadSubsidy, httpJson,
  capabilityScorer, scoreModel, displayRows, computeSubsidy, usageMap, popularityMap,
  cacheRead, cacheWrite, numOr0, nextRefresh,
  _testResetCache: () => { _memCache = null; },
};

/** 入口：整体看门狗——小部件进程对脚本时长很敏感，超时也给一张可用卡片 */
export default async function (ctx) {
  const run = renderWidget(ctx || {});
  if (typeof Promise !== 'undefined' && typeof Promise.race === 'function' && typeof setTimeout === 'function') {
    return Promise.race([
      run,
      new Promise((resolve) => setTimeout(() => resolve({
        type: 'widget', padding: 14, gap: 4, backgroundColor: C.bg,
        refreshAfter: nextRefresh(),
        children: [
          header('超时'),
          T('本次刷新超时，下个周期自动重试', { font: { size: 'caption2' }, textColor: C.secondary, maxLines: 1, minScale: 0.7 }),
        ],
      }), 11000)),
    ]);
  }
  return run;
}