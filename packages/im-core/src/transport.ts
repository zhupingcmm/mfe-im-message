/**
 * 传输抽象。浏览器用原生 WebSocket；其他端可注入自己的实现。
 * 只暴露 ImClient 需要的最小面，便于替换与测试。
 */

export interface Transport {
  send(data: string): void;
  close(): void;
}

export interface TransportHandlers {
  onOpen(): void;
  onMessage(data: string): void;
  onClose(): void;
  onError(): void;
}

/** 工厂：给定 url 与回调，建立一条连接 */
export type TransportFactory = (url: string, handlers: TransportHandlers) => Transport;

/** 基于浏览器原生 WebSocket 的默认实现 */
export const browserTransportFactory: TransportFactory = (url, handlers) => {
  const ws = new WebSocket(url);
  ws.onopen = () => handlers.onOpen();
  ws.onmessage = (ev) => handlers.onMessage(typeof ev.data === 'string' ? ev.data : '');
  ws.onclose = () => handlers.onClose();
  ws.onerror = () => handlers.onError();
  return {
    send: (data) => ws.send(data),
    close: () => ws.close(),
  };
};
