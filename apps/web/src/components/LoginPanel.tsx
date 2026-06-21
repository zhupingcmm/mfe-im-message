import { useState } from 'react';
import { useImStore } from '../store/imStore';

export function LoginPanel() {
  const login = useImStore((s) => s.login);
  const loggingIn = useImStore((s) => s.loggingIn);
  const [username, setUsername] = useState('alice');
  const [password, setPassword] = useState('123456');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void login(username, password);
  };

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <h2>登录 IM</h2>
        <div className="hint">用户名 / 密码登录后建立长连接</div>
        <div className="field">
          <label>用户名</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>密码</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="btn btn-primary btn-block" type="submit" disabled={loggingIn}>
          {loggingIn ? '登录中…' : '登录并连接'}
        </button>
        <div className="demo">演示账号 alice / bob，密码均 123456</div>
      </form>
    </div>
  );
}
