# 03 · 接口契约

本文档锁定网页端与服务端的全部对接点。字段以服务端 P0 实际实现为准（来源：`im-user` `AuthController`、`im-connect` `WebSocketFrameHandler` / `DownlinkConsumer` / `SessionController`）。

## 1. 端点一览

| 用途 | 协议 | 地址 | 经由代理 |
|---|---|---|---|
| 登录 | HTTP POST | `im-user` `http://localhost:8081/auth/login` | `/api/user/auth/login` |
| 在线会话 | HTTP GET | `im-connect` `http://localhost:8083/sessions` | `/api/connect/sessions` |
| 长连接 | WebSocket | `im-connect` `ws://localhost:8091/ws` | 直连（WS 不走代理） |

## 2. 统一响应包络

所有 HTTP 接口返回 `Result<T>`：

```jsonc
{ "code": 0, "msg": "ok", "data": { /* T */ } }
```

`code === 0` 为成功；非 0 时读 `msg` 做提示。

## 3. 登录

**请求** `POST /auth/login`

```json
{ "username": "alice", "password": "123456" }
```

**成功响应**

```json
{
  "code": 0,
  "data": {
    "userId": 1001,
    "username": "alice",
    "nickname": "Alice",
    "token": "<JWT>"
  }
}
```

**失败**：`code=40001`，`msg` 含原因（用户名或密码错误）。

> 演示账号：`alice`(1001) / `bob`(1002)，密码均 `123456`。

## 4. WebSocket 协议（JSON 文本帧）

连接 `ws://localhost:8091/ws`，所有帧为 JSON 文本，靠 `type` 区分。

### 4.1 入站帧（客户端 → 服务端）

| type | 字段 | 说明 |
|---|---|---|
| `LOGIN` | `token` | WS open 后**立即发送**，用登录拿到的 JWT 鉴权 |
| `LOGOUT` | — | 主动登出，保留连接 |
| `SEND` | `clientMsgId`, `to`, `content` | 发单聊文本；`to` 为对方 userId（number），`type` 由服务端固定为 1 |

`clientMsgId` 由客户端生成（如 `c-${Date.now()}-${rand}`），用于和 `SEND_ACK` 对账、做本地乐观更新去重。

### 4.2 出站帧（服务端 → 客户端）

| type | 字段 | 处理 |
|---|---|---|
| `LOGIN_ACK` | `code`, `userId` | 标记连接为 online |
| `LOGOUT_ACK` | `code`, `userId` | 标记 offline |
| `SEND_ACK` | `code`, `clientMsgId`, `msgId`, `seq`, `createdAt` | 按 `clientMsgId` 把本地消息从「发送中」更新为「已送达服务端」，回填 `msgId`/`seq` |
| `MESSAGE` | `msgId`, `seq`, `conversationId`, `from`, `to`, `content`, `createdAt` | 收到对端消息，入对应会话 |
| `ERROR` | `code`, `msg` | 错误提示 |

### 4.3 SEND_ACK 失败语义

`SEND_ACK` 也可能 `code !== 0`（服务端处理失败），此时无 `msgId`，带 `msg`。客户端需据 `code` 把对应 `clientMsgId` 的消息标记为「发送失败」并允许重发。

## 5. 错误码

| code | 含义 | 客户端处理 |
|---|---|---|
| `40000` | 未知帧类型 | 内部错误，记日志 |
| `40001` | 登录失败 | 提示用户名/密码错误 |
| `40100` | 无效 token | 提示重新登录，关闭连接 |
| `40101` | 未登录 | 先发 LOGIN 帧 |
| `40102` | 用户已在线（重复登录） | 提示「该账号已在别处登录」；登出后可重登 |
| `50000` | 服务端发送失败 | 提示稍后重试 |

> 注意：`40100` 会导致服务端 `ctx.close()`，客户端会收到 WS `close` 事件。

## 6. 在线会话查询（调试）

`GET /sessions` → `Result<SessionView[]>`

```json
{ "code": 0, "data": [
  { "userId": 1001, "channelId": "abc123", "remoteAddress": "/127.0.0.1:54321", "active": true }
] }
```

仅反映**该网关实例**当前持有的连接，P0 单实例足够，用于调试面板展示当前在线用户。

## 7. 时序：登录 → 连接 → 收发

```mermaid
sequenceDiagram
    participant Web as 网页端
    participant U as im-user(8081)
    participant C as im-connect(8091 WS)
    participant M as im-message

    Web->>U: POST /auth/login
    U-->>Web: { token, userId }
    Web->>C: WS connect /ws
    C-->>Web: (open)
    Web->>C: LOGIN { token }
    C-->>Web: LOGIN_ACK { userId }
    Web->>C: SEND { clientMsgId, to, content }
    C->>M: Feign send
    M-->>C: { msgId, seq }
    C-->>Web: SEND_ACK { clientMsgId, msgId, seq }
    Note over C,Web: 对端在线时
    C-->>Web: MESSAGE { from, content, seq, ... }
```
