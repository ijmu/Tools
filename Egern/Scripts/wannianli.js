/**
 * 📅 Egern 万年历小组件（优化版 v3 · group B）
 * 1. 宜忌改「当日缓存优先」（同日数据不变，命中即零网络），三级兜底 API→当日缓存→建除十二神不变；yl_* 存储键与旧值兼容（兼容旧 {k,t} 键表）
 * 2. 修复 l2s 闰月次序（闰月排同序号常规月之后，solar↔lunar 往返恒等）；农历表补齐 1900–2100（原表止于 2049，2050+ 会 NaN）
 * 3. _yearDays/termDay/累计天数 memo 化、倒计时 diff 只算一次；月干支改按节气年干（立春换年）；删除死代码 yiSrc、未用 keys
 * 4. 纯函数以命名导出暴露供测试（Egern 仅用 default 导出，无影响）；新增 refreshAfter=次日 00:05 防跨天不刷新
 */
/*__LUNAR_START__*/
const GAN = "甲乙丙丁戊己庚辛壬癸";
const ZHI = "子丑寅卯辰巳午未申酉戌亥";

const Lunar = {
  // 1900–2100 农历编码表（16 位：闰月月份 + 12 个大小月 + 闰月天数），补齐至 2100
  info: [
    0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,
    0x09ad0,0x055d2,0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,
    0x0d6a0,0x0ada2,0x095b0,0x14977,0x04970,0x0a4b0,0x0b4b5,0x06a50,
    0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,0x06566,0x0d4a0,
    0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
    0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,
    0x0a950,0x0b557,0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,
    0x052b0,0x0a9a8,0x0e950,0x06aa0,0x0aea6,0x0ab50,0x04b60,0x0aae4,
    0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,0x096d0,0x04dd5,
    0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
    0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,
    0x0ab60,0x09570,0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,
    0x05ac0,0x0ab60,0x096d5,0x092e0,0x0c960,0x0d954,0x0d4a0,0x0da50,
    0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,0x0a950,0x0b4a0,
    0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
    0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,
    0x0ea65,0x0d530,0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,
    0x1d0b6,0x0d250,0x0d520,0x0dd45,0x0b5a0,0x056d0,0x055b2,0x049b0,
    0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,0x14b63,0x09370,
    0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
    0x092e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,
    0x0a6d0,0x055d4,0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,
    0x055a0,0x0aba4,0x0a5b0,0x052b0,0x0b273,0x06930,0x07337,0x06aa0,
    0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,0x0e968,0x0d520,
    0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
    0x0d520
  ],
  gan: GAN,
  zhi: ZHI,
  ani: "鼠牛虎兔龙蛇马羊猴鸡狗猪",
  nStr: ["日","一","二","三","四","五","六","七","八","九","十"],
  monStr: ["正","二","三","四","五","六","七","八","九","十","冬","腊"],
  st: ["小寒","大寒","立春","雨水","惊蛰","春分","清明","谷雨","立夏","小满","芒种","夏至","小暑","大暑","立秋","处暑","白露","秋分","寒露","霜降","立冬","小雪","大雪","冬至"],
  sTermInfo: [0,21208,42467,63836,85337,107014,128867,150921,173149,195551,218072,240693,263343,285989,308563,331033,353350,375494,397447,419210,440795,462224,483532,504758],

  _ydMemo: new Map(),   // 农历年 → 全年天数
  _termMemo: null, // 只保留最近一年 24 个节气日，首次有效查询才分配
  _termYear: null,

  // 节气：第 n 个节气（0=小寒…23=冬至）在 y 年的"几号"，经典公式，1901-2100 有效
  termDay(y, n) {
    const valid = Number.isInteger(n) && n >= 0 && n < 24;
    if (valid) {
      if (!this._termMemo) this._termMemo = new Uint8Array(24);
      if (this._termYear !== y) { this._termMemo.fill(0); this._termYear = y; }
      if (this._termMemo[n]) return this._termMemo[n];
    }
    const v = new Date(31556925974.7 * (y - 1900) + this.sTermInfo[n] * 60000 + Date.UTC(1900, 0, 6, 2, 5)).getUTCDate();
    if (valid) this._termMemo[n] = v;
    return v;
  },
  // 节气完整日期：n → [月, 日]
  termMD(y, n) {
    return [Math.floor(n / 2) + 1, this.termDay(y, n)];
  },

  _yearDays(y) {
    let s = this._ydMemo.get(y);
    if (s !== undefined) return s;
    s = 348;
    for (let bit = 0x8000; bit > 0x8; bit >>= 1) s += (this.info[y - 1900] & bit) ? 1 : 0;
    const leap = (this.info[y - 1900] & 0xf) ? ((this.info[y - 1900] & 0x10000) ? 30 : 29) : 0;
    s += leap;
    this._ydMemo.set(y, s);
    return s;
  },
  // 农历 y-01-01 距 1900-01-31 的天数（累计，惰性记忆化）
  _yearCum(y) {
    if (y <= 1900) return 0;
    let v = this._ydCum.get(y);
    if (v === undefined) {
      v = this._yearCum(y - 1) + this._yearDays(y - 1);
      this._ydCum.set(y, v);
    }
    return v;
  },
  _ydCum: new Map(),

  // 公历 → 农历
  toObj(y, m, d) {
    let off = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
    let i;
    for (i = 1900; i < 2101; i++) { const t = this._yearDays(i); if (off < t) break; off -= t; }
    const ly = i;
    const leapM = this.info[ly - 1900] & 0xf;
    let isLeap = false, lmo = 1;
    for (; lmo <= 12; lmo++) {
      const t = (this.info[ly - 1900] & (0x10000 >> lmo)) ? 30 : 29;
      if (off < t) break;
      off -= t;
      // 闰月排在同序号常规月之后
      if (lmo === leapM) {
        const lt = (this.info[ly - 1900] & 0x10000) ? 30 : 29;
        if (off < lt) { isLeap = true; break; }
        off -= lt;
      }
    }
    const ld = off + 1;
    let mn = this.monStr[lmo - 1];
    if (isLeap) mn = "闰" + mn;
    let dn;
    if (ld === 10) dn = "初十"; else if (ld === 20) dn = "二十"; else if (ld === 30) dn = "三十";
    else dn = ["初", "十", "廿", "卅"][Math.floor(ld / 10)] + this.nStr[ld % 10];
    return {
      gz: this.gan[(ly - 4) % 10] + this.zhi[(ly - 4) % 12],
      ani: this.ani[(ly - 4) % 12],
      cn: mn + "月" + dn,
      // 数值字段（新增，向后兼容；供往返恒等测试用）
      ly, lmo, ld, isLeap,
    };
  },

  // 农历 → 公历；isLeap=true 表示目标为闰 m 月（闰月排同序号常规月之后，与 toObj 一致）
  l2s(y, m, d, isLeap) {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 30) return "";
    let off = this._yearCum(y);
    const leapM = this.info[y - 1900] & 0xf;
    for (let j = 1; j < m; j++) {
      off += (this.info[y - 1900] & (0x10000 >> j)) ? 30 : 29;
      if (leapM > 0 && j === leapM) off += (this.info[y - 1900] & 0x10000) ? 30 : 29;
    }
    off += d - 1;
    if (isLeap && leapM > 0 && leapM === m) off += (this.info[y - 1900] & (0x10000 >> m)) ? 30 : 29;
    const cal = new Date((off - 30) * 86400000 + Date.UTC(1900, 1, 30));
    return fmtYMD(cal.getUTCFullYear(), cal.getUTCMonth() + 1, cal.getUTCDate());
  },
};

// ---------- 干支 ----------
// 1900-01-01 = 甲戌（甲子序 10）；负索引安全（1900 年前的日期不再产生 undefined）
function getDayGanZhi(y, m, d) {
  const days = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 1)) / 86400000);
  const idx = (((days + 10) % 60) + 60) % 60;
  return GAN[idx % 10] + ZHI[idx % 12];
}
// 月干支：以节气定月（立春起寅月 n=2 → mi=1 …大雪 n=22 → mi=11；立春前=丑月 mi=12），五虎遁起月干。
// yearGan 须传「节气年干」（立春换年），由调用方计算。
const TIGER_GAN = { "甲": "丙", "己": "丙", "乙": "戊", "庚": "戊", "丙": "庚", "辛": "庚", "丁": "壬", "壬": "壬", "戊": "甲", "癸": "甲" };
const MONTH_ZHI = "寅卯辰巳午未申酉戌亥子丑";
function getMonthGanZhi(yearGan, y, m, d) {
  const ts = Date.UTC(y, m - 1, d), date = new Date(ts);
  let mi = 12;
  if (y >= 1900 && y <= 2100 && date.getUTCFullYear() === y) {
    // 每个月只有一个「节」；之前沿用上月，立春前沿用丑月。
    const month = date.getUTCMonth() + 1;
    if (month >= 2) mi = date.getUTCDate() >= Lunar.termDay(y, 2 * (month - 1))
      ? month - 1 : (month === 2 ? 12 : month - 2);
  } else {
    for (let n = 2; n <= 22; n += 2) {
      const [mm, dd] = Lunar.termMD(y, n);
      if (ts >= Date.UTC(y, mm - 1, dd)) mi = n / 2;
    }
  }
  const zhi = MONTH_ZHI[mi - 1];
  const firstIdx = GAN.indexOf(TIGER_GAN[yearGan]);
  return GAN[(firstIdx + mi - 1) % 10] + zhi;
}
// 节气年干：立春前属上一年（用于月干支）
function termYearGan(y, m, d) {
  const [mm, dd] = Lunar.termMD(y, 2); // 立春
  const sy = Date.UTC(y, m - 1, d) < Date.UTC(y, mm - 1, dd) ? y - 1 : y;
  return GAN[(((sy - 4) % 10) + 10) % 10];
}
// 时辰干支：五鼠遁；23:00 起为次日子时（晚子归次日）
function getHourGanZhi(dayGan, hour) {
  const dg = hour === 23 ? GAN[(GAN.indexOf(dayGan) + 1) % 10] : dayGan;
  const zhiIdx = Math.floor(((hour + 1) % 24) / 2);
  const ratMap = { "甲": "甲", "己": "甲", "乙": "丙", "庚": "丙", "丙": "戊", "辛": "戊", "丁": "庚", "壬": "庚", "戊": "壬", "癸": "壬" };
  const firstIdx = GAN.indexOf(ratMap[dg]);
  return GAN[(firstIdx + zhiIdx) % 10] + ZHI[zhiIdx] + "时";
}
// 建除十二神（本地宜忌兜底）
function getJianChu(y, m, d, monthGZ) {
  const dayZhi = ZHI.indexOf(getDayGanZhi(y, m, d)[1]);
  const monthZhi = ZHI.indexOf(monthGZ[1]);
  const names = ["建","除","满","平","定","执","破","危","成","收","开","闭"];
  return names[(dayZhi - monthZhi + 12) % 12];
}
const JIANCHU_YIJI = {
  "建": ["出行.上书.见工.谒贵", "动土.开仓"],
  "除": ["沐浴.清洁.除服.疗病", "开业.嫁娶"],
  "满": ["嫁娶.纳采.开市.祈福", "上官.赴任"],
  "平": ["修造.平治道涂.修饰垣墙", "词讼"],
  "定": ["冠带.嫁娶.纳畜.安床", "诉讼.出行"],
  "执": ["捕捉.纳畜.立券", "搬家.开市"],
  "破": ["拆屋.求医.破屋", "嫁娶.开市.出行"],
  "危": ["安床.祭祀.收割", "登高.行船"],
  "成": ["开业.嫁娶.入学.立约", "诉讼"],
  "收": ["纳财.收获.入学", "安葬"],
  "开": ["开业.求医.治病.立约", "安葬"],
  "闭": ["安葬.筑堤.补垣", "开市.出行"],
};
/*__LUNAR_END__*/

// ---------- 工具 ----------
function fmtYMD(y, m, d) { return y + "-" + (m < 10 ? "0" + m : m) + "-" + (d < 10 ? "0" + d : d); }
function dateDiff(a, b) {
  const pa = a.split("-"), pb = b.split("-");
  return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
}
function nthWeekday(y, mo, wd, n) {
  const first = new Date(y, mo - 1, 1).getDay();
  return fmtYMD(y, mo, 1 + ((wd - first + 7) % 7) + (n - 1) * 7);
}
function dynSize(text, def) {
  if (!text) return def;
  const len = text.length;
  if (len > 30) return 8;
  if (len > 20) return 9;
  if (len > 12) return 10;
  return def;
}
function pretty(s) { return String(s || "").split(/[.\s]+/).filter(Boolean).slice(0, 8).join(" · "); }

// ---------- 节日 ----------
function legalList(y) {
  const qm = Lunar.termMD(y, 6); // 清明
  return [
    ["元旦", fmtYMD(y, 1, 1), "legal"], ["春节", Lunar.l2s(y, 1, 1), "legal"],
    ["元宵", Lunar.l2s(y, 1, 15), "legal"], ["妇女节", fmtYMD(y, 3, 8), "legal"],
    ["清明", fmtYMD(y, qm[0], qm[1]), "legal"], ["劳动节", fmtYMD(y, 5, 1), "legal"],
    ["青年节", fmtYMD(y, 5, 4), "legal"], ["儿童节", fmtYMD(y, 6, 1), "legal"],
    ["端午", Lunar.l2s(y, 5, 5), "legal"], ["建党节", fmtYMD(y, 7, 1), "legal"],
    ["建军节", fmtYMD(y, 8, 1), "legal"], ["中秋", Lunar.l2s(y, 8, 15), "legal"],
    ["教师节", fmtYMD(y, 9, 10), "legal"], ["国庆", fmtYMD(y, 10, 1), "legal"],
    ["公祭日", fmtYMD(y, 12, 13), "legal"],
  ];
}
function folkList(y) {
  const lastD = (Lunar.info[y - 1900] & (0x10000 >> 12)) ? 30 : 29;
  const dz = Lunar.termMD(y, 23); // 冬至
  const hs = Lunar.termMD(y, 6);
  return [
    ["寒食节", fmtYMD(y, hs[0], hs[1] - 1), "folk"], ["除夕", Lunar.l2s(y, 12, lastD), "folk"],
    ["龙抬头", Lunar.l2s(y, 2, 2), "folk"], ["七夕", Lunar.l2s(y, 7, 7), "folk"],
    ["中元", Lunar.l2s(y, 7, 15), "folk"], ["重阳", Lunar.l2s(y, 9, 9), "folk"],
    ["寒衣节", Lunar.l2s(y, 10, 1), "folk"], ["下元节", Lunar.l2s(y, 10, 15), "folk"],
    ["冬至", fmtYMD(y, dz[0], dz[1]), "folk"], ["腊八", Lunar.l2s(y, 12, 8), "folk"],
    ["小年", Lunar.l2s(y, 12, 23), "folk"],
  ];
}
function termList(y) {
  const res = [];
  for (let i = 0; i < 24; i++) {
    const [mm, dd] = Lunar.termMD(y, i);
    res.push([Lunar.st[i], fmtYMD(y, mm, dd), "term"]);
  }
  return res;
}
function otherList(y) {
  return [
    ["情人节", fmtYMD(y, 2, 14), "other"], ["愚人节", fmtYMD(y, 4, 1), "other"],
    ["地球日", fmtYMD(y, 4, 22), "other"], ["520", fmtYMD(y, 5, 20), "other"],
    ["母亲节", nthWeekday(y, 5, 0, 2), "other"], ["父亲节", nthWeekday(y, 6, 0, 3), "other"],
    ["消防日", fmtYMD(y, 11, 9), "other"], ["双11", fmtYMD(y, 11, 11), "other"],
    ["万圣节", fmtYMD(y, 10, 31), "other"], ["感恩节", nthWeekday(y, 11, 4, 4), "other"],
    ["圣诞节", fmtYMD(y, 12, 25), "other"], ["警察节", fmtYMD(y, 1, 10), "other"],
    ["护士节", fmtYMD(y, 5, 12), "other"], ["读书日", fmtYMD(y, 4, 23), "other"],
  ];
}
// 倒计时事件：diff 只算一次（原版 filter+sort 各算一遍）
function getTopEvents(today, y, ny, count) {
  const all = [].concat(legalList(y), legalList(ny), folkList(y), folkList(ny), termList(y), termList(ny), otherList(y), otherList(ny));
  const seen = new Set();
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const e = all[i];
    const diff = dateDiff(today, e[1]);
    if (diff >= 0 && !seen.has(e[1])) { seen.add(e[1]); out.push([e[0], e[1], e[2], diff]); }
  }
  out.sort((a, b) => a[3] - b[3]);
  return out.slice(0, count);
}

// ---------- 宜忌（当日缓存 → API → 调用方建除表兜底） ----------
async function getYiJi(ctx, y, m, d) {
  const key = "yl_" + fmtYMD(y, m, d);
  const store = (ctx && ctx.storage) || {};
  // 1) 当日缓存优先：同一天的数据不会变，命中即零网络（旧值兼容：{yi,ji,src} 或含 yi/ji 的任意对象）
  try {
    const c = store.getJSON ? store.getJSON(key) : null;
    if (c && typeof c === "object" && (c.yi || c.ji)) return { yi: c.yi || "", ji: c.ji || "", src: "cache" };
  } catch (e) { /* 缓存损坏 → 走网络 */ }
  // 2) 网络拉取
  try {
    const P = (n) => (n < 10 ? "0" + n : n);
    const urls = [
      `https://raw.githubusercontent.com/zqzess/openApiData/main/calendar_new/${y}/${y}${P(m)}.json`,
      `https://raw.githubusercontent.com/zqzess/openApiData/main/calendar/${y}/${y}${P(m)}.json`,
    ];
    for (const url of urls) {
      try {
        const resp = await ctx.http.get(url, { timeout: 6000 });
        const json = JSON.parse(await resp.text());
        let list = [];
        const walk = (o) => {
          if (!o || typeof o !== "object" || list.length) return;
          if (Array.isArray(o)) {
            if (o.length && o[0] && o[0].suit !== undefined && o[0].day !== undefined) { list = o; return; }
            o.forEach(walk);
            return;
          }
          Object.keys(o).forEach((k) => walk(o[k]));
        };
        walk(json);
        const hit = list.find((i) => +i.year === y && +i.month === m && +i.day === d);
        if (hit && (hit.suit || hit.avoid)) {
          const val = { yi: hit.suit || "", ji: hit.avoid || "", src: "api" };
          // 写缓存 + 有界键表（兼容旧 {k,t} 形态，只保留 key 字符串）
          try {
            store.setJSON(key, { yi: val.yi, ji: val.ji });
            const raw = store.getJSON ? store.getJSON("yl_keys") : null;
            const arr = (Array.isArray(raw) ? raw : []).map((x) => (x && typeof x === "object" ? x.k : x)).filter((x) => typeof x === "string");
            if (arr.indexOf(key) < 0) arr.push(key);
            store.setJSON("yl_keys", arr.slice(-15));
          } catch (e) { /* 缓存失败不影响本次结果 */ }
          return val;
        }
      } catch (e) { /* 试下一个源 */ }
    }
  } catch (e) { /* 走兜底 */ }
  return null;
}

export default async function (ctx) {
  // ---------- 配色 ----------
  const colors = {
    outerBg: { light: "#F2F2F7", dark: "#000000" },
    cardBg: { light: "#FFFFFF", dark: "#1C1C1E" },
    cardBorder: { light: "rgba(0,0,0,0.08)", dark: "rgba(255,255,255,0.08)" },
    main: { light: "#1C1C1E", dark: "#FFFFFF" },
    sub: { light: "#6C6C70", dark: "#8E8E93" },
    gold: { light: "#A67C00", dark: "#E5C07B" },
    yi: { light: "#2E7D32", dark: "#66BB6A" },
    yiBg: { light: "#E8F5E9", dark: "#1B3320" },
    ji: { light: "#C62828", dark: "#EF5350" },
    jiBg: { light: "#FFEBEE", dark: "#3E1C1C" },
    dot: {
      legal: "#FF6B6B",
      term: "#4ECDC4",
      folk: "#E5B93D",
      other: "#6C9BCF",
    },
  };

  const font = {
    title: 15,
    lunar: 11,
    label: 12,
    body: 12,
    row: 11,
  };
  const pad = { outer: 6, card: 10, rowGap: 3, colGap: 8 };

  // ---------- 初始化 ----------
  const now = new Date();
  const Y = now.getFullYear(), M = now.getMonth() + 1, D = now.getDate(), H = now.getHours();
  const W = "日一二三四五六"[now.getDay()];
  const today = fmtYMD(Y, M, D);
  const NY = Y + 1;

  // 干支（全本地，无网络依赖）；月干支用节气年干（立春换年）
  const lunar = Lunar.toObj(Y, M, D);
  const dayGZ = getDayGanZhi(Y, M, D);
  const monthGZ = getMonthGanZhi(termYearGan(Y, M, D), Y, M, D);
  const yearGZ = lunar.gz + "年";
  const hourGZ = getHourGanZhi(dayGZ[0], H);
  const gzLine = `${yearGZ} ${monthGZ}月 ${dayGZ}日 ${hourGZ} · ${lunar.cn}(${lunar.ani})`;

  // 宜忌（缓存优先，零重复网络请求）
  let api = await getYiJi(ctx, Y, M, D);
  if (!api) {
    const off = JIANCHU_YIJI[getJianChu(Y, M, D, monthGZ)];
    api = { yi: off[0], ji: off[1], src: "local" };
  }
  const rawYi = pretty(api.yi) || "诸事不宜";
  const rawJi = pretty(api.ji) || "诸事大吉";

  // 次日 00:05 刷新（跨天不显示旧日期）
  const ra = new Date(now);
  ra.setHours(0, 5, 0, 0);
  if (ra <= now) ra.setDate(ra.getDate() + 1);
  const refreshAfter = ra.toISOString();

  // ---------- 倒计时行 ----------
  function countdownRows(events, maxItems) {
    const children = [];
    for (let i = 0; i < maxItems; i++) {
      if (i > 0) children.push({ type: "spacer", length: pad.rowGap });
      if (i < events.length) {
        const it = events[i];
        const diff = it[3] !== undefined ? it[3] : dateDiff(today, it[1]);
        const color = colors.dot[it[2]] || colors.main;
        children.push({
          type: "stack", direction: "row", alignItems: "center",
          children: [
            { type: "text", text: "●", font: { size: font.row - 3, weight: "bold" }, textColor: color },
            { type: "spacer", length: 4 },
            { type: "text", text: it[0], font: { size: font.row, weight: "regular" }, textColor: colors.main, flex: 1 },
            { type: "text", text: diff === 0 ? "今天" : diff + "天", font: { size: font.row, weight: "bold" }, textColor: diff === 0 ? color : colors.sub },
          ],
        });
      } else {
        children.push({ type: "stack", direction: "row", children: [{ type: "text", text: " ", font: { size: font.row }, textColor: colors.main }] });
      }
    }
    return { type: "stack", direction: "column", children };
  }

  // ---------- 卡片构件 ----------
  function card(children, widthPct) {
    const c = {
      type: "stack", direction: "column",
      backgroundColor: colors.cardBg, borderRadius: 12, borderWidth: 0.5,
      borderColor: colors.cardBorder, padding: pad.card, children,
    };
    if (widthPct) c.size = { width: widthPct };
    return c;
  }
  function topCard(widthPct) {
    return card([
      { type: "text", text: `${Y}年${M}月${D}日 周${W}`, font: { size: font.title, weight: "bold" }, textColor: colors.main, textAlign: "center" },
      { type: "spacer", length: 4 },
      { type: "text", text: gzLine, font: { size: font.lunar, weight: "medium" }, textColor: colors.gold, textAlign: "center" },
    ], widthPct);
  }
  function labelChip(txt, color, bg) {
    return {
      type: "stack", direction: "row", padding: [2, 6], backgroundColor: bg, borderRadius: 4,
      children: [{ type: "text", text: txt, font: { size: font.label, weight: "bold" }, textColor: color }],
    };
  }
  function yijiCard(compact, widthPct) {
    if (family === 'systemMedium') {
      // 以完整事项分行，分隔符不再触发整段缩字。宜忌共享五行预算。
      const split = (text, limit) => {
        const lines = [];
        for (const word of text.split(/(?:\s*·\s*|[、，,。；;]+)/).filter(Boolean)) {
          const i = lines.length - 1;
          if (i >= 0 && (lines[i] + ' ' + word).length <= limit) lines[i] += ' ' + word;
          else lines.push(word);
        }
        // 避免最后一行只挂一个短词。
        const last = lines.length - 1;
        if (last > 0 && lines[last].length <= 3) {
          const prev = lines[last - 1].split(' ');
          if (prev.length >= 3 && prev[prev.length - 1].length + 1 + lines[last].length <= limit) {
            lines[last] = prev.pop() + ' ' + lines[last];
            lines[last - 1] = prev.join(' ');
          }
        }
        return lines;
      };
      const groups = [rawYi, rawJi].map(t => split(t, 11));
      const caps = [2, 2];
      const longer = groups[1].length > groups[0].length ? 1 : 0;
      caps[longer] = 5 - Math.min(2, groups[1 - longer].length);
      const row = (tag, color, bg, index) => {
        const lines = groups[index].slice(0, caps[index]);
        if (groups[index].length > lines.length) {
          const i = lines.length - 1;
          lines[i] = lines[i].replace(/ (?!.* )/, ' ') + '…';
        }
        const size = lines.length > 2 ? 11.5 : 12.5;
        return { type: 'stack', direction: 'row', alignItems: 'center', children: [
          { ...labelChip(tag, color, bg), padding: [3, 4] },
          { type: 'spacer', length: 4 },
          { type: 'stack', direction: 'column', flex: 1, alignItems: 'start', gap: 0,
            children: lines.map(text => ({ type: 'text', text, maxLines: 1, minScale: 0.92,
              font: { size, weight: 'medium' }, textColor: colors.main })) },
        ] };
      };
      return { ...card([row('宜', colors.yi, colors.yiBg, 0),
        { type: 'spacer', length: 5 }, row('忌', colors.ji, colors.jiBg, 1)], widthPct),
        padding: [4, 6, 4, 6] };
    }
    const yiTxt = compact ? rawYi.slice(0, 40) : rawYi;
    const jiTxt = compact ? rawJi.slice(0, 40) : rawJi;
    const row = (chip, text) => ({
      type: "stack", direction: "row", alignItems: "center",
      children: [
        chip,
        { type: "spacer", length: 5 },
        { type: "text", text, font: { size: dynSize(text, font.body), weight: "regular" }, textColor: colors.main, flex: 1 },
      ],
    });
    return card([
      row(labelChip("宜", colors.yi, colors.yiBg), yiTxt),
      { type: "spacer", length: pad.rowGap },
      row(labelChip("忌", colors.ji, colors.jiBg), jiTxt),
    ], widthPct);
  }
  function bottomRow(leftChildren, lw, rightChildren, rw) {
    const ch = [card(leftChildren, lw)];
    if (rightChildren) ch.push({ type: "spacer", length: pad.colGap }, card(rightChildren, rw));
    return { type: "stack", direction: "row", children: ch };
  }

  // ---------- 分档渲染（small/medium/large 结构与原版一致） ----------
  const family = (ctx && ctx.widgetFamily) || "systemMedium";
  let widgetChildren;
  if (family === "systemSmall") {
    widgetChildren = [
      { type: "text", text: `${M}月${D}日 周${W}`, font: { size: 18, weight: "bold" }, textColor: colors.main, textAlign: "center" },
      { type: "spacer", length: 2 },
      { type: "text", text: `${lunar.cn} · ${lunar.ani}年`, font: { size: 12, weight: "medium" }, textColor: colors.gold, textAlign: "center" },
      { type: "spacer", length: 6 },
      yijiCard(true),
    ];
  } else if (family === "systemLarge") {
    widgetChildren = [
      topCard(),
      { type: "spacer", length: 8 },
      bottomRow([countdownRows(getTopEvents(today, Y, NY, 8), 8)], "48%", null, null),
      { type: "spacer", length: 8 },
      yijiCard(false),
    ];
  } else {
    widgetChildren = [
      topCard(),
      { type: "spacer", length: 8 },
      bottomRow([countdownRows(getTopEvents(today, Y, NY, 5), 5)], "37%", null, null),
    ];
  }

  // medium/large 右侧补宜忌卡
  if (family !== "systemSmall") {
    const rw = widgetChildren[2];
    rw.children.push({ type: "spacer", length: pad.colGap }, yijiCard(family === "systemMedium", family === "systemLarge" ? "48%" : "59%"));
  }

  return {
    type: "widget",
    size: family === "systemSmall" ? "systemSmall" : family === "systemLarge" ? "systemLarge" : "systemMedium",
    padding: pad.outer,
    backgroundColor: colors.outerBg,
    refreshAfter,
    children: widgetChildren,
  };
}

// 供测试的纯函数命名导出（Egern 只使用 default 导出）
export { Lunar, getDayGanZhi, getMonthGanZhi, getHourGanZhi, termYearGan, getJianChu, JIANCHU_YIJI, fmtYMD, dateDiff, nthWeekday, dynSize, pretty, getTopEvents, legalList, folkList, termList, otherList, getYiJi, GAN, ZHI };
