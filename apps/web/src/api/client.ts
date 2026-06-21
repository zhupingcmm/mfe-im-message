import { ImClient } from '@im/core';

/**
 * 网页端的 ImClient 单例。
 * - HTTP 走 Vite dev proxy（/api/user → 8081，/api/connect → 8083）规避 CORS。
 * - WebSocket 直连 im-connect（默认 ws://localhost:8091/ws），可由环境变量覆盖。
 * - 不传 fetchFn / transportFactory，使用 im-core 的浏览器默认实现。
 */
export const imClient = new ImClient({
  userApiBase: '/api/user',
  connectApiBase: '/api/connect',
  messageApiBase: '/api/message',
  wsUrl: import.meta.env.VITE_WS_URL ?? 'ws://localhost:8091/ws',
});
