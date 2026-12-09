import {test as t} from 'node:test';
import assert from 'node:assert';
import { __internals as AL, default as almanacWidget } from './almanac-holiday.js';
import { __internals as NB, default as nebulaWidget } from './nebula-power.js';

/* ---------- mock 工具 ---------- */
const mockStorage = (init = {}) => {
  const map = new Map(Object.entries(init));
  return {
    _map: map,
    get: (k) => (map.has(k) ? String(map.get(k)) : null),
    set: (k, v) => { map.set(k, String(v)); },
    getJSON: (k) => { const v = map.get(k); return v == null ? null : (typeof v === 'string' ? JSON.parse(v) : v); },
    setJSON: (k, v) => { map.set(k, v); },
  };
};
const throwingStorage = {
  get() { throw new Error('store boom'); }, set() { throw new Error('store boom'); },
  getJSON() { throw new Error('store boom'); }, setJSON() { throw new Error('store boom'); },
};
const resp = (obj, status = 200) => ({ status, text: async () => JSON.stringify(obj) });
// 临时禁用全局 fetch：防止兜底路径真的访问外网
async function withoutFetch(fn) {
  const real = globalThis.fetch;
  globalThis.fetch = undefined;
  try { return await fn(); } finally { globalThis.fetch = real; }
}

/* ========== A. almanac-holiday：农历与干支（与 wannianli 同源基准） ========== */
// section('A1. almanac 农历基准对拍');
await t('1900-01-01 = 甲戌日 (idx=(days+10)%60 基准)', () => {
  const g = AL.dayGZIndex(1900, 1, 1);
  assert.equal(g.gan, 0); assert.equal(g.zhi, 10); // 甲=0, 戌=10
});
await t('1949-10-01 = 甲子日', () => {
  const g = AL.dayGZIndex(1949, 10, 1);
  assert.equal(g.gan, 0); assert.equal(g.zhi, 0);
});
await t('2026-12-04 = 农历十月廿六 · 丙午年 · 己亥月 · 壬子日', () => {
  assert.deepEqual(AL.solarToLunar(2026, 12, 4), { year: 2026, month: 10, day: 26, isLeap: false });
  const A = AL.almanac(2026, 12, 4);
  assert.equal(A.dayGZ, '壬子');
  assert.equal(A.lunarYearGZ, '丙午');
  assert.equal(AL.monthGZ(2026, 12, 4).gz, '己亥');
  assert.equal(A.lunarText, '十月廿六');
});

// section('A2. almanac 农历 property：公历→农历→公历 无损往返（无重复无丢失）');
await t('1901-2099 抽样逐年往返', () => {
  for (let y = 1901; y <= 2099; y += 7) {
    for (const [m, d] of [[1, 1], [2, 28], [6, 15], [12, 31], [4, 30]]) {
      const L = AL.solarToLunar(y, m, d);
      assert(L.year >= 1900 && L.year <= 2100, 'year in range');
      assert(L.month >= 1 && L.month <= 12, 'month in range');
      assert(L.day >= 1 && L.day <= 30, 'day in range');
      // 回程：农历(年,月,是否闰)初一起点 + 日偏移 → 必须回到原公历日
      const back = new Date(Date.UTC(1900, 0, 31) + (AL.lunarMonthStart(L.year, L.month, L.isLeap) + L.day - 1) * 86400000);
      assert.equal(back.getUTCFullYear(), y, y + '-' + m + '-' + d + ' year roundtrip');
      assert.equal(back.getUTCMonth() + 1, m, 'month roundtrip');
      assert.equal(back.getUTCDate(), d, 'day roundtrip');
    }
  }
});
await t('闰月规则：闰月长度 29/30，月长 29/30，平年闰日为 0', () => {
  for (let y = 1900; y <= 2100; y++) {
    const lm = AL.leapMonth(y);
    if (lm) {
      assert([29, 30].includes(AL.leapDays(y)), 'leap month length 29/30 @' + y);
      assert(lm >= 1 && lm <= 12, 'leap month index @' + y);
    } else {
      assert.equal(AL.leapDays(y), 0, 'no leap @' + y);
    }
    for (let m = 1; m <= 12; m++) assert([29, 30].includes(AL.monthDays(y, m)), 'month length @' + y + '-' + m);
  }
});

// section('A3. almanac 24 节气：单调性 + 持久缓存');
await t('同年节气序列严格递增，跨年也递增', () => {
  let prev = -Infinity;
  for (let i = 0; i < 24; i++) { const s = AL.termSerial(2026, i); assert(s > prev); prev = s; }
  assert(AL.termSerial(2026, 23) < AL.termSerial(2027, 0));
});
await t('清明 2026 在 4/4-4/6，冬至 2026 在 12/21-12/22（北京时间日期）', () => {
  const qm = new Date(AL.termSerial(2026, 6));
  assert(qm.getUTCMonth() === 3 && qm.getUTCDate() >= 4 && qm.getUTCDate() <= 6, 'qingming ' + qm.toISOString());
  const dz = new Date(AL.termSerial(2026, 23));
  assert(dz.getUTCMonth() === 11 && dz.getUTCDate() >= 21 && dz.getUTCDate() <= 22, 'dongzhi ' + dz.toISOString());
});
await t('节气持久缓存：写盘→清内存→读盘结果一致；脏数据被拒绝并重算', async () => {
  AL._setPersistTerms(null); AL._resetTermMemory();
  const st = mockStorage();
  AL.warmTermYears({ storage: st }, 2026);
  AL.flushTerms({ storage: st });
  const key = 'almanac-holiday:v1:terms';
  assert(st._map.has(key), 'term table persisted');
  const expect = AL.termSerial(2026, 6);
  AL._resetTermMemory(); AL._setPersistTerms(null);
  AL.loadPersistTerms({ storage: st });
  assert.equal(AL.termSerial(2026, 6), expect, 'persist read hit');
  // 脏数据：非有限值必须被拒绝、按真值重算
  AL._resetTermMemory(); AL._setPersistTerms(null);
  st._map.set(key, { 2026: { 6: 'garbage', 23: NaN } });
  AL.loadPersistTerms({ storage: st });
  assert.equal(AL.termSerial(2026, 6), expect, 'garbage rejected & recomputed');
  AL._setPersistTerms(null); AL._resetTermMemory(); // 还原，避免污染后续测试
});

// section('A4. almanac 宜忌与列表组合（畸形输入不抛异常）');
await t('dayYiJi：60 干支组合全部不抛、无 undefined 成员、宜忌互斥', () => {
  const GZ = AL.gzIndex ? true : true;
  const gan = '甲乙丙丁戊己庚辛壬癸', zhi = '子丑寅卯辰巳午未申酉戌亥';
  for (let i = 0; i < 60; i++) {
    const day = gan[i % 10] + zhi[i % 12], mon = gan[(i + 4) % 10] + zhi[(i + 8) % 12];
    const r = AL.dayYiJi(day, mon);
    assert(Array.isArray(r.yi) && Array.isArray(r.ji));
    for (const v of r.yi) assert(typeof v === 'string' && v && v !== 'undefined');
    for (const v of r.ji) assert(typeof v === 'string' && v);
    const jiSet = new Set(r.ji);
    for (const v of r.yi) assert(!jiSet.has(v), '宜忌互斥 @' + day);
  }
});
await t('yijiWords：空/无/超限/畸形 全部兜底为字符串', () => {
  assert.equal(AL.yijiWords(null, 3), '诸事不宜');
  assert.equal(AL.yijiWords([], 3), '诸事不宜');
  assert.equal(AL.yijiWords(['无', ''], 3), '诸事不宜');
  assert.equal(AL.yijiWords(['祭祀', '出行', '动土'], 2), '祭祀 出行');
  assert.equal(AL.yijiWords(['祭祀', '出行'], 0), '诸事不宜');
  const s = AL.yijiWords(['甲乙丙丁戊', '己庚辛壬癸'], 5, 8);
  assert(s.length <= 8, 'maxChars respected: ' + s);
  assert.equal(typeof AL.yijiWords(42, 'x'), 'string');
});
await t('flatList/mixList：无重复无丢失、每栏保底、随天数排序', () => {
  const data = { buckets: {
    cn: [{ name: 'A', days: 2, serial: 2, tone: 'red' }, { name: 'B', days: 9, serial: 9, tone: 'red' }],
    jq: [{ name: 'C', days: 1, serial: 1, tone: 'spring' }],
    intl: [{ name: 'D', days: 5, serial: 5, tone: 'pink' }],
  } };
  const secs = [{ key: 'cn' }, { key: 'jq' }, { key: 'intl' }];
  const flat = AL.flatList(data, secs);
  assert.equal(flat.length, 4, 'no loss');
  assert.deepEqual(flat.map((x) => x.it.name).sort(), ['A', 'B', 'C', 'D'], 'no dup');
  assert.deepEqual(flat.map((x) => x.it.days), [1, 2, 5, 9], 'sorted');
  for (let n = 0; n <= 6; n++) {
    const mix = AL.mixList(data, secs, n);
    assert(mix.length === Math.min(n, 4), 'len @n=' + n);
    assert(new Set(mix).size === mix.length, 'unique @n=' + n);
  }
  // 每栏保底 1 条：n=2 时必含 cn 首条与 jq 首条
  const mix2 = AL.mixList(data, secs, 2);
  assert(mix2.some((x) => x.it.name === 'A') && mix2.some((x) => x.it.name === 'C'));
});

// section('A5. almanac 入口端到端（全尺寸 × 畸形 env × 存储异常）');
const FAMS = ['systemSmall', 'systemMedium', 'systemLarge', 'systemExtraLarge', 'accessoryInline', 'accessoryCircular', 'accessoryRectangular'];
await t('7 个 widgetFamily 全部出合法卡片，节气表写入持久缓存', async () => {
  let sawKey = false;
  for (const fam of FAMS) {
    const st = mockStorage();
    const w = await almanacWidget({ widgetFamily: fam, env: { YI_COUNT: '3', QINGMING: 'jq', TITLE: '测试', URL: 'https://x/', PLAINBG: '1' }, storage: st });
    assert.equal(w.type, 'widget', fam);
    assert(Array.isArray(w.children) && w.children.length > 0, fam + ' children');
    assert(typeof w.refreshAfter === 'string' && !Number.isNaN(Date.parse(w.refreshAfter)), fam + ' refreshAfter');
    if (st._map.has('almanac-holiday:v1:terms')) sawKey = true;
  }
  assert(sawKey, 'term store written');
});
await t('畸形 env（YI_COUNT=zz / PER_ROW=-3 / QINGMING=xx）与抛错 storage 不炸', async () => {
  for (const fam of ['systemSmall', 'systemLarge', 'accessoryCircular']) {
    const w = await almanacWidget({ widgetFamily: fam, env: { YI_COUNT: 'zz', PER_ROW: '-3', SHOW_CN: 'yes', QINGMING: 'xx', PLAINBG: '0' }, storage: throwingStorage });
    assert.equal(w.type, 'widget');
    assert(w.children.length > 0);
  }
});
await t('错误兜底卡片：ctx 抛异常时仍返回 widget（含错误文本）', async () => {
  const w = await almanacWidget({ get widgetFamily() { throw new Error('env kaboom'); } });
  assert.equal(w.type, 'widget');
  assert(JSON.stringify(w).includes('黄历与节日出错'));
});

/* ========== B. gp-bullish：解析 / 排序 / 缓存 / 网络 ========== */
// section('C1. nebula 时间与补贴判定（纯函数表测）');
const NOW = { ymd: '2026-12-04', hm: '12:00', full: '2026-12-04 12:00:00', h: 12, mi: 0 };
await t('normEnd/endExpired：10 位补 23:59:59，T 缺秒补齐，边界不误判', () => {
  assert.equal(NB.normEnd('2026-12-04'), '2026-12-04 23:59:59');
  assert.equal(NB.normEnd('2026-12-04T18:00'), '2026-12-04 18:00:00');
  assert.equal(NB.normEnd('2026-12-04 18:00:00'), '2026-12-04 18:00:00');
  assert.equal(NB.endExpired('2026-12-04 12:00:00', '2026-12-04 12:00:00'), false, '等于未过期');
  assert.equal(NB.endExpired('2026-12-04 11:59:59', '2026-12-04 12:00:00'), true);
  assert.equal(NB.endExpired('', NOW.full), false, '无值不过期');
});
await t('inDailyWindow：常规/跨零点环绕/单端无值', () => {
  assert.equal(NB.inDailyWindow('12:00', '09:00', '18:00'), true);
  assert.equal(NB.inDailyWindow('08:59', '09:00', '18:00'), false);
  assert.equal(NB.inDailyWindow('23:00', '22:00', '02:00'), true, '跨零点');
  assert.equal(NB.inDailyWindow('01:00', '22:00', '02:00'), true, '跨零点后段');
  assert.equal(NB.inDailyWindow('12:00', '22:00', '02:00'), false, '跨零点空档');
  assert.equal(NB.inDailyWindow('12:00', '', '18:00'), true, '单端不生效');
  assert.equal(NB.inDailyWindow('12:00', '09:00', ''), true, '单端不生效');
});
await t('quotaState/effPrice/depth：畸形值有限数兜底（【已证】不泄漏 NaN）', () => {
  assert.deepEqual(NB.quotaState({ discount_quota: null }).unlimited, true);
  const q = NB.quotaState({ discount_quota: '100', discount_used: '40' });
  assert.equal(q.left, 60); assert.equal(q.depleted, false);
  const qd = NB.quotaState({ discount_quota: '30', discount_used: '99' });
  assert.equal(qd.depleted, true);
  const qg = NB.quotaState({ discount_quota: 'abc', discount_used: 'zzz' });
  assert.equal(qg.unlimited, true, '额度非法 → 视为不限量');
  assert.equal(qg.used, 0, '用量非法 → 0');
  assert.equal(NB.effPrice({ price: '10', discount_price: '5' }, true), 5);
  assert.equal(NB.effPrice({ price: '10', discount_price: '5' }, false), 10);
  assert.equal(NB.effPrice({ price: '10', discount_price: 'xyz' }, true), 10, '补贴价畸形 → 原价');
  assert.equal(NB.effPrice({ price: 'abc' }, false), 0, '原价畸形 → 0');
  assert.equal(NB.depth({ price: 10, discount_price: 5 }), 0.5);
  assert.equal(NB.depth({ price: 0, discount_price: 5 }), 0);
  assert.equal(NB.depth({ price: 'abc', discount_price: 5 }), 0);
});

// section('C2. nebula computeSubsidy：结构 / 用量口径 / 畸形响应');
const MODELS = { rmb_rate: 0.02, data: [
  { id: 'm1', display_name: 'Nebula-X Ultra', price: 10, discount_price: 5, discount_start: '2026-01-01', discount_end: '2026-12-31', discount_quota: 100, discount_used: 40 },
  { id: 'm2', display_name: 'Nebula-Lite', price: 1, discount_price: null },
] };
await t('正常解析：eff 升序、补贴字段、评分有界、siteCount 口径', () => {
  const out = NB.computeSubsidy(MODELS, NOW);
  assert.equal(out.total, 2);
  assert.equal(out.rate, 0.02);
  assert.deepEqual(out.rows.map((r) => r.eff), [1, 5], '有效电价升序');
  const m1 = out.rows.find((r) => r.m.id === 'm1');
  assert.equal(m1.hasSubsidy, true);
  assert.equal(m1.active, true);
  assert.equal(m1.q.left, 60);
  assert(m1.cap >= 0 && m1.cap <= 100, '能力分有界');
  assert(Number.isFinite(m1.score), '综合分有限');
  assert.equal(out.siteCount, 1, '时段内即计数（m2 无补贴价 → 不计）');
  assert.equal(out.rows.find((r) => r.m.id === 'm2').timeOk, false, '无 discount_price 不算生效');
  assert.equal(out.usedN, 1, 'discount_used 口径');
  assert.equal(out.useUnit, '⚡', '无排行榜用⚡口径');
});
await t('排行榜（lb）口径：tokens 用量 + tk 单位 + 人气分', () => {
  const out = NB.computeSubsidy(MODELS, NOW, [{ model: 'm1', tokens: 5000 }]);
  const m1 = out.rows.find((r) => r.m.id === 'm1');
  assert.equal(m1.useRaw, 5000);
  assert.equal(m1.useTxt, '5K tk');
  assert.equal(m1.pop, 100, '唯一有用量 → 满人气');
  assert.equal(out.useUnit, 'tk');
});
await t('上新标记：与 prev 名单对比只标新模型', () => {
  const prev = { data: [{ display_name: 'Nebula-X Ultra' }] };
  const out = NB.computeSubsidy({ data: MODELS.data.concat([{ id: 'm3', display_name: 'Fresh-1' }]) }, NOW, null, prev);
  assert.equal(out.newCount, 2, 'prev 里没有的都算新（Ultra 在 prev 里）');
  assert.deepEqual(out.newNames, ['Nebula-Lite', 'Fresh-1']);
  assert.equal(out.rows.find((r) => r.m.id === 'm3').isNew, true);
  assert.equal(out.rows.find((r) => r.m.id === 'm1').isNew, false, 'prev 里有的不标');
});
await t('【已证】畸形响应不抛：null/非数组 data/混合垃圾条目 → 空或净化', () => {
  assert.equal(NB.computeSubsidy(null, NOW).total, 0);
  assert.equal(NB.computeSubsidy({ data: { bad: true } }, NOW).total, 0, 'data 非数组 → 空');
  const e3 = NB.computeSubsidy({ data: [null, 'x', 42, {}, { id: 'm9', display_name: 'Z', price: 'abc', discount_price: 'xyz', discount_quota: 'zz', discount_used: 'yy' }] }, NOW);
  assert.equal(e3.total, 1, '垃圾条目过滤');
  const r = e3.rows[0];
  assert(Number.isFinite(r.eff) && Number.isFinite(r.q.used) && Number.isFinite(r.score) && Number.isFinite(r.useRaw), '全字段有限数');
  assert.equal(r.q.unlimited, true);
  assert.equal(r.useTxt, '', '零用量不显示');
});
await t('displayRows：usage 降序 / power 按能力 / 畸形行安全', () => {
  const rows = [
    { m: { display_name: 'A' }, useRaw: 1, eff: 5, cap: 10, pop: 10, score: 2, usable: 2, depthEff: 0 },
    { m: { display_name: 'B' }, useRaw: 9, eff: 2, cap: 50, pop: 50, score: 5, usable: 2, depthEff: 0.5 },
  ];
  assert.deepEqual(NB.displayRows(rows, 'usage').map((r) => r.m.display_name), ['B', 'A']);
  assert.deepEqual(NB.displayRows(rows, 'power').map((r) => r.m.display_name), ['B', 'A']);
  assert.deepEqual(NB.displayRows(null, 'usage'), []);
  assert.deepEqual(NB.displayRows([], 'smart'), []);
});
await t('fmtPower/fmtCny：表测 + 非有限数 → 0（不进 UI）', () => {
  assert.equal(NB.fmtPower(0), '0');
  assert.equal(NB.fmtPower(999), '999');
  assert.equal(NB.fmtPower(1000), '1K');
  assert.equal(NB.fmtPower(12345), '1.2W');
  assert.equal(NB.fmtPower(10000), '1W');
  assert.equal(NB.fmtPower(NaN), '0');
  assert.equal(NB.fmtPower(Infinity), '0');
  assert.equal(NB.fmtPower('abc'), '0');
  assert.equal(NB.fmtCny(0), '0');
  assert.equal(NB.fmtCny(0.5), '0.5');
  assert.equal(NB.fmtCny(NaN), '0');
  assert.equal(NB.popularityMap({ a: 'abc', b: 0 }).a, undefined, '畸形不进人气表');
});

// section('C3. nebula httpJson：通道优先级 / 4xx 快速失败 / 聚合错误');
await t('ctx.http 可用即成功（不再走 fetch）', async () => {
  const r = await NB.httpJson({ http: { get: async () => resp({ ok: 1 }) } }, { url: 'http://x/y' });
  assert.equal(r.json.ok, 1);
  assert.equal(r.via, 'ctx.http(url,init)');
});
await t('【已证】4xx 立即失败，不换通道重试（只调 1 次）', async () => {
  let calls = 0;
  const http = { get: async () => { calls++; return resp({ detail: 'no' }, 403); } };
  await withoutFetch(() => assert.rejects(NB.httpJson({ http }, { url: 'http://x/y' }), /HTTP 403/));
  assert.equal(calls, 1, '4xx 不重试');
});
await t('5xx/非 JSON → 换通道；全通道失败 → 聚合错误', async () => {
  const http = { get: async () => ({ status: 500, text: async () => 'oops' }) };
  await withoutFetch(() => assert.rejects(NB.httpJson({ http }, { url: 'http://x/y' }), /HTTP 500/));
  const down = { http: { get: async () => { throw new Error('boom'); } } };
  await withoutFetch(() => assert.rejects(NB.httpJson(down, { url: 'http://127.0.0.1:9/x', budget: 3000 }), /boom/));
});
await t('expect 校验不过 → 换通道；全部不过 → 抛', async () => {
  const http = { get: async () => resp({ hello: 1 }) };
  await withoutFetch(() => assert.rejects(NB.httpJson({ http }, { url: 'http://x/y', expect: (j) => j && j.data })));
});

// section('C4. nebula loadSubsidy：缓存写盘 / 三种回放路径');
const MODEL_RESP = () => resp({ rmb_rate: 0.01, data: [{ id: 'm1', display_name: 'A', price: 2, discount_price: 1, discount_end: '2099-12-31' }] });
await t('成功 → 写 nebula_power_cache；失败 → 回放缓存（fromCache+staleAt+err）', async () => {
  await withoutFetch(async () => {
    const st = mockStorage();
    const d1 = await NB.loadSubsidy({ storage: st, http: { post: async () => MODEL_RESP() } }, NOW, null);
    assert.equal(d1.fromCache, undefined);
    assert(st._map.has('nebula_power_cache'), '缓存键未变');
    const d2 = await NB.loadSubsidy({ storage: st, http: { post: async () => { throw new Error('down'); } } }, NOW, null);
    assert.equal(d2.fromCache, true, '网络失败回放上次成功数据');
    assert.equal(d2.rows.length, 1);
    assert(d2.staleAt > 0 && /down/.test(d2.err), '带失败原因');
  });
});
await t('官网空表 + 有缓存 → 回放且不覆盖缓存；无缓存 + 全挂 → reject', async () => {
  await withoutFetch(async () => {
    const st = mockStorage();
    await NB.loadSubsidy({ storage: st, http: { post: async () => MODEL_RESP() } }, NOW, null);
    const d3 = await NB.loadSubsidy({ storage: st, http: { post: async () => resp({ data: [] }) } }, NOW, null);
    assert.equal(d3.fromCache, true, '空表不覆盖缓存');
    assert.equal(d3.err, '官网模型表为空');
    // 无缓存 + 全挂：内存层也可能有上一测试残留 → 先清内存再验证拒绝
    NB._testResetCache();
    await assert.rejects(NB.loadSubsidy({ storage: mockStorage(), http: { post: async () => { throw new Error('down'); } } }, NOW, null), /down/);
  });
});
await t('缓存兼容：旧格式 $persistentStore 字符串 / ctx.storage.get 字符串 都能读', async () => {
  await withoutFetch(async () => {
    const payload = { t: Date.now(), tr: 'fetch', json: { data: [{ id: 'm1', display_name: 'A', price: 2 }] } };
    const psStore = { read: () => JSON.stringify(payload), write: () => true };
    const oldPs = globalThis.$persistentStore;
    globalThis.$persistentStore = psStore;
    try {
      NB._testResetCache();
      const d = await NB.loadSubsidy({ http: { post: async () => { throw new Error('down'); } } }, NOW, null);
      assert.equal(d.fromCache, true, '$persistentStore 兜底仍可用');
    } finally { globalThis.$persistentStore = oldPs; NB._testResetCache(); }
    const strStore = { get: (k) => (k === 'nebula_power_cache' ? JSON.stringify(payload) : null), set: () => {} };
    const d2 = await NB.loadSubsidy({ storage: strStore, http: { post: async () => { throw new Error('down'); } } }, NOW, null);
    assert.equal(d2.fromCache, true, 'ctx.storage.get 字符串兼容');
    NB._testResetCache();
  });
});

// section('C5. nebula 入口端到端（默认导出 + 看门狗）');
await t('正常：出列表卡；Cookie 模式带余额与排行榜', async () => {
  await withoutFetch(async () => {
    NB._testResetCache();
    const w = await nebulaWidget({ widgetFamily: 'systemMedium', env: {}, storage: mockStorage(),
      http: { post: async () => MODEL_RESP(), get: async () => resp({ packs_remaining: 88, active_packs_count: 2, balance: 1.23 }) } });
    assert.equal(w.type, 'widget');
    assert(JSON.stringify(w).includes('星云电力'));
    assert(JSON.stringify(w).includes('1. A'), '补贴行包含模型名');
    const ctx2 = { widgetFamily: 'systemSmall', env: { NEBULA_COOKIE: 'c=1' }, storage: mockStorage(),
      http: { post: async () => MODEL_RESP(),
        get: async (url) => (url.includes('leaderboard') ? resp({ models: [{ model: 'm1', tokens: 123 }] }) : resp({ packs_remaining: 5, active_packs_count: 1, balance: 0 })) } };
    const w2 = await nebulaWidget(ctx2);
    assert.equal(w2.type, 'widget');
    // 锁屏三态
    for (const fam of ['accessoryInline', 'accessoryCircular', 'accessoryRectangular']) {
      const wa = await nebulaWidget({ widgetFamily: fam, env: {}, storage: mockStorage(), http: { post: async () => MODEL_RESP() } });
      assert.equal(wa.type, 'widget', fam);
      assert(wa.children.length >= 1, fam);
    }
  });
});
await t('【已证】全通道抛错 + 无缓存 → 离线卡；有缓存 → 缓存卡', async () => {
  await withoutFetch(async () => {
    NB._testResetCache();
    const boom = { http: { get: () => { throw new Error('down'); }, post: () => { throw new Error('down'); } } };
    const w1 = await nebulaWidget({ widgetFamily: 'systemMedium', env: {}, storage: mockStorage(), ...boom });
    assert(JSON.stringify(w1).includes('补贴数据获取失败'));
    const st = mockStorage();
    st.setJSON('nebula_power_cache', { t: Date.now() - 60e3, tr: 'fetch', json: { rmb_rate: 0.01, data: [{ id: 'm1', display_name: 'Cached', price: 3, discount_price: 1, discount_end: '2099-12-31' }] } });
    NB._testResetCache();
    const w2 = await nebulaWidget({ widgetFamily: 'systemMedium', env: {}, storage: st, http: boom.http });
    assert(JSON.stringify(w2).includes('缓存'), '标缓存时间');
    assert(JSON.stringify(w2).includes('Cached'));
  });
});
await t('排行榜/用量接口挂掉不影响主卡；畸形 env 排序回退 usage；数值有限数校验', async () => {
  await withoutFetch(async () => {
    NB._testResetCache();
    const st = mockStorage();
    const w = await nebulaWidget({ widgetFamily: 'systemLarge', env: { NEBULA_COOKIE: 'c', NEBULA_SORT: 'bogus', NEBULA_TOP: 'x' }, storage: st,
      http: { post: async () => resp({ rmb_rate: 0.01, data: [{ id: 'm1', display_name: 'A', price: 'abc', discount_quota: 'zz', discount_used: 'yy' }] }),
        get: async () => { throw new Error('down'); } } });
    assert.equal(w.type, 'widget');
    assert(JSON.stringify(w).includes('星云电力'));
    assert(!/NaN/.test(JSON.stringify(w)), 'UI 无 NaN');
    const rt = NB.nextRefresh();
    const ms = Date.parse(rt);
    assert(ms > Date.now() && ms <= Date.now() + 10 * 60000 + 6000, 'nextRefresh 在 10 分钟档');
  });
});

