export default async function (ctx) {
  const fields = ['xjzt', 'xz', 'rxrq', 'byrq', 'yxmc'];
  const values = Object.fromEntries(fields.map(k => [k, (ctx.env[k] || '').trim()]));
  if (!Object.values(values).some(Boolean) || !ctx.response.body) return;
  const type = ctx.response.headers.get('content-type') || '';
  if (type && !/json|text\/|javascript/i.test(type)) return;
  const src = await ctx.response.text();
  const body = src.replace(/("(xjzt|xz|rxrq|byrq|yxmc)"\s*:\s*)"(?:[^"\\]|\\.)*"/g,
    (original, prefix, key) => values[key] ? prefix + JSON.stringify(values[key]).replace(/</g, '\\u003c') : original);
  if (body !== src) return { body };
}
