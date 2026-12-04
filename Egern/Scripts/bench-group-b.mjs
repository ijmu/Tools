// bench-group-b.mjs — 优化前/后算法微基准（生成 AUDIT-B.md 的引述数字）
import * as WL from './wannianli.js';
import * as PA from './PureAlmanacWdg.js';
import { readFileSync } from 'node:fs';

const now = () => Number(process.hrtime.bigint()) / 1e6;
function bench(label, n, fn) {
  fn(); // warm
  const t0 = now();
  for (let i = 0; i < n; i++) fn();
  const dt = (now() - t0) / n;
  console.log(label.padEnd(52), (dt).toFixed(3) + ' ms/call');
  return dt;
}

// ---------- 1) wannianli：l2s（原实现：每次从 1900 累计年天数） ----------
const info = WL.Lunar.info;
function yearDaysRaw(y) { let s = 348; for (let bit = 0x8000; bit > 0x8; bit >>= 1) s += (info[y - 1900] & bit) ? 1 : 0; const leap = (info[y - 1900] & 0xf) ? ((info[y - 1900] & 0x10000) ? 30 : 29) : 0; return s + leap; }
function l2sRaw(y, m, d) { // 原实现（逐年累计）
  let off = 0;
  for (let i = 1900; i < y; i++) off += yearDaysRaw(i);
  const lp = info[y - 1900] & 0xf; let il = false;
  for (let j = 1; j < m; j++) { if (!il && lp > 0 && j === lp) { off += (info[y - 1900] & 0x10000) ? 30 : 29; il = true; } off += (info[y - 1900] & (0x10000 >> j)) ? 30 : 29; }
  const cal = new Date((off + d - 31) * 86400000 + Date.UTC(1900, 1, 30));
  return cal.toISOString().slice(0, 10);
}
let k = 0;
const rawL2s = bench('wannianli l2s 原实现（26 次/渲染中的 1 次）', 300, () => l2sRaw(2025 + (k++ % 2), 6, 1));
const newL2s = bench('wannianli l2s 优化（累计记忆化）', 30000, () => WL.Lunar.l2s(2025 + (k++ % 2), 6, 1));
console.log('  → l2s 提速', (rawL2s / newL2s).toFixed(1) + 'x');
const rawTerm = bench('wannianli termDay 原实现（Date 构造）', 30000, () => new Date((31556925974.7 * (2026 - 1900) + 128867 * 60000) + Date.UTC(1900, 0, 6, 2, 5)).getUTCDate());
const newTerm = bench('wannianli termDay 优化（memo）', 300000, () => WL.Lunar.termDay(2026, 6));
console.log('  → termDay 提速', (rawTerm / newTerm).toFixed(0) + 'x');

// ---------- 2) PureAlmanac：节日倒数 原 365 天逐日 parse vs 直取 ----------
function upcomingRaw(todayMs, Y) { // 原实现（逐日 Lunar.parse）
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
    const td = new Date(todayMs + i * 86400000);
    const ty = td.getFullYear(), tm = td.getMonth() + 1, tdd = td.getDate();
    const tl = PA.Lunar.parse(ty, tm, tdd);
    for (const h of targetHolidays) if (!seen.has(h.name) && h.match(tm, tdd, tl)) { out.push(`${h.name} ${i}天`); seen.add(h.name); }
    if (out.length >= 5) break;
  }
  return out;
}
const todayMs = new Date(2026, 11, 4).getTime();
const rawHol = bench('PA 节日倒数 原实现（365×Lunar.parse）', 20, () => upcomingRaw(todayMs, 2026));
const newHol = bench('PA 节日倒数 优化（日历直取）', 3000, () => PA.upcomingHolidaysFast(todayMs, 2026));
console.log('  → 节日倒数提速', (rawHol / newHol).toFixed(0) + 'x');

// ---------- 3) 网络请求次数（同日刷新 10 次） ----------
function mkStore() { const m = new Map(); return { getJSON: (k) => (m.has(k) ? JSON.parse(m.get(k)) : null), setJSON: (k, v) => m.set(k, JSON.stringify(v)) }; }
let calls = 0;
const http = { get: async () => { calls++; return { text: async () => JSON.stringify({ d: [{ year: 2026, month: 12, day: 4, suit: '祭祀.出行', avoid: '动土' }] }) }; } };
const store = mkStore();
for (let i = 0; i < 10; i++) await WL.getYiJi({ storage: store, http }, 2026, 12, 4);
console.log('wannianli 同日刷新 10 次 → 网络请求', calls, '次（原实现恒为 10 次）');
let pcalls = 0;
const phttp = { get: async () => { pcalls++; return { text: async () => JSON.stringify({ d: [{ year: 2026, month: 12, day: 4, suit: '祭祀', avoid: '动土' }] }) }; } };
const pstore = mkStore();
const P = (n) => (n < 10 ? '0' + n : n);
for (let i = 0; i < 10; i++) await PA.loadApiData({ storage: pstore, http: phttp }, 2026, 12, 4, P);
console.log('PureAlmanac 同日刷新 10 次 → 网络请求', pcalls, '次（原实现恒为 10 次）');

// ---------- 4) 整渲染（wannianli medium，缓存命中 + http 抛错） ----------
const throwHttp = { get: async () => { throw new Error('x'); } };
const t0 = now();
for (let i = 0; i < 200; i++) await WL.default({ widgetFamily: 'systemMedium', http: throwHttp, storage: mkStore() });
console.log('wannianli 整渲染 200 次（含建除兜底）', ((now() - t0) / 200).toFixed(2) + ' ms/次');
const t1 = now();
for (let i = 0; i < 200; i++) await PA.default({ widgetFamily: 'systemMedium', env: {}, http: throwHttp, storage: mkStore() });
console.log('PureAlmanac 整渲染 200 次（含兜底）', ((now() - t1) / 200).toFixed(2) + ' ms/次');

// ---------- 5) 源码静态检查 ----------
for (const f of ['wannianli.js', 'xiaoliuren.js', 'PureAlmanacWdg.js', 'liuyao.js']) {
  const src = readFileSync(f, 'utf8');
  const bad = ['process.', 'require(', 'Buffer.', 'node:', '__dirname', 'import('].filter((x) => src.includes(x));
  console.log(f.padEnd(20), src.split('\n').length + ' 行', bad.length ? '⚠ Node API: ' + bad.join(',') : '无 Node 专属 API');
}
