# 02 · 架构与工程结构

## 1. 设计原则

- **端无关核心**：登录、WS 连接、协议编解码、消息收发逻辑与任何 UI / 平台 API 解耦，沉淀为 `im-core`。三端共享，差异只在「传输适配」和「UI 层」。
- **本期只落网页端**：`apps/web` 是唯一实现的应用，但 `im-core` 的接口设计要让移动端、桌面端能直接复用。
- **传输可替换**：浏览器用原生 `WebSocket` + `fetch`；将来 RN / Electron 若需替换，只换注入的传输实现，核心逻辑不动。

## 2. 目录结构（pnpm monorepo）

```
mfe-im-message/
├─ pnpm-workspace.yaml
├─ package.json                  # 根：脚本编排
├─ docs/                         # 设计文档（本目录）
├─ packages/
│  └─ im-core/                   # 端无关核心（TS，无 DOM 依赖）
│     ├─ src/
│     │  ├─ types.ts             # 领域类型：User / Message / 帧类型
│     │  ├─ protocol.ts          # WS 帧的编解码与类型守卫
│     │  ├─ http.ts              # 登录、会话查询（注入 fetch）
│     │  ├─ transport.ts         # Transport 接口（注入 WebSocket）
│     │  ├─ client.ts            # ImClient：状态机 + 事件，编排上面所有
│     │  └─ index.ts
│     └─ package.json
└─ apps/
   └─ web/                       # 网页端（Vite + React + TS）
      ├─ src/
      │  ├─ api/                 # 注入浏览器 fetch/WebSocket，实例化 ImClient
      │  ├─ store/               # 连接/会话/消息状态（Zustand）
      │  ├─ components/          # 登录、聊天窗、消息列表、在线面板
      │  ├─ App.tsx
      │  └─ main.tsx
      ├─ vite.config.ts          # dev proxy → im-user / im-connect
      └─ package.json
```

> 移动端、桌面端将来作为 `apps/mobile`、`apps/desktop` 加入，复用 `packages/im-core`。本期不创建。

## 3. 分层

```
┌─────────────────────────────────────────┐
│  apps/web  (React UI + Zustand store)    │  ← 平台相关：DOM、渲染、浏览器 API
├─────────────────────────────────────────┤
│  im-core  ImClient                       │  ← 端无关：状态机、事件分发
│   ├─ http      (注入 fetch)              │
│   ├─ transport (注入 WebSocket)          │
│   └─ protocol  (纯函数编解码)            │
└─────────────────────────────────────────┘
```

`im-core` 通过**依赖注入**拿到 `fetch` 和 `WebSocket` 构造器，自身不直接引用全局对象，从而保持端无关、可测试。

## 4. ImClient 接口草案

```ts
interface ImClientOptions {
  userApiBase: string;          // im-user，默认走 dev proxy: ''
  connectApiBase: string;       // im-connect HTTP
  wsUrl: string;                // ws://localhost:8091/ws
  fetchFn?: typeof fetch;       // 注入；默认全局 fetch
  wsFactory?: (url: string) => WebSocket; // 注入；默认 new WebSocket
}

class ImClient {
  // HTTP
  login(username, password): Promise<LoginResult>;   // 拿 token + userId
  listOnline(): Promise<SessionView[]>;

  // 连接生命周期
  connect(token): void;          // 建 WS，open 后发 LOGIN 帧
  logout(): void;                // 发 LOGOUT 帧
  disconnect(): void;

  // 业务
  send(to: number, content: string): string;  // 返回 clientMsgId

  // 事件（供 UI 订阅）
  on('status', cb);              // connecting/online/offline
  on('message', cb);             // 收到 MESSAGE
  on('ack', cb);                 // SEND_ACK
  on('error', cb);               // ERROR 帧
}
```

## 5. 技术选型

| 关注点 | 选型 | 理由 |
|---|---|---|
| 构建 | Vite | 启动快、HMR 好，适合实时调试 |
| 框架 | React 18 + TS | 团队已有 React 经验，类型保障协议契约 |
| 状态 | Zustand | 轻量，适合管理连接状态与消息流，避免 Redux 模板代码 |
| 包管理 | pnpm workspace | monorepo 共享 `im-core`，依赖隔离 |
| 跨域 | Vite dev proxy | `im-connect`(8083) 无 CORS 配置，统一走代理规避 |

## 6. 跨域处理

- `im-user`(8081) 已放开 CORS；`im-connect`(8083, `/sessions`) **未配置 CORS**。
- 网页端 HTTP 请求**统一走 Vite dev proxy**（如 `/api/user/*` → 8081，`/api/connect/*` → 8083），浏览器只对同源发请求，绕开 CORS 差异。
- WebSocket 不受 CORS 限制，直连 `ws://localhost:8091/ws`。
