import { useEffect, useMemo, useState } from 'react';
import { useImStore } from '../store/imStore';
import { OnlinePanel } from './OnlinePanel';

export function ConversationList() {
  const conversations = useImStore((s) => s.conversations);
  const users = useImStore((s) => s.users);
  const presence = useImStore((s) => s.presence);
  const currentPeerId = useImStore((s) => s.currentPeerId);
  const searchResults = useImStore((s) => s.searchResults);
  const searching = useImStore((s) => s.searching);
  const selectPeer = useImStore((s) => s.selectPeer);
  const startChatWith = useImStore((s) => s.startChatWith);
  const searchUsers = useImStore((s) => s.searchUsers);
  const clearSearch = useImStore((s) => s.clearSearch);
  const [query, setQuery] = useState('');

  const q = query.trim();

  // 远程搜索（昵称/用户名/userId），防抖 300ms
  useEffect(() => {
    if (!q) {
      clearSearch();
      return;
    }
    const t = setTimeout(() => void searchUsers(q), 300);
    return () => clearTimeout(t);
  }, [q, searchUsers, clearSearch]);

  // 会话列表：最近消息时间倒序
  const convList = useMemo(
    () =>
      Object.values(conversations).sort(
        (a, b) => (b.lastMsgTime ?? 0) - (a.lastMsgTime ?? 0) || b.peerId - a.peerId
      ),
    [conversations]
  );

  const isSearchMode = q.length > 0;

  const start = (peerId: number) => {
    setQuery('');
    void startChatWith(peerId);
  };

  return (
    <div className="side">
      <div className="side-title">会话</div>

      <div className="search-box">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索昵称或 userId"
        />
      </div>

      {isSearchMode ? (
        <div className="search-results">
          {searching && <div className="empty-side">搜索中…</div>}
          {!searching && searchResults.length === 0 && (
            <div className="empty-side">没有匹配的用户</div>
          )}
          {searchResults.map((u) => {
            const name = u.nickname || u.username;
            const online = presence[u.id];
            return (
              <button key={u.id} className="conv" onClick={() => start(u.id)}>
                <div className="avatar">
                  {name?.[0]?.toUpperCase() ?? '?'}
                  <span className={`presence ${online ? 'online' : 'offline'}`} />
                </div>
                <div className="conv-main">
                  <div className="conv-name">{name}</div>
                  <div className="conv-sub">
                    <span className="uid">#{u.id}</span>
                    {u.username && <span className="preview">@{u.username}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {convList.length === 0 && (
            <div className="empty-side">还没有会话，搜索昵称或 userId 开始</div>
          )}
          {convList.map((c) => {
            const u = users[c.peerId];
            const name = u?.nickname || u?.username || c.peerName;
            const initial = name?.[0]?.toUpperCase() ?? '?';
            const online = presence[c.peerId];
            return (
              <button
                key={c.peerId}
                className={`conv ${c.peerId === currentPeerId ? 'active' : ''}`}
                onClick={() => selectPeer(c.peerId)}
              >
                <div className="avatar">
                  {initial}
                  <span className={`presence ${online ? 'online' : 'offline'}`} />
                </div>
                <div className="conv-main">
                  <div className="conv-name">{name}</div>
                  <div className="conv-sub">
                    <span className="uid">#{c.peerId}</span>
                    {c.lastContent && <span className="preview">{c.lastContent}</span>}
                  </div>
                </div>
                {c.unread > 0 && <div className="badge">{c.unread}</div>}
              </button>
            );
          })}
        </>
      )}

      <OnlinePanel />
    </div>
  );
}
