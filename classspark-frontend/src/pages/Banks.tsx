import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { uid } from '../domain/engine';
import type { Question } from '../domain/types';
import { Badge, Button, Empty, Modal, PageHeading, SubjectTabs, useScope } from '../components/ui';
import { ImportModal } from '../components/ImportModal';
import { downloadWorkbook, questionSignature, questionsToRows } from '../services/excel';
import { OPTION_LABELS } from '../domain/questions';
import { QuestionEditor } from '../components/QuestionEditor';
import { DeleteDialog } from '../components/DeleteDialog';
import { deleteBank, deleteQuestions } from '../domain/deletion';
import { cleanLocalDeletion } from '../services/coursewareRepository';

export function Banks() {
  const { data, update, notify, remote, command, owner, saveBlocked } = useWorkspace(), { subjectId, setSubjectId } = useScope();
  const [selected, setSelected] = useState<string | null>(null), [search, setSearch] = useState(''), [create, setCreate] = useState(false), [importing, setImporting] = useState(false), [editing, setEditing] = useState<Question | 'new' | null>(null), [removing, setRemoving] = useState<{ kind: 'bank' | 'questions'; id: string; ids: string[]; name: string } | null>(null), [checked, setChecked] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null), [renameError, setRenameError] = useState('');
  const openRename = (target: { id: string; name: string }) => { setRenaming({ id: target.id, name: target.name }); setRenameError(''); };
  const saveName = (form: HTMLFormElement) => {
    if (!renaming) return;
    const name = String(new FormData(form).get('name') || '').trim(), target = data.banks.find(b => b.id === renaming.id);
    if (!name) { setRenameError('请输入题库名称'); return; }
    if (name.length > 50) { setRenameError('题库名称最多 50 个字'); return; }
    if (!target) { setRenameError('题库已被删除，请关闭弹窗后刷新'); return; }
    if (target.name !== renaming.name) { setRenameError('题库名称已更新，请关闭后重新打开'); return; }
    if (name !== target.name) {
      if (!update(d => ({ ...d, banks: d.banks.map(b => b.id === target.id ? { ...b, name, updatedAt: Date.now() } : b) }))) { setRenameError('请先处理未保存的修改'); return; }
      notify('题库名称已更新');
    }
    setRenaming(null);
  };
  const bank = data.banks.find(b => b.id === selected), subject = data.subjects.find(s => s.id === subjectId);
  const filtered = data.banks.filter(b => b.subjectId === subjectId && (b.name.includes(search) || b.description.includes(search)));
  const visibleQuestions = bank?.questions.filter(q => q.text.includes(search)) || [];
  const chosen = checked.filter(id => visibleQuestions.some(q => q.id === id));
  useEffect(() => { setChecked([]); }, [selected, search]);
  const remove = async () => {
    if (!removing) return;
    if (remote) await command('/banks/' + encodeURIComponent(removing.id) + (removing.kind === 'bank' ? '/delete' : '/questions/delete'), removing.kind === 'bank' ? {} : { questionIds: removing.ids });
    else {
      const next = removing.kind === 'bank' ? deleteBank(data, removing.id) : deleteQuestions(data, removing.id, removing.ids);
      if (removing.kind === 'bank') await cleanLocalDeletion(owner, 'bank', removing.id);
      update(() => next);
    }
    if (removing.kind === 'bank') { setSelected(null); setSearch(''); }
    setChecked([]); notify(removing.kind === 'bank' ? '题库已删除' : '已删除 ' + removing.ids.length + ' 道题目');
  };
  const saveQuestion = (question: Question): string | undefined => {
    if (!bank) return '题库不存在，请刷新页面';
    if (bank.questions.some(q => q.id !== question.id && questionSignature(q) === questionSignature(question))) return '题库中已有完全相同的题目';
    if (!update(d => ({ ...d, banks: d.banks.map(b => b.id === bank.id ? { ...b, updatedAt: Date.now(), questions: editing === 'new' ? [...b.questions, question] : b.questions.map(q => q.id === question.id ? question : q) } : b) }))) return '请先处理未保存的修改，当前题目内容已保留';
    setEditing(null); notify('题目已保存');
  };
  return <>
    <PageHeading title={bank ? bank.name : '我的题库'} subtitle={bank ? (data.subjects.find(s => s.id === bank.subjectId)?.name || '') + ' · ' + bank.description : undefined}>{bank ? <><Button variant="secondary" disabled={saveBlocked} onClick={() => openRename(bank)}><Pencil size={16} />改名</Button><Button variant="danger" onClick={() => setRemoving({ kind: 'bank', id: bank.id, ids: [], name: bank.name })}><Trash2 size={16} />删除题库</Button><Button variant="secondary" onClick={() => { setSelected(null); setSearch(''); }}><ArrowLeft size={16} />返回题库</Button><Button variant="secondary" disabled={saveBlocked} onClick={() => setImporting(true)}><Upload size={16} />Excel 导入</Button><Button disabled={saveBlocked} onClick={() => { setEditing('new'); }}><Plus size={16} />新增题目</Button></> : <Button disabled={saveBlocked} onClick={() => setCreate(true)}><Plus size={17} />创建题库</Button>}</PageHeading>
    {bank ? <section className="panel"><div className="table-toolbar"><div className="button-group"><Badge>{bank.questions.length} 道单选题</Badge><Badge color="gray">纯文字题库</Badge></div><Button variant="secondary" disabled={!bank.questions.length} onClick={async () => { try { await downloadWorkbook(questionsToRows(bank.questions), bank.name + '.xlsx'); } catch { notify('导出失败，请重试'); } }}><Download size={16} />导出题库</Button></div><label className="search-box bank-search"><Search size={17} /><input placeholder="搜索题目内容…" value={search} onChange={e => setSearch(e.target.value)} /></label><div className="selection-toolbar"><label><input type="checkbox" className="selection-checkbox" aria-label="全选当前题目" checked={visibleQuestions.length > 0 && chosen.length === visibleQuestions.length} ref={node => { if (node) node.indeterminate = chosen.length > 0 && chosen.length < visibleQuestions.length; }} onChange={e => setChecked(e.target.checked ? visibleQuestions.map(q => q.id) : [])} />全选</label><Button variant="danger" disabled={!chosen.length} onClick={() => setRemoving({ kind: 'questions', id: bank.id, ids: chosen, name: chosen.length + ' 道题目' })}><Trash2 size={16} />批量删除{chosen.length ? '（' + chosen.length + '）' : ''}</Button></div><div className="question-list">{visibleQuestions.map((q, i) => <article key={q.id} className="question-row"><input type="checkbox" className="selection-checkbox" aria-label={'选择题目' + (i + 1)} checked={chosen.includes(q.id)} onChange={e => setChecked(ids => e.target.checked ? [...ids, q.id] : ids.filter(id => id !== q.id))} /><span className="question-number">{String(i + 1).padStart(2, '0')}</span><div className="question-body"><h3>{q.text}</h3><div className="question-options">{q.options.map((option, j) => <span key={j} className={j === q.answer ? 'answer-option' : ''}><b>{OPTION_LABELS[j]}</b>{option}</span>)}</div>{q.explanation && <p className="question-explanation">解析：{q.explanation}</p>}</div><div className="question-actions"><button className="icon-button" aria-label={'编辑题目' + (i + 1)} disabled={saveBlocked} onClick={() => { setEditing(q); }}><Pencil size={17} /></button><button className="icon-button" aria-label={'删除题目' + (i + 1)} onClick={() => setRemoving({ kind: 'questions', id: bank.id, ids: [q.id], name: q.text })}><Trash2 size={17} /></button></div></article>)}</div>{!bank.questions.length && <Empty title="暂无题目" description="通过 Excel 批量导入，也可以手动添加单道题目。"><Button onClick={() => setImporting(true)}><Upload size={16} />导入题目</Button></Empty>}</section> : <>
      <div className="page-filter-row"><SubjectTabs /><label className="search-box"><Search size={17} /><input placeholder="搜索题库…" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
      <div className="bank-grid">{filtered.map((b, i) => <article key={b.id} className="bank-card"><button className={'bank-cover bank-cover-' + (subject?.color || 'purple')} onClick={() => { setSelected(b.id); setSearch(''); }}><span className="bank-cover-circle" /><span className="bank-art">{b.icon}</span><span className="bank-cover-spark">✦</span><Badge color="white">{subject?.name}</Badge></button><div className="bank-card-body"><div className="bank-card-title"><h3>{b.name}</h3><div className="button-group"><button className="icon-button" aria-label={'改名题库' + b.name} title="改名" disabled={saveBlocked} onClick={() => openRename(b)}><Pencil size={17} /></button><button className="icon-button" aria-label={'删除题库' + b.name} onClick={() => setRemoving({ kind: 'bank', id: b.id, ids: [], name: b.name })}><Trash2 size={17} /></button></div></div><p>{b.description}</p><div className="bank-meta"><span>{b.questions.length} 道题目</span><span>文字单选</span></div><div className="bank-card-footer"><small>更新于 {new Date(b.updatedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</small><button className="text-link" onClick={() => { setSelected(b.id); setSearch(''); }}>管理题目 <Pencil size={14} /></button></div></div></article>)}<button className="new-bank-card" disabled={saveBlocked} onClick={() => setCreate(true)}><span><Plus size={28} /></span><strong>创建一个新题库</strong></button></div>
      <div className="gentle-banner"><span>💡</span><div><strong>Excel 题目模板</strong><p>成语补全、古诗填空、英语词义、数学口算……都能通过同一份单选题模板导入。</p></div><Button variant="secondary" onClick={() => setCreate(true)}>开始创建</Button></div>
    </>}
    {create && <Modal title="创建一个新题库" onClose={() => setCreate(false)}><form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), name = String(f.get('name')).trim(); if (!name) return; const id = uid(), sid = String(f.get('subject')); if (!update(d => ({ ...d, banks: [...d.banks, { id, name, subjectId: sid, description: String(f.get('description') || '').trim(), icon: sid === 'english' ? '🍎' : sid === 'math' ? '🚀' : '📚', questions: [], updatedAt: Date.now() }] }))) return; setSubjectId(sid); setCreate(false); setSelected(id); setSearch(''); notify('题库已创建，可以添加题目了'); }}><div className="modal-body form-stack"><label>题库名称<input name="name" required maxLength={50} placeholder="例如：四年级成语第一单元" /></label><label>所属科目<select name="subject" defaultValue={subjectId}>{data.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>题库说明<input name="description" maxLength={120} placeholder="例如：成语补全与释义选择" /></label></div><footer><Button variant="secondary" onClick={() => setCreate(false)}>取消</Button><Button type="submit">创建题库</Button></footer></form></Modal>}
    {renaming && <Modal title="题库改名" onClose={() => setRenaming(null)}><form onSubmit={e => { e.preventDefault(); saveName(e.currentTarget); }}><div className="modal-body form-stack"><label>题库名称<input name="name" required maxLength={50} defaultValue={renaming.name} autoFocus onChange={() => setRenameError('')} /></label>{renameError && <div className="inline-error" role="alert">{renameError}</div>}</div><footer><Button variant="secondary" onClick={() => setRenaming(null)}>取消</Button><Button type="submit" disabled={saveBlocked}>保存名称</Button></footer></form></Modal>}
    {editing && bank && <QuestionEditor key={editing === 'new' ? 'new' : editing.id} question={editing === 'new' ? undefined : editing} onSave={saveQuestion} onClose={() => setEditing(null)} />}
    {removing && <DeleteDialog title={removing.kind === 'bank' ? '删除题库？' : '删除题目？'} onClose={() => setRemoving(null)} onConfirm={remove}>{removing.kind === 'bank' ? `删除「${removing.name}」及其全部题目，并解除课件与该题库的关联。课件文件保留。` : `删除 ${removing.name}。`}历史比赛的题目快照保留。此操作无法撤销。</DeleteDialog>}
    {importing && bank && <ImportModal kind="questions" bankId={bank.id} onClose={() => setImporting(false)} />}
  </>;
}
