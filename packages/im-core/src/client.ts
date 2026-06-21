/**
 * ImClient：端无关的 IM 客户端核心。
 * 编排 HTTP（登录/会话）与 WS（连接/收发），对外以事件暴露状态变化与帧。
 * 不直接引用任何浏览器全局对象，fetch / 传输均由 options 注入。
 */
import {
  getHistory,
  getPresence,
  getUsers,
  listConversations,
  listOnline,
  login,
  markRead,
  searchUsers,
} from './http.js';
import type { FetchFn } from './http.js';
import { decodeFrame, encodeFrame, newClientMsgId } from './protocol.js';
import type { Transport, TransportFactory } from './transport.js';
import { browserTransportFactory } from './transport.js';
import type {
  ConnectionStatus,
  ConversationView,
  ErrorFrame,
  HistoryResponse,
  LoginData,
  MessageFrame,
  PresenceView,
  SendAckFrame,
  SessionView,
  UserBrief,
} from './types.js';

export interface ImClientOptions {
  /** im-user 基址（走 dev proxy 时传代理前缀） */
  userApiBase: string;
  /** im-connect HTTP 基址 */
  connectApiBase: string;
  /** im-message 基址（历史消息等） */
  messageApiBase: string;
  /** WebSocket 地址，如 ws://localhost:8091/ws */
  wsUrl: string;
  /** 注入 fetch，默认全局 fetch */
  fetchFn?: FetchFn;
  /** 注入传输工厂，默认浏览器 WebSocket */
  transportFactory?: TransportFactory;
}

/** 事件载荷 */
export interface ImEvents {
  status: ConnectionStatus;
  message: MessageFrame;
  ack: SendAckFrame;
  error: ErrorFrame;
}

type Listener<K extends keyof ImEvents> = (payload: ImEvents[K]) => void;

export class ImClient {
  private readonly opts: Required<Pick<ImClientOptions, 'fetchFn' | 'transportFactory'>> &
    ImClientOptions;
  private transport: Transport | null = null;
  private status: ConnectionStatus = 'idle';
  private token: string | null = null;
  private userId: number | null = null;
  private readonly listeners: { [K in keyof ImEvents]: Set<Listener<K>> } = {
    status: new Set(),
    message: new Set(),
    ack: new Set(),
    error: new Set(),
  };

  constructor(options: ImClientOptions) {
    this.opts = {
      fetchFn: options.fetchFn ?? globalThis.fetch.bind(globalThis),
      transportFactory: options.transportFactory ?? browserTransportFactory,
      ...options,
    };
  }

  /* ---------- 事件订阅 ---------- */

  on<K extends keyof ImEvents>(event: K, cb: Listener<K>): () => void {
    this.listeners[event].add(cb as Listener<keyof ImEvents>);
    return () => this.listeners[event].delete(cb as Listener<keyof ImEvents>);
  }

  private emit<K extends keyof ImEvents>(event: K, payload: ImEvents[K]): void {
    for (const cb of this.listeners[event]) (cb as Listener<K>)(payload);
  }

  /* ---------- HTTP ---------- */

  /** 登录拿 token + userId（不自动连接） */
  async login(username: string, password: string): Promise<LoginData> {
    const data = await login(this.opts.userApiBase, username, password, this.opts.fetchFn);
    this.token = data.token;
    this.userId = data.userId;
    return data;
  }

  listOnline(): Promise<SessionView[]> {
    return listOnline(this.opts.connectApiBase, this.opts.fetchFn);
  }

  /**
   * 拉取与 peerId 的历史消息。userId 取当前登录用户。
   * beforeSeq 省略取最新一页；翻旧消息传上一页的 nextCursor。
   */
  getHistory(peerId: number, beforeSeq: number | null = null, limit = 20): Promise<HistoryResponse> {
    if (this.userId == null) throw new Error('未登录，无法拉取历史消息');
    return getHistory(
      this.opts.messageApiBase,
      this.userId,
      peerId,
      beforeSeq,
      limit,
      this.opts.fetchFn
    );
  }

  /** 批量解析用户公开信息（昵称/头像） */
  getUsers(ids: number[]): Promise<UserBrief[]> {
    return getUsers(this.opts.userApiBase, ids, this.opts.fetchFn);
  }

  /** 按昵称/用户名/userId 搜索用户（发起新会话） */
  searchUsers(keyword: string, limit = 20): Promise<UserBrief[]> {
    return searchUsers(this.opts.userApiBase, keyword, limit, this.opts.fetchFn);
  }

  /** 批量查询用户全局在线状态 */
  getPresence(ids: number[]): Promise<PresenceView[]> {
    return getPresence(this.opts.connectApiBase, ids, this.opts.fetchFn);
  }

  /** 拉当前用户的会话列表 */
  listConversations(): Promise<ConversationView[]> {
    if (this.userId == null) throw new Error('未登录，无法拉取会话列表');
    return listConversations(this.opts.messageApiBase, this.userId, this.opts.fetchFn);
  }

  /** 进入会话后清零服务端未读 */
  markRead(peerId: number): Promise<void> {
    if (this.userId == null) throw new Error('未登录，无法标记已读');
    return markRead(this.opts.messageApiBase, this.userId, peerId, this.opts.fetchFn);
  }

  getUserId(): number | null {
    return this.userId;
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.emit('status', s);
  }

  // body 续写见下一块

  /* ---------- 连接生命周期 ---------- */

  /** 建立 WS 连接，open 后自动发送 LOGIN 帧。token 缺省用 login() 得到的。 */
  connect(token?: string): void {
    const t = token ?? this.token;
    if (!t) throw new Error('缺少 token，请先 login 或显式传入');
    this.token = t;
    this.disconnect();
    this.setStatus('connecting');
    this.transport = this.opts.transportFactory(this.opts.wsUrl, {
      onOpen: () => this.send({ type: 'LOGIN', token: t }),
      onMessage: (data) => this.handleInbound(data),
      onClose: () => this.setStatus('offline'),
      onError: () => this.setStatus('offline'),
    });
  }

  /** 主动登出：发 LOGOUT 帧，保留连接 */
  logout(): void {
    if (this.transport) this.send({ type: 'LOGOUT' });
  }

  /** 断开连接 */
  disconnect(): void {
    if (this.transport) {
      this.transport.close();
      this.transport = null;
    }
  }

  /* ---------- 发送 ---------- */

  /** 发送单聊文本，返回 clientMsgId 供 UI 乐观更新对账 */
  sendText(to: number, content: string): string {
    const clientMsgId = newClientMsgId();
    this.send({ type: 'SEND', clientMsgId, to, content });
    return clientMsgId;
  }

  private send(frame: import('./types.js').OutboundFrame): void {
    if (!this.transport) throw new Error('连接未建立');
    this.transport.send(encodeFrame(frame));
  }

  /* ---------- 入站处理 ---------- */

  private handleInbound(raw: string): void {
    const frame = decodeFrame(raw);
    if (!frame) return;
    switch (frame.type) {
      case 'LOGIN_ACK':
        this.userId = frame.userId;
        this.setStatus(frame.code === 0 ? 'online' : 'offline');
        break;
      case 'LOGOUT_ACK':
        this.setStatus('offline');
        break;
      case 'SEND_ACK':
        this.emit('ack', frame);
        break;
      case 'MESSAGE':
        this.emit('message', frame);
        break;
      case 'ERROR':
        this.emit('error', frame);
        break;
    }
  }
}
