// ============================================================
// test-group-b.mjs — group B 四组件 property tests（node test-group-b.mjs）
// 覆盖：wannianli / xiaoliuren / PureAlmanacWdg / liuyao
// 每条给出【基准】已知答案、【已证】性质断言或【反例】曾经的 bug 输入
// ============================================================
import * as WL from './wannianli.js';
import * as XL from './xiaoliuren.js';
import * as PA from './PureAlmanacWdg.js';
import * as LY from './liuyao.js';

let pass = 0, fail = 0; const failures = [];
const TESTS = [];
function t(name, fn) { TESTS.push([name, fn]); }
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

// ============================================================
console.log('— wannianli · 日干支 —');
// 【基准】1900-01-01 = 甲戌（idx=(days+10)%60）
t('基准 1900-01-01 = 甲戌', () => eq(WL.getDayGanZhi(1900, 1, 1), '甲戌'));
// 【基准】1949-10-01 = 甲子
t('基准 1949-10-01 = 甲子', () => eq(WL.getDayGanZhi(1949, 10, 1), '甲子'));
// 【基准】2026-12-04 = 壬子日
t('基准 2026-12-04 = 壬子', () => eq(WL.getDayGanZhi(2026, 12, 4), '壬子'));
// 【已证】idx∈[0,59]：逐 61 天抽样 1900–2100，日干支 = GAN[idx%10]+ZHI[idx%12] 且字符有效
t('性质 idx∈[0,59]（1900–2100 抽样 + 字符合法）', () => {
  for (let ts = Date.UTC(1900, 0, 1); ts <= Date.UTC(2100, 5, 1); ts += 61 * 86400000) {
    const d = new Date(ts);
    const gz = WL.getDayGanZhi(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    ok(gz.length === 2, 'bad gz ' + gz);
    ok(WL.GAN.includes(gz[0]) && WL.ZHI.includes(gz[1]), 'bad chars ' + gz);
    const days = Math.floor((ts - Date.UTC(1900, 0, 1)) / 86400000);
    const idx = (((days + 10) % 60) + 60) % 60;
    ok(idx >= 0 && idx <= 59 && gz === WL.GAN[idx % 10] + WL.ZHI[idx % 12]);
  }
});
// 【反例】原实现负索引：1899-12-31（days=-1, idx=9）原 (days+10)%60 在更早日期会出负 idx → "undefinedX"；修复后 1899-12-31=癸酉
t('反例修复 1899-12-31 = 癸酉（负索引安全）', () => {
  eq(WL.getDayGanZhi(1899, 12, 31), '癸酉');
  eq(WL.getDayGanZhi(1899, 12, 17), '己未'); // days=-15 → idx=55
});
// 【已证】相邻日推进：干 +1 mod10、支 +1 mod12 连续 3000 天
t('性质 相邻日干支步进 +1（连续 3000 天）', () => {
  let prev = WL.getDayGanZhi(2025, 1, 1);
  for (let i = 1; i <= 3000; i++) {
    const d = new Date(Date.UTC(2025, 0, 1 + i));
    const cur = WL.getDayGanZhi(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    eq(cur[0], WL.GAN[(WL.GAN.indexOf(prev[0]) + 1) % 10]);
    eq(cur[1], WL.ZHI[(WL.ZHI.indexOf(prev[1]) + 1) % 12]);
    prev = cur;
  }
});

console.log('— wannianli · 农历（solar↔lunar）—');
// 【基准】2026-12-04 = 十月廿六 / 丙午年
t('基准 toObj(2026,12,4) = 十月廿六 · 丙午 · 马', () => {
  const o = WL.Lunar.toObj(2026, 12, 4);
  eq(o.cn, '十月廿六'); eq(o.gz, '丙午'); eq(o.ani, '马');
});
// 【基准】2025 闰六月初一 = 2025-07-25，不得错成初二；且与常规六月初一（06-25）区分
t('基准 2025-07-25 = 闰六月初一；2025-06-25 = 六月初一', () => {
  const a = WL.Lunar.toObj(2025, 7, 25), b = WL.Lunar.toObj(2025, 6, 25);
  eq(a.cn, '闰六月初一'); ok(a.isLeap === true); eq(a.lmo, 6); eq(a.ld, 1);
  eq(b.cn, '六月初一'); ok(b.isLeap === false);
});
// 【基准】农历→公历：六月初一→06-25；七月初一→08-23；闰六月初一→07-25
t('基准 l2s 三向（常规/跨闰/闰月）', () => {
  eq(WL.Lunar.l2s(2025, 6, 1), '2025-06-25');
  eq(WL.Lunar.l2s(2025, 7, 1), '2025-08-23');
  eq(WL.Lunar.l2s(2025, 6, 1, true), '2025-07-25');
});
// 【已证】solar↔lunar 往返恒等：1900-02 → 2100-06 每 13 天抽样
t('性质 往返恒等（1900–2100 每 13 天抽样）', () => {
  for (let ts = Date.UTC(1900, 1, 1); ts <= Date.UTC(2100, 5, 1); ts += 13 * 86400000) {
    const d = new Date(ts);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const o = WL.Lunar.toObj(y, m, dd);
    const back = WL.Lunar.l2s(o.ly, o.lmo, o.ld, o.isLeap);
    eq(back, WL.fmtYMD(y, m, dd), y + '-' + m + '-' + dd);
  }
});
// 【已证】全部闰月逐日往返（闰月排同序号常规月之后）
t('性质 全部闰月逐日往返恒等', () => {
  let checked = 0;
  for (let i = 0; i < WL.Lunar.info.length; i++) {
    const y = 1900 + i, lm = WL.Lunar.info[i] & 0xf;
    if (!lm) continue;
    const ldays = (WL.Lunar.info[i] & 0x10000) ? 30 : 29;
    for (let d = 1; d <= ldays; d++) {
      const s = WL.Lunar.l2s(y, lm, d, true);
      ok(s && s.length === 10, 'l2s empty ' + y + ' 闰' + lm + '月' + d);
      const [yy, mm, dd] = s.split('-').map(Number);
      const o = WL.Lunar.toObj(yy, mm, dd);
      ok(o.isLeap === true && o.lmo === lm && o.ld === d, y + ' 闰' + lm + '月' + d + ' -> ' + s + ' -> ' + o.cn);
      checked++;
    }
  }
  ok(checked > 1500, 'too few leap days checked: ' + checked);
});

console.log('— wannianli · 月/时干支 + 建除 —');
// 【基准】2026-12-04 = 己亥月（立冬→大雪之间 mi=10）
t('基准 2026-12-04 月干支 = 己亥', () => {
  eq(WL.getMonthGanZhi(WL.termYearGan(2026, 12, 4), 2026, 12, 4), '己亥');
});
// 【基准】立春起 n=2 则 mi=n/2：立春日 = 寅月；立春前 = 丑月
t('基准 立春日→寅月庚寅；立春前→丑月己丑', () => {
  eq(WL.getMonthGanZhi(WL.termYearGan(2026, 2, 4), 2026, 2, 4), '庚寅'); // 2026 立春=02-04，节气年干丙
  eq(WL.getMonthGanZhi(WL.termYearGan(2026, 2, 3), 2026, 2, 3), '己丑');
  eq(WL.getMonthGanZhi(WL.termYearGan(2026, 2, 1), 2026, 2, 1), '己丑');
});
// 【基准】夜子时归次日干：甲日 23 时 = 丙子时
t('基准 甲日 23 时 = 丙子时；甲日 0 时 = 甲子时', () => {
  eq(WL.getHourGanZhi('甲', 23), '丙子时');
  eq(WL.getHourGanZhi('甲', 0), '甲子时');
  eq(WL.getHourGanZhi('甲', 1), '乙丑时');
});
// 【已证】五鼠遁性质：每日子时的日干满足 甲己→甲、乙庚→丙、丙辛→戊、丁壬→庚、戊癸→壬
t('性质 五鼠遁子时起干表', () => {
  const pairs = { 甲: '甲', 己: '甲', 乙: '丙', 庚: '丙', 丙: '戊', 辛: '戊', 丁: '庚', 壬: '庚', 戊: '壬', 癸: '壬' };
  for (const g of Object.keys(pairs)) ok(WL.getHourGanZhi(g, 0) === pairs[g] + '子时', g + '日子时');
});
// 【基准/已证】建除：月建亥见子日=除（建+1）；12 神全覆盖
t('建除 2026-12-04 = 除；表覆盖 12 神', () => {
  eq(WL.getJianChu(2026, 12, 4, '己亥'), '除'); // 亥月子日：建亥 → 除子
  eq(Object.keys(WL.JIANCHU_YIJI).length, 12);
  for (const n of ['建','除','满','平','定','执','破','危','成','收','开','闭']) {
    ok(Array.isArray(WL.JIANCHU_YIJI[n]) && WL.JIANCHU_YIJI[n].length === 2, n);
  }
});

console.log('— wannianli · 节日/宜忌三级兜底 —');
t('节气基准 立春2026-02-04、清明2026-04-05', () => {
  eq(WL.Lunar.termMD(2026, 2)[1], 4);  // 立春
  eq(WL.Lunar.termMD(2026, 6)[1], 5);  // 清明
});
t('getTopEvents 排序/去重/今天=0【已证】', () => {
  const ev = WL.getTopEvents('2026-01-01', 2026, 2027, 8);
  ok(ev.length > 0 && ev[0][0] === '元旦' && ev[0][1] === '2026-01-01' && ev[0][3] === 0);
  const ds = ev.map((e) => e[1]);
  ok(new Set(ds).size === ds.length, 'duplicate dates');
  for (let i = 1; i < ev.length; i++) ok(ev[i][3] >= ev[i - 1][3], 'not sorted');
});
t('宜忌：当日缓存命中 → 零网络请求【已证】', async () => {
  const store = mkStore({ 'yl_2026-12-04': { yi: '祭祀', ji: '动土', src: 'api' } });
  const http = countingHttp(async () => { throw new Error('should not be called'); });
  const r = await WL.getYiJi({ storage: store, http }, 2026, 12, 4);
  eq(r.src, 'cache'); eq(r.yi, '祭祀');
  eq(http.calls.length, 0, 'network used despite cache');
});
t('宜忌：API 命中写缓存；二次调用零网络【已证】', async () => {
  const store = mkStore({});
  const http = countingHttp(async () => ({ text: async () => monthFixture(2026, 12) }));
  const r1 = await WL.getYiJi({ storage: store, http }, 2026, 12, 4);
  eq(r1.yi, '祭祀.出行.沐浴'); eq(r1.ji, '动土.开仓'); eq(r1.src, 'api');
  const r2 = await WL.getYiJi({ storage: store, http }, 2026, 12, 4);
  eq(http.calls.length, 1, 'second call hit network again');
  eq(r2.yi, r1.yi);
});
t('宜忌：http 抛错 + 无缓存 → null（渲染层走建除表）【反例兜底】', async () => {
  const r = await WL.getYiJi({ storage: mkStore({}), http: throwHttp }, 2026, 12, 4);
  eq(r, null);
});
t('宜忌：缓存 JSON 解析失败回退不崩【反例兜底】', async () => {
  const r = await WL.getYiJi({ storage: throwStore, http: throwHttp }, 2026, 12, 4);
  eq(r, null);
});
t('宜忌：旧 yl_keys（{k,t} 形态）兼容【已证】', async () => {
  const store = mkStore({ yl_keys: [{ k: 'yl_2020-01-01', t: 1 }] });
  const http = countingHttp(async () => ({ text: async () => monthFixture(2026, 12) }));
  await WL.getYiJi({ storage: store, http }, 2026, 12, 4);
  const keys = JSON.parse(store._map.get('yl_keys'));
  ok(Array.isArray(keys) && keys.every((x) => typeof x === 'string'), 'keys not strings');
  ok(keys.includes('yl_2026-12-04'));
  ok(keys.length <= 15);
});

// ---------- 渲染（结构兼容） ----------
const families = ['systemSmall', 'systemMedium', 'systemLarge'];
for (const fam of families) {
  t('wannianli 渲染 ' + fam + '（http 抛错 → 建除兜底不崩）', async () => {
    const w = await WL.default({ widgetFamily: fam, http: throwHttp, storage: mkStore({}) });
    eq(w.type, 'widget');
    eq(w.size, fam);
    ok(Array.isArray(w.children) && w.children.length > 0);
    ok(typeof w.refreshAfter === 'string' && !isNaN(Date.parse(w.refreshAfter)));
    const texts = collectTexts(w).join('|');
    ok(texts.includes('月') && texts.includes('日'), 'missing date text');
    if (fam !== 'systemSmall') ok(w.children[2] && w.children[2].children && w.children[2].children.length >= 3, 'medium/large bottom row missing right card');
    ok(texts.length > 0, 'no text');
  });
}
t('wannianli 渲染 large 含倒计时 8 行与宜忌两卡', async () => {
  const w = await WL.default({ widgetFamily: 'systemLarge', http: throwHttp, storage: mkStore({}) });
  const texts = collectTexts(w);
  ok(texts.filter((x) => x === '今天' || /^\d+天$/.test(x)).length === 8, 'countdown rows != 8');
  ok(texts.includes('宜') && texts.includes('忌'));
});
t('wannianli 无 env/storage 的 ctx 也可渲染', async () => {
  const w = await WL.default({ widgetFamily: 'systemMedium', http: throwHttp });
  eq(w.type, 'widget');
});

// ============================================================
console.log('— xiaoliuren · 掌诀与农历 —');
// 【基准】小六壬六位顺序：大安/留连/速喜/赤口/小吉/空亡
t('基准 六位顺序 = 大安留连速喜赤口小吉空亡', () => {
  eq(XL.PALACES.map((p) => p.name).join('/'), '大安/留连/速喜/赤口/小吉/空亡');
});
// 【基准】2026-12-04（十月廿六）14:30（未时）：月宫 赤口 → 日宫 小吉 → 时宫 空亡
t('基准 cast(2026-12-04 14:30) = 赤口→小吉→空亡', () => {
  const c = XL.cast(new Date(2026, 11, 4, 14, 30), false);
  eq(c.monthIdx, 3, 'monthIdx'); eq(c.dayIdx, 4, 'dayIdx'); eq(c.hourIdx, 5, 'hourIdx'); eq(c.zhi, 7, 'zhi');
});
// 【已证】数掌诀推进性质：day=(month+日-1)%6、hour=(day+时支序)%6，在日期×时辰网格上恒成立
t('性质 月-日-时掌诀推进（2024–2027 抽样 × 12 时辰）', () => {
  for (let ts = Date.UTC(2024, 0, 1); ts <= Date.UTC(2027, 0, 1); ts += 97 * 86400000) {
    const d = new Date(ts);
    for (let h = 0; h < 24; h += 1) {
      const date = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, 15);
      const c = XL.cast(date, false);
      ok(c.monthIdx === (c.lunar.month - 1) % 6, 'month chain');
      ok(c.dayIdx === (c.monthIdx + c.lunar.day - 1) % 6, 'day chain');
      ok(c.hourIdx === (c.dayIdx + c.zhi) % 6, 'hour chain');
      ok(c.zhi === Math.floor(((h + 1) % 24) / 2), 'zhi map');
    }
  }
});
// 【基准】农历换算与 wannianli 一致（同一张标准表）
t('基准 s2l(2026-12-04)=十月廿六；2025-07-25=闰六月初一；2025-06-25=六月初一', () => {
  eq(JSON.stringify(XL.solarToLunar(2026, 12, 4)), JSON.stringify({ year: 2026, month: 10, day: 26, isLeap: false }));
  eq(JSON.stringify(XL.solarToLunar(2025, 7, 25)), JSON.stringify({ year: 2025, month: 6, day: 1, isLeap: true }));
  eq(JSON.stringify(XL.solarToLunar(2025, 6, 25)), JSON.stringify({ year: 2025, month: 6, day: 1, isLeap: false }));
});
// 【已证】solar↔lunar 往返恒等（XL 前向 × WL 逆向，两表同源交叉验证）
t('性质 XL.solarToLunar ↔ WL.l2s 往返（每 17 天抽样 1900–2100）', () => {
  for (let ts = Date.UTC(1900, 1, 1); ts <= Date.UTC(2100, 5, 1); ts += 17 * 86400000) {
    const d = new Date(ts);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const x = XL.solarToLunar(y, m, dd);
    const back = WL.Lunar.l2s(x.year, x.month, x.day, x.isLeap);
    eq(back, WL.fmtYMD(y, m, dd), y + '-' + m + '-' + dd);
  }
});
// 【基准】ZI_ROLLOVER：23:30 开启 → 按次日（十月廿七）起课；关闭 → 当日
t('基准 ZI_ROLLOVER 23 时换日', () => {
  const on = XL.cast(new Date(2026, 11, 4, 23, 30), true);
  const off = XL.cast(new Date(2026, 11, 4, 23, 30), false);
  eq(on.lunar.month, 10); eq(on.lunar.day, 27); eq(on.zhi, 0);
  eq(off.lunar.month, 10); eq(off.lunar.day, 26); eq(off.zhi, 0);
  // 00:30 属当日子时尾，+1h 仍同日
  const mid = XL.cast(new Date(2026, 11, 4, 0, 30), true);
  eq(mid.lunar.day, 26); eq(mid.zhi, 0);
});
// 【已证】时辰交界刷新：13:30→15:00，13:00→15:00，14:59→15:00，23:10→次日01:00
t('性质 nextShichenTime 落点', () => {
  const cases = [
    [new Date(2026, 11, 4, 13, 30), [2026, 11, 4, 15, 0]],
    [new Date(2026, 11, 4, 13, 0), [2026, 11, 4, 15, 0]],
    [new Date(2026, 11, 4, 14, 59), [2026, 11, 4, 15, 0]],
    [new Date(2026, 11, 4, 23, 10), [2026, 11, 5, 1, 0]],
  ];
  for (const [inp, [Y, M, D, h, mi]] of cases) {
    const nx = XL.nextShichenTime(inp);
    eq([nx.getFullYear(), nx.getMonth(), nx.getDate(), nx.getHours(), nx.getMinutes()].join(','), [Y, M, D, h, mi].join(','), inp.toString());
  }
});
for (const fam of ['systemSmall', 'systemMedium', 'systemLarge', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
  t('xiaoliuren 渲染 ' + fam, async () => {
    const w = await XL.default({ widgetFamily: fam, env: {} });
    eq(w.type, 'widget');
    ok(Array.isArray(w.children) && w.children.length > 0);
    ok(typeof w.refreshAfter === 'string' && !isNaN(Date.parse(w.refreshAfter)));
  });
}
t('xiaoliuren env 默认值与开关【已证】', async () => {
  const cur = XL.PALACES[XL.cast(new Date(), false).hourIdx];
  const large = await XL.default({ widgetFamily: 'systemLarge', env: {} });
  const juOn = collectTexts(large).some((s) => s.includes(cur.ju.slice(0, 4)));
  ok(juOn, 'SHOW_MEANING 默认应显示断语诗');
  const juOff = await XL.default({ widgetFamily: 'systemLarge', env: { SHOW_MEANING: '0' } });
  ok(!collectTexts(juOff).some((s) => s.includes(cur.ju.slice(0, 4))), 'SHOW_MEANING=0 应隐藏');
  const plain = await XL.default({ widgetFamily: 'systemSmall', env: { PLAINBG: '1' } });
  ok(plain.backgroundColor && !plain.backgroundGradient, 'PLAINBG=1 应纯色');
  const grad = await XL.default({ widgetFamily: 'systemSmall', env: {} });
  ok(grad.backgroundGradient && !grad.backgroundColor, '默认渐变');
});

// ============================================================
console.log('— PureAlmanacWdg · 农历/节气/冲煞 —');
// 【基准】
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
// 【已证】solar↔lunar 往返恒等（cn 解析回数值）
t('性质 parse ↔ l2s 往返恒等（1900–2100 每 13 天 + 全闰月）', () => {
  const MON = { 正: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 冬: 11, 腊: 12 };
  const DAYDIG = { 初一: 1, 初二: 2, 初三: 3, 初四: 4, 初五: 5, 初六: 6, 初七: 7, 初八: 8, 初九: 9, 初十: 10, 二十: 20, 三十: 30 };
  const dayNum = (s) => DAYDIG[s] || (s[0] === '十' ? 10 + '一二三四五六七八九'.indexOf(s[1]) + 1 : s[0] === '廿' ? 20 + '一二三四五六七八九'.indexOf(s[1]) + 1 : NaN);
  const cnSplit = (cn) => {
    const leap = cn.startsWith('闰');
    const body = leap ? cn.slice(1) : cn;
    const mi = body.indexOf('月');
    return { m: MON[body.slice(0, mi)], d: dayNum(body.slice(mi + 1)), leap };
  };
  for (let ts = Date.UTC(1900, 1, 1); ts <= Date.UTC(2100, 5, 1); ts += 13 * 86400000) {
    const d = new Date(ts);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const o = PA.Lunar.parse(y, m, dd);
    const { m: lm, d: ld, leap } = cnSplit(o.cn);
    const back = PA.Lunar.l2s(o.ly, lm, ld, leap);
    eq(back, WL.fmtYMD(y, m, dd), y + '-' + m + '-' + dd + ' ' + o.cn);
  }
  // 闰月逐日：parse 回读必须得到「闰X月+正确日名」，且 PA.l2s 与 WL.l2s 同表同值
  const dayName = (d) => d === 10 ? '初十' : d === 20 ? '二十' : d === 30 ? '三十' : ['初','十','廿','卅'][Math.floor(d / 10)] + ['日','一','二','三','四','五','六','七','八','九','十'][d % 10];
  const MONN = ['正','二','三','四','五','六','七','八','九','十','冬','腊'];
  for (let i = 0; i < PA.Lunar.info.length; i++) {
    const y = 1900 + i, lm = PA.Lunar.info[i] & 0xf;
    if (!lm) continue;
    const ldays = (PA.Lunar.info[i] & 0x10000) ? 30 : 29;
    for (let d = 1; d <= ldays; d++) {
      const s = PA.Lunar.l2s(y, lm, d, true);
      eq(s, WL.Lunar.l2s(y, lm, d, true), 'PA/WL l2s disagree ' + y + '闰' + lm + '月' + d);
      const [yy, mm, dd] = s.split('-').map(Number);
      eq(PA.Lunar.parse(yy, mm, dd).cn, '闰' + MONN[lm - 1] + '月' + dayName(d), y + '闰' + lm + '月' + d + ' -> ' + s);
    }
  }
});
// 【基准】日干支序：2024-01-01=甲子(dOffset 0)；2026-12-04=壬子(48)；idx∈[0,59]
t('基准 dayOffset60：2024-01-01→0、2026-12-04→48、∈[0,59]', () => {
  eq(PA.dayOffset60(2024, 1, 1), 0);
  eq(PA.dayOffset60(2026, 12, 4), 48);
  for (let ts = Date.UTC(1990, 0, 1); ts <= Date.UTC(2060, 0, 1); ts += 41 * 86400000) {
    const d = new Date(ts);
    const o = PA.dayOffset60(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    ok(o >= 0 && o <= 59);
    ok(WL.getDayGanZhi(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())[0] === '甲乙丙丁戊己庚辛壬癸'[o % 10], 'stem cross-check idx=' + o);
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

// ============================================================
console.log('— liuyao · 卦表与占断 —');
// 【基准】KING[上卦][下卦]：泰=坤上乾下=11、否=乾上坤下=12（抽查）
t('基准 KING 抽查：乾乾=1 坤坤=2 泰(7,0)=11 否(0,7)=12 坎(5,5)=29 离(2,2)=30 既济(5,2)=63 未济(2,5)=64', () => {
  eq(LY.KING[0][0], 1); eq(LY.KING[7][7], 2);
  eq(LY.KING[7][0], 11); eq(LY.KING[0][7], 12);
  eq(LY.KING[5][5], 29); eq(LY.KING[2][2], 30);
  eq(LY.KING[5][2], 63); eq(LY.KING[2][5], 64);
  eq(LY.KING[3][5], 40); eq(LY.KING[1][0], 43);
});
// 【已证】KING 双射：8×8 = 64 卦无一重复、覆盖 1..64
t('性质 KING 双射覆盖 1..64', () => {
  const flat = LY.KING.flat();
  eq(flat.length, 64);
  eq(new Set(flat).size, 64);
  ok(Math.min(...flat) === 1 && Math.max(...flat) === 64);
  eq(flat.reduce((a, b) => a + b, 0), 2080);
});
// 【基准】八卦序：乾兑离震巽坎艮坤 / 天泽火雷风水山地；爻序自下而上
t('基准 八卦名/象与二进制序（自下而上 1=阳）', () => {
  eq(LY.TRIGRAM_NAME.join(''), '乾兑离震巽坎艮坤');
  eq(LY.TRIGRAM_NATURE.join(''), '天泽火雷风水山地');
  eq(LY.TRIGRAM_IDX['111'], 0); // 乾
  eq(LY.TRIGRAM_IDX['110'], 1); // 兑（下爻起 110）
  eq(LY.TRIGRAM_IDX['011'], 4); // 巽
  eq(LY.TRIGRAM_IDX['000'], 7); // 坤
});
t('基准 hexNumber：泰/否 由爻构造命中', () => {
  eq(LY.hexNumber([9, 7, 7, 8, 8, 8]), 11, '坤上乾下');
  eq(LY.hexNumber([8, 8, 8, 7, 7, 7]), 12, '乾上坤下');
  // 【已证】任意 6 爻：hexNumber ∈ [1,64] 且与 KING 直查一致
  for (let k = 0; k < 500; k++) {
    const lines = Array.from({ length: 6 }, () => [6, 7, 8, 9][Math.floor(Math.random() * 4)]);
    const n = LY.hexNumber(lines);
    ok(n >= 1 && n <= 64);
    const lo = LY.TRIGRAM_IDX[lines.slice(0, 3).map((x) => (LY.isYang(x) ? '1' : '0')).join('')];
    const up = LY.TRIGRAM_IDX[lines.slice(3, 6).map((x) => (LY.isYang(x) ? '1' : '0')).join('')];
    eq(n, LY.KING[up][lo]);
  }
});
// 【基准/已证】verdict 朱熹变占法
t('基准 verdict 六爻安静 → 本卦卦辞', () => {
  const v = LY.verdict(11, 11, [], [7, 7, 7, 7, 7, 7], [7, 7, 7, 7, 7, 7]);
  eq(v.rule, '六爻安静，以本卦卦辞断');
  eq(v.lines[0], LY.HEX[11][2]);
});
t('基准 verdict 一爻动 → 动爻爻辞（泰 九二：包荒）', () => {
  const ben = [7, 9, 7, 8, 8, 8]; // 泰，九二动
  const v = LY.verdict(11, LY.hexNumber(LY.toBian(ben)), [1], LY.toBian(ben), ben);
  eq(v.rule, '一爻动，以动爻爻辞断');
  ok(v.lines[0].startsWith('九二：包荒'), v.lines[0]);
});
t('基准 verdict 二爻动 → 上爻为主（初九在前、九二在后）', () => {
  const ben = [9, 9, 7, 8, 8, 8];
  const v = LY.verdict(11, 11, [0, 1], LY.toBian(ben), ben);
  eq(v.rule, '二爻动，取两动爻爻辞，上爻为主');
  ok(v.lines[0].startsWith('九二：'), v.lines[0]);
  ok(v.lines[1].startsWith('初九：'), v.lines[1]);
});
t('基准 verdict 三爻动 → 本/之卦辞；六爻皆动 乾用九 坤用六', () => {
  const ben = [9, 9, 9, 7, 7, 7];
  const v3 = LY.verdict(11, LY.hexNumber(LY.toBian(ben)), [0, 1, 2], LY.toBian(ben), ben);
  eq(v3.rule, '三爻动，以本卦及之卦卦辞断，本卦为主');
  eq(v3.lines[0], '本卦：' + LY.HEX[11][2]);
  const all9 = [9, 9, 9, 9, 9, 9];
  const v6 = LY.verdict(1, 2, [0, 1, 2, 3, 4, 5], LY.toBian(all9), all9);
  eq(v6.rule, '六爻皆动，乾卦用九');
  eq(v6.lines[0], '用九：见群龙无首，吉。');
  const all6 = [6, 6, 6, 6, 6, 6];
  const v6k = LY.verdict(2, 1, [0, 1, 2, 3, 4, 5], LY.toBian(all6), all6);
  eq(v6k.rule, '六爻皆动，坤卦用六');
  eq(v6k.lines[0], '用六：利永贞。');
});
t('基准 verdict 五爻动 → 之卦静爻爻辞（上六）', () => {
  const ben = [9, 9, 9, 9, 9, 8];
  const bian = LY.toBian(ben);
  const v = LY.verdict(LY.hexNumber(ben), LY.hexNumber(bian), [0, 1, 2, 3, 4], bian, ben);
  eq(v.rule, '五爻动，以之卦静爻爻辞断');
  ok(v.lines[0].startsWith('上六：'), v.lines[0]);
});
// 【基准】三钱法：每爻 = 三枚（各 2 或 3）之和 → 6..9
t('基准 coinLine 确定性 stub：全字=6 全背=9 一字二背=8', () => {
  const orig = Math.random;
  try {
    Math.random = () => 0.1; eq(LY.coinLine(), 6);        // 三字
    Math.random = () => 0.9; eq(LY.coinLine(), 9);        // 三背
    let i = 0; const seq = [0.9, 0.1, 0.9];
    Math.random = () => seq[i++ % 3]; eq(LY.coinLine(), 8); // 背字背 = 3+2+3
    Math.random = () => (Math.floor(i / 3) % 2 ? 0.1 : 0.9);
  } finally { Math.random = orig; }
});
t('性质 castHex 1000 次：每爻 ∈{6,7,8,9}（三钱 2/3 累加）且可成卦', () => {
  for (let k = 0; k < 1000; k++) {
    const c = LY.castHex();
    ok(typeof c.t === 'number' && isFinite(c.t));
    eq(c.v.length, 6);
    for (const x of c.v) ok(x >= 6 && x <= 9 && Number.isInteger(x), 'bad line ' + x);
    ok(LY.hexNumber(c.v) >= 1 && LY.hexNumber(c.v) <= 64);
  }
});
t('基准 toBian：6→7、9→8、7/8 不变【已证】', () => {
  eq(JSON.stringify(LY.toBian([6, 7, 8, 9, 7, 8])), JSON.stringify([7, 7, 8, 8, 7, 8]));
});
t('基准 lineLabel：初九/九二/六三/上六', () => {
  eq(LY.lineLabel(0, true), '初九'); eq(LY.lineLabel(0, false), '初六');
  eq(LY.lineLabel(1, true), '九二'); eq(LY.lineLabel(2, false), '六三');
  eq(LY.lineLabel(5, true), '上九'); eq(LY.lineLabel(5, false), '上六');
});
t('基准 trigramDesc：泰=上坤地 下乾天', () => {
  eq(LY.trigramDesc([7, 7, 7, 8, 8, 8]), '上坤地 下乾天');
  eq(LY.trigramDesc([8, 8, 8, 7, 7, 7]), '上乾天 下坤地');
});
// 【硬约束】SVG data URI 颜色必须 rgb()，不得出现 #
t('反例修复 svgHex 输出无 #，hex 输入转 rgb()【已证】', () => {
  const out = LY.svgHex([9, 7, 6, 8, 7, 9], '#2B2620', '#D4AF37');
  ok(out.startsWith('data:image/svg+xml,'));
  const dec = decodeURIComponent(out);
  ok(!dec.includes('#'), 'still contains # (raw or %23)');
  ok(out.includes(encodeURIComponent('rgb(43,38,32)')), 'bar color');
  ok(out.includes(encodeURIComponent('rgb(212,175,55)')), 'accent color');
  const rects = (dec.match(/<rect/g) || []).length; // 阳爻 1 rect、阴爻 2 rect
  ok(rects === 8, 'rect count ' + rects); // [9,7,6,8,7,9]: 阳×4(各1rect) + 阴×2(各2rect)
  ok(dec.includes('<circle'), '老阳 9 用圈标动');
  ok(dec.includes('<path'), '老阴 6 用叉标动');
  const rgbIn = LY.svgHex([7, 7, 7, 7, 7, 7], 'rgb(1,2,3)', 'rgb(9,9,9)');
  ok(rgbIn.includes(encodeURIComponent('rgb(1,2,3)')), 'non-hex passthrough');
});
// 【硬约束】渲染产物中 SVG src 无 #；主题 env 默认值不变
for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular', 'systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge']) {
  t('liuyao 渲染 ' + fam, async () => {
    const w = await LY.default({ widgetFamily: fam, env: {}, storage: mkStore({}) });
    eq(w.type, 'widget');
    ok(Array.isArray(w.children) && w.children.length > 0);
    for (const img of deepFind(w, (n) => n.type === 'image')) {
      ok(!String(img.src || '').includes('#') || String(img.src).startsWith('sf-symbol:'), 'svg with # found');
    }
  });
}
t('liuyao 持卦：HOLD_HOURS=24 复用存储卦（t 不变）；=0 重掷【已证】', async () => {
  const seed = { t: Date.now() - 3600000, v: [7, 7, 8, 8, 7, 7] };
  const store = mkStore({ [LY.STORE_KEY]: seed });
  await LY.default({ widgetFamily: 'systemSmall', env: { HOLD_HOURS: '24' }, storage: store });
  const after = JSON.parse(store._map.get(LY.STORE_KEY));
  eq(after.t, seed.t, 'should reuse held cast');
  ok(JSON.stringify(after.v) === JSON.stringify(seed.v), 'cast changed');
  const store2 = mkStore({ [LY.STORE_KEY]: seed });
  await LY.default({ widgetFamily: 'systemSmall', env: { HOLD_HOURS: '0' }, storage: store2 });
  const after2 = JSON.parse(store2._map.get(LY.STORE_KEY));
  ok(after2.t > seed.t, 'should recast');
});
t('liuyao 存储损坏/非法值 → 重掷不崩【反例兜底】', async () => {
  const w1 = await LY.default({ widgetFamily: 'systemSmall', env: {}, storage: throwStore });
  eq(w1.type, 'widget');
  const bad = { t: 123, v: [1, 2, 3, 4, 5, 6] };
  const store = mkStore({ [LY.STORE_KEY]: bad });
  const w2 = await LY.default({ widgetFamily: 'systemSmall', env: {}, storage: store });
  eq(w2.type, 'widget');
  const after = JSON.parse(store._map.get(LY.STORE_KEY));
  ok(after.v.every((x) => x >= 6 && x <= 9), 'invalid cast not replaced');
});
t('六爻判色取主断原辞，区分吉凶、混合与无咎', () => {
  for (const [text,tone] of [['六四：童牛之牿，元吉。','吉'],['征凶。','凶'],['小贞吉，大贞凶。','平'],['无咎。','平'],['无凶。','平'],['利涉大川。','平']]) eq(LY.omenTone(text),tone);
});
t('liuyao env 默认 THEME=auto / REFRESH_MIN=30【已证】', async () => {
  const w = await LY.default({ widgetFamily: 'systemMedium', env: {}, storage: mkStore({}) });
  eq(JSON.stringify(w.backgroundGradient.colors.map(c=>c.light)), JSON.stringify(['#FFF1F0','#F4F0FF','#EEF6FF']));
  eq(JSON.stringify(w.backgroundGradient.colors.map(c=>c.dark)),JSON.stringify(['#2A0E10','#140F26','#07121F']));
  const legacy=await LY.default({env:{THEME:'light'},widgetFamily:'systemMedium',storage:mkStore({})});
  eq(JSON.stringify(legacy.backgroundGradient),JSON.stringify(w.backgroundGradient));
  ok(!JSON.stringify(w).includes('data:image/svg'), '自动卦图不应烘焙固定色');
  const ink = await LY.default({ widgetFamily:'systemMedium', env:{THEME:'ink'}, storage:mkStore({}) });
  eq(JSON.stringify(ink.backgroundGradient.colors), JSON.stringify(['#262331','#14131A']));
  const diffMin = (Date.parse(w.refreshAfter) - Date.now()) / 60000;
  ok(diffMin > 25 && diffMin < 31, 'refreshAfter not ~30min: ' + diffMin);
  const paper = await LY.default({ widgetFamily: 'systemMedium', env: { THEME: 'paper' }, storage: mkStore({}) });
  eq(JSON.stringify(paper.backgroundGradient.colors), JSON.stringify(['#F6F1E5', '#EAE2CF']));
});

// ============================================================
console.log('— 跨文件不变量 —');
// 【已证】三份农历大表逐项一致（wannianli 1900–2100 补齐后）
t('性质 三表逐项一致（201 项）', () => {
  eq(WL.Lunar.info.length, 201);
  eq(PA.Lunar.info.length, 201);
  eq(XL.LUNAR_INFO.length, 201);
  for (let i = 0; i < 201; i++) {
    if (WL.Lunar.info[i] !== XL.LUNAR_INFO[i]) throw new Error('WL!=XL @' + (1900 + i));
    if (PA.Lunar.info[i] !== XL.LUNAR_INFO[i]) throw new Error('PA!=XL @' + (1900 + i));
  }
});
// 【已证】solar↔lunar 三实现两两一致（每 29 天抽样全范围）
t('性质 WL/PA/XL 农历两两一致（抽样）', () => {
  for (let ts = Date.UTC(1900, 1, 1); ts <= Date.UTC(2100, 5, 1); ts += 29 * 86400000) {
    const d = new Date(ts);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const a = WL.Lunar.toObj(y, m, dd);
    const x = XL.solarToLunar(y, m, dd);
    eq(x.year, a.ly, 'year'); eq(x.month, a.lmo, 'month'); eq(x.day, a.ld, 'day'); eq(x.isLeap, a.isLeap, 'leap');
    const cn = PA.Lunar.parse(y, m, dd).cn;
    eq(cn, a.cn, 'cn ' + y + '-' + m + '-' + dd);
    eq(PA.Lunar.l2s(a.ly, a.lmo, a.ld, a.isLeap), WL.fmtYMD(y, m, dd), 'PA l2s');
  }
});
// 【已证】干支 idx∈[0,59]（PA 日偏移 ↔ WL 日干支，60 循环同源）
t('性质 dayOffset60 与 WL 日干支同源（60 循环）', () => {
  for (let ts = Date.UTC(1970, 0, 1); ts <= Date.UTC(2060, 0, 1); ts += 7 * 86400000) {
    const d = new Date(ts);
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const o = PA.dayOffset60(y, m, dd);
    ok(o >= 0 && o <= 59);
    const gz = WL.getDayGanZhi(y, m, dd);
    eq(gz, '甲乙丙丁戊己庚辛壬癸'[o % 10] + '子丑寅卯辰巳午未申酉戌亥'[o % 12], y + '-' + m + '-' + dd);
  }
});

// ============================================================
// runner
for (const [name, fn] of TESTS) {
  try { await fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; failures.push(name + ' :: ' + (e && e.message)); console.log('  ✗ ' + name + ' :: ' + (e && e.message)); }
}
console.log('\n==== ' + pass + ' passed, ' + fail + ' failed ====');
if (failures.length) { console.log(failures.join('\n')); process.exitCode = 1; }
