import { useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, GripVertical, Inbox, Trophy, X } from 'lucide-react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';
import { useSubjectSort } from '../hooks/useSubjectSort';

export type Scope = { classId: string; subjectId: string; setClassId: (id: string) => void; setSubjectId: (id: string) => void };
export const useScope = () => useOutletContext<Scope>();
export const avatarEmoji = ['🦊', '🐰', '🐼', '🐻', '🐨', '🐸', '🐱', '🦁'];
export function Avatar({ index = 0, size = 'md' }: { index?: number; size?: 'sm' | 'md' | 'lg' | 'xl' }) { return <span className={'avatar avatar-' + size + ' avatar-color-' + index % 8} aria-hidden="true">{avatarEmoji[index % 8]}</span>; }
export function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) { return <button type="button" {...props} className={'button button-' + variant + ' ' + className}>{children}</button>; }
export function Badge({ children, color = 'purple' }: { children: ReactNode; color?: string }) { return <span className={'badge badge-' + color}>{children}</span>; }
export function PageHeading({ eyebrow, title, subtitle, children }: { eyebrow?: string; title: string; subtitle?: string; children?: ReactNode }) { return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><div className="heading-actions">{children}</div></div>; }
export function Empty({ title, description, children }: { title: string; description: string; children?: ReactNode }) { return <div className="empty-state"><span className="empty-icon"><Inbox size={30} /></span><h3>{title}</h3><p>{description}</p>{children}</div>; }
export function SelectWrap({ children, label }: { children: ReactNode; label?: string }) { return <label className="select-wrap">{label && <span>{label}</span>}{children}<ChevronDown size={15} /></label>; }
export function useRankingScope() {
  const [params, setParams] = useSearchParams();
  const total = params.get('scope') === 'total';
  function setTotal(value: boolean) {
    if (value === total) return;
    const next = new URLSearchParams(params);
    if (value) next.set('scope', 'total');
    else next.delete('scope');
    setParams(next, { replace: true });
  }
  return { total, setTotal };
}

export function SubjectTabs({ ranking }: { ranking?: ReturnType<typeof useRankingScope> }) {
  const { data } = useWorkspace(), { subjectId, setSubjectId } = useScope(), sort = useSubjectSort('horizontal');
  return <>
    <div className="subject-tabs" role="tablist" aria-label={ranking ? '榜单范围' : '科目'}>
      {ranking && <button type="button" role="tab" data-total-tab aria-selected={ranking.total}
        className={ranking.total ? 'active' : ''} onClick={() => ranking.setTotal(true)}>
        <Trophy size={15} aria-hidden="true" />总分
      </button>}
      {data.subjects.map(s => {
        const selected = !ranking?.total && subjectId === s.id;
        return <button key={s.id} type="button" role="tab" aria-selected={selected} {...sort.attributes(s.id)}
          {...sort.handlers(s.id)} title="拖动排序，Alt + 左右方向键调整"
          className={(selected ? 'active' : '') + sort.className(s.id)} onClick={() => {
            if (sort.suppressClick()) return;
            setSubjectId(s.id);
            ranking?.setTotal(false);
          }}>
          <GripVertical size={12} className="subject-drag-grip" aria-hidden="true" /><span>{s.icon}</span>{s.name}
        </button>;
      })}
    </div>
    {sort.drag && createPortal(<div className="subject-sort-ghost" style={{ left: sort.drag.x + 14, top: sort.drag.y + 14 }}>{sort.drag.name}</div>, document.body)}
  </>;
}
export function ClassSelect() { const { data } = useWorkspace(); const { classId, setClassId } = useScope(); return <SelectWrap><select aria-label="选择班级" value={classId} onChange={e => setClassId(e.target.value)}>{data.classes.filter(c => !c.archived).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}{!data.classes.length && <option value="">暂无班级</option>}</select></SelectWrap>; }
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => { if (dialog?.open) dialog.close(); }; }, []);
  return createPortal(<dialog className={'modal ' + (wide ? 'modal-wide' : '')} ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} aria-labelledby={id}><header><h2 id={id}>{title}</h2><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20} /></button></header>{children}</dialog>, document.body);
}
export function Confirm({ title, children, onClose, onConfirm, danger = false, label = '确认' }: { title: string; children: ReactNode; onClose: () => void; onConfirm: () => void; danger?: boolean; label?: string }) { return <Modal title={title} onClose={onClose}><div className="modal-body"><p className="confirm-text">{children}</p></div><footer><Button variant="secondary" onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{label}</Button></footer></Modal>; }
export function Toasts() { const { toast } = useWorkspace(); return toast ? <div className="toast" role="status"><Check size={18} />{toast}</div> : null; }
