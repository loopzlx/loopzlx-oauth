/* /api/callback —— GitHub 回跳：核对 state、用 code 换 token、把 token postMessage 给白名单里的那个域名。
 * token 只出现在这次响应里，不写日志、不落库；页面带 no-store 与 no-referrer。
 * 任何失败都会 postMessage 一个 { type, token:'', error } 回去，前端据此显示中文原因。
 */
const GH = 'https://github.com';

const allowed = () => String(process.env.SITE_ORIGIN || '')
  .split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);

const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
// 白名单条目支持通配：https://*.vercel.app 匹配单层子域（预览域名都是单层 label）
const matches = (entry, site) => {
  if (entry === site) return true;
  if (entry.indexOf('*') < 0) return false;
  try { return new RegExp('^' + esc(entry).replace(/\*/g, '[^.]+') + '$').test(site); } catch (e) { return false; }
};

const readCookie = (req, name) => {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? m[1] : '';
};

const enc = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

module.exports = async (req, res) => {
  const u = new URL(req.url, `https://${req.headers.host || 'localhost'}`);
  const clear = [
    'lzx_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
    'lzx_site=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0',
  ];

  const list = allowed();
  const site = decodeURIComponent(readCookie(req, 'lzx_site') || '');
  const target = site && list.some((e) => matches(e, site))
    ? site
    : (list.filter((e) => e.indexOf('*') < 0)[0] || list[0] || '');

  const stateCookie = readCookie(req, 'lzx_state');
  const stateParam = u.searchParams.get('state') || '';
  const stateOk = !!(stateCookie && stateParam && stateCookie === stateParam);
  const code = u.searchParams.get('code') || '';

  let token = '', error = '';

  if (!stateOk) {
    error = 'state';
  } else if (u.searchParams.get('error')) {
    error = u.searchParams.get('error');
  } else if (!code) {
    error = 'no_code';
  } else {
    const r = await fetch(`${GH}/login/oauth/access_token`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code: code,
        redirect_uri: (process.env.OAUTH_BASE || `https://${req.headers.host}`).replace(/\/+$/, '') + '/api/callback',
      }),
    });
    const j = await r.json().catch(() => ({}));
    token = j.access_token || '';
    error = j.error || (token ? '' : 'no_token');
    if (error && j.error_description) error += ':' + String(j.error_description).slice(0, 80);
  }

  // 只打「结果」，不打 token 本身；用来在 Vercel Runtime Logs 里定位失败环节
  console.log('[lzx-oauth] callback ' + JSON.stringify({
    stateOk, hadCookie: !!stateCookie, site: target, code: !!code,
    token: token ? 'yes' : 'no', error: error || '', origins: list.length,
  }));

  const msg = { type: 'lzx-blog-oauth', token, error };
  const html = `<!doctype html><meta charset="utf-8"><title>登录完成</title>
<body style="font:14px/1.6 system-ui,sans-serif;padding:24px;background:#0d1117;color:#c9d1d9">
${token ? '登录成功，窗口即将关闭…' : '登录未完成：' + error}
<script>
  try { if (window.opener) window.opener.postMessage(${enc(msg)}, ${enc(target)}); } catch (e) {}
  setTimeout(function () { try { window.close(); } catch (e) {} }, 400);
</script>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Set-Cookie', clear);
  res.status(200).send(html);
};