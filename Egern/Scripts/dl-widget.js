/* duolingo-widget.js — Egern generic 小组件
 * 展示：token 状态 / 模式 / 现值（XP·宝石·连胜）/ 本次 cron 收益 / 累计收益。
 * 只读展示，数据由 duolingo-farm.js（cron）写入 storage，键与注释对齐。
 */

const dyn = (l, d) => ({ light: l, dark: d });
const C = {
  ink: dyn('#1C2B1E', '#EAF5EA'),
  sub: dyn('#5F7160', '#9DB69F'),
  dim: dyn('#8A9A8B', '#7C907E'),
  bg1: dyn('#FFFFFF', '#0E1912'),
  bg2: dyn('#EAF6EC', '#0B1410'),
  green: dyn('#12885A', '#5CD69B'),
  greenBg: dyn('#E2F5E9', '#12301F'),
  gold: dyn('#B07808', '#FFD166'),
  red: dyn('#D03A3A', '#FF8B72'),
  blue: dyn('#1C64D8', '#7FB2FF'),
};

function T(text, o) {
  o = o || {};
  const font = { size: o.size == null ? 11 : o.size };
  if (o.weight) font.weight = o.weight;
  if (o.mono) font.family = 'Menlo';
  const n = { type: 'text', text: String(text == null ? '' : text), font, maxLines: o.lines == null ? 1 : o.lines };
  if (o.color) n.textColor = o.color;
  return n;
}
function SP(h) { return { type: 'spacer', length: h || 4 }; }
function row(children, gap) { return { type: 'stack', direction: 'row', gap: gap == null ? 4 : gap, children: children.filter(Boolean) }; }
function col(children, gap) { return { type: 'stack', direction: 'column', gap: gap == null ? 3 : gap, children: children.filter(Boolean) }; }

function bg() {
  return {
    type: 'linear',
    colors: [C.bg1, C.bg2],
    stops: [0, 1],
    startPoint: { x: 0, y: 0 },
    endPoint: { x: 1, y: 1 },
  };
}

const jget = (ctx, k) => { try { const v = ctx.storage.get(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const sget = (ctx, k) => { try { return ctx.storage.get(k) || ''; } catch { return ''; } };

function fmtNum(n) { return typeof n === 'number' ? n.toLocaleString('en-US') : '—'; }
function ago(ts) {
  if (!ts) return '';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟前';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' 小时前';
  return Math.round(h / 24) + ' 天前';
}

function chip(text, color, bgColor) {
  return {
    type: 'stack', direction: 'row', padding: [1, 6, 1, 6], cornerRadius: 6,
    backgroundColor: bgColor,
    children: [T(text, { size: 9, color, weight: 'semibold' })],
  };
}

function modeInfo(mode) {
  const map = {
    off: ['已停用', C.dim, dyn('#EEF1EE', '#1C2822')],
    xp: ['刷 XP', C.green, C.greenBg],
    gems: ['刷宝石', C.gold, dyn('#FFF4D6', '#33280C')],
    streak: ['补连胜', C.red, dyn('#FFE7E2', '#33201C')],
    mixed: ['混合刷', C.blue, dyn('#E3EDFC', '#152742')],
  };
  return typeof mode === 'string' && Object.prototype.hasOwnProperty.call(map,mode) ? map[mode] : map.off;
}

function statCell(label, value, color) {
  return col([T(value, { size: 15, weight: 'bold', color: color || C.ink }), T(label, { size: 8.5, color: C.dim })], 1);
}

function buildWidget(ctx, size) {
  const jwt = sget(ctx, 'dl_jwt');
  const jwtAt = jwt && parseInt(sget(ctx, 'dl_jwt_at') || '0', 10) || null;
  const stat = jget(ctx, 'dl_stat') || {};
  const tot = stat.tot || {};
  const [modeLabel, modeColor, modeBg] = modeInfo(stat.mode);

  const head = row([
    T('🦉 Duolingo', { size: 13, weight: 'bold', color: C.ink }),
    SP(0),
    chip(modeLabel, modeColor, modeBg),
  ], 6);

  let jwtLine;
  if (jwt) jwtLine = chip('Token 就绪' + (jwtAt ? ' · ' + ago(jwtAt) : ''), C.green, C.greenBg);
  else if (stat.msg && /登录/.test(stat.msg)) jwtLine = chip(stat.msg, C.red, dyn('#FFE7E2', '#33201C'));
  else jwtLine = chip('等定时任务登录（填好 DL_USER/DL_PASS 即可）', C.gold, dyn('#FFF4D6', '#33280C'));

  const body = row([
    statCell('总 XP', fmtNum(stat.xp), C.green),
    statCell('宝石', fmtNum(stat.gems), C.gold),
    statCell('连胜', stat.streak != null ? stat.streak + ' 天' : '—', C.red),
  ], 14);

  const gain = row([
    T('本次 ' + (stat.gained ? '+' + fmtNum(stat.gained) : '0') + ' XP' +
      (stat.gemsGained ? ' · +' + fmtNum(stat.gemsGained) + ' 宝石' : '') +
      (stat.streakSaved ? ' · +' + stat.streakSaved + ' 天' : ''),
      { size: 10, color: C.sub }),
  ]);

  const total = size !== 'small' && row([
    T('累计 +' + fmtNum(tot.xp || 0) + ' XP · +' + fmtNum(tot.gems || 0) + ' 宝石 · +' + fmtNum(tot.streak || 0) + ' 天',
      { size: 9.5, color: C.dim }),
  ]);

  const msg = size !== 'small' && stat.msg ? T(stat.msg, { size: 9.5, color: C.sub, lines: 2 }) : null;
  const when = stat.at ? T(ago(stat.at) + '运行', { size: 9, color: C.dim }) : null;

  const children = [head, jwtLine, SP(2), body, gain];
  if (size !== 'small') {
    children.push(total, SP(1));
    if (msg) children.push(msg);
    else if (when) children.push(when);
  } else if (when) {
    children.push(when);
  }

  return {
    type: 'widget',
    padding: [10, 14, 8, 14],
    gap: 4,
    backgroundGradient: bg(),
    refreshAfter: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    children: children.filter(Boolean),
  };
}

export default async function (ctx) {
  const family = String((ctx && ctx.widgetFamily) || 'systemMedium');
  const size = /small/i.test(family) ? 'small' : /large/i.test(family) ? 'large' : 'medium';
  return buildWidget(ctx, size);
}
