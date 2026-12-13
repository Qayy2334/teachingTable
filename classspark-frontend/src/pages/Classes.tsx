import { useEffect, useState } from 'react';
import { Trash2, Armchair, Download, Pencil, Plus, Search, Upload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';
import { eligibility, getStandings, uid } from '../domain/engine';
import { DEFAULT_QUOTA } from '../domain/types';
import type { Student } from '../domain/types';
import { Avatar, Badge, Button, Empty, Modal, PageHeading, SubjectTabs, useScope } from '../components/ui';
import { ImportModal } from '../components/ImportModal';
import { downloadWorkbook } from '../services/excel';
import { DeleteDialog } from '../components/DeleteDialog';
import { deleteClass, deleteStudents } from '../domain/deletion';
import { cleanLocalDeletion } from '../services/coursewareRepository';

export function Classes() {
  const { data, update, notify, remote, command, owner } = useWorkspace(), { classId, subjectId, setClassId } = useScope(), navigate = useNavigate();
  const [search, setSearch] = useState(''), [importing, setImporting] = useState(false), [createClass, setCreateClass] = useState(false), [editing, setEditing] = useState<Student | 'new' | null>(null), [removing, setRemoving] = useState<{ kind: 'students' | 'class'; id: string; ids: string[]; name: string } | null>(null), [checked, setChecked] = useState<string[]>([]);
  const current = data.classes.find(c => c.id === classId), standings = getStandings(data, classId, subjectId), quota = data.quotas[classId + ':' + subjectId] || DEFAULT_QUOTA;
  const roster = data.students.filter(s => s.classId === classId && !s.archived && (s.name.includes(search) || s.number.includes(search))).sort((a, b) => a.number.localeCompare(b.number, 'zh-CN', { numeric: true }));
  useEffect(() => { setChecked([]); }, [classId, search]);
  const chosen = checked.filter(id => roster.some(s => s.id === id));
  const remove = async () => {
    if (!removing) return;
    if (remote) await command(removing.kind === 'class' ? '/classes/' + encodeURIComponent(removing.id) + '/delete' : '/students/delete', removing.kind === 'class' ? {} : { classId: removing.id, studentIds: removing.ids });
    else {
      const next = removing.kind === 'class' ? deleteClass(data, removing.id) : deleteStudents(data, removing.id, removing.ids);
      if (removing.kind === 'class') await cleanLocalDeletion(owner, 'class', removing.id);
      update(() => next);
    }
    setChecked([]); notify(removing.kind === 'class' ? '班级已删除' : '已删除 ' + removing.ids.length + ' 位学生');
  };
  const saveClass = (form: HTMLFormElement) => { const f = new FormData(form), name = String(f.get('name')).trim(); if (!name) return; if (data.classes.some(c => c.name === name && !c.archived)) { notify('班级名称已存在'); return; } const id = uid(); update(d => ({ ...d, classes: [...d.classes, { id, name, description: String(f.get('description') || '').trim(), color: ['purple', 'green', 'yellow'][d.classes.length % 3] }] })); setClassId(id); setCreateClass(false); notify('新班级已创建'); };
  const saveStudent = (form: HTMLFormElement) => { const f = new FormData(form), name = String(f.get('name')).trim(), number = String(f.get('number')).trim(); if (!name || !number) return; const id = editing && editing !== 'new' ? editing.id : uid(); if (data.students.some(s => s.classId === classId && s.number === number && s.id !== id)) { notify('本班已存在这个学号，请修改学号或恢复原学生'); return; } update(d => ({ ...d, students: editing === 'new' ? [...d.students, { id, classId, name, number, avatar: d.students.length % 8 }] : d.students.map(s => s.id === id ? { ...s, name, number } : s) })); setEditing(null); notify('学生资料已保存'); };
  return <>
    <PageHeading title="我的班级"><Button variant="secondary" onClick={() => setCreateClass(true)}><Plus size={17} />新建班级</Button><Button onClick={() => setImporting(true)}><Upload size={17} />Excel 导入名单</Button></PageHeading>
    <div className="class-cards">{data.classes.filter(c => !c.archived).map((c, i) => <button key={c.id} className={'class-select-card ' + c.color + '-soft ' + (c.id === classId ? 'selected' : '')} onClick={() => setClassId(c.id)}><span className="class-card-symbol">{['🏡', '🌳', '🎒'][i % 3]}</span><div><strong>{c.name}</strong><small>{data.students.filter(s => s.classId === c.id && !s.archived).length} 位同学</small></div>{c.id === classId && <span className="class-selected-dot" />}</button>)}</div>
    {current ? <section className="panel roster-panel"><div className="panel-heading"><div><h3>{current.name} <Badge color="gray">学生名单</Badge></h3></div><div className="button-group"><Button variant="danger" onClick={() => setRemoving({ kind: 'class', id: current.id, ids: [], name: current.name })}><Trash2 size={16} />删除班级</Button><Button variant="secondary" onClick={() => navigate('/seating')}><Armchair size={16} />座位表</Button><Button variant="secondary" onClick={async () => { try { await downloadWorkbook(data.students.filter(s => s.classId === classId && !s.archived).map(s => ({ 班级: current.name, 学号: s.number, 姓名: s.name })), current.name + '-学生名单.xlsx'); } catch { notify('导出失败，请重试'); } }} disabled={!roster.length}><Download size={16} />导出</Button><Button onClick={() => setEditing('new')}><Plus size={16} />添加学生</Button></div></div>
      <div className="table-toolbar"><SubjectTabs /><label className="search-box"><Search size={17} /><input placeholder="搜索姓名、学号…" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
      <div className="selection-toolbar"><Button variant="danger" disabled={!chosen.length} onClick={() => setRemoving({ kind: 'students', id: classId, ids: chosen, name: chosen.length + ' 位学生' })}><Trash2 size={16} />批量删除{chosen.length ? '（' + chosen.length + '）' : ''}</Button></div>
      <div className="table-scroll"><table><thead><tr><th><input type="checkbox" className="selection-checkbox" aria-label="全选当前学生" checked={roster.length > 0 && chosen.length === roster.length} ref={node => { if (node) node.indeterminate = chosen.length > 0 && chosen.length < roster.length; }} onChange={e => setChecked(e.target.checked ? roster.map(s => s.id) : [])} /></th><th>学号</th><th>学生</th><th>本周积分</th><th>参赛 / 胜 / 负</th><th>参赛资格</th><th className="align-right">操作</th></tr></thead><tbody>{roster.map(s => { const standing = standings.find(x => x.student.id === s.id), reason = eligibility(standing, quota); return <tr key={s.id}><td><input type="checkbox" className="selection-checkbox" aria-label={'选择学生' + s.name} checked={chosen.includes(s.id)} onChange={e => setChecked(ids => e.target.checked ? [...ids, s.id] : ids.filter(id => id !== s.id))} /></td><td className="mono muted">{s.number}</td><td><div className="student-cell"><Avatar index={s.avatar} /><strong>{s.name}</strong></div></td><td><strong className="purple-text">{standing?.points || 0}</strong><span className="muted small"> 分</span></td><td>{standing?.played || 0}<span className="table-slash">/</span>{standing?.wins || 0}<span className="table-slash">/</span>{standing?.losses || 0}</td><td><Badge color={reason ? 'gray' : 'green'}>{reason || '可以参赛'}</Badge></td><td className="align-right"><button className="icon-button" aria-label={'编辑' + s.name} onClick={() => setEditing(s)}><Pencil size={16} /></button><button className="icon-button" aria-label={'删除学生' + s.name} onClick={() => setRemoving({ kind: 'students', id: classId, ids: [s.id], name: s.name })}><Trash2 size={16} /></button></td></tr>; })}</tbody></table></div>
      {!roster.length && <Empty title={search ? '没有找到这位同学' : '班级还没有学生'} description={search ? '试试其他姓名或学号。' : '通过 Excel 导入，或手动添加第一位同学。'} />}
      <div className="table-foot">共 {roster.length} 位同学<span>周积分按当前科目统计 · 历史比赛始终保留</span></div>
    </section> : <section className="panel"><Empty title="暂无班级" description="上传包含班级、学号和姓名的 Excel，系统会自动为你建班。"><Button onClick={() => setImporting(true)}><Upload size={17} />导入学生名单</Button></Empty></section>}
    {createClass && <Modal title="创建一个新班级" onClose={() => setCreateClass(false)}><form onSubmit={e => { e.preventDefault(); saveClass(e.currentTarget); }}><div className="modal-body form-stack"><label>班级名称<input name="name" required maxLength={40} placeholder="例如：四年级（3）班" autoFocus /></label><label>班级说明（选填）<textarea name="description" maxLength={120} placeholder="输入班级说明" rows={3} /></label></div><footer><Button variant="secondary" onClick={() => setCreateClass(false)}>取消</Button><Button type="submit">创建班级</Button></footer></form></Modal>}
    {editing && <Modal title={editing === 'new' ? '添加学生' : '编辑学生资料'} onClose={() => setEditing(null)}><form onSubmit={e => { e.preventDefault(); saveStudent(e.currentTarget); }}><div className="modal-body form-stack"><label>学号<input name="number" required maxLength={40} defaultValue={editing === 'new' ? '' : editing.number} placeholder="保留前导零，例如 001" /></label><label>姓名<input name="name" required maxLength={30} defaultValue={editing === 'new' ? '' : editing.name} placeholder="学生姓名" /></label></div><footer><Button variant="secondary" onClick={() => setEditing(null)}>取消</Button><Button type="submit">保存资料</Button></footer></form></Modal>}
    {removing && <DeleteDialog title={removing.kind === 'class' ? '删除班级？' : '删除学生？'} onClose={() => setRemoving(null)} onConfirm={remove}>{removing.kind === 'class' ? `删除「${removing.name}」及其全部学生、座位表和参赛规则。` : `删除 ${removing.name}，并移除对应座位。`}历史比赛记录保留。此操作无法撤销。</DeleteDialog>}
    {importing && <ImportModal kind="students" onClose={() => setImporting(false)} />}
  </>;
}
