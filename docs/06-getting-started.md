# 06 · 运行指南

网页端本地启动与联调步骤。

## 前置

- Node 18+（已验证 22）
- pnpm 9+（已验证 10）
- **服务端 ms-im-message 已按 [P0 运行指南](../../ms-im-message/docs/P0-getting-started.md) 起好**：im-user(8081)、im-message(8082)、im-connect(8083 HTTP / 8091 WS)

## 安装

在仓库根目录：

```bash
pnpm install
```

## 启动网页端（dev）

```bash
pnpm dev            # = pnpm --filter @im/web dev
```

打开 `http://localhost:5173/`。

> dev/build 直接引用 `packages/im-core/src`（Vite alias + TS paths），**无需先单独构建 im-core**。

## 联调（两端互发）

参考服务端演示账号 alice(1001) / bob(1002)，密码均 `123456`。

1. 开两个浏览器标签页，都打开 `http://localhost:5173/`。
2. 标签 A 用 `alice` 登录，标签 B 用 `bob` 登录（连接状态灯转为「已连接」）。
3. A 在左侧「对方 userId」输入 `1002` → 开始，发消息；A 侧消息从「发送中」变「✓ 已送达」并显示 msgId/seq。
4. B 侧实时收到消息（B 若未选中与 1001 的会话，会显示未读角标）。
5. 「在线会话（调试）」点刷新，可看到当前两个连接。

## 请求走向

| 请求 | 浏览器请求 | 经 Vite proxy 转发到 |
|---|---|---|
| 登录 | `POST /api/user/auth/login` | `im-user` `http://localhost:8081/auth/login` |
| 在线会话 | `GET /api/connect/sessions` | `im-connect` `http://localhost:8083/sessions` |
| 长连接 | `ws://localhost:8091/ws` | 直连（不经 proxy） |

WS 地址可用环境变量覆盖：在 `apps/web` 下建 `.env.local`，写 `VITE_WS_URL=ws://其他地址/ws`。

## 常用脚本

```bash
pnpm dev           # 启动网页端 dev server
pnpm build         # 构建 im-core + 网页端产物（apps/web/dist）
pnpm typecheck     # 全仓库类型检查
pnpm build:core    # 仅构建 im-core（供独立消费 dist 时）
```

## 常见问题

- **`Failed to resolve entry for package "@im/core"`**：旧问题，现已通过 Vite alias 指向源码解决；若仍出现，确认 `apps/web/vite.config.ts` 的 alias 与 `tsconfig.json` 的 `paths` 都指向 `packages/im-core/src/index.ts`。
- **登录失败 / 跨域**：确认服务端三服务在线，且 HTTP 走的是 `/api/user`、`/api/connect` 代理前缀（不要直连 8081/8083，im-connect 未配 CORS）。
- **重复登录提示 40102**：同一账号已在别处在线；先在原标签登出再登。
