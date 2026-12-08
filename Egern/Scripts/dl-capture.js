/* duolingo-capture.js — Egern http_request 脚本
 * 从 Duolingo App / 网页发出的请求头里捕获 Bearer JWT，存入 ctx.storage（键 dl_jwt）。
 * 不改写、不拦截请求；返回 undefined 让请求照常放行。
 */

export default async function (ctx) {
  try {
    const req = ctx && ctx.request;
    if (!req) return {};
    const auth = req.headers && req.headers.get ? req.headers.get('authorization') : null;
    let jwt = '';
    if (auth && /^Bearer\s+/i.test(auth)) jwt = auth.replace(/^Bearer\s+/i, '').trim();
    if (!jwt) {
      // 兜底：部分端点把 token 放在 cookie 里
      const cookie = req.headers && req.headers.get ? req.headers.get('cookie') : null;
      if (cookie) {
        const m = /(?:^|;\s*)jwt_token=([^;]+)/.exec(cookie);
        if (m) jwt = m[1].trim();
      }
    }
    if (!jwt || jwt.length < 40) return {};
    if (ctx.storage.get('dl_jwt') !== jwt) {
      ctx.storage.set('dl_jwt', jwt);
      ctx.storage.set('dl_jwt_at', String(Date.now()));
    }
  } catch (e) {
    // 静默：捕获失败不影响正常请求
  }
  return {}; // 空改动 → 请求原样放行
}
