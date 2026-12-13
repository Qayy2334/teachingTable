import { useRef, useState } from 'react';
import { ArchiveRestore, Database, Download, Plus, RotateCcw, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { createWorkspace } from '../data/seed';
import { uid } from '../domain/engine';
import type { Subject, Workspace } from '../domain/types';
import { removeSubject } from '../domain/subjects';
import { coursewareRepository } from '../services/coursewareRepository';
import { Badge, Button, Confirm, Modal, PageHeading } from '../components/ui';

function downloadJSON(data: unknown, filename: string) { const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export function Settings() {
  const { data, update, notify, owner, remote, command, saving } = useWorkspace();
  const [reset, setReset] = useState(false), [subject, setSubject] = useState(false), [restore, setRestore] = useState<Workspace | null>(null);
  const [deletingSubject, setDeletingSubject] = useState<Subject | null>(null), [subjectBusy, setSubjectBusy] = useState(false), [subjectError, setSubjectError] = useState('');
  const file = useRef<HTMLInputElement>(null);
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
  const importBackup = async (f?: File) => { if (!f) return; try { if (f.size > 15 * 1024 * 1024) throw new Error('备份文件最大为 15 MB'); const value = JSON.parse(await f.text()) as Workspace; if (value.version !== 1 || !Array.isArray(value.students) || !Array.isArray(value.classes) || !Array.isArray(value.matches) || !Array.isArray(value.banks) || !Array.isArray(value.subjects) || !value.profile || !value.seats || !value.quotas || !value.classes.every(x => typeof x.id === 'string' && typeof x.name === 'string') || !value.students.every(x => typeof x.id === 'string' && typeof x.name === 'string' && typeof x.classId === 'string') || !value.banks.every(x => typeof x.id === 'string' && Array.isArray(x.questions) && x.questions.every(q => typeof q.text === 'string' && Array.isArray(q.options) && q.options.length === 4 && q.options.every(o => typeof o === 'string') && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4))) throw new Error('备份格式不正确，请选择课趣导出的 JSON 文件'); setRestore(value); } catch (e) { notify((e as Error).message); } };
  return <>
    <PageHeading title="设置与数据" />
    <div className="settings-grid"><section className="panel settings-panel"><h3>教师资料</h3><form className="form-stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); update(d => ({ ...d, profile: { name: String(f.get('name')).trim(), school: String(f.get('school') || '').trim() } })); notify('教师资料已保存'); }}><label>称呼<input name="name" defaultValue={data.profile.name} maxLength={30} required /></label><label>学校<input name="school" defaultValue={data.profile.school} maxLength={80} placeholder="你的学校名称" /></label><Button type="submit"><Save size={16} />保存资料</Button></form></section>
      <section className="panel settings-panel"><div className="panel-heading"><h3>我的科目</h3><Button variant="secondary" onClick={() => setSubject(true)}><Plus size={16} />添加科目</Button></div><p className="muted">每个科目的题库、排位积分和参赛次数独立统计。</p><div className="subject-settings-list">{data.subjects.map(s => <div key={s.id}><span>{s.icon}</span><strong>{s.name}</strong><Badge color="gray">{data.banks.filter(b => b.subjectId === s.id).length} 个题库</Badge><Button variant="ghost" disabled={saving || subjectBusy} aria-label={'删除科目' + s.name} onClick={() => { setSubjectError(''); setDeletingSubject(s); }}><Trash2 size={16} />删除</Button></div>)}</div></section>
      <section className="panel settings-panel"><h3><Database size={19} />数据备份</h3><p className="muted">{remote ? '教学数据保存在服务器。可导出 JSON 备份；恢复备份仅恢复班级、学生、题库和座位表，不导入客户端比赛结果。' : '资料保存在当前浏览器，请定期导出备份。'}此备份包含班级、学生、题库、比赛和座位表，不含课件文件及课件进度；课件请在“我的课件”中单独下载原文件。</p><div className="settings-actions"><Button variant="secondary" onClick={() => downloadJSON(data, '课趣-教学数据备份-' + new Date().toISOString().slice(0, 10) + '.json')}><Download size={16} />导出教学数据备份</Button><Button variant="secondary" onClick={() => file.current?.click()}><Upload size={16} />恢复备份</Button></div><input ref={file} type="file" accept=".json" className="file-input" aria-label="选择数据备份" onChange={e => { void importBackup(e.target.files?.[0]); e.target.value = ''; }} /><div className="settings-callout"><ShieldCheck size={20} /><span>导出的备份包含学生姓名和比赛记录，请妥善保管。</span></div></section>
      <section className="panel settings-panel"><h3>归档的学生</h3><p className="muted">学生归档后，历史比赛与积分继续保留。</p><div className="archived-list">{data.students.filter(s => s.archived).map(s => <div key={s.id}><span><strong>{s.name}</strong><small>{data.classes.find(c => c.id === s.classId)?.name} · {s.number}</small></span><Button variant="secondary" onClick={() => { update(d => ({ ...d, students: d.students.map(x => x.id === s.id ? { ...x, archived: false } : x) })); notify('学生已恢复到原班级'); }}><ArchiveRestore size={15} />恢复</Button></div>)}{!data.students.some(s => s.archived) && <p className="muted">暂无归档学生</p>}</div></section>
      <section className="panel settings-panel rules-help"><h3>课堂规则速查</h3><p>场内：答对 +10，答错及超时未答 −5；双方同分时比较完成用时，仍相同则平局。</p><p>排位：赢一场 +10，输一场 −5，最低 0 分。平局积分不变，计参赛，不计失败。</p><p>周榜：每周一 00:00（UTC+8）开始新一周；历史榜单由比赛记录计算，可随时查看。</p><p>取消的比赛不计次数或积分；已结算比赛可填写原因撤销，由系统重新计算所属周数据。</p></section>
      <section className="panel settings-panel reset-panel"><h3>重新开始</h3><p className="muted">重置当前账号的教学空间前，请先导出备份。其他账号的数据不会受到影响。</p><Button variant="secondary" onClick={() => setReset(true)}><RotateCcw size={16} />{owner === 'demo' ? '恢复示例数据' : '重置当前教学空间'}</Button></section>
    </div>
    {deletingSubject && <Modal title={'删除科目“' + deletingSubject.name + '”？'} onClose={() => { if (!deletingSubjectRef.current) setDeletingSubject(null); }}><div className="modal-body"><p className="confirm-text">删除后，该科目将从科目列表中移除。已有题库、课件或比赛记录的科目不能删除，至少保留一个科目。</p>{subjectError && <div className="inline-error" role="alert">{subjectError}</div>}</div><footer><Button variant="secondary" disabled={subjectBusy} onClick={() => setDeletingSubject(null)}>取消</Button><Button variant="danger" disabled={subjectBusy || saving} onClick={() => { void deleteSubject(); }}>{subjectBusy ? '正在删除…' : '确认删除'}</Button></footer></Modal>}
    {subject && <Modal title="添加一个教学科目" onClose={() => setSubject(false)}><form onSubmit={e => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('name')).trim(); if (!name) return; if (data.subjects.some(s => s.name === name)) { notify('这个科目已存在'); return; } update(d => ({ ...d, subjects: [...d.subjects, { id: uid(), name, icon: '📖', color: 'purple' }] })); setSubject(false); notify('新科目已添加'); }}><div className="modal-body form-stack"><label>科目名称<input name="name" maxLength={20} required placeholder="例如：科学" /></label></div><footer><Button variant="secondary" onClick={() => setSubject(false)}>取消</Button><Button type="submit">添加科目</Button></footer></form></Modal>}
    {reset && <Confirm title="重置当前教学空间？" danger label="确认重置" onClose={() => setReset(false)} onConfirm={() => { if (remote) { void command('/workspace/reset').then(() => { setReset(false); notify('教学空间已重置'); }).catch(e => notify(e.message)); return; } const next = createWorkspace(owner === 'demo'); if (owner !== 'demo') next.profile = data.profile; update(() => next, true); setReset(false); notify('教学空间已重置'); }}>这会替换当前账号的班级、名单、题库、比赛记录和座位表。请先导出备份，之后可以通过备份恢复。</Confirm>}
    {restore && <Confirm title="用备份恢复当前空间？" label="确认恢复" onClose={() => setRestore(null)} onConfirm={() => { update(() => ({ ...restore, activeMatch: undefined }), true); setRestore(null); notify('备份已恢复，未完成的比赛不会恢复计时'); }}>将用备份中的 {restore.classes.length} 个班级、{restore.students.length} 名学生和 {restore.banks.length} 个题库替换当前空间。建议先导出当前数据。</Confirm>}
  </>;
}
