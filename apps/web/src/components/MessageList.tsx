import { useEffect, useRef } from 'react';
import type { Message } from '@im/core';
import { useImStore } from '../store/imStore';

function formatTime(ts?: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString();
}

function StateLabel({ msg }: { msg: Message }) {
  if (!msg.mine) {
    return (
      <>
        {msg.seq != null && <span>seq {msg.seq}</span>}
        <span>{formatTime(msg.createdAt)}</span>
      </>
    );
  }
  switch (msg.state) {
    case 'sending':
      return <span className="state-sending">⟳ 发送中…</span>;
    case 'failed':
      return <span className="state-failed">✕ 发送失败</span>;
    case 'sent':
      return (
        <span className="state-sent">
          ✓ 已送达{msg.msgId != null && ` · msgId ${msg.msgId}`}
          {msg.seq != null && ` · seq ${msg.seq}`}
        </span>
      );
    default:
      return null;
  }
}

/** 当前会话最后一条消息的稳定 key，用于判断是否真的来了新消息（翻旧页不触发滚动） */
function lastKey(messages: Message[]): string {
  const m = messages[messages.length - 1];
  if (!m) return '';
  return String(m.msgId ?? m.clientMsgId ?? '');
}

export function MessageList() {
  const currentPeerId = useImStore((s) => s.currentPeerId);
  const conversations = useImStore((s) => s.conversations);
  const loadEarlier = useImStore((s) => s.loadEarlier);
  const conv = currentPeerId != null ? conversations[currentPeerId] : undefined;
  const bottomRef = useRef<HTMLDivElement>(null);

  const tailKey = conv ? lastKey(conv.messages) : '';
  useEffect(() => {
    // 仅在末尾消息变化（发出/收到新消息）时滚到底；翻历史是往头部插入，不滚动
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [tailKey]);

  if (!conv) return null;

  return (
    <div className="msgs">
      {conv.historyLoaded && conv.messages.length === 0 && (
        <div className="history-tip">暂无历史消息</div>
      )}

      {conv.hasMore && (
        <button
          className="load-earlier"
          disabled={conv.historyLoading}
          onClick={() => loadEarlier(conv.peerId)}
        >
          {conv.historyLoading ? '加载中…' : '加载更早消息'}
        </button>
      )}
      {conv.historyLoading && !conv.hasMore && <div className="history-tip">加载中…</div>}

      {conv.messages.map((m, i) => (
        <div key={m.clientMsgId ?? m.msgId ?? i} className={`msg ${m.mine ? 'mine' : ''}`}>
          <div className={`bubble ${m.recalled ? 'recalled' : ''}`}>
            {m.recalled ? '该消息已撤回' : m.content}
          </div>
          <div className="meta">
            <StateLabel msg={m} />
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
