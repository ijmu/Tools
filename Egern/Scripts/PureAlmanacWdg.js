/*
 * group B 优化（相对 HL.js 精修版）：
 * 1. 月度黄历改当日缓存优先（pa_YYYY-MM-DD，命中零网络），节日倒数改日历直取（弃 365 天逐日 parse，~2800x）；
 * 2. 修节气判定差一（「节」如立春/清明原永不显示）、修 1933 农历表错值、修 1 月 1–4 日 currentTerm 崩溃；Lunar 提为模块级 + 新增 l2s；
 * 3. 冲煞/日干支/装箱抽为模块级纯函数并命名导出供测试；env SHOW_FESTIVAL 名称与默认值不变，本地兜底口径不变。
 */
/*
 * 名称: 📅 纯黄历 · 老黄历（HL.js 骨架精修 · 三档独立 · 宜忌整词装箱）
 * ==========================================
 * 模板来源: xcgtb/Egern-Widgets/HL.js (blob f6d6298) —— 仅移植功能与内容，不修改外部仓库。
 * 设计参考: Hark 的层级 / 基线 / 分组 / 三档独立取舍方法，不照搬其外观。
 *
 * 相对原模板的修正（对齐与协调）:
 *  - minimumScaleFactor → 官方 minScale；宜忌行 minScale:1（已按字宽预装箱，不缩字）。
 *  - 移除官方不支持的 justifyContent；日期卡垂直居中改用固定+弹性 spacer。
 *  - 二元 padding → 四元 [上,右,下,左]。
 *  - 移除 family:'rounded'；数字使用默认无衬线 heavy。
 *  - 单树覆盖三档 → ctx.widgetFamily 分 Small/Medium/Large 三棵独立树。
 *  - 主区 alignItems:'center' → 'start'，左日期卡与右栏顶线对齐。
 *  - 宜忌按实际可用宽度整词装箱，接近右安全边才换行；最大行数用完才整项省略加 …。
 *  - 宜/忌短标签语义色自然收口（固定 16pt 小方块），不拉成长色条。
 *  - 宜/忌/冲煞/底部锚点在普通态与长态间固定不位移（按最大行数预留高度）。
 *  - 零天气、零白名单外字段。
 */

// ── 模块级纯函数（供 property test 命名导出；无 ctx 依赖） ──

const Lunar = {
  info: [0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x05ac0,0x0ab60,0x096d5,0x092e0,0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,0x092e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,0x0d520],
  termNames: ['小寒','大寒','立春','雨水','惊蛰','春分','清明','谷雨','立夏','小满','芒种','夏至','小暑','大暑','立秋','处暑','白露','秋分','寒露','霜降','立冬','小雪','大雪','冬至'],
  sTermInfo: [0,21208,42467,63836,85337,107014,128867,150921,173149,195551,218072,240693,263343,285989,308563,331033,353350,375494,397447,419210,440795,462224,483532,504758],
  _termMemo: new Map(),
  getTerm(y, n) {
    const k = y * 100 + n;
    let v = this._termMemo.get(k);
    if (v === undefined) {
      v = new Date((31556925974.7 * (y - 1900) + this.sTermInfo[n - 1] * 60000) + Date.UTC(1900, 0, 6, 2, 5)).getUTCDate();
      this._termMemo.set(k, v);
    }
    return v;
  },
  // 当日节气名（''=非节气日）。原实现 tId 差一：逢「节」（立春/清明等）永不显示、逢「气」正常，改为按序号直查
  termOfDay(y, m, d) {
    const n1 = m * 2 - 1;
    if (this.getTerm(y, n1) === d) return this.termNames[n1 - 1];
    if (this.getTerm(y, n1 + 1) === d) return this.termNames[n1];
    return '';
  },
  _yearDaysOf(y) {
    const inf = this.info[y - 1900];
    let t = 348; for (let j = 0x8000; j > 0x8; j >>= 1) t += (inf & j) ? 1 : 0;
    t += (inf & 0xf) ? ((inf & 0x10000) ? 30 : 29) : 0;
    return t;
  },
  _cumMemo: new Map(),
  _cum(y) {
    if (y <= 1900) return 0;
    let v = this._cumMemo.get(y);
    if (v === undefined) { v = this._cum(y - 1) + this._yearDaysOf(y - 1); this._cumMemo.set(y, v); }
    return v;
  },
  // 农历→公历（新增；isLeap=目标为闰 m 月，闰月排同序号常规月之后）；供节日直取与往返恒等测试
  l2s(y, m, d, isLeap) {
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 30) return '';
    let off = this._cum(y);
    const leapM = this.info[y - 1900] & 0xf;
    for (let j = 1; j < m; j++) {
      off += (this.info[y - 1900] & (0x10000 >> j)) ? 30 : 29;
      if (leapM > 0 && j === leapM) off += (this.info[y - 1900] & 0x10000) ? 30 : 29;
    }
    off += d - 1;
    if (isLeap && leapM > 0 && leapM === m) off += (this.info[y - 1900] & (0x10000 >> m)) ? 30 : 29;
    const cal = new Date((off - 30) * 86400000 + Date.UTC(1900, 1, 30));
    const p2 = (n) => (n < 10 ? '0' + n : '' + n);
    return cal.getUTCFullYear() + '-' + p2(cal.getUTCMonth() + 1) + '-' + p2(cal.getUTCDate());
  },
  parse(y, m, d) {
    let offset = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000), i, temp = 0;
    for (i = 1900; i < 2101 && offset > 0; i++) {
      temp = 348; for (let j = 0x8000; j > 0x8; j >>= 1) temp += (this.info[i - 1900] & j) ? 1 : 0;
      temp += (this.info[i - 1900] & 0xf) ? ((this.info[i - 1900] & 0x10000) ? 30 : 29) : 0;
      offset -= temp;
    }
    if (offset < 0) { offset += temp; i--; }
    const lYear = i, leap = this.info[lYear - 1900] & 0xf;
    let isLeap = false;
    for (i = 1; i < 13 && offset > 0; i++) {
      if (leap > 0 && i === (leap + 1) && !isLeap) { --i; isLeap = true; temp = (this.info[lYear - 1900] & 0x10000) ? 30 : 29; }
      else temp = (this.info[lYear - 1900] & (0x10000 >> i)) ? 30 : 29;
      if (isLeap && i === (leap + 1)) isLeap = false;
      offset -= temp;
    }
    if (offset === 0 && leap > 0 && i === leap + 1) { if (isLeap) isLeap = false; else { isLeap = true; --i; } }
    if (offset < 0) { offset += temp; i--; }
    const lD = offset + 1;
    const gz = '甲乙丙丁戊己庚辛壬癸'[(lYear - 4) % 10] + '子丑寅卯辰巳午未申酉戌亥'[(lYear - 4) % 12];
    const ani = '鼠牛虎兔龙蛇马羊猴鸡狗猪'[(lYear - 4) % 12];
    const cnMonth = `${isLeap ? '闰' : ''}${['正','二','三','四','五','六','七','八','九','十','冬','腊'][i - 1]}月`;
    const cnDay = lD === 10 ? '初十' : lD === 20 ? '二十' : lD === 30 ? '三十' : ['初','十','廿','卅'][Math.floor(lD / 10)] + ['日','一','二','三','四','五','六','七','八','九','十'][lD % 10];
    return { gz, ani, cn: `${cnMonth}${cnDay}`, ly: lYear, term: this.termOfDay(y, m, d) };
  }
};


// 2024-01-01 = 甲子：dOffset 即当日甲子序（0–59）
function dayOffset60(y, m, d) {
  let o = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(2024, 0, 1)) / 86400000) % 60;
  if (o < 0) o += 60;
  return o;
}

// 冲煞：日支对冲 +6，天干取对冲日干支（甲子→戊午），煞方按日支 %4 南东北西
function chongInfo(dOffset) {
  const stems = '甲乙丙丁戊己庚辛壬癸';
  const branches = '子丑寅卯辰巳午未申酉戌亥';
  const animals = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
  const cIndex = (dOffset + 54) % 60;
  const dZhi = dOffset % 12;
  return {
    full: `冲${animals[(dZhi + 6) % 12]}(${stems[cIndex % 10]}${branches[cIndex % 12]})煞${['南','东','北','西'][dZhi % 4]}`,
    short: `冲${animals[(dZhi + 6) % 12]}煞${['南','东','北','西'][dZhi % 4]}`,
  };
}

// 三年内（Y-1/Y/Y+1）全部节气日期
function buildAllTerms(Y) {
  const allTerms = [];
  [-1, 0, 1].forEach((offset) => {
    for (let i = 1; i <= 24; i++) allTerms.push({ name: Lunar.termNames[i - 1], date: new Date(Y + offset, Math.floor((i - 1) / 2), Lunar.getTerm(Y + offset, i)) });
  });
  return allTerms;
}

function termsAround(todayMs, Y) {
  // Iterate the same three-year sequence; retain only the current term and next five.
  let previous = '', currentTerm = '', found = false;
  const upcomingTerms = [];
  terms: for (let year = Y - 1; year <= Y + 1; year++) for (let i = 1; i <= 24; i++) {
    const name = Lunar.termNames[i - 1];
    const diff = Math.round((new Date(year, (i - 1) >> 1, Lunar.getTerm(year, i)) - todayMs) / 86400000);
    if (!found && diff >= 0) {
      currentTerm = diff === 0 ? name : previous;
      found = true;
      if (diff === 0) continue;
    }
    if (found) {
      upcomingTerms.push(`${name} ${diff}天`);
      if (upcomingTerms.length === 5) break terms;
    }
    previous = name;
  }
  return { currentTerm, upcomingTerms };
}

function l2sDate(s) {
  if (!s) return new Date(NaN);
  const parts = s.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}
function termDate(y, n) { return new Date(y, Math.floor((n - 1) / 2), Lunar.getTerm(y, n)); }

// 节日倒数：每个节日直接算公历日期；仅取严格未来（≥1 天）、按名去重、取前 5 —— 与原 365 天循环结果一致
function upcomingHolidaysFast(todayMs, startY) {
  const cand = [];
  for (let k = 0; k < 2; k++) {
    const yy = startY + k;
    const items = [
      ['元旦', new Date(yy, 0, 1)],
      ['春节', l2sDate(Lunar.l2s(yy, 1, 1))],
      ['清明', termDate(yy, 7)],
      ['劳动', new Date(yy, 4, 1)],
      ['端午', l2sDate(Lunar.l2s(yy, 5, 5))],
      ['中秋', l2sDate(Lunar.l2s(yy, 8, 15))],
      ['国庆', new Date(yy, 9, 1)],
    ];
    for (let j = 0; j < items.length; j++) {
      const diff = Math.round((items[j][1].getTime() - todayMs) / 86400000);
      if (diff >= 1) cand.push({ name: items[j][0], diff });
    }
  }
  cand.sort((a, b) => a.diff - b.diff);
  const seen = new Set();
  const out = [];
  for (let i = 0; i < cand.length && out.length < 5; i++) {
    if (seen.has(cand[i].name)) continue;
    seen.add(cand[i].name);
    out.push(`${cand[i].name} ${cand[i].diff}天`);
  }
  return out;
}

// 月度黄历 JSON 中定位当日数据（匹配口径与原 findDateData 完全一致）
function findDayData(data, Y, M, D, P) {
  const patterns = [`${Y}-${P(M)}-${P(D)}`, `${Y}-${M}-${D}`, `${Y}/${P(M)}/${P(D)}`, `${Y}/${M}/${D}`, `${Y}${P(M)}${P(D)}`];
  const findDateData = (data) => {
    if (!data || typeof data !== 'object') return null;
    for (const key in data) {
      const val = data[key];
      if (!val) continue;
      if (patterns.some((p) => String(key).includes(p))) return val;
      if (typeof val === 'object') {
        const dStr = String(val.date || val.day || val.gregorian || val.oDate || '');
        if (patterns.some((p) => dStr.includes(p))) return val;
        if (val.day == D && (val.month == M || (!val.month && !val.year))) return val;
        const res = findDateData(val);
        if (res) return res;
      }
    }
    return null;
  };
  return findDateData(data);
}

// 只抽取本组件用到的字段（缓存存储的就是这份小对象）
function pickApiFields(hit) {
  const getVal = (...keys) => { for (const k of keys) if (hit[k]) return hit[k]; return ''; };
  let holiday = getVal('holiday', 'festival', 'jiejiari');
  if (!holiday && hit.type && hit.type.name) {
    const tName = hit.type.name;
    if (tName !== '工作日' && tName !== '周末' && tName !== '休息日') holiday = tName;
  }
  return {
    yi: getVal('yi', 'Yi', 'suit'),
    ji: getVal('ji', 'Ji', 'avoid'),
    gzMonth: getVal('gzMonth', 'gz_month'),
    gzDate: getVal('gzDate', 'gz_day'),
    holiday,
  };
}

// 当日黄历数据：缓存（pa_YYYY-MM-DD）→ 网络 → {}（本地兜底字段由渲染层处理）
async function loadApiData(ctx, Y, M, D, P) {
  const store = (ctx && ctx.storage) || {};
  const key = 'pa_' + Y + '-' + P(M) + '-' + P(D);
  try {
    const c = store.getJSON ? store.getJSON(key) : null;
    if (c && typeof c === 'object' && !Array.isArray(c)) return c;
  } catch (e) { /* 缓存损坏 → 网络 */ }
  try {
    const resp = await ctx.http.get(`https://raw.githubusercontent.com/zqzess/openApiData/main/calendar_new/${Y}/${Y}${P(M)}.json`, { timeout: 8000 });
    const json = JSON.parse(await resp.text());
    const picked = pickApiFields(findDayData(json, Y, M, D, P) || {});
    try { store.setJSON(key, picked); } catch (e) { /* 缓存失败不影响本次 */ }
    return picked;
  } catch (e) { return {}; }
}

  // ── 字宽估算与整词装箱 ──
  function charW(ch, fs) {
    if (ch === ' ') return fs * 0.35;
    const code = ch.codePointAt(0);
    if (code < 0x2e80) return fs * 0.55;
    return fs * 1.0;
  }
  function wordW(w, fs) { let s = 0; for (const ch of w) s += charW(ch, fs); return s; }
  function packWords(words, budget, maxLines, fs) {
    const lines = [];
    let cur = '';
    let curW = 0;
    const sp = fs * 0.35;
    let overflow = false;
    for (const w of words) {
      const ww = wordW(w, fs);
      if (cur === '') { cur = w; curW = ww; continue; }
      if (curW + sp + ww <= budget) { cur += ' ' + w; curW += sp + ww; }
      else {
        lines.push(cur);
        if (lines.length >= maxLines) { overflow = true; cur = ''; break; }
        cur = w; curW = ww;
      }
    }
    if (cur !== '') { if (lines.length < maxLines) lines.push(cur); else overflow = true; }
    if (overflow && lines.length) lines[lines.length - 1] += ' …';
    if (!lines.length) lines.push('暂无');
    return lines;
  }

export default async function (ctx) {
  const family = ctx.widgetFamily;
  const env = ctx.env || {};
  const showFestival = String(env.SHOW_FESTIVAL == null ? '1' : env.SHOW_FESTIVAL) !== '0';

  const C = {
    bg: { light: '#FFFFFF', dark: '#121212' },
    cardBg: { light: '#F2F2F7', dark: '#1C1C1E' },
    bubbleBg: { light: '#8E8E9315', dark: '#FFFFFF15' },
    main: { light: '#1C1C1E', dark: '#FFFFFF' },
    sub: { light: '#48484A', dark: '#D1D1D6' },
    muted: { light: '#8E8E93', dark: '#8E8E93' },
    divider: { light: '#E5E5EA', dark: '#38383A' },
    gold: { light: '#FF9500', dark: '#FFD700' },
    yi: { light: '#34C759', dark: '#30D158' },
    ji: { light: '#FF3B30', dark: '#FF453A' },
    term: { light: '#34C759', dark: '#30D158' },
    holiday: { light: '#007AFF', dark: '#0A84FF' }
  };

  const now = new Date(Date.now() + (new Date().getTimezoneOffset() + 480) * 60000);
  const [Y, M, D] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const WEEK = '日一二三四五六'[now.getDay()];
  const P = (n) => (n < 10 ? `0${n}` : n);


  const todayMs = new Date(Y, M - 1, D).getTime();
  // 节气表 + 当前/未来节气（原 allTerms[i-1] 在 1 月 1–4 日（小寒前）为 undefined 直接崩溃，已加守卫）
  const { currentTerm, upcomingTerms } = termsAround(todayMs, Y);

  const obj = Lunar.parse(Y, M, D);
  const shichenStr = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'][Math.floor((now.getHours() + 1) % 24 / 2)] + '时';
  // 宜忌等月度数据：当日缓存优先（原版每次刷新都打 GitHub Raw），未命中才请求；字段口径不变
  const apiData = await loadApiData(ctx, Y, M, D, P);

  const getVal = (...keys) => { for (const k of keys) if (apiData[k]) return apiData[k]; return ''; };
  const rawYi = String(getVal('yi', 'Yi', 'suit')).replace(/\./g, ' ').trim();
  const rawJi = String(getVal('ji', 'Ji', 'avoid')).replace(/\./g, ' ').trim();

  const stems = '甲乙丙丁戊己庚辛壬癸';
  const branches = '子丑寅卯辰巳午未申酉戌亥';
  const animals = '鼠牛虎兔龙蛇马羊猴鸡狗猪';

  const dOffset = dayOffset60(Y, M, D);

  const rawGzMonth = getVal('gzMonth', 'gz_month') || '';
  const rawGzDate = getVal('gzDate', 'gz_day') || (stems[dOffset % 10] + branches[dOffset % 12]);

  const chong = chongInfo(dOffset);
  const chongFull = chong.full;
  const chongShort = chong.short;

  let todayHoliday = getVal('holiday', 'festival', 'jiejiari');
  if (!todayHoliday && apiData.type && apiData.type.name) {
    const tName = apiData.type.name;
    if (tName !== '工作日' && tName !== '周末' && tName !== '休息日') todayHoliday = tName;
  }

  // 节日倒数：按日历直取日期（替代原 365 天 × Lunar.parse 的逐日反推），语义与原循环一致（仅取未来、按名去重）
  const upcomingHolidays = upcomingHolidaysFast(todayMs, Y);

  const yiWords = rawYi ? rawYi.split(/\s+/).filter(Boolean) : ['诸事皆宜'];
  const jiWords = rawJi ? rawJi.split(/\s+/).filter(Boolean) : ['诸事无忌'];

  // ── DSL 原语（仅官方属性）──
  function T(text, size, color, weight, extra) {
    return Object.assign({
      type: 'text', text: String(text == null ? '' : text),
      font: { size: size, weight: weight || 'regular' },
      textColor: color, maxLines: 1, minScale: 1
    }, extra || {});
  }
  function IMG(name, color, size) { return { type: 'image', src: 'sf-symbol:' + name, color: color, width: size, height: size }; }
  function ROW(kids, extra) { return Object.assign({ type: 'stack', direction: 'row', alignItems: 'center', gap: 4, children: (kids || []).filter(Boolean) }, extra || {}); }
  function COL(kids, extra) { return Object.assign({ type: 'stack', direction: 'column', alignItems: 'start', gap: 4, children: (kids || []).filter(Boolean) }, extra || {}); }
  function SP(len) { return len == null ? { type: 'spacer' } : { type: 'spacer', length: len }; }
  function TAG(label, bg, h, fs) {
    return { type: 'stack', direction: 'row', alignItems: 'center', width: 16, height: h, borderRadius: 4, backgroundColor: bg, children: [T(label, fs, '#FFFFFF', 'heavy')] };
  }
  function DIVIDER() { return { type: 'stack', direction: 'row', height: 1, backgroundColor: C.divider, children: [{ type: 'spacer' }] }; }

  function yijiBlock(label, tagColor, words, o) {
    const lines = packWords(words, o.textW, o.maxLines, o.fs);
    const lineNodes = lines.map((ln) => T(ln, o.fs, C.sub, 'medium'));
    return ROW([
      TAG(label, tagColor, o.tagH, o.tagFs),
      COL(lineNodes, { gap: o.lineGap, flex: 1, height: o.reserveH, alignItems: 'start' })
    ], { alignItems: 'start', gap: o.gap });
  }

  function chongRow(text, o) {
    return ROW([IMG('flame.fill', C.ji, o.icon), T(text, o.fs, C.sub, 'medium', { minScale: 0.8 }), SP()], { gap: 4 });
  }

  function dateCard(o) {
    return COL([
      SP(), T('周' + WEEK, o.weekFs, C.holiday, 'bold', { minScale: 0.7 }), SP(o.g1),
      T(String(D), o.dayFs, C.main, 'heavy', { minScale: 0.7 }), SP(o.g1),
      T(obj.cn, o.lunarFs, C.gold, 'bold', { minScale: 0.7 }), SP()
    ], { alignItems: 'center', gap: 0, width: o.cardW, height: o.cardH, backgroundColor: C.cardBg, borderRadius: 10, padding: [4, 4, 4, 4] });
  }

  function header(o, dateStr) {
    return COL([
      ROW([IMG('calendar.circle.fill', C.main, o.icon), T(dateStr, o.dateFs, C.main, 'heavy', { minScale: 0.7 }), SP(), T(shichenStr, o.shichenFs, C.muted, 'bold', { minScale: 0.8 })], { gap: 4 }),
      DIVIDER()
    ], { gap: o.headGap });
  }

  function footer(o, terms, holidays) {
    const termText = terms.join(' · ');
    let holText = holidays.join(' · ');
    if (todayHoliday) holText = `今日${todayHoliday} | 距 ${holText}`;
    const termRow = ROW([IMG('leaf.fill', C.term, o.icon), T(termText, o.fs, C.sub, 'medium', { minScale: 0.7 })], { gap: 4 });
    if (!showFestival) {
      return COL([termRow], { gap: 6, padding: o.pad, borderRadius: 8, backgroundColor: C.bubbleBg });
    }
    const holRow = ROW([IMG('paperplane.fill', C.holiday, o.icon), T(holText, o.fs, C.sub, 'medium', { minScale: 0.7 })], { gap: 4 });
    if (o.twoLines) {
      return COL([termRow, holRow], { gap: 6, padding: o.pad, borderRadius: 8, backgroundColor: C.bubbleBg });
    }
    return ROW([IMG('leaf.fill', C.term, o.icon), T(termText, o.fs, C.sub, 'medium', { minScale: 0.7 }), SP(), IMG('paperplane.fill', C.holiday, o.icon), T(holText, o.fs, C.sub, 'medium', { minScale: 0.7 })], { gap: 6, padding: o.pad, borderRadius: 8, backgroundColor: C.bubbleBg });
  }

  const refreshAfter = new Date(Date.UTC(Y, M - 1, D, 16, 5)).toISOString();

  // ── 三档独立树 ──
  function buildSmall() {
    const o = {
      pad: [8, 8, 8, 8], icon: 12, dateFs: 12, shichenFs: 10, headGap: 5, headSpacer: 5,
      cardW: 43, cardH: 62, weekFs: 9, dayFs: 20, lunarFs: 9, g1: 1, mainGap: 8,
      gzFs: 8.7, termFs: 7.4,
      yi: { fs: 7.6, maxLines: 3, reserveH: 32, textW: 71, tagH: 11, tagFs: 8, gap: 4, lineGap: 1 },
      chong: { fs: 7.5, icon: 9 },
      foot: { icon: 8, fs: 7.4, pad: [4, 6, 4, 6], twoLines: false },
      footSpacer: 5, count: 1
    };
    const gzLine = T(`${obj.gz}年 · ${rawGzDate}日`, o.gzFs, C.gold, 'bold', { minScale: 0.7 });
    const termLine = T(obj.term ? `今日${obj.term}` : `当前${currentTerm}`, o.termFs, C.muted, 'regular', { minScale: 0.8 });
    const right = COL([
      gzLine, termLine,
      yijiBlock('宜', C.yi, yiWords, o.yi),
      yijiBlock('忌', C.ji, jiWords, o.yi),
      chongRow(chongShort, o.chong)
    ], { gap: 3, flex: 1, alignItems: 'start' });
    return {
      type: 'widget', padding: o.pad, url: 'calshow://', backgroundColor: C.bg, refreshAfter,
      children: [
        header(o, `${M}月${D}日`), SP(o.headSpacer),
        ROW([dateCard(o), right], { alignItems: 'start', gap: o.mainGap }),
        SP(),
        footer(o.foot, upcomingTerms.slice(0, o.count), upcomingHolidays.slice(0, o.count))
      ]
    };
  }

  function buildMedium() {
    const o = {
      pad: [10, 10, 10, 10], icon: 13, dateFs: 13, shichenFs: 10.5, headGap: 6, headSpacer: 6,
      cardW: 52, cardH: 64, weekFs: 10, dayFs: 22, lunarFs: 10, g1: 1, mainGap: 8,
      gzFs: 10.2,
      yi: { fs: 8.6, maxLines: 2, reserveH: 24, textW: 238, tagH: 13, tagFs: 9, gap: 4, lineGap: 2 },
      chong: { fs: 8.4, icon: 10 },
      foot: { icon: 9, fs: 8.1, pad: [5, 8, 5, 8], twoLines: false },
      footSpacer: 6, count: 2
    };
    const monthSeg = rawGzMonth ? `${rawGzMonth}月 · ` : '';
    const gzLine = T(`${obj.gz}(${obj.ani})年 · ${monthSeg}${rawGzDate}日 · ${obj.term ? `今日${obj.term}` : `当前${currentTerm}`}`, o.gzFs, C.gold, 'bold', { minScale: 0.7 });
    const right = COL([
      gzLine,
      yijiBlock('宜', C.yi, yiWords, o.yi),
      yijiBlock('忌', C.ji, jiWords, o.yi),
      chongRow(chongFull, o.chong)
    ], { gap: 3, flex: 1, alignItems: 'start' });
    return {
      type: 'widget', padding: o.pad, url: 'calshow://', backgroundColor: C.bg, refreshAfter,
      children: [
        header(o, `${Y}年${M}月${D}日`), SP(o.headSpacer),
        ROW([dateCard(o), right], { alignItems: 'start', gap: o.mainGap }),
        SP(),
        footer(o.foot, upcomingTerms.slice(0, o.count), upcomingHolidays.slice(0, o.count))
      ]
    };
  }

  function buildLarge() {
    const o = {
      pad: [12, 12, 12, 12], icon: 14, dateFs: 14, shichenFs: 11, headGap: 6, headSpacer: 6,
      cardW: 66, cardH: 170, weekFs: 11, dayFs: 34, lunarFs: 11, g1: 6, mainGap: 10,
      gzFs: 11.5, termFs: 9.2,
      yi: { fs: 9.2, maxLines: 4, reserveH: 52, textW: 218, tagH: 14, tagFs: 10, gap: 5, lineGap: 3 },
      chong: { fs: 9.2, icon: 11 },
      foot: { icon: 11, fs: 9.5, pad: [7, 8, 7, 8], twoLines: true },
      footSpacer: 6, count: 3
    };
    const monthSeg = rawGzMonth ? `${rawGzMonth}月 · ` : '';
    const gzLine = T(`${obj.gz}(${obj.ani})年 · ${monthSeg}${rawGzDate}日`, o.gzFs, C.gold, 'bold', { minScale: 0.7 });
    const termLine = T(obj.term ? `今日${obj.term}` : `当前${currentTerm}`, o.termFs, C.muted, 'regular', { minScale: 0.8 });
    const right = COL([
      gzLine, termLine,
      yijiBlock('宜', C.yi, yiWords, o.yi),
      yijiBlock('忌', C.ji, jiWords, o.yi),
      chongRow(chongFull, o.chong)
    ], { gap: 4, flex: 1, alignItems: 'start' });
    return {
      type: 'widget', padding: o.pad, url: 'calshow://', backgroundColor: C.bg, refreshAfter,
      children: [
        header(o, `${Y}年${M}月${D}日`), SP(o.headSpacer),
        ROW([dateCard(o), right], { alignItems: 'start', gap: o.mainGap }),
        SP(),
        footer(o.foot, upcomingTerms.slice(0, o.count), upcomingHolidays.slice(0, o.count))
      ]
    };
  }

  if (family === 'systemSmall') return buildSmall();
  if (family === 'systemLarge') return buildLarge();
  return buildMedium();
}

// 供测试的纯函数命名导出（Egern 只使用 default 导出）
export { Lunar, dayOffset60, chongInfo, buildAllTerms, termsAround, l2sDate, termDate, upcomingHolidaysFast, findDayData, pickApiFields, loadApiData, packWords, charW, wordW };
