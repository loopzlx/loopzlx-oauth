# loopzlx-oauth

LOOPZLX 站点的 GitHub OAuth 换 token 服务，跑在 Vercel Functions 上。前端（`js/app/oauth.js`）只负责开弹窗，Client Secret 只存在这里的环境变量里。

## 端点

| 路径 | 作用 |
|---|---|
| `GET /api/login?client_id=…&origin=…` | 校验 client_id，挑出白名单内的站点域名写进 `lzx_site` cookie，302 去 GitHub |
| `GET /api/callback?code=…&state=…` | 校验 state，用 code 换 token，把 token `postMessage` 给白名单里的那个域名，然后关窗 |

多域名靠 `SITE_ORIGIN` 逗号分隔；`?origin=` 不在白名单时退回列表第一个，不会跳去未知域名。

## 环境变量

| 变量 | 示例 | 说明 |
|---|---|---|
| `GITHUB_CLIENT_ID` | `Ov23liBhopuAUnpJa6hW` | 公开 |
| `GITHUB_CLIENT_SECRET` | `••••` | 只放这里，别提交 |
| `SITE_ORIGIN` | `https://loopzlx.vercel.app,https://loopzlx-git-xxx.vercel.app,http://localhost:8080` | 允许登录的站点域名，英文逗号分隔，不带结尾 `/` |
| `OAUTH_BASE` | `https://<本项目域名>` | 拼 `redirect_uri` 用；固定写死，预览域名点登录也能回到同一个 callback |

## 部署

1. Vercel → Add New → Project → 选这个仓库 → 直接 Deploy（无需构建命令，`api/` 自动识别）。
2. 加完上面 4 个环境变量后 Redeploy。
3. GitHub → Settings → Developer settings → OAuth Apps → 把该 App 的 **Authorization callback URL** 改成 `https://<本项目域名>/api/callback`。
4. 站点 `blog/data/config.json` 的 `comments.oauth.proxy` 指向 `https://<本项目域名>/api`，并确认页面 CSP 的 `connect-src` 里有这个域名。

## 验证

```bash
curl -si "https://<本项目域名>/api/login?client_id=$GITHUB_CLIENT_ID&origin=https://loopzlx.vercel.app" | grep -iE "^(HTTP|location|set-cookie)"
curl -si "https://<本项目域名>/api/callback?state=x&code=y" | head -1   # 期望 400 state mismatch
```

## 备注

- 若仓库里加了 `package.json` 且写了 `"type": "module"`，把两个文件改成 `.cjs`，或把 `module.exports` 换成 `export default async function handler`。
- 申请的 scope 是 `public_repo`，比 fine-grained token 宽，只用于评论/留言/排行榜写操作。

## 状态

Git 已接入 Vercel 项目 `loopzlx-oauth`，`main` 每次推送自动部署；`SITE_ORIGIN` 支持 `https://*.vercel.app` 通配。
- 白名单同时包含 `https://loopzlx.github.io`（GitHub Pages 访问入口），避免回调把 token postMessage 给错误域名。
