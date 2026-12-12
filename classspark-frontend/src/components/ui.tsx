import { useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Inbox, X } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';

export type Scope = { classId: string; subjectId: string; setClassId: (id: string) => void; setSubjectId: (id: string) => void };
export const useScope = () => useOutletContext<Scope>();
export const avatarEmoji = ['🦊', '🐰', '🐼', '🐻', '🐨', '🐸', '🐱', '🦁'];
export function Avatar({ index = 0, size = 'md' }: { index?: number; size?: 'sm' | 'md' | 'lg' | 'xl' }) { return <span className={'avatar avatar-' + size + ' avatar-color-' + index % 8} aria-hidden="true">{avatarEmoji[index % 8]}</span>; }
export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) { return <button type="button" {...props} className={'button button-' + variant + ' ' + className}>{children}</button>; }
export function Badge({ children, color = 'purple' }: { children: ReactNode; color?: string }) { return <span className={'badge badge-' + color}>{children}</span>; }
export function PageHeading({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: string; children?: ReactNode }) { return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><div className="heading-actions">{children}</div></div>; }
export function Empty({ title, description, children }: { title: string; description: string; children?: ReactNode }) { return <div className="empty-state"><span className="empty-icon"><Inbox size={30} /></span><h3>{title}</h3><p>{description}</p>{children}</div>; }
export function SelectWrap({ children, label }: { children: ReactNode; label?: string }) { return <label className="select-wrap">{label && <span>{label}</span>}{children}<ChevronDown size={15} /></label>; }
export function SubjectTabs() { const { data } = useWorkspace(); const { subjectId, setSubjectId } = useScope(); return <div className="subject-tabs" role="tablist" aria-label="科目">{data.subjects.map(s => <button key={s.id} role="tab" aria-selected={subjectId === s.id} className={subjectId === s.id ? 'active' : ''} onClick={() => setSubjectId(s.id)}><span>{s.icon}</span>{s.name}</button>)}</div>; }
export function ClassSelect() { const { data } = useWorkspace(); const { classId, setClassId } = useScope(); return <SelectWrap><select aria-label="选择班级" value={classId} onChange={e => setClassId(e.target.value)}>{data.classes.filter(c => !c.archived).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}{!data.classes.length && <option value="">暂无班级</option>}</select></SelectWrap>; }
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { if (dialog?.open) dialog.close(); }; }, []);
  return createPortal(<dialog className={'modal ' + (wide ? 'modal-wide' : '')} ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} aria-labelledby={id}><header><h2 id={id}>{title}</h2><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20} /></button></header>{children}</dialog>, document.body);
}
export function Confirm({ title, children, onClose, onConfirm, danger = false, label = '确认' }: { title: string; children: ReactNode; onClose: () => void; onConfirm: () => void; danger?: boolean; label?: string }) { return <Modal title={title} onClose={onClose}><div className="modal-body"><p className="confirm-text">{children}</p></div><footer><Button variant="secondary" onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{label}</Button></footer></Modal>; }
export function Toasts() { const { toast } = useWorkspace(); return toast ? <div className="toast" role="status"><Check size={18} />{toast}</div> : null; }
