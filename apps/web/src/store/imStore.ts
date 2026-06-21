import { create } from 'zustand';
import type {
  ConnectionStatus,
  HistoryMessageView,
  Message,
  SessionView,
  UserBrief,
} from '@im/core';
import { imClient } from '../api/client';

/** 一个会话：key 为对端 userId */
export interface Conversation {
  peerId: number;
  peerName: string;
  messages: Message[];
  unread: number;
  /** 会话列表预览：最后一条内容 / 时间 */
  lastContent: string | null;
  lastMsgTime: number | null;
  /** 是否已加载过历史（首次进入拉最新一页） */
  historyLoaded: boolean;
  /** 历史分页加载中 */
  historyLoading: boolean;
  /** 向上翻页游标；null 表示没有更早消息 */
  nextCursor: number | null;
  /** 是否还有更早消息 */
  hasMore: boolean;
}

export interface Toast {
  id: number;
  text: string;
}

interface ImState {
  me: { userId: number; nickname: string } | null;
  status: ConnectionStatus;
  loggingIn: boolean;

  currentPeerId: number | null;
  conversations: Record<number, Conversation>;
  /** 已解析的用户公开信息（昵称/头像），key=userId */
  users: Record<number, UserBrief>;
  /** 全局在线状态，key=userId */
  presence: Record<number, boolean>;
  onlineSessions: SessionView[];
  /** 当前搜索结果（远程按 name/userId 搜出的用户） */
  searchResults: UserBrief[];
  searching: boolean;
  toasts: Toast[];

  login(username: string, password: string): Promise<void>;
  logout(): void;
  /** 登录后拉会话列表、解析昵称、开启在线轮询 */
  bootstrap(): Promise<void>;
  selectPeer(peerId: number): void;
  /** 搜索结果里点一个用户即开始会话（按需解析昵称） */
  startChatWith(peerId: number): Promise<void>;
  sendText(content: string): void;
  loadHistory(peerId: number): Promise<void>;
  loadEarlier(peerId: number): Promise<void>;
  resolveUsers(ids: number[]): Promise<void>;
  /** 远程搜索用户（昵称/用户名/userId） */
  searchUsers(keyword: string): Promise<void>;
  clearSearch(): void;
  /** 批量刷新指定用户在线状态 */
  refreshPresence(ids: number[]): Promise<void>;
  refreshOnline(): Promise<void>;
  dismissToast(id: number): void;
}

let toastSeq = 1;
/** 在线状态轮询定时器（登录开启、登出清除） */
let onlinePollTimer: ReturnType<typeof setInterval> | null = null;
const ONLINE_POLL_MS = 10000;

/** 用户显示名：昵称 > 用户名 > userId */
function displayName(users: Record<number, UserBrief>, peerId: number): string {
  const u = users[peerId];
  return u?.nickname || u?.username || String(peerId);
}

/** 在所有会话里找含该 clientMsgId 的会话 key（ack 回来时当前会话可能已切换） */
function findPeerByClientMsgId(
  conversations: Record<number, Conversation>,
  clientMsgId: string
): number | null {
  for (const conv of Object.values(conversations)) {
    if (conv.messages.some((m) => m.clientMsgId === clientMsgId)) return conv.peerId;
  }
  return null;
}

/** 历史消息项 → 本地 Message 模型 */
function historyToMessage(v: HistoryMessageView, myId: number, peerId: number): Message {
  const mine = v.senderId === myId;
  return {
    msgId: v.msgId,
    seq: v.seq,
    from: v.senderId,
    to: mine ? peerId : myId,
    content: v.content,
    createdAt: v.createdAt,
    mine,
    state: mine ? 'sent' : 'received',
    recalled: v.status === 2,
  };
}

/**
 * 合并历史与现有消息：按 seq 去重（已存在的优先，保留实时态），
 * 无 seq 的乐观消息（发送中/失败）保留在末尾，最终按 seq 升序。
 */
function mergeMessages(existing: Message[], incoming: Message[]): Message[] {
  const bySeq = new Map<number, Message>();
  const noSeq: Message[] = [];
  for (const m of existing) {
    if (m.seq != null) bySeq.set(m.seq, m);
    else noSeq.push(m);
  }
  for (const m of incoming) {
    if (m.seq != null && !bySeq.has(m.seq)) bySeq.set(m.seq, m);
  }
  const sorted = [...bySeq.values()].sort((a, b) => a.seq! - b.seq!);
  return [...sorted, ...noSeq];
}

export const useImStore = create<ImState>((set, get) => {
  function pushToast(text: string): void {
    const id = toastSeq++;
    set((s) => ({ toasts: [...s.toasts, { id, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4000);
  }

  function upsertConv(peerId: number): Conversation {
    const existing = get().conversations[peerId];
    if (existing) return existing;
    const conv: Conversation = {
      peerId,
      peerName: displayName(get().users, peerId),
      messages: [],
      unread: 0,
      lastContent: null,
      lastMsgTime: null,
      historyLoaded: false,
      historyLoading: false,
      nextCursor: null,
      hasMore: false,
    };
    set((s) => ({ conversations: { ...s.conversations, [peerId]: conv } }));
    return conv;
  }

  /** 部分更新会话字段（不存在则忽略） */
  function patchConv(peerId: number, patch: Partial<Conversation>): void {
    set((s) => {
      const conv = s.conversations[peerId];
      if (!conv) return {};
      return { conversations: { ...s.conversations, [peerId]: { ...conv, ...patch } } };
    });
  }

  function patchMessages(peerId: number, updater: (msgs: Message[]) => Message[]): void {
    set((s) => {
      const conv = s.conversations[peerId];
      if (!conv) return {};
      return {
        conversations: {
          ...s.conversations,
          [peerId]: { ...conv, messages: updater(conv.messages) },
        },
      };
    });
  }

  // PLACEHOLDER_BINDINGS
  // 把 ImClient 的事件映射为 store 状态变化。模块级单次绑定。
  imClient.on('status', (status) => set({ status }));

  imClient.on('ack', (ack) => {
    // 按 clientMsgId 命中本地消息，回填结果状态
    const peerId = get().currentPeerId;
    const conv = peerId != null ? get().conversations[peerId] : undefined;
    const targetPeer =
      conv?.messages.some((m) => m.clientMsgId === ack.clientMsgId) && peerId != null
        ? peerId
        : findPeerByClientMsgId(get().conversations, ack.clientMsgId);
    if (targetPeer == null) return;
    patchMessages(targetPeer, (msgs) =>
      msgs.map((m) =>
        m.clientMsgId === ack.clientMsgId
          ? ack.code === 0
            ? { ...m, state: 'sent', msgId: ack.msgId, seq: ack.seq, createdAt: ack.createdAt }
            : { ...m, state: 'failed' }
          : m
      )
    );
    if (ack.code !== 0) pushToast(`发送失败：${ack.msg ?? 'code ' + ack.code}`);
  });

  imClient.on('message', (frame) => {
    const me = get().me;
    const peerId = frame.from; // 单聊：以发送方作为会话 key
    upsertConv(peerId);
    if (!get().users[peerId]) void get().resolveUsers([peerId]);
    const incoming: Message = {
      msgId: frame.msgId,
      seq: frame.seq,
      from: frame.from,
      to: frame.to,
      content: frame.content,
      createdAt: frame.createdAt,
      mine: me ? frame.from === me.userId : false,
      state: 'received',
    };
    patchMessages(peerId, (msgs) => [...msgs, incoming]);
    // 更新列表预览；非当前会话则累加未读
    set((s) => {
      const conv = s.conversations[peerId];
      if (!conv) return {};
      const unread = s.currentPeerId === peerId ? conv.unread : conv.unread + 1;
      return {
        conversations: {
          ...s.conversations,
          [peerId]: {
            ...conv,
            unread,
            lastContent: frame.content,
            lastMsgTime: frame.createdAt,
          },
        },
      };
    });
  });

  imClient.on('error', (err) => {
    if (err.code === 40102) {
      pushToast('该账号已在别处登录（40102），请先在原设备登出');
    } else if (err.code === 40100) {
      pushToast('登录已失效，请重新登录');
      set({ me: null, status: 'offline' });
    } else {
      pushToast(`错误 ${err.code}：${err.msg}`);
    }
  });

  return {
    me: null,
    status: 'idle',
    loggingIn: false,
    currentPeerId: null,
    conversations: {},
    users: {},
    presence: {},
    onlineSessions: [],
    searchResults: [],
    searching: false,
    toasts: [],

    async login(username, password) {
      set({ loggingIn: true });
      try {
        const data = await imClient.login(username, password);
        const meBrief: UserBrief = {
          id: data.userId,
          username: data.username,
          nickname: data.nickname,
        };
        set({
          me: { userId: data.userId, nickname: data.nickname },
          users: { ...get().users, [data.userId]: meBrief },
        });
        imClient.connect(data.token);
        void get().bootstrap();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushToast(`登录失败：${msg}`);
      } finally {
        set({ loggingIn: false });
      }
    },

    logout() {
      imClient.logout();
      imClient.disconnect();
      if (onlinePollTimer) {
        clearInterval(onlinePollTimer);
        onlinePollTimer = null;
      }
      set({
        me: null,
        status: 'offline',
        currentPeerId: null,
        conversations: {},
        users: {},
        presence: {},
        onlineSessions: [],
        searchResults: [],
        searching: false,
      });
    },

    async bootstrap() {
      // 拉历史会话列表，填充会话项与预览
      try {
        const list = await imClient.listConversations();
        set((s) => {
          const next = { ...s.conversations };
          for (const c of list) {
            const existing = next[c.peerId];
            next[c.peerId] = {
              peerId: c.peerId,
              peerName: displayName(s.users, c.peerId),
              messages: existing?.messages ?? [],
              unread: c.unreadCount ?? 0,
              lastContent: c.lastContent,
              lastMsgTime: c.lastMsgTime,
              historyLoaded: existing?.historyLoaded ?? false,
              historyLoading: existing?.historyLoading ?? false,
              nextCursor: existing?.nextCursor ?? null,
              hasMore: existing?.hasMore ?? false,
            };
          }
          return { conversations: next };
        });
        void get().resolveUsers(list.map((c) => c.peerId));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushToast(`加载会话列表失败：${msg}`);
      }
      // 在线状态：立即拉一次并开启轮询
      void get().refreshOnline();
      if (!onlinePollTimer) {
        onlinePollTimer = setInterval(() => void get().refreshOnline(), ONLINE_POLL_MS);
      }
    },

    async resolveUsers(ids) {
      const known = get().users;
      const missing = [...new Set(ids)].filter((id) => id != null && !known[id]);
      if (missing.length === 0) return;
      try {
        const briefs = await imClient.getUsers(missing);
        set((s) => {
          const users = { ...s.users };
          for (const b of briefs) users[b.id] = b;
          // 同步刷新已有会话的显示名
          const conversations = { ...s.conversations };
          for (const b of briefs) {
            const conv = conversations[b.id];
            if (conv) conversations[b.id] = { ...conv, peerName: b.nickname || b.username };
          }
          return { users, conversations };
        });
      } catch {
        // 名字解析失败不阻断，沿用 userId 展示
      }
    },

    async startChatWith(peerId) {
      upsertConv(peerId);
      await get().resolveUsers([peerId]);
      get().selectPeer(peerId);
    },

    selectPeer(peerId) {
      upsertConv(peerId);
      set((s) => {
        const conv = s.conversations[peerId];
        return {
          currentPeerId: peerId,
          conversations: conv
            ? { ...s.conversations, [peerId]: { ...conv, unread: 0 } }
            : s.conversations,
        };
      });
      // 清服务端未读
      void imClient.markRead(peerId).catch(() => {});
      // 首次进入会话拉最新一页历史
      if (!get().conversations[peerId]?.historyLoaded) {
        void get().loadHistory(peerId);
      }
    },

    sendText(content) {
      const peerId = get().currentPeerId;
      const me = get().me;
      if (!peerId || !me || !content.trim()) return;
      const clientMsgId = imClient.sendText(peerId, content);
      const msg: Message = {
        clientMsgId,
        from: me.userId,
        to: peerId,
        content,
        mine: true,
        state: 'sending',
      };
      upsertConv(peerId);
      patchMessages(peerId, (msgs) => [...msgs, msg]);
      set((s) => {
        const conv = s.conversations[peerId];
        return conv
          ? {
              conversations: {
                ...s.conversations,
                [peerId]: { ...conv, lastContent: content, lastMsgTime: Date.now() },
              },
            }
          : {};
      });
    },

    async loadHistory(peerId) {
      const me = get().me;
      const conv = get().conversations[peerId];
      if (!me || !conv || conv.historyLoaded || conv.historyLoading) return;
      patchConv(peerId, { historyLoading: true });
      try {
        const resp = await imClient.getHistory(peerId);
        const incoming = resp.messages.map((v) => historyToMessage(v, me.userId, peerId));
        const cur = get().conversations[peerId];
        if (!cur) return;
        patchConv(peerId, {
          messages: mergeMessages(cur.messages, incoming),
          historyLoaded: true,
          nextCursor: resp.nextCursor,
          hasMore: resp.hasMore,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushToast(`加载历史失败：${msg}`);
      } finally {
        patchConv(peerId, { historyLoading: false });
      }
    },

    async loadEarlier(peerId) {
      const me = get().me;
      const conv = get().conversations[peerId];
      if (!me || !conv || conv.historyLoading || !conv.hasMore || conv.nextCursor == null) return;
      patchConv(peerId, { historyLoading: true });
      try {
        const resp = await imClient.getHistory(peerId, conv.nextCursor);
        const incoming = resp.messages.map((v) => historyToMessage(v, me.userId, peerId));
        const cur = get().conversations[peerId];
        if (!cur) return;
        patchConv(peerId, {
          messages: mergeMessages(cur.messages, incoming),
          nextCursor: resp.nextCursor,
          hasMore: resp.hasMore,
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushToast(`加载更早消息失败：${msg}`);
      } finally {
        patchConv(peerId, { historyLoading: false });
      }
    },

    async searchUsers(keyword) {
      const kw = keyword.trim();
      if (!kw) {
        set({ searchResults: [], searching: false });
        return;
      }
      set({ searching: true });
      try {
        const results = await imClient.searchUsers(kw);
        const me = get().me;
        const filtered = me ? results.filter((u) => u.id !== me.userId) : results;
        set((s) => {
          // 顺带缓存昵称，刷新已有会话显示名
          const users = { ...s.users };
          for (const u of filtered) users[u.id] = u;
          return { users, searchResults: filtered, searching: false };
        });
        // 拉这批用户的在线状态
        void get().refreshPresence(filtered.map((u) => u.id));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushToast(`搜索失败：${msg}`);
        set({ searching: false });
      }
    },

    clearSearch() {
      set({ searchResults: [], searching: false });
    },

    async refreshPresence(ids) {
      const targets = [...new Set(ids)].filter((id) => id != null);
      if (targets.length === 0) return;
      try {
        const list = await imClient.getPresence(targets);
        set((s) => {
          const presence = { ...s.presence };
          for (const p of list) presence[p.userId] = p.online;
          return { presence };
        });
      } catch {
        // 在线状态非关键，失败不打扰用户
      }
    },

    async refreshOnline() {
      // 会话列表里所有 peer 的在线状态（驱动列表头像圆点）
      void get().refreshPresence(Object.keys(get().conversations).map(Number));
      // 调试面板：本网关实例连接快照
      try {
        const sessions = await imClient.listOnline();
        set({ onlineSessions: sessions });
      } catch {
        // 调试用，失败静默
      }
    },

    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
  };
});
