import { useImStore } from '../store/imStore';

export function OnlinePanel() {
  const sessions = useImStore((s) => s.onlineSessions);
  const refreshOnline = useImStore((s) => s.refreshOnline);

  return (
    <div className="online-box">
      <div className="row">
        <span className="ttl">在线会话（调试）</span>
        <button className="mini" onClick={() => void refreshOnline()}>
          刷新
        </button>
      </div>
      {sessions.length === 0 ? (
        <div className="sess">点击刷新查询当前在线连接</div>
      ) : (
        <div className="sess">
          {sessions.map((s) => (
            <div key={s.channelId}>
              userId {s.userId} ·{' '}
              <span className={s.active ? 'on' : 'off'}>{s.active ? 'active' : 'inactive'}</span>
              <br />
              ch {s.channelId} · {s.remoteAddress}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
