/* /api/login —— GitHub OAuth 第一步：校验 client_id、挑出白名单内的站点域名、跳去 GitHub。
 *
 * 环境变量（Vercel → Settings → Environment Variables）：
 *   GITHUB_CLIENT_ID      OAuth App 的 Client ID（公开）
 *   GITHUB_CLIENT_SECRET  OAuth App 的 Client Secret（敏感，只在服务端用）
 *   SITE_ORIGIN           允许登录的站点域名，英文逗号分隔，不带路径、不带结尾斜杠
 *                         例：https://loopzlx.vercel.app,https://*.vercel.app,http://localhost:8080
 *                         支持 * 通配，只匹配一层子域
 *   OAUTH_BASE            本服务的对外地址，用来拼 redirect_uri，默认取请求的 host
 *                         固定写死它，预览域名上点登录也能回到同一个 callback（GitHub 只认一个回调地址）。
 */
const GH = 'https://github.com';
const { randomUUID } = require('crypto');

const allowed = () => String(process.env.SITE_ORIGIN || '')
  .split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);

const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
// 白名单条目支持通配：https://*.vercel.app 匹配单层子域（预览域名都是单层 label）
const matches = (entry, site) => {
  if (entry === site) return true;
  if (entry.indexOf('*') < 0) return false;
  try { return new RegExp('^' + esc(entry).replace(/\*/g, '[^.]+') + '$').test(site); } catch (e) { return false; }
};

const pickSite = (want) => {
  const list = allowed();
  const w = String(want || '').trim().replace(/\/+$/, '');
  if (!w) return list[0] || '';
  const hit = list.filter((e) => matches(e, w))[0];
  return hit ? w : (list.filter((e) => e.indexOf('*') < 0)[0] || list[0] || '');
};

const cookie = (name, value, maxAge) =>
  `${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;

module.exports = async (req, res) => {
  const cid = process.env.GITHUB_CLIENT_ID || '';
  const u = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const want = u.searchParams.get('origin') || '';
  const got = u.searchParams.get('client_id') || '';

  if (!cid) {
    console.log('[lzx-oauth] login missing GITHUB_CLIENT_ID');
    return res.status(500).send('missing GITHUB_CLIENT_ID');
  }
  if (got !== cid) {
    console.log('[lzx-oauth] login bad client_id ' + JSON.stringify({ got: got.slice(0, 8) + '…', want: cid.slice(0, 8) + '…' }));
    return res.status(400).send('bad client_id');
  }

  const site = pickSite(want);
  if (!site) {
    console.log('[lzx-oauth] login missing SITE_ORIGIN');
    return res.status(500).send('missing SITE_ORIGIN');
  }

  const base = (process.env.OAUTH_BASE || `https://${req.headers.host || ''}`).replace(/\/+$/, '');
  const state = randomUUID();
  const redirectUri = base + '/api/callback';
  const loc = `${GH}/login/oauth/authorize`
    + `?client_id=${encodeURIComponent(cid)}`
    + '&scope=public_repo'
    + `&state=${state}`
    + `&redirect_uri=${encodeURIComponent(redirectUri)}`;

  console.log('[lzx-oauth] login ' + JSON.stringify({
    want, site, base, redirectUri, origins: allowed().length,
  }));

  res.setHeader('Set-Cookie', [
    cookie('lzx_state', state, 600),
    cookie('lzx_site', encodeURIComponent(site), 600),
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 302;
  res.setHeader('Location', loc);
  res.end();
};