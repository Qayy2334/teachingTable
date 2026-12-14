import { useRef, useState } from 'react';
import { GripVertical, Plus, Save, Trash2 } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { createPortal } from 'react-dom';
import { useSubjectSort } from '../hooks/useSubjectSort';
import { uid } from '../domain/engine';
import type { Subject } from '../domain/types';
import { removeSubject } from '../domain/subjects';
import { coursewareRepository } from '../services/coursewareRepository';
import { Badge, Button, Modal, PageHeading } from '../components/ui';

export function Settings() {
  const { data, update, notify, owner, remote, command, saving, saveBlocked } = useWorkspace();
  const [subject, setSubject] = useState(false);
  const [deletingSubject, setDeletingSubject] = useState<Subject | null>(null), [subjectBusy, setSubjectBusy] = useState(false), [subjectError, setSubjectError] = useState('');
  const sort = useSubjectSort('vertical', subjectBusy);
  const deletingSubjectRef = useRef(false);
  const deleteSubject = async () => {
    if (!deletingSubject || deletingSubjectRef.current || saving) return;
    deletingSubjectRef.current = true; setSubjectBusy(true); setSubjectError('');
    try {
      if (remote) await command('/subjects/' + encodeURIComponent(deletingSubject.id) + '/delete', {});
      else {
        const documents = await coursewareRepository.list(owner);
        const next = removeSubject(data, deletingSubject.id, documents);
        update(() => next);
      }
      setDeletingSubject(null); notify('科目已删除');
    } catch (error) { setSubjectError((error as Error).message); }
    finally { deletingSubjectRef.current = false; setSubjectBusy(false); }
  };
  return <>
    <PageHeading title="设置与数据" />
    <div className="settings-grid"><section className="panel settings-panel"><h3>教师资料</h3><form className="form-stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); update(d => ({ ...d, profile: { name: String(f.get('name')).trim(), school: String(f.get('school') || '').trim() } })); notify('教师资料已保存'); }}><label>称呼<input name="name" defaultValue={data.profile.name} maxLength={30} required /></label><label>学校<input name="school" defaultValue={data.profile.school} maxLength={80} placeholder="你的学校名称" /></label><Button type="submit"><Save size={16} />保存资料</Button></form></section>
      <section className="panel settings-panel"><div className="panel-heading"><h3>我的科目</h3><Button variant="secondary" disabled={saveBlocked} onClick={() => setSubject(true)}><Plus size={16} />添加科目</Button></div><p className="muted">每个科目的题库、排位积分和参赛次数独立统计。</p><div className="subject-settings-list">{data.subjects.map(s => <div key={s.id} {...sort.attributes(s.id)} className={sort.className(s.id)}><button className="icon-button subject-sort-handle" aria-label={'拖动排序' + s.name} title="拖动排序，Alt + 上下方向键调整" disabled={sort.unavailable} {...sort.handlers(s.id)}><GripVertical size={18} /></button><span className="subject-icon">{s.icon}</span><strong>{s.name}</strong><Badge color="gray">{data.banks.filter(b => b.subjectId === s.id).length} 个题库</Badge><Button variant="ghost" disabled={saving || subjectBusy} aria-label={'删除科目' + s.name} onClick={() => { setSubjectError(''); setDeletingSubject(s); }}><Trash2 size={16} />删除</Button></div>)}</div></section>
    </div>
    {sort.drag && createPortal(<div className="subject-sort-ghost" style={{ left: sort.drag.x + 14, top: sort.drag.y + 14 }}>{sort.drag.name}</div>, document.body)}
    {deletingSubject && <Modal title={'删除科目“' + deletingSubject.name + '”？'} onClose={() => { if (!deletingSubjectRef.current) setDeletingSubject(null); }}><div className="modal-body"><p className="confirm-text">删除后，该科目将从科目列表中移除。已有题库、课件或比赛记录的科目不能删除，至少保留一个科目。</p>{subjectError && <div className="inline-error" role="alert">{subjectError}</div>}</div><footer><Button variant="secondary" disabled={subjectBusy} onClick={() => setDeletingSubject(null)}>取消</Button><Button variant="danger" disabled={subjectBusy || saving} onClick={() => { void deleteSubject(); }}>{subjectBusy ? '正在删除…' : '确认删除'}</Button></footer></Modal>}
    {subject && <Modal title="添加一个教学科目" onClose={() => setSubject(false)}><form onSubmit={e => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')).trim(); if (!name) return; if (data.subjects.some(s => s.name === name)) { notify('这个科目已存在'); return; } if (!update(d => ({ ...d, subjects: [...d.subjects, { id: uid(), name, icon: '📖', color: 'purple' }] }))) return; setSubject(false); notify('新科目已添加'); }}><div className="modal-body form-stack"><label>科目名称<input name="name" maxLength={20} required placeholder="例如：科学" /></label></div><footer><Button variant="secondary" onClick={() => setSubject(false)}>取消</Button><Button type="submit">添加科目</Button></footer></form></Modal>}
  </>;
}
