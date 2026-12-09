import {test as t} from 'node:test';
import * as PA from './PureAlmanacWdg.js';
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' got=' + JSON.stringify(a) + ' want=' + JSON.stringify(b)); }
function ok(cond, msg) { if (!cond) throw new Error(msg || 'condition false'); }
function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= tol)) throw new Error((msg || '') + ' got=' + a + ' want~' + b + '±' + tol); }
function deepFind(o, pred, out = []) {
  if (!o || typeof o !== 'object') return out;
  if (pred(o)) out.push(o);
  for (const k of Object.keys(o)) deepFind(o[k], pred, out);
  return out;
}
function collectTexts(o) { return deepFind(o, (n) => n.type === 'text').map((n) => String(n.text)); }

// ---------- mock ctx ----------
function mkStore(seed) {
  const map = new Map();
  for (const [k, v] of Object.entries(seed || {})) map.set(k, JSON.stringify(v));
  return {
    _map: map,
    getJSON: (k) => { const v = map.get(k); if (v === undefined) return null; return JSON.parse(v); },
    setJSON: (k, v) => { map.set(k, JSON.stringify(v)); },
  };
}
const throwStore = { getJSON: () => { throw new Error('corrupt kv'); }, setJSON: () => { throw new Error('ro kv'); } };
const throwHttp = { get: async () => { throw new Error('network down'); } };
function countingHttp(responder) {
  const calls = [];
  return {
    calls,
    get: async (url, opts) => { calls.push(url); return responder(url, opts); },
  };
}
const monthFixture = (y, m) => JSON.stringify({
  ['code']: 0,
  ['data']: [
    { year: y, month: m, day: 4, suit: '祭祀.出行.沐浴', avoid: '动土.开仓', gzMonth: '己亥', gzDate: '壬子', holiday: '' },
    { year: y, month: m, day: 5, suit: '嫁娶.纳财', avoid: '安葬', gzMonth: '己亥', gzDate: '癸丑', holiday: '' },
  ],
});
t('基准 parse(2026,12,4)=十月廿六/丙午', () => {
  const o = PA.Lunar.parse(2026, 12, 4); eq(o.cn, '十月廿六'); eq(o.gz, '丙午');
});
t('基准 parse(2025,7,25)=闰六月初一（非初二）；parse(2025,6,25)=六月初一', () => {
  eq(PA.Lunar.parse(2025, 7, 25).cn, '闰六月初一');
  eq(PA.Lunar.parse(2025, 6, 25).cn, '六月初一');
});
// 【反例】原实现节气差一：立春/清明等「节」当日 term 为空 → 修复后必须命中
t('反例修复 每个「节/气」当日 term 必须命中（1950/2026/2050 × 24）', () => {
  for (const y of [1950, 2026, 2050]) {
    for (let n = 1; n <= 24; n++) {
      const d = PA.Lunar.getTerm(y, n);
      const md = PA.termDate(y, n);
      const term = PA.Lunar.parse(y, md.getMonth() + 1, d).term;
      eq(term, PA.Lunar.termNames[n - 1], y + ' n=' + n);
    }
  }
  // 非节气日必须为空
  for (const md of [[2026, 3, 15], [2026, 6, 20], [2026, 11, 10]]) {
    eq(PA.Lunar.parse(...md).term, '');
  }
});
t('冲煞：甲子冲戊午煞南、壬子冲丙午煞南【已证 甲子+54=戊午】', () => {
  eq(PA.chongInfo(0).full, '冲马(戊午)煞南');
  eq(PA.chongInfo(48).full, '冲马(丙午)煞南');
  eq(PA.chongInfo(0).short, '冲马煞南');
  for (let i = 0; i < 60; i++) {
    const s = PA.chongInfo(i).full;
    ok(/^冲.{1,2}\(.{2}\)煞[东南西北]$/.test(s), s);
  }
});
// 【已证】节日倒数：直取法 ≡ 原 365 天逐日 parse 法（多个锚点）
t('性质 upcomingHolidaysFast ≡ 逐日 parse 基准法（含今日排除）', () => {
  const brute = (todayMs, Y) => {
    const targetHolidays = [
      { name: '元旦', match: (m, d) => m === 1 && d === 1 },
      { name: '春节', match: (m, d, l) => l.cn === '正月初一' },
      { name: '清明', match: (m, d, l) => l.term === '清明' },
      { name: '劳动', match: (m, d) => m === 5 && d === 1 },
      { name: '端午', match: (m, d, l) => l.cn === '五月初五' },
      { name: '中秋', match: (m, d, l) => l.cn === '八月十五' },
      { name: '国庆', match: (m, d) => m === 10 && d === 1 },
    ];
    const out = []; const seen = new Set();
    for (let i = 1; i <= 365; i++) {
      const td2 = new Date(todayMs + i * 86400000);
      const ty = td2.getFullYear(), tm = td2.getMonth() + 1, td = td2.getDate();
      const tl = PA.Lunar.parse(ty, tm, td);
      for (const h of targetHolidays) {
        if (!seen.has(h.name) && h.match(tm, td, tl)) { out.push(`${h.name} ${i}天`); seen.add(h.name); }
      }
      if (out.length >= 5) break;
    }
    return out;
  };
  const anchors = [[2026, 11, 4], [2027, 0, 2], [2025, 5, 20], [2024, 8, 30], [2026, 1, 17], [2026, 3, 4]];
  for (const [Y, M, D] of anchors) {
    const todayMs = new Date(Y, M, D).getTime();
    eq(JSON.stringify(PA.upcomingHolidaysFast(todayMs, Y)), JSON.stringify(brute(todayMs, Y)), Y + '-' + (M + 1) + '-' + D);
  }
});
// 【反例】1 月 1–4 日（小寒前）原 allTerms[i-1] 越界崩溃
t('反例修复 termsAround(1月2日) 不崩且当前=冬至【已证】', () => {
  const r = PA.termsAround(new Date(2031, 0, 2).getTime(), 2031);
  eq(r.currentTerm, '冬至');
  eq(r.upcomingTerms[0], '小寒 3天');
  const r2 = PA.termsAround(new Date(2026, 11, 4).getTime(), 2026);
  eq(r2.currentTerm, '小雪'); // 12-04（大雪 12-07 未到）
  eq(r2.upcomingTerms[0], '大雪 3天');
});
t('termsAround 大雪日前后【已证】', () => {
  const dz = PA.termDate(2026, 23); // 大雪
  const before = PA.termsAround(dz.getTime() - 86400000, dz.getFullYear());
  const at = PA.termsAround(dz.getTime(), dz.getFullYear());
  eq(at.currentTerm, '大雪');
  ok(before.currentTerm !== '大雪');
});
t('PA 缓存：命中零网络 / 写缓存 / 损坏回退【已证】', async () => {
  const store = mkStore({ 'pa_2026-12-04': { yi: '祭祀', ji: '动土', gzMonth: '己亥', gzDate: '壬子', holiday: '' } });
  const http = countingHttp(async () => { throw new Error('no'); });
  const a = await PA.loadApiData({ storage: store, http }, 2026, 12, 4, (n) => (n < 10 ? '0' + n : n));
  eq(a.yi, '祭祀'); eq(http.calls.length, 0);
  const store2 = mkStore({});
  const http2 = countingHttp(async () => ({ text: async () => monthFixture(2026, 12) }));
  const b = await PA.loadApiData({ storage: store2, http: http2 }, 2026, 12, 4, (n) => (n < 10 ? '0' + n : n));
  eq(b.yi, '祭祀.出行.沐浴'); eq(b.gzDate, '壬子');
  eq(http2.calls.length, 1);
  eq(JSON.parse(store2._map.get('pa_2026-12-04')).yi, '祭祀.出行.沐浴');
  const c = await PA.loadApiData({ storage: store2, http: http2 }, 2026, 12, 4, (n) => (n < 10 ? '0' + n : n));
  eq(http2.calls.length, 1, 'second call hit network');
  eq(c.yi, b.yi);
  const d = await PA.loadApiData({ storage: throwStore, http: throwHttp }, 2026, 12, 4, (n) => n);
  eq(JSON.stringify(d), '{}', 'both fail → {}');
});
t('findDayData 多形态键匹配【已证】', () => {
  const P = (n) => (n < 10 ? '0' + n : n);
  eq(PA.findDayData({ '2026-12-04': { yi: 'A' } }, 2026, 12, 4, P).yi, 'A');
  eq(PA.findDayData({ '20261204': { yi: 'B' } }, 2026, 12, 4, P).yi, 'B');
  eq(PA.findDayData({ x: { day: 4, month: 12, yi: 'C' } }, 2026, 12, 4, P).yi, 'C');
  eq(PA.findDayData({ x: 1 }, 2026, 12, 4, P), null);
});
for (const fam of ['systemSmall', 'systemMedium', 'systemLarge']) {
  t('PureAlmanac 渲染 ' + fam + '（http 抛错 → 诸事皆宜兜底）', async () => {
    const w = await PA.default({ widgetFamily: fam, env: {}, http: throwHttp, storage: mkStore({}) });
    eq(w.type, 'widget');
    eq(w.url, 'calshow://');
    ok(!isNaN(Date.parse(w.refreshAfter)));
    const texts = collectTexts(w).join('|');
    ok(texts.includes('诸事皆宜') || texts.includes('诸事无忌'), 'fallback text missing');
  });
}
t('PureAlmanac SHOW_FESTIVAL=0 隐藏节日行', async () => {
  const w = await PA.default({ widgetFamily: 'systemSmall', env: { SHOW_FESTIVAL: '0' }, http: throwHttp, storage: mkStore({}) });
  const texts = collectTexts(w).join('|');
  ok(!texts.includes('距 '), 'festival line should be hidden');
});
t('packWords 装箱性质【已证】', () => {
  ok(JSON.stringify(PA.packWords([], 100, 3, 9)) === JSON.stringify(['暂无']));
  const lines = PA.packWords(['嫁娶', '纳财', '开市', '安葬', '动土', '祭祀', '出行'], 60, 2, 9);
  ok(lines.length <= 2, 'maxLines');
  for (const ln of lines) {
    if (!ln.endsWith('…')) {
      let w = 0; for (const ch of ln) w += PA.charW(ch, 9);
      const sp = (ln.match(/ /g) || []).length * 9 * 0.35;
      ok(w + sp <= 60 + 9, 'line too wide: ' + ln);
    }
  }
  const over = PA.packWords(['一个超级超级长到不可能放进任何一行的词条目'], 30, 2, 9);
  // 原实现语义：单个超长词独占一行直接放行（不加 …），仅多词溢出才整项省略 —— 保持原样并在 AUDIT 记录
  ok(over.length === 1 && over[0].startsWith('一个超级'), 'single long word passthrough');
});

