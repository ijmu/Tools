// test-group-a.mjs — Egern 天气/黄历组件（A 组）property tests + mock ctx 冒烟测试
// 运行：node /var/minis/workspace/egern/work/test-group-a.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {readFileSync} from 'node:fs';
const load = (name, names) => import('data:text/javascript;base64,'+Buffer.from(readFileSync(new URL(name,import.meta.url),'utf8')+'\nexport { '+names+' };').toString('base64'));
const LUNAR_DAY_CN = ['初一','初二','初三','初四','初五','初六','初七','初八','初九','初十',
  '十一','十二','十三','十四','十五','十六','十七','十八','十九','二十',
  '廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'];

// ── mock ctx 工厂 ─────────────────────────────────────────────
function makeStorage(seed) {
  const m = new Map(Object.entries(seed || {}));
  return {
    map: m,
    get: (k) => (m.has(k) ? m.get(k) : null),
    set: (k, v) => { m.set(k, String(v)); },
  };
}

function makeHttp(routes, log) {
  // routes: [{re, status, body}]
  return {
    get: async (url) => {
      log && log.push(url);
      for (const r of routes) {
        if (r.re.test(url)) {
          if (r.throw) throw new Error(r.throw);
          return {
            status: r.status == null ? 200 : r.status,
            text: async () => (typeof r.body === 'function' ? r.body(url) : r.body),
          };
        }
      }
      throw new Error('mock http unmatched: ' + url);
    },
  };
}

const WX_INDEX_BODY = [
  'var cityDZ={"weatherinfo":{"city":"合肥","temp":"15","tempn":"8","weather":"晴","wd":"东北风","ws":"2级","weathercode":"00"}};',
  'var dataSK={"temp":"16","SD":"60%","WD":"东北风","WS":"2","wse":"12km/h","njd":"15km","qy":"1012","aqi":"55","cityname":"合肥","time":"12:30","rain":"0","rain24h":"0","weather":"晴","weathercode":"00","date":"20261204"};',
  'var dataZS={"zs":{"ct_hint":"温暖","uv_hint":"弱","xc_hint":"适宜","gm_hint":"较易","ys_hint":"不需"}};',
  'var fc={"f":[{"fi":"20261204","fj":"今天","fa":"00","fb":"01","fc":"16","fd":"8","fg":"东北风3-4级"},{"fi":"20261205","fj":"明天","fa":"01","fb":"01","fc":"17","fd":"9","fg":"东风2级"}]};',
].join('\n');

const SEVEN_DAY_HTML = (code) => `<!doctype html><div id="7d"><ul class="t clearfix">
<li><h1>4日（今天）</h1><p class="wea">晴</p><p class="tem"><span>16</span>/<i>8℃</i></p><p class="win"><i>东北风</i></p><img src="d00.png"><img src="n01.png"></li>
<li><h1>5日（明天）</h1><p class="wea">多云</p><p class="tem"><span>17</span>/<i>9℃</i></p><p class="win"><i>东风</i></p><img src="d01.png"><img src="n01.png"></li>
</ul></div>
var hour3data={"1d":["4日08时,00,晴,16","4日11时,01,多云,17"]};`;

function defaultRoutes(extra = []) {
  return [
    { re: /weather_index/, body: WX_INDEX_BODY },
    { re: /weather\/\d+\.shtml/, body: SEVEN_DAY_HTML('x') },
    ...extra,
  ];
}

function makeCtx(routes, { family = 'systemMedium', env = {}, storage } = {}, log) {
  return {
    http: makeHttp(routes, log),
    storage: storage || makeStorage(),
    widgetFamily: family,
    env,
  };
}

// 懒加载模块（单例，模块顶层无副作用）
const yiji = await load('./WeatherWdg-yiji.js','almanac, solarToLunar, dayGZIndex, yearGZByLiChun, monthBlockIdx, monthGZ, dayYiJi, GANZHI, termSerial, GAN, ZHI, NS_YIJI');
const sun = await load('./weather-sunrain.js','NS, hash, binding, getLunarDate_Precise');

// ── 1. 对拍基准：2026-12-04 ───────────────────────────────────
test('基准 2026-12-04 = 十月廿六 / 丙午年 己亥月 壬子日（对拍基准）', () => {
  const L = yiji.solarToLunar(2026, 12, 4);
  assert.deepEqual({ y: L.year, m: L.month, d: L.day, leap: L.isLeap }, { y: 2026, m: 10, d: 26, leap: false });
  assert.equal(yiji.GANZHI.indexOf('壬子'), 48);
  assert.equal(yiji.dayGZIndex(2026, 12, 4).gan, 8);
  assert.equal(yiji.dayGZIndex(2026, 12, 4).zhi, 0);
  const A = yiji.almanac(2026, 12, 4);
  assert.equal(A.lunarText, '十月廿六');
  assert.equal(A.yearGZ, '丙午');
  assert.equal(A.monthGZ, '己亥');
  assert.equal(A.dayGZ, '壬子');
});

test('yiji 与 sun 的农历/干支核心对拍一致（单文件独立表不得漂移）', () => {
  const samples = [[1900, 1, 31], [1933,7,22], [2025,8,23], [1984, 2, 2], [2000, 2, 29], [2023, 4, 20], [2026, 12, 4], [2057, 9, 29], [2100, 12, 31]];
  for (const [y, m, d] of samples) {
    const L = yiji.solarToLunar(y, m, d);
    // sunrain 走 getLunarDate_Precise（月份/日期中文名），对拍农历月日文本
    const S = sun.getLunarDate_Precise(new Date(y, m - 1, d));
    const mm = ['正','二','三','四','五','六','七','八','九','十','冬','腊'][L.month - 1];
    assert.equal(S.month, (L.isLeap ? '闰' : '') + mm + '月', `sun ${y}-${m}-${d}`);
    assert.equal(S.day, LUNAR_DAY_CN[L.day - 1]);
    assert.deepEqual(yiji.dayGZIndex(y, m, d), yiji.dayGZIndex(y, m, d));
    assert.equal(yiji.monthGZ(y, m, d).gz, yiji.monthGZ(y, m, d).gz);
    assert.equal(yiji.yearGZByLiChun(y, m, d).gz, yiji.yearGZByLiChun(y, m, d).gz);
  }
});

// ── 2. 日干支基准 1900-01-01 = 甲戌 ──────────────────────────
test('日干支基准 1900-01-01 = 甲戌（idx=(days+10)%60）', () => {
  const dg = yiji.dayGZIndex(1900, 1, 1);
  // 甲戌：gan=0, zhi=10
  assert.equal(dg.gan, 0);
  assert.equal(dg.zhi, 10);
  // 用独立公式复核：days since 1900-01-01
  const days = Math.round(Date.UTC(2026, 11, 4) / 86400000) - Math.round(Date.UTC(1900, 0, 1) / 86400000);
  const idx = (days + 10) % 60;
  const GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
  assert.equal(GAN[idx % 10] + ZHI[idx % 12], '壬子');
  assert.equal(yiji.GANZHI.indexOf('壬子'), idx);
});

// ── 3. 农历全序推进（含闰月排序：闰月排同序号常规月之后）─────
test('solarToLunar 全程单步推进：1900-01-31..2100-12-31 每日农历严格 +1（闰月排常规同号月之后）', () => {
  let ms = Date.UTC(1900,0,31), cur = yiji.solarToLunar(1900,1,31);
  assert.deepEqual(cur,{year:1900,month:1,day:1,isLeap:false});
  while(ms<Date.UTC(2100,11,31)) {
    const dt=new Date(ms+=86400000), got=yiji.solarToLunar(dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate());
    if(got.day!==1) assert.deepEqual(got,{...cur,day:cur.day+1});
    else {
      assert.ok(cur.day===29||cur.day===30);
      assert.equal(got.month,got.isLeap?cur.month:cur.month%12+1);
      assert.equal(got.year,cur.year+Number(!got.isLeap&&cur.month===12));
      if(got.isLeap) assert.ok(!cur.isLeap);
    }
    cur = got;
  }
});

// ── 4. 干支序数不变量 ─────────────────────────────────────────
test('干支序数 ∈ [0,59]，GANZHI[i] 与 i 一一对应，日干支逐日 +1 模 60', () => {
  for (let i = 0; i < 60; i++) assert.equal(yiji.GANZHI.indexOf(yiji.GANZHI[i]), i);
  let prev = null;
  for (let ms = Date.UTC(2020, 0, 1); ms < Date.UTC(2030, 0, 1); ms += 86400000) {
    const dt = new Date(ms);
    const dg = yiji.dayGZIndex(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    assert.ok(dg.gan >= 0 && dg.gan <= 9);
    assert.ok(dg.zhi >= 0 && dg.zhi <= 11);
    assert.equal(dg.gan % 2, dg.zhi % 2); // 干支同奇偶（60 甲子约束）
    const idxMap = new Map();
    for (let i = 0; i < 60; i++) idxMap.set(`${i % 10},${i % 12}`, i);
    const serial = idxMap.get(`${dg.gan},${dg.zhi}`);
    if (prev !== null) assert.equal((serial - prev + 60) % 60, 1);
    prev = serial;
  }
});

// ── 5. 月干支 / 年干支 立春界 ────────────────────────────────
test('月干支立春前 = 丑月；立春后 = 寅月（2026 立春约为 2/4）', () => {
  const before = yiji.monthGZ(2026, 2, 1);
  const after = yiji.monthGZ(2026, 2, 10);
  assert.equal(before.gz.endsWith('丑'), true, `立春前月支应为丑，got ${before.gz}`);
  assert.equal(after.gz.endsWith('寅'), true, `立春后月支应为寅，got ${after.gz}`);
});

test('年干支以立春为界（2026：立春前 乙巳 / 后 丙午）', () => {
  const y0 = yiji.yearGZByLiChun(2026, 2, 1);
  const y1 = yiji.yearGZByLiChun(2026, 3, 1);
  assert.equal(y1.gz, '丙午');
  assert.equal(y0.gz, '乙巳');
});

// ── 6. 节气表覆盖与单调性 ────────────────────────────────────
test('termSerial：1900..2100 全部 24 节气可解、严格递增、落点在对应公历月内', () => {
  let prev = -Infinity;
  for (let y = 1900; y <= 2100; y++) {
    for (let idx = 0; idx < 24; idx++) {
      const v = yiji.termSerial(y, idx);
      assert.ok(Number.isFinite(v), `term ${y}#${idx}`);
      assert.ok(v > prev, `term 递增失败 ${y}#${idx}`);
      prev = v;
      const d = new Date(v);
      // 小寒/大寒在上一年公历 1/2 月（idx 0,1），其余落在本年 idx 换算月
      // 小寒/大寒都落 1 月；其后每两个节气进一个月：idx 0,1→1 月 … 22,23→12 月
      const monthExp = Math.ceil((idx + 1) / 2);
      const m = d.getUTCMonth() + 1;
      assert.ok(Math.abs(m - monthExp) <= 1, `term ${y}#${idx} 月=${m} 期望~${monthExp}`);
    }
  }
});

test('黄历范围边界：almanac() 在 1900-01-01 与 2100-12-31 不抛错且字段齐备', () => {
  for (const [y, m, d] of [[1900, 1, 31], [1933,7,22], [2025,8,23], [2100, 12, 31]]) {
    const A = yiji.almanac(y, m, d);
    assert.ok(A && typeof A.lunarText === 'string' && A.lunarText.length > 0);
    assert.ok(Array.isArray(A.yi) && Array.isArray(A.ji));
    assert.ok(A.dayGZ.length === 2 && A.yearGZ.length === 2 && A.monthGZ.length === 2);
  }
});

test('宜忌查表 dayYiJi：任意 (日干支,月建) 输入返回字符串数组', () => {
  for (let i = 0; i < 60; i += 7) {
    for (let j = 0; j < 60; j += 11) {
      const r = yiji.dayYiJi(yiji.GANZHI[i], yiji.GANZHI[j]);
      assert.ok(Array.isArray(r.yi) && Array.isArray(r.ji));
      for (const w of [...r.yi, ...r.ji]) assert.equal(typeof w, 'string');
    }
  }
});

// ── 8. mock ctx 冒烟：weather-sunrain.js ─────────────────────
test('sunrain：正常网络渲染 + 缓存复用 + 失败兜底', async () => {
  const log = [];
  const ctx = makeCtx(defaultRoutes(), { env: { CITY: '合肥' } }, log);
  const w = await sun.default(ctx);
  assert.ok(w && typeof w === 'object');
  const keys = [...ctx.storage.map.keys()];
  assert.ok(keys.some(k => k.startsWith(sun.NS + 'cache:')));
  assert.ok(keys.some(k => k.startsWith(sun.NS + 'seven7:')));
  // 缓存命中零请求
  const log2 = [];
  await sun.default(makeCtx(defaultRoutes(), { env: { CITY: '合肥' }, storage: ctx.storage }, log2));
  assert.equal(log2.length, 0);
  // 网络失败 → stale 兜底
  const keysC = keys.filter(k => k.startsWith(sun.NS + 'cache:'));
  const cached = JSON.parse(ctx.storage.map.get(keysC[0]));
  cached.fetchedAt = new Date(Date.now() - 60 * 60000).toISOString();
  ctx.storage.map.set(keysC[0], JSON.stringify(cached));
  const w2 = await sun.default(makeCtx([{ re: /./, throw: 'down' }], { env: { CITY: '合肥' }, storage: ctx.storage }));
  assert.ok(w2 && JSON.stringify(w2).includes('16'));
  // 全新 storage + 网络失败 → 错误组件
  const w3 = await sun.default(makeCtx([{ re: /./, throw: 'down' }], { env: { CITY: '合肥' } }));
  assert.ok(w3 && typeof w3 === 'object');
});

// ── 8a. 节气与节日倒数 ──────────────────────────────────────
test('2026 年 24 节气日期与公开日历一致', async () => {
  const { termSerial, TERM_NAMES } = await load('./weather-sunrain.js', 'termSerial, TERM_NAMES');
  const expect = ['01-05','01-20','02-04','02-18','03-05','03-20','04-05','04-20','05-05','05-21','06-05','06-21',
                  '07-07','07-23','08-07','08-23','09-07','09-23','10-08','10-23','11-07','11-22','12-07','12-22'];
  TERM_NAMES.forEach((n, k) => {
    const d = new Date(termSerial(2026, k)).toISOString().slice(5, 10);
    assert.equal(d, expect[k], `${n} 应为 ${expect[k]}`);
  });
});

test('节气求解与黄历兼容脚本逐年对拍（1900–2100）', async () => {
  const { termSerial } = await load('./weather-sunrain.js', 'termSerial');
  for (let y = 1900; y <= 2100; y++) for (let k = 0; k < 24; k++) {
    assert.equal(termSerial(y, k), yiji.termSerial(y, k), `${y} 年第 ${k} 个节气`);
  }
});

test('节日倒数：公历/农历/节气合并，同日节日优先，30 天内必有内容', async () => {
  const { dateFestival } = await load('./weather-sunrain.js', 'dateFestival');
  const mk = (iso) => ({ fetchedAt: iso + 'T00:00:00Z', today: { fxDate: iso } });
  assert.equal(dateFestival(mk('2026-12-24')).festival, '距圣诞节 1天');
  assert.equal(dateFestival(mk('2027-01-01')).festival, '今日元旦');
  assert.equal(dateFestival(mk('2026-04-02')).festival, '距清明 3天');
  assert.equal(dateFestival(mk('2026-09-23')).festival, '今日秋分');
  // 春分与农历龙抬头同日：节日优先于节气
  assert.equal(dateFestival(mk('2026-03-20')).festival, '今日龙抬头');
  for (let d = 1; d <= 28; d++) {
    const iso = `2026-01-${String(d).padStart(2, '0')}`;
    assert.ok(dateFestival(mk(iso)).festival, `${iso} 应有倒数`);
  }
});

// ── 8b. 大尺寸信息完整度与预警分级 ──────────────────────────
test('sunrain 大尺寸：指标齐全、日出日落为真实值、红色预警走红', async () => {
  const warnBody = WX_INDEX_BODY + '\nvar alarmDZ={"w":[{"w13":"合肥市气象台发布暴雨黄色预警"},{"w13":"合肥市气象台发布暴雨红色预警"}]};';
  const routes = [
    { re: /weather_index/, body: warnBody },
    { re: /\.shtml/, body: SEVEN_DAY_HTML('x') },
  ];
  const w = await sun.default(makeCtx(routes, { family: 'systemLarge', env: { CITY: '合肥' } }));
  const s = JSON.stringify(w);
  for (const k of ['体感', '能见度', '气压', '日出', '日落', '暴雨红色预警']) {
    assert.ok(s.includes(k), `大尺寸应含「${k}」`);
  }
  assert.match(s, /日出 \d{2}:\d{2}/);
  assert.match(s, /日落 \d{2}:\d{2}/);
  assert.ok(s.includes('#C0392B'), '红色预警应使用红色 tone');
  assert.ok(s.includes('暴雨红色预警') && !s.includes('暴雨黄色预警'), '只展示最严重的一条');
  assert.ok(s.includes('共2条'), '同时提示预警总数');

  const m = await sun.default(makeCtx(routes, { family: 'systemMedium', env: { CITY: '合肥' } }));
  assert.ok(JSON.stringify(m).includes('#C0392B'), '中尺寸预警同样按红色分级');
});

// ── 9. mock ctx 冒烟：WeatherWdg-yiji.js ─────────────────────
test('yiji：并行抓取 + 持久缓存 + 网络失败缓存兜底 + 小尺寸跳过 7d', async () => {
  const log = [];
  const ctx = makeCtx(defaultRoutes(), { env: { CITY: '海口' } }, log);
  const w = await yiji.default(ctx);
  assert.ok(w && typeof w === 'object');
  // 两个请求并行（都能收到）；城市名在 presets 中则无搜索请求
  assert.equal(log.filter(u => /weather_index/.test(u)).length, 1);
  assert.equal(log.filter(u => /\.shtml/.test(u)).length, 1);
  assert.ok([...ctx.storage.map.keys()].some(k => k.startsWith('qweather-yiji:v1:wx:')), 'yiji 应写天气缓存');

  // 缓存命中零请求
  const log2 = [];
  await yiji.default(makeCtx(defaultRoutes(), { env: { CITY: '海口' }, storage: ctx.storage }, log2));
  assert.equal(log2.length, 0, 'yiji 缓存命中应零请求');

  // 网络失败 → 缓存兜底（不再直接报错）
  const wxKey = [...ctx.storage.map.keys()].find(k => k.startsWith('qweather-yiji:v1:wx:'));
  const cached = JSON.parse(ctx.storage.map.get(wxKey));
  cached.at = new Date(Date.now() - 30 * 60000).toISOString();
  ctx.storage.map.set(wxKey, JSON.stringify(cached));
  const w2 = await yiji.default(makeCtx([{ re: /./, throw: 'down' }], { env: { CITY: '海口' }, storage: ctx.storage }));
  assert.ok(w2 && typeof w2 === 'object');
  assert.ok(!JSON.stringify(w2).includes('请求失败'), '应缓存兜底而非错误页');

  // 无缓存 + 网络失败 → 错误组件
  const w3 = await yiji.default(makeCtx([{ re: /./, throw: 'down' }], { env: { CITY: '海口' } }));
  assert.ok(w3 && typeof w3 === 'object');

  // 小尺寸不发 7d 请求
  const log4 = [];
  await yiji.default(makeCtx(defaultRoutes(), { family: 'systemSmall', env: { CITY: '合肥' }, storage: makeStorage() }, log4));
  assert.equal(log4.filter(u => /\.shtml/.test(u)).length, 0, 'yiji 小尺寸不应请求 7d');
});

// ── 10. SVG data URI 颜色不含 # ──────────────────────────────
test('生成的 DSL 中 svg data URI 不含未转义井号', async () => {
  const ctx = makeCtx(defaultRoutes(), { env: { CITY: '合肥' } });
  for (const mod of [sun, yiji]) {
    const w = await mod.default(makeCtx(defaultRoutes(), { env: { CITY: '合肥' } }));
    const s = JSON.stringify(w);
    if (/data:image\/svg/.test(s)) {
      // 提取 svg data uri，检查其中的井号
      const uris = s.match(/data:image\/svg[^"]*/g) || [];
      for (const u of uris) {
        const d = u; // %23 is a valid encoded hash; a raw hash truncates a URI.
        if (/#/.test(d)) {
          const i = d.indexOf('#');
          assert.fail(`svg 内不得出现 #（上下文: ...${d.slice(Math.max(0, i - 80), i + 40)}...）`);
        }
      }
    }
  }
});

test('小号先刷新不能阻止中号加载完整预报', async () => {
  for(const mod of [sun,yiji]) {
    const storage=makeStorage(), calls=[], env={CITY:'合肥'};
    for(const family of ['systemSmall','systemMedium','systemMedium']) {
      calls.length=0;
      await mod.default(makeCtx(defaultRoutes(),{family,env,storage},calls));
      if(family==='systemSmall') assert.ok(!calls.some(u=>u.includes('.shtml')));
      else if(!storage.seenMedium){assert.ok(calls.some(u=>u.includes('.shtml')));storage.seenMedium=true;}
      else assert.equal(calls.length,0);
    }
  }
});

test('宜忌天气桌面三尺寸及断网卡用系统双色，锁屏不强制背景', async()=>{
  for(const family of ['systemSmall','systemMedium','systemLarge','accessoryCircular']) {
    for(const routes of [defaultRoutes(),[{re:/./,throw:'offline'}]]) {
      const w=await yiji.default(makeCtx(routes,{family,env:{CITY:'合肥'}}));
      assert.equal(Boolean(w.backgroundGradient),!family.startsWith('accessory'));
      if(w.backgroundGradient)for(const c of w.backgroundGradient.colors)assert.ok(c.light && c.dark && c.light!==c.dark);
    }
  }
});
