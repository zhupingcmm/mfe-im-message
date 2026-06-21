import type { ConnectionStatus } from '@im/core';
import { useImStore } from '../store/imStore';

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  idle: '未连接',
  connecting: '连接中…',
  online: '已连接',
  offline: '已断开',
};

export function AppHeader() {
  const me = useImStore((s) => s.me);
  const status = useImStore((s) => s.status);
  const logout = useImStore((s) => s.logout);
  if (!me) return null;

  const initial = me.nickname?.[0]?.toUpperCase() ?? '?';
  return (
    <div className="header">
      <div className="avatar">{initial}</div>
      <div>
        <div className="me-name">{me.nickname}</div>
        <div className="me-id">userId {me.userId}</div>
      </div>
      <div className="spacer" />
      <div className="status">
        <span className={`dot ${status}`} />
        {STATUS_TEXT[status]}
      </div>
      <button className="btn btn-ghost" style={{ marginLeft: 14 }} onClick={logout}>
        登出
      </button>
    </div>
  );
}
