# 04 · 网页端设计

## 1. 页面结构

P0 单页应用，登录后进入聊天主界面：

```
┌──────────────────────────────────────────────┐
│  顶栏：当前用户(nickname/userId) · 连接状态灯 · 登出 │
├───────────────┬──────────────────────────────┤
│ 会话/联系人列表 │  消息区（按会话滚动列表）        │
│  - bob(1002)  │   ┌────────────────────────┐  │
│  - ...        │   │ 对方气泡 / 我方气泡       │  │
│  在线面板(调试) │   │ ...                      │  │
│  - 刷新在线    │   └────────────────────────┘  │
│               │  输入框 [____________] [发送]   │
└───────────────┴──────────────────────────────┘
```

未登录时只显示登录卡片（用户名 / 密码 / 登录）。

## 2. 组件拆分

| 组件 | 职责 |
|---|---|
| `LoginPanel` | 用户名/密码输入，调 `login` → `connect` |
| `AppHeader` | 当前用户、连接状态灯（connecting/online/offline）、登出 |
| `ConversationList` | 会话/联系人列表，选中切换当前会话；P0 简单到只列出对端 userId |
| `MessageList` | 当前会话消息流，区分我方/对方气泡，显示发送状态（发送中/已送达/失败） |
| `MessageInput` | 输入 + 发送，回车发送 |
| `OnlinePanel` | 调试：拉 `/sessions` 展示在线连接 |
| `StatusToast` | 错误码 / ERROR 帧的轻提示 |

## 3. 状态管理（Zustand）

```ts
interface ImState {
  // 鉴权 & 连接
  me: { userId: number; nickname: string } | null;
  status: 'idle' | 'connecting' | 'online' | 'offline';

  // 会话与消息
  currentPeerId: number | null;
  conversations: Record<number, Conversation>;  // key=对端 userId
  // Conversation.messages: Message[]

  // 调试
  onlineSessions: SessionView[];

  // actions
  login(username, password): Promise<void>;
  connect(token): void;
  logout(): void;
  selectPeer(userId): void;
  sendText(content): void;
  refreshOnline(): Promise<void>;
}
```

`Message` 本地模型：

```ts
interface Message {
  clientMsgId?: string;        // 我方发出的才有
  msgId?: number;              // 服务端回填
  seq?: number;
  from: number;
  to: number;
  content: string;
  createdAt?: number;
  mine: boolean;
  state: 'sending' | 'sent' | 'failed' | 'received';
}
```

## 4. 连接与事件绑定

store 在初始化时创建一个 `ImClient` 单例，注入浏览器 `fetch` / `WebSocket`，并订阅事件，把帧映射到状态变更：

| ImClient 事件 | store 行为 |
|---|---|
| `status: connecting/online/offline` | 更新 `status`，驱动状态灯 |
| `ack {clientMsgId,msgId,seq,code}` | 按 `clientMsgId` 找到本地消息：`code===0` → `state='sent'` 回填 msgId/seq；否则 `state='failed'` |
| `message {from,content,...}` | 入 `conversations[from]`，`state='received'`；非当前会话标记未读 |
| `error {code,msg}` | `StatusToast` 提示；`40102` 特化文案；`40100` 触发回登录页 |

## 5. 发送流程（乐观更新）

1. 用户点发送 → store 生成 `clientMsgId`，立即往当前会话 push 一条 `state='sending'` 的我方消息（乐观渲染）。
2. 调 `client.send(to, content)` 发 `SEND` 帧。
3. 收到 `SEND_ACK`：按 `clientMsgId` 命中 →  成功回填 `msgId/seq` 置 `sent`；失败置 `failed`（UI 给重发按钮）。

## 6. 连接生命周期与边界

- **断线**：WS `close` → `status='offline'`；P0 不做自动重连（保持简单），UI 显示「已断开，点击重连」。重连后需重新发 `LOGIN` 帧。
- **重复登录(40102)**：明确提示，不自动顶号（与服务端策略一致：保留原会话）。
- **token 失效(40100)**：服务端会关连接，客户端清空鉴权状态回到登录页。
- **页面刷新**：P0 不持久化 token（避免安全问题），刷新后需重新登录。后续可评估存 `sessionStorage`。

## 7. 安全说明

- 本期为本地联调，HTTP 经 dev proxy，WS 明文 `ws://`。**生产需切换 `wss://` 并启用鉴权网关**。
- token 仅存在内存（store），不落 `localStorage`，降低 XSS 窃取面。
- 不在前端记录或回显 token 明文（日志只打 userId）。

## 8. 验收标准（对齐服务端 P0）

- [ ] alice / bob 两个浏览器标签分别登录成功（连接状态灯转 online）
- [ ] alice 发给 bob，alice 侧消息从「发送中」变「已送达」并显示 seq
- [ ] bob 侧实时收到该消息
- [ ] 重复登录同一账号能看到 40102 提示
- [ ] 在线面板能列出当前两个连接
