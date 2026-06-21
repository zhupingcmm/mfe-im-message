/**
 * WS 帧编解码与类型守卫。纯函数，无平台依赖。
 */
import type { InboundFrame, OutboundFrame } from './types.js';

/** 序列化出站帧为文本 */
export function encodeFrame(frame: OutboundFrame): string {
  return JSON.stringify(frame);
}

/** 解析文本为入站帧；非法 JSON 或缺 type 返回 null */
export function decodeFrame(raw: string): InboundFrame | null {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const type = (obj as { type?: unknown }).type;
  if (typeof type !== 'string') return null;
  switch (type) {
    case 'LOGIN_ACK':
    case 'LOGOUT_ACK':
    case 'SEND_ACK':
    case 'MESSAGE':
    case 'ERROR':
      return obj as InboundFrame;
    default:
      return null;
  }
}

/** 生成本地 clientMsgId，用于发送对账与去重 */
export function newClientMsgId(): string {
  return `c-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}
