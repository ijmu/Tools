/** 节日倒数与宜忌 · Egern */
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

// 节日倒数与宜忌：单卡，系统浅色/深色自适应。
const ink = {light:'#1C1C1E',dark:'#F5F5F7'};
const muted = {light:'#64646B',dark:'#B7B7BF'};
const gold = {light:'#976100',dark:'#F3C56C'};
const line = {light:'#E2E2E6',dark:'#39393C'};
const text = (text,size,weight='regular',textColor=ink) => ({type:'text',text,font:{size,weight},textColor,maxLines:1,minScale:0.88});
const stack = (direction,children,props={}) => ({type:'stack',direction,children,...props});
const space = () => ({type:'spacer'});
const spread = rows => rows.flatMap((r,i)=>i?[space(),r]:[r]);

// 按完整事项排版。半角间隔比汉字窄，末行过短则从上一行移一个词。
function wrapItems(raw, fallback, width) {
  const words = String(raw||'').split(/[.\s·、，,。；;]+/).filter(Boolean).slice(0,8);
  const lines=[];
  let used=0;
  for(const w of words.length?words:[fallback]) {
    if(!lines.length || used+0.65+w.length>width) { lines.push([]); used=0; }
    const group=lines[lines.length-1];
    used+=w.length+(group.length?0.65:0);
    group.push(w);
  }
  const tail=lines[lines.length-1], prev=lines[lines.length-2];
  if(prev && prev.length>=3 && tail.length===1 && prev[prev.length-1].length+tail[0].length+0.65<=width)
    tail.unshift(prev.pop());
  return lines.map(g=>g.join('  '));
}

export default async function(ctx) {
  const family=ctx.widgetFamily||'systemMedium';
  const small=family==='systemSmall', large=family==='systemLarge'||family==='systemExtraLarge';
  const now=new Date(), y=now.getFullYear(), m=now.getMonth()+1, d=now.getDate();
  const ra=new Date(y,m-1,d+1,0,5);
  const events=getTopEvents(fmtYMD(y,m,d),y,y+1,small?1:large?8:5);
  let data=await getYiJi(ctx,y,m,d);
  if(!data) {
    const gz=getMonthGanZhi(termYearGan(y,m,d),y,m,d);
    const [yi,ji]=JIANCHU_YIJI[getJianChu(y,m,d,gz)];
    data={yi,ji};
  }
  const body=small?11.5:large?15:13, head=large?13:11;
  const countdown=events.map(([name,,,days],i)=>{
    const color=i?ink:gold;
    const size=large?15:13;
    return stack('row',[
      text(name,size,i?'regular':'semibold',color),space(),
      text(days?String(days):'今天',size,'semibold',color),
      ...(days?[{type:'spacer',length:2},text('天',size-2,'medium',i?muted:gold)]:[]),
    ]);
  });
  const width=small?8.6:large?9.5:10.6;
  const groups=[wrapItems(data.yi,'诸事不宜',width),wrapItems(data.ji,'诸事大吉',width)];
  const budget=small?5:large?12:5;
  const caps=[1,1];
  for(let n=2;n<budget;n++) {
    const a=groups[0].length-caps[0], b=groups[1].length-caps[1];
    if(a<=0 && b<=0) break;
    caps[a>b || (a===b && caps[0]<=caps[1])?0:1]++;
  }
  const chipWidth=small?17:large?24:20, gap=small?5:7;
  function section(i) {
    const lines=groups[i].slice(0,caps[i]);
    if(groups[i].length>lines.length) lines[lines.length-1]+='…';
    const color=i?{light:'#B6262A',dark:'#FF8585'}:{light:'#22713E',dark:'#7FDA99'};
    const backgroundColor=i?{light:'#FDEBED',dark:'#42272B'}:{light:'#E5F4EB',dark:'#203B2D'};
    const chip=stack('row',[space(),text(i?'忌':'宜',body,'semibold',color),space()],
      {backgroundColor,borderRadius:5,width:chipWidth,height:chipWidth});
    if(family==='systemMedium') {
      const rows=lines.map(s=>stack('row',[text(s,body,'medium'),space()]));
      return stack('row',[chip,stack('column',rows,{flex:1,gap:2})],{gap,alignItems:'center'});
    }
    const content=stack('column',lines.map(s=>text(s,body,'medium')),
      {flex:1,alignItems:'start',gap:small?0:large?4:2});
    return stack('row',[chip,content],{gap,alignItems:'start'});
  }
  const rule=stack('row',[{type:'spacer',length:gap+chipWidth},
    stack('row',[space()],{height:1,flex:1,backgroundColor:line})]);
  const details=[section(0),rule,section(1)];
  const heading=stack('row',[text('今日宜忌',head,'semibold',muted),space(),
    text(`${m}月${d}日 周${'日一二三四五六'[now.getDay()]}`,head-0.5,'regular',muted)]);
  if(family==='systemMedium') {
    // 标题间距独立于正文的弹性空间，长短宜忌都不挤标题。
    const card=(flex,title,items)=>stack('column',[
      title,{type:'spacer',length:10},stack('column',items,{flex:1})
    ],{flex,padding:[11,9,10,9],borderRadius:15,borderWidth:0.5,
       borderColor:line,backgroundColor:{light:'#FFFFFF',dark:'#1C1C1E'}});
    const festivals=card(36,stack('row',[text('节日倒数',head,'semibold',muted),space()]),spread(countdown));
    const daily=card(64,heading,[space(),details[0],{type:'spacer',flex:2},details[2],space()]);
    return {type:'widget',size:family,padding:5,refreshAfter:ra.toISOString(),
      backgroundColor:{light:'#F2F2F7',dark:'#000000'},
      children:[stack('row',[festivals,daily],{gap:7,flex:1,alignItems:'start'})]};
  }
  const left=stack('column',spread([stack('row',[text('节日倒数',head,'semibold',muted),space()]),...countdown]),{flex:35});
  const divider=stack('column',[space()],{width:1,backgroundColor:line});
  const right=stack('column',spread([heading,...details]),{flex:65});
  return {type:'widget',size:family,padding:small?10:large?16:[10,13,10,13],
    backgroundColor:{light:'#FFFFFF',dark:'#1C1C1E'},refreshAfter:ra.toISOString(),
    children:small?spread([...countdown,...details]):[stack('row',[left,divider,right],{gap:10,flex:1,alignItems:'start'})]};
}

// 供测试的纯函数命名导出（Egern 只使用 default 导出）
export { Lunar, getDayGanZhi, getMonthGanZhi, getHourGanZhi, termYearGan, getJianChu, JIANCHU_YIJI, fmtYMD, dateDiff, nthWeekday, dynSize, pretty, getTopEvents, legalList, folkList, termList, otherList, getYiJi, GAN, ZHI };
