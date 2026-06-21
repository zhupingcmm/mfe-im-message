/**
 * 领域类型与协议帧类型。字段对齐服务端 P0 实际实现，见 docs/03-protocol.md。
 */

/** 统一 HTTP 响应包络 Result<T> */
export interface Result<T> {
  code: number;
  msg?: string;
  data?: T;
}

/** 登录成功返回 */
export interface LoginData {
  userId: number;
  username: string;
  nickname: string;
  token: string;
}

/** 在线会话视图（im-connect /sessions） */
export interface SessionView {
  userId: number;
  channelId: string;
  remoteAddress: string;
  active: boolean;
}

/** 用户公开信息（im-user /users?ids=） */
export interface UserBrief {
  id: number;
  username: string;
  nickname: string;
  avatar?: string;
}

/** 在线状态（im-connect /presence?ids=） */
export interface PresenceView {
  userId: number;
  online: boolean;
}

/** 会话列表项（im-message /conversations?userId） */
export interface ConversationView {
  peerId: number;
  conversationId: string;
  lastMsgId: number | null;
  lastSeq: number | null;
  lastContent: string | null;
  lastMsgTime: number | null;
  unreadCount: number;
}

/** 本地消息发送/接收状态 */
export type MessageState = 'sending' | 'sent' | 'failed' | 'received';

/** 客户端本地消息模型 */
export interface Message {
  clientMsgId?: string;
  msgId?: number;
  seq?: number;
  from: number;
  to: number;
  content: string;
  createdAt?: number;
  mine: boolean;
  state: MessageState;
  /** 是否已撤回（历史消息 status=2） */
  recalled?: boolean;
}

/** 历史消息项（im-message /messages/history） */
export interface HistoryMessageView {
  msgId: number;
  seq: number;
  senderId: number;
  type: number;
  content: string;
  createdAt: number;
  /** 1=normal 2=recalled */
  status: number;
}

/** 历史消息分页响应。messages 按 seq 升序（旧→新）。 */
export interface HistoryResponse {
  conversationId: string;
  messages: HistoryMessageView[];
  /** 本页最旧一条的 seq；null 表示无更多 */
  nextCursor: number | null;
  hasMore: boolean;
}

/* ---------- 入站帧（客户端 → 服务端） ---------- */

export interface LoginFrame {
  type: 'LOGIN';
  token: string;
}
export interface LogoutFrame {
  type: 'LOGOUT';
}
export interface SendFrame {
  type: 'SEND';
  clientMsgId: string;
  to: number;
  content: string;
}
export type OutboundFrame = LoginFrame | LogoutFrame | SendFrame;

/* ---------- 出站帧（服务端 → 客户端） ---------- */

export interface LoginAckFrame {
  type: 'LOGIN_ACK';
  code: number;
  userId: number;
}
export interface LogoutAckFrame {
  type: 'LOGOUT_ACK';
  code: number;
  userId: number;
}
export interface SendAckFrame {
  type: 'SEND_ACK';
  code: number;
  clientMsgId: string;
  msgId?: number;
  seq?: number;
  createdAt?: number;
  msg?: string;
}
export interface MessageFrame {
  type: 'MESSAGE';
  msgId: number;
  seq: number;
  conversationId: string;
  from: number;
  to: number;
  content: string;
  createdAt: number;
}
export interface ErrorFrame {
  type: 'ERROR';
  code: number;
  msg: string;
}
export type InboundFrame =
  | LoginAckFrame
  | LogoutAckFrame
  | SendAckFrame
  | MessageFrame
  | ErrorFrame;

/** 连接状态 */
export type ConnectionStatus = 'idle' | 'connecting' | 'online' | 'offline';
