/* duolingo-farm.js — Egern schedule（cron）脚本
 * 移植 Duolingo DuoHacker（Greasyfork 561041）核心功能到 Egern：
 *   XP 刷取（故事 API 499 XP，429/失败回落 UNIT_TEST 110 XP）
 *   宝石刷取（SKILL_COMPLETION* 奖励重复领取）
 *   连胜补齐（GLOBAL_PRACTICE 会话按历史日期回填）
 * 状态与累计统一存放在 dl_stat；历史按最近一个账号统计。
 * 登录优先级：手动设置、旧缓存、账号登录。
 * 【环境变量（模块 env_schema）】
 *   DL_MODE  xp|gems|streak|mixed|off（默认 off，不刷任何东西）
 *   DL_XP_PER_RUN     每次 cron 触发最多刷几轮 XP（默认 1）
 *   DL_STREAK_PER_RUN 每次触发最多补几天连胜（默认 1）
 *   DL_DELAY_MS       两次 API 调用之间的间隔毫秒（默认 800，别调太小）
 *   DL_JWT            手动粘贴的 Bearer JWT（留空优先使用旧缓存）
 */

const CH = ['assist','characterIntro','characterMatch','characterPuzzle','characterSelect','characterTrace','characterWrite','completeReverseTranslation','definition','dialogue','extendedMatch','extendedListenMatch','form','freeResponse','gapFill','judge','listen','listenComplete','listenMatch','match','name','listenComprehension','listenIsolation','listenSpeak','listenTap','orderTapComplete','partialListen','partialReverseTranslate','patternTapComplete','radioBinary','radioImageSelect','radioListenMatch','radioListenRecognize','radioSelect','readComprehension','reverseAssist','sameDifferent','select','selectPronunciation','selectTranscription','svgPuzzle','syllableTap','syllableListenTap','speak','tapCloze','tapClozeTable','tapComplete','tapCompleteTable','tapDescribe','translate','transliterate','transliterationAssist','typeCloze','typeClozeTable','typeComplete','typeCompleteTable','writeComprehension'];
const STORY_SLUG = 'fr-en-le-passeport';
const STORY_FROM = 'fr';
const STORY_LEARN = 'en';
const MAX_CONSEC_429 = 2;
const MAX_FALLBACK_ERR = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jget = (ctx, k) => {
  try { const v = ctx.storage.get(k); return v ? JSON.parse(v) : null; } catch { return null; }
};
const jset = (ctx, k, v) => { try { ctx.storage.set(k, JSON.stringify(v)); } catch {} };

function readEnv(ctx) {
  const e = (ctx && ctx.env) || {};
  const pick = (k, d) => {
    const v = e[k];
    if (v == null || !String(v).trim() || String(v).includes('{{')) return d;
    return String(v).trim();
  };
  const num = (k, d) => {
    const n = parseInt(pick(k, String(d)), 10);
    return Number.isFinite(n) && n >= 0 ? n : d;
  };
  const mode = pick('DL_MODE', 'off').toLowerCase();
  return {
    mode: ['xp', 'gems', 'streak', 'mixed', 'off'].includes(mode) ? mode : 'off',
    xpPerRun: Math.min(num('DL_XP_PER_RUN', 1), 10),
    streakPerRun: Math.min(num('DL_STREAK_PER_RUN', 1), 30),
    delay: Math.max(num('DL_DELAY_MS', 800), 300),
    jwtManual: pick('DL_JWT', ''),
    user: pick('DL_USER', ''),
    pass: pick('DL_PASS', ''),
  };
}

function b64urlDecode(s) {
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let b = '', out = '';
  for (const c of s) if (c !== '=' && table.includes(c)) b += c;
  while (b.length % 4) b += 'A';
  for (let i = 0; i < b.length; i += 4) {
    const n = (table.indexOf(b[i]) << 18) | (table.indexOf(b[i + 1] || 'A') << 12) |
      (table.indexOf(b[i + 2] || 'A') << 6) | (table.indexOf(b[i + 3] || 'A'));
    out += String.fromCharCode((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  return out;
}

function jwtPayload(jwt) {
  try {
    const raw = b64urlDecode(jwt.split('.')[1]).replace(/\u0000+$/, '');
    // UTF-8 还原
    const bytes = []; for (let i = 0; i < raw.length; i++) bytes.push(raw.charCodeAt(i));
    return JSON.parse(decodeURIComponent(escape(String.fromCharCode.apply(null, bytes))));
  } catch { return null; }
}

// ── HTTP 层（带 Bearer） ───────────────────────────────────────────
async function api(ctx, jwt, method, url, body) {
  const h = {};
  if (jwt) h.Authorization = 'Bearer ' + jwt;
  h['Content-Type'] = 'application/json';
  const req = { headers: h, timeout: 15000 };
  if (body != null) req.body = JSON.stringify(body);
  const resp = method === 'POST' || method === 'PUT' || method === 'PATCH'
    ? await (method === 'POST' ? ctx.http.post : method === 'PUT' ? ctx.http.put : ctx.http.patch)(url, req)
    : await ctx.http.get(url, req);
  const status = resp && resp.status;
  let text = '';
  try { text = await resp.text(); } catch {}
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: status || 0, json, text, headers: (resp && resp.headers) || null };
}

// ── 用户信息 ───────────────────────────────────────────────────────
async function getUser(ctx, jwt, sub) {
  const url = `https://www.duolingo.com/2017-06-30/users/${sub}?fields=id,username,fromLanguage,learningLanguage,streak,totalXp,gems,streakData,timezone`;
  const r = await api(ctx, jwt, 'GET', url);
  if (r.status !== 200) throw new Error('用户信息获取失败 HTTP ' + r.status + (r.status === 401 ? '（token 失效，检查登录设置及旧缓存）' : ''));
  if (!r.json || typeof r.json !== 'object' || Array.isArray(r.json)) throw new Error('用户信息为空');
  return r.json;
}

// ── XP：故事 API（499） ────────────────────────────────────────────
async function xpStory(ctx, jwt, from, learn) {
  const now = Math.floor(Date.now() / 1000);
  const dur = Math.floor(Math.random() * 121 + 300);
  const r = await api(ctx, jwt, 'POST', `https://stories.duolingo.com/api2/stories/${STORY_SLUG}/complete`, {
    awardXp: true, completedBonusChallenge: true,
    fromLanguage: from, learningLanguage: learn,
    hasXpBoost: false, illustrationFormat: 'svg',
    isFeaturedStoryInPracticeHub: true, isLegendaryMode: true,
    isV2Redo: false, isV2Story: false, masterVersion: true,
    maxScore: 0, score: 0, happyHourBonusXp: 469,
    startTime: now, endTime: now + dur,
  });
  if (r.status === 200 && r.json && typeof r.json.awardedXp === 'number') return r.json.awardedXp;
  const err = new Error('story HTTP ' + r.status);
  err.status = r.status;
  throw err;
}

// ── XP：UNIT_TEST 兜底（约 110） ──────────────────────────────────
async function fetchSkillId(ctx, jwt, sub) {
  const url = `https://www.duolingo.com/2017-06-30/users/${sub}?fields=currentCourse{pathSectioned{units{levels{pathLevelMetadata{skillId},pathLevelClientData{skillId}}}}}`;
  const r = await api(ctx, jwt, 'GET', url);
  if (r.status !== 200) return null;
  const secs = (r.json && r.json.currentCourse && r.json.currentCourse.pathSectioned) || [];
  for (const sec of secs)
    for (const unit of sec.units || [])
      for (const lvl of unit.levels || []) {
        const sid = (lvl.pathLevelMetadata && lvl.pathLevelMetadata.skillId) ||
          (lvl.pathLevelClientData && lvl.pathLevelClientData.skillId);
        if (sid) return sid;
      }
  return null;
}

async function xpUnitTest(ctx, jwt, sub, user) {
  const sid = await fetchSkillId(ctx, jwt, sub);
  if (!sid) return 0;
  const sr = await api(ctx, jwt, 'POST', 'https://www.duolingo.com/2017-06-30/sessions', {
    challengeTypes: [], fromLanguage: user.fromLanguage, learningLanguage: user.learningLanguage,
    type: 'UNIT_TEST', skillIds: [sid],
  });
  if (sr.status !== 200 || !sr.json) return 0;
  const sess = sr.json;
  const now = Math.floor(Date.now() / 1000);
  const ur = await api(ctx, jwt, 'PUT', `https://www.duolingo.com/2017-06-30/sessions/${sess.id}`, {
    id: sess.id, metadata: sess.metadata, type: 'UNIT_TEST',
    fromLanguage: user.fromLanguage, learningLanguage: user.learningLanguage,
    challenges: [], adaptiveChallenges: [], sessionExperimentRecord: [],
    experiments_with_treatment_contexts: [], adaptiveInterleavedChallenges: [],
    sessionStartExperiments: [], trackingProperties: [], ttsAnnotations: [],
    heartsLeft: 0, startTime: now, enableBonusPoints: true, endTime: now + 60,
    failed: false, maxInLessonStreak: 9, shouldLearnThings: true,
    hasBoost: true, happyHourBonusXp: 10, pathLevelSpecifics: { unitIndex: 0 },
  });
  if (ur.status !== 200 || !ur.json) return 0;
  return ur.json.awardedXp || ur.json.xpGain || 110;
}

// ── 宝石：领取未消耗的 SKILL_COMPLETION 奖励 ───────────────────────
async function farmGems(ctx, jwt, sub, user, budgetMs) {
  const t0 = Date.now();
  let gained = 0, claimed = 0, fails = 0;
  const startedGems = (user && typeof user.gems === 'number') ? user.gems : null;
  while (Date.now() - t0 < budgetMs) {
    const r = await api(ctx, jwt, 'GET', `https://www.duolingo.com/2023-05-23/users/${sub}?fields=rewardBundles{rewards}`);
    if (r.status !== 200) { fails++; if (fails >= 3) break; await sleep(2000); continue; }
    const bundles = (r.json && r.json.rewardBundles) || [];
    const ids = [];
    for (const b of bundles)
      for (const w of b.rewards || [])
        if (w && !w.consumed && /^SKILL_COMPLETION(_BALANCED)?-/.test(w.id || '')) ids.push({ id: w.id, amount: w.amount || 0 });
    if (!ids.length) break;
    let okAny = false;
    for (const it of ids) {
      const c = await api(ctx, jwt, 'PATCH', `https://www.duolingo.com/2023-05-23/users/${sub}/rewards/${it.id}`, {
        consumed: true, fromLanguage: user.fromLanguage, learningLanguage: user.learningLanguage,
      });
      if (c.status >= 200 && c.status < 300) { claimed++; okAny = true; }
      await sleep(150);
    }
    if (!okAny) break;
    // 领一轮后重新拉取，直到没有可领奖励或超预算
  }
  // 用余额差做校验，拿不到就用 claimed * 15 估
  let gemsNow = null;
  const g = await api(ctx, jwt, 'GET', `https://www.duolingo.com/2023-05-23/users/${sub}?fields=gemsConfig`);
  if (g.status === 200 && g.json && g.json.gemsConfig) gemsNow = g.json.gemsConfig.gems;
  if (gemsNow != null && startedGems != null) gained = Math.max(0, gemsNow - startedGems);
  else gained = claimed * 15;
  jset(ctx, 'dl_gems_now', gemsNow);
  return { gained, claimed, gemsNow };
}

// ── 连胜：GLOBAL_PRACTICE 按历史日期回填 ──────────────────────────
function noonLocalSecs(daysAgo) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return Math.floor(d.getTime() / 1000) - daysAgo * 86400;
}

async function farmStreak(ctx, jwt, sub, user, days) {
  let saved = 0, fails = 0;
  for (let i = 0; i < days; i++) {
    const sr = await api(ctx, jwt, 'POST', 'https://www.duolingo.com/2017-06-30/sessions', {
      challengeTypes: CH, fromLanguage: user.fromLanguage, isFinalLevel: false,
      isV2: true, juicy: true, learningLanguage: user.learningLanguage,
      smartTipsVersion: 2, type: 'GLOBAL_PRACTICE',
    });
    if (sr.status !== 200 || !sr.json || !sr.json.id) { if (++fails >= 3) break; await sleep(2000); i--; continue; }
    const end = noonLocalSecs(i + 1);
    const pr = await api(ctx, jwt, 'PUT', `https://www.duolingo.com/2017-06-30/sessions/${sr.json.id}`, {
      ...sr.json, heartsLeft: 5, startTime: end - 1, endTime: end,
      enableBonusPoints: false, failed: false, maxInLessonStreak: 9, shouldLearnThings: true,
    });
    if (pr.status === 200) { saved++; fails = 0; await sleep(600); }
    else if (++fails >= 3) break;
    await sleep(400);
  }
  return saved;
}

// ── 入口 ──────────────────────────────────────────────────────────
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
function totals(old, id, run, username) {
  const legacy = old?.account == null && typeof username === 'string' && username && old?.username === username;
  const prev = (legacy || old?.account === id) ? old.tot : null;
  const add = (a,b) => Math.min(Number.MAX_SAFE_INTEGER, count(a) + count(b));
  return { xp: add(prev?.xp, run.gained), gems: add(prev?.gems, run.gemsGained),
    streak: add(prev?.streak, run.streakSaved) };
}
function status(ctx, mode, msg) {
  const old = jget(ctx, 'dl_stat');
  if (mode === 'off' && old?.mode === 'off' && old.msg === msg) return;
  jset(ctx, 'dl_stat', { mode, msg, at: Date.now(), account: old?.account, username: old?.username, tot: old?.tot });
}

export default async function (ctx) {
  const cfg = readEnv(ctx);
  if (cfg.mode === 'off') { status(ctx, 'off', '已停用'); return; }

  let jwt = cfg.jwtManual;
  let src = 'manual';
  if (!jwt) { jwt = ctx.storage.get('dl_jwt') || ''; src = 'capture'; }
  if (!jwt && cfg.user && cfg.pass) {
    // 账号密码登录：POST /2017-06-30/login，响应头 jwt 即 token（无需 MITM）
    try {
      const r = await api(ctx, '', 'POST', 'https://www.duolingo.com/2017-06-30/login', {
        identifier: cfg.user, password: cfg.pass,
      });
      const tk = r.headers && r.headers.get ? (r.headers.get('jwt') || '') : '';
      if (r.status === 200 && tk) {
        jwt = tk; src = 'login';
        ctx.storage.set('dl_jwt', tk); ctx.storage.set('dl_jwt_at', String(Date.now()));
      } else {
        status(ctx, cfg.mode, '账密登录失败 HTTP ' + r.status + '：检查 DL_USER/DL_PASS');
        return;
      }
    } catch (e) {
      status(ctx, cfg.mode, '登录请求异常');
      return;
    }
  }
  if (!jwt) { status(ctx, cfg.mode, !cfg.user || !cfg.pass ? '未登录：在模块设置填 DL_USER 和 DL_PASS' : '登录未返回 token：核对账号密码'); return; }

  const payload = jwtPayload(jwt);
  if (!payload || !payload.sub) { status(ctx, cfg.mode, 'JWT 解析失败，检查 token'); return; }
  const sub = payload.sub;

  let user;
  try { user = await getUser(ctx, jwt, sub); }
  catch (e) {
    status(ctx, cfg.mode, /HTTP 401\b/.test(e.message) ? '登录失效 HTTP 401' : '用户信息读取失败');
    return;
  }

  const run = { mode: cfg.mode, gained: 0, at: Date.now(), msg: '' };
  let con429 = 0, fbErr = 0, useStory = true;

  const doXp = async (rounds) => {
    let got = 0;
    for (let i = 0; i < rounds; i++) {
      if (useStory) {
        try {
          got += await xpStory(ctx, jwt, user.fromLanguage, user.learningLanguage);
          con429 = 0; fbErr = 0;
        } catch (e) {
          if (e.status === 429 && ++con429 < MAX_CONSEC_429) { await sleep(cfg.delay * 2); i--; continue; }
          useStory = false;
          continue;
        }
      } else {
        const x = await xpUnitTest(ctx, jwt, sub, user);
        if (x > 0) { got += x; fbErr = 0; }
        else if (++fbErr >= MAX_FALLBACK_ERR) break;
      }
      await sleep(cfg.delay);
    }
    return got;
  };

  try {
    if (cfg.mode === 'xp' || cfg.mode === 'mixed') {
      run.gained += await doXp(cfg.xpPerRun);
    }
    if (cfg.mode === 'gems' || cfg.mode === 'mixed') {
      const g = await farmGems(ctx, jwt, sub, user, 20000);
      run.gems = g.gemsNow;
      run.gained += g.gained * 0; // 宝石单独计
      run.gemsGained = g.gained;
    }
    if (cfg.mode === 'streak' || cfg.mode === 'mixed') {
      run.streakSaved = await farmStreak(ctx, jwt, sub, user, cfg.streakPerRun);
      run.gained += 0;
    }
  } catch (e) {
    run.msg = '任务中断';
  }

  // 汇总入库
  const fin = await api(ctx, jwt, 'GET', `https://www.duolingo.com/2017-06-30/users/${sub}?fields=streak,totalXp,gems`).catch(() => ({ status: 0, json: null }));
  const me = fin.status === 200 && fin.json || {};
  const account = String(sub);
  const tot = totals(jget(ctx, 'dl_stat'), account, run, user.username);
  jset(ctx, 'dl_stat', {
    mode: cfg.mode, account, tot,
    msg: run.msg || (Number.isFinite(me.totalXp) ? '' : '统计未同步'),
    gained: count(run.gained), gemsGained: count(run.gemsGained), streakSaved: count(run.streakSaved),
    xp: me.totalXp ?? null, gems: me.gems ?? run.gems ?? null, streak: me.streak ?? null,
    at: Date.now(),
  });
}
