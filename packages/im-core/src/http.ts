/**
 * HTTP 接口：登录、在线会话查询。fetch 通过参数注入，保持端无关。
 */
import type {
  ConversationView,
  HistoryResponse,
  LoginData,
  PresenceView,
  Result,
  SessionView,
  UserBrief,
} from './types.js';

export type FetchFn = typeof fetch;

export class HttpError extends Error {
  constructor(
    public code: number,
    message: string
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** 登录，成功返回 LoginData（含 token / userId）；失败抛 HttpError */
export async function login(
  base: string,
  username: string,
  password: string,
  fetchFn: FetchFn
): Promise<LoginData> {
  const res = await fetchFn(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = (await res.json()) as Result<LoginData>;
  if (body.code !== 0 || !body.data) {
    throw new HttpError(body.code ?? -1, body.msg ?? '登录失败');
  }
  return body.data;
}

/** 查询本网关实例在线会话（调试用） */
export async function listOnline(base: string, fetchFn: FetchFn): Promise<SessionView[]> {
  const res = await fetchFn(`${base}/sessions`);
  const body = (await res.json()) as Result<SessionView[]>;
  if (body.code !== 0) {
    throw new HttpError(body.code ?? -1, body.msg ?? '查询在线用户失败');
  }
  return body.data ?? [];
}

/**
 * 拉取 userId 与 peerId 的历史消息（游标分页，升序返回）。
 * beforeSeq 省略取最新一页；翻旧消息传上一页的 nextCursor。
 */
export async function getHistory(
  base: string,
  userId: number,
  peerId: number,
  beforeSeq: number | null,
  limit: number,
  fetchFn: FetchFn
): Promise<HistoryResponse> {
  const params = new URLSearchParams({
    userId: String(userId),
    peerId: String(peerId),
    limit: String(limit),
  });
  if (beforeSeq != null) params.set('beforeSeq', String(beforeSeq));
  const res = await fetchFn(`${base}/messages/history?${params.toString()}`);
  const body = (await res.json()) as Result<HistoryResponse>;
  if (body.code !== 0 || !body.data) {
    throw new HttpError(body.code ?? -1, body.msg ?? '拉取历史消息失败');
  }
  return body.data;
}

/** 批量查询用户公开信息（昵称/头像） */
export async function getUsers(
  base: string,
  ids: number[],
  fetchFn: FetchFn
): Promise<UserBrief[]> {
  if (ids.length === 0) return [];
  const res = await fetchFn(`${base}/users?ids=${ids.join(',')}`);
  const body = (await res.json()) as Result<UserBrief[]>;
  if (body.code !== 0) {
    throw new HttpError(body.code ?? -1, body.msg ?? '查询用户失败');
  }
  return body.data ?? [];
}

/** 按昵称/用户名/userId 搜索用户（发起新会话） */
export async function searchUsers(
  base: string,
  keyword: string,
  limit: number,
  fetchFn: FetchFn
): Promise<UserBrief[]> {
  if (!keyword.trim()) return [];
  const params = new URLSearchParams({ keyword: keyword.trim(), limit: String(limit) });
  const res = await fetchFn(`${base}/users/search?${params.toString()}`);
  const body = (await res.json()) as Result<UserBrief[]>;
  if (body.code !== 0) {
    throw new HttpError(body.code ?? -1, body.msg ?? '搜索用户失败');
  }
  return body.data ?? [];
}

/** 批量查询用户在线状态 */
export async function getPresence(
  base: string,
  ids: number[],
  fetchFn: FetchFn
): Promise<PresenceView[]> {
  if (ids.length === 0) return [];
  const res = await fetchFn(`${base}/presence?ids=${ids.join(',')}`);
  const body = (await res.json()) as Result<PresenceView[]>;
  if (body.code !== 0) {
    throw new HttpError(body.code ?? -1, body.msg ?? '查询在线状态失败');
  }
  return body.data ?? [];
}

/** 登录后拉会话列表（按最后消息时间倒序） */
export async function listConversations(
  base: string,
  userId: number,
  fetchFn: FetchFn
): Promise<ConversationView[]> {
  const res = await fetchFn(`${base}/conversations?userId=${userId}`);
  const body = (await res.json()) as Result<ConversationView[]>;
  if (body.code !== 0) {
    throw new HttpError(body.code ?? -1, body.msg ?? '查询会话列表失败');
  }
  return body.data ?? [];
}

/** 进入会话后清零服务端未读 */
export async function markRead(
  base: string,
  userId: number,
  peerId: number,
  fetchFn: FetchFn
): Promise<void> {
  await fetchFn(`${base}/conversations/read?userId=${userId}&peerId=${peerId}`, {
    method: 'POST',
  });
}
