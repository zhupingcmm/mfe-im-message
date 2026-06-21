# 05 · 落地路线

客户端阶段跟随服务端 [05-roadmap](../../ms-im-message/docs/05-roadmap.md) 的 P0~P3 能力推进。本期只交付 **CP0（网页端）**。

## CP0 · 网页端单聊文本闭环 ✅ 本期

对齐服务端 P0。范围见 [01-overview](01-overview.md) / [04-web-design](04-web-design.md)。

交付物：
- `packages/im-core`：端无关核心（login / WS / 协议 / ImClient）
- `apps/web`：React 网页端，登录 + 单聊收发 + 在线面板
- Vite dev proxy 联调配置

退出标准：[04-web-design](04-web-design.md) §8 验收全过。

## CP1 · 网页端富化（跟随服务端 P1）

- 离线消息拉取与多端漫游同步（全量 + 增量 seq）
- 富媒体：图片 / 文件 / 语音（依赖 `im-media` 预签名上传）
- 已读回执 UI
- 在线状态 / 输入中提示
- WS 自动重连 + 断线补偿（按 seq 拉缺失）

## CP2 · 群聊（跟随服务端 P2）

- 群会话、成员列表、群消息收发
- 会话列表、未读汇总、置顶 / 免打扰

## CP3 · 多端与规模化（跟随服务端 P3）

- 启动 `apps/mobile`（RN/原生）、`apps/desktop`（Electron/Tauri），复用 `im-core`
- 接入 api-gateway 统一鉴权、`wss://`、离线推送角标
- 性能：虚拟列表、消息分页、连接保活策略

## 阶段与服务端对应关系

| 客户端阶段 | 服务端阶段 | 关键依赖 |
|---|---|---|
| CP0 | P0 | im-user / im-connect / im-message |
| CP1 | P1 | im-media / 离线存储 / 已读 / presence |
| CP2 | P2 | im-group / im-conversation |
| CP3 | P3 | api-gateway / im-push / 分库分表 |
