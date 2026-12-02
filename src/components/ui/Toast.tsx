import { useSyncExternalStore } from 'react';

interface ToastItem { id: number; msg: string; kind: 'ok' | 'error' }
let items: ToastItem[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export function toast(msg: string, kind: 'ok' | 'error' = 'ok'): void {
  const t: ToastItem = { id: (counter += 1), msg, kind };
  items = [...items, t];
  emit();
  setTimeout(() => { items = items.filter((x) => x.id !== t.id); emit(); }, kind === 'error' ? 6500 : 3200);
}

export function Toaster() {
  const list = useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => items);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => <div key={t.id} className={`toast${t.kind === 'error' ? ' error' : ''}`}>{t.msg}</div>)}
    </div>
  );
}
