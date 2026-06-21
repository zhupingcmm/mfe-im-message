import { useImStore } from './store/imStore';
import { LoginPanel } from './components/LoginPanel';
import { AppHeader } from './components/AppHeader';
import { ConversationList } from './components/ConversationList';
import { MessageList } from './components/MessageList';
import { MessageInput } from './components/MessageInput';
import { Toasts } from './components/Toasts';

export function App() {
  const me = useImStore((s) => s.me);
  const currentPeerId = useImStore((s) => s.currentPeerId);
  const conversations = useImStore((s) => s.conversations);
  const conv = currentPeerId != null ? conversations[currentPeerId] : undefined;

  if (!me) {
    return (
      <>
        <LoginPanel />
        <Toasts />
      </>
    );
  }

  return (
    <>
      <div className="app">
        <AppHeader />
        <div className="body">
          <ConversationList />
          <div className="pane">
            {conv ? (
              <>
                <div className="pane-head">
                  {conv.peerName}
                  <small>#{conv.peerId}</small>
                </div>
                <MessageList />
                <MessageInput />
              </>
            ) : (
              <div className="pane-empty">选择或输入对方 userId 开始聊天</div>
            )}
          </div>
        </div>
      </div>
      <Toasts />
    </>
  );
}
