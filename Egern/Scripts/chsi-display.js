export default async function (ctx) {
  const fields = ['xjzt', 'xz', 'rxrq', 'byrq', 'yxmc'];
  const values = Object.fromEntries(fields.map(k => [k, (ctx.env[k] || '').trim()]));
  if (!Object.values(values).some(Boolean) || !ctx.response.body) return;
  const src = await ctx.response.text();
  const body = src.replace(/"(rxrq|byrq)":"(?:\\u[0-9a-fA-F]{4}\\u[0-9a-fA-F]{4}){11}"|"(xjzt|xz|yxmc)":"[^"]*"/g,
    (original, dateKey, textKey) => {
      const key = dateKey || textKey;
      return values[key] ? '"' + key + '":' + JSON.stringify(values[key]) : original;
    });
  if (body !== src) return { body };
}
