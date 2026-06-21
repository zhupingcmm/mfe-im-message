import { useState } from 'react';
import { useImStore } from '../store/imStore';

export function MessageInput() {
  const sendText = useImStore((s) => s.sendText);
  const status = useImStore((s) => s.status);
  const [text, setText] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    sendText(text);
    setText('');
  };

  const disabled = status !== 'online';
  return (
    <form className="composer" onSubmit={submit}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={disabled ? '未连接，无法发送' : '输入消息，回车发送…'}
        disabled={disabled}
      />
      <button className="btn btn-primary" type="submit" disabled={disabled || !text.trim()}>
        发送
      </button>
    </form>
  );
}
