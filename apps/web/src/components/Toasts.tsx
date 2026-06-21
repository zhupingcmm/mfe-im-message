import { useImStore } from '../store/imStore';

export function Toasts() {
  const toasts = useImStore((s) => s.toasts);
  const dismiss = useImStore((s) => s.dismissToast);
  if (toasts.length === 0) return null;
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className="toast" onClick={() => dismiss(t.id)}>
          ⚠ {t.text}
        </div>
      ))}
    </div>
  );
}
