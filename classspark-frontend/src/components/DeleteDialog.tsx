import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Modal } from './ui';

export function DeleteDialog({ title, children, onClose, onConfirm }: { title: string; children: ReactNode; onClose: () => void; onConfirm: () => Promise<void> }) {
  const pending = useRef(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const close = () => { if (!pending.current) onClose(); };
  const confirm = async () => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try { await onConfirm(); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : '删除失败，请重试'); }
    finally { pending.current = false; setBusy(false); }
  };
  return <Modal title={title} onClose={close}><div className="modal-body"><p className="confirm-text">{children}</p>{error && <p role="alert" className="delete-error">{error}</p>}</div><footer><Button variant="secondary" disabled={busy} onClick={close}>取消</Button><Button variant="danger" disabled={busy} onClick={() => void confirm()}>{busy ? '正在删除…' : '确认删除'}</Button></footer></Modal>;
}
