import { useEffect, useMemo, useState } from 'react';
import { Clock3, Download, FileUp, FolderOpen, Heart, Monitor, MoreHorizontal, Pencil, Play, RotateCcw, Search, Trash2, Upload, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';
import { Badge, Button, Confirm, Empty, Modal, PageHeading } from '../components/ui';
import { CoursewareCover } from '../components/courseware/SlideSurface';
import type { Courseware } from '../domain/courseware';
import { formatFileSize, validateCoursewareFile } from '../domain/courseware';
import { uid } from '../domain/engine';
import { coursewareRepository as repository } from '../services/coursewareRepository';
import { downloadCourseware, forgetCourseware, prepareCourseware, rememberCourseware } from '../services/coursewareRenderer';

type Filter = 'all' | 'recent' | 'favorites' | 'trash';
type Editor = { document?: Courseware; replace?: boolean };
export function CoursewareLibrary() {
  const { data, owner, notify, remote } = useWorkspace(), navigate = useNavigate();
  const [documents, setDocuments] = useState<Courseware[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all'), [subject, setSubject] = useState('all'), [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Editor>(), [menu, setMenu] = useState<string>(), [deleting, setDeleting] = useState<Courseware>();
  const reload = async () => { try { setError(''); setDocuments(await repository.list(owner)); } catch (e) { setError((e as Error).message); } finally { setLoading(false); } };
  useEffect(() => { let alive = true; setLoading(true); setDocuments([]); repository.list(owner).then(result => { if (alive) { setDocuments(result); setError(''); } }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); }); return () => { alive = false; }; }, [owner]);
  const active = documents.filter(doc => !doc.trashedAt), trash = documents.filter(doc => !!doc.trashedAt);
  const visible = useMemo(() => documents.filter(doc => {
    if (filter === 'trash' ? !doc.trashedAt : !!doc.trashedAt) return false;
    if (filter === 'favorites' && !doc.favorite || filter === 'recent' && !doc.lastOpenedAt) return false;
    return (subject === 'all' || doc.subjectId === subject) && (doc.name + doc.description + doc.unit + doc.grade + doc.fileName).toLowerCase().includes(search.toLowerCase().trim());
  }).sort((a, b) => filter === 'recent' ? (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0) : b.updatedAt - a.updatedAt), [documents, filter, subject, search]);
  const change = async (doc: Courseware, updates: Partial<Courseware>, message?: string) => {
    try { await repository.save({ ...doc, ...updates }); await reload(); if (message) notify(message); } catch (e) { notify((e as Error).message); } setMenu(undefined);
  };
  const download = (doc: Courseware) => { setMenu(undefined); void downloadCourseware(doc).catch(e => notify(e.message)); };
  return <>
    <PageHeading title="我的课件"><Button onClick={() => setEditor({})}><Upload size={17} />上传课件</Button></PageHeading>
    
    <div className="cw-storage-note"><Monitor size={17} /><span>{remote ? '课件已保存于服务器，可在其他设备登录后打开。' : '文件保存在当前浏览器。'}</span><Badge color="green">PPTX / PDF</Badge></div>
    <div className="cw-toolbar"><div className="cw-filter-tabs" aria-label="课件分类">{([
      ['all', '全部课件', FolderOpen, active.length], ['recent', '最近打开', Clock3, active.filter(doc => doc.lastOpenedAt).length], ['favorites', '我的收藏', Heart, active.filter(doc => doc.favorite).length], ['trash', '回收站', Trash2, trash.length],
    ] as const).map(([id, label, Icon, count]) => <button key={id} className={filter === id ? 'active' : ''} aria-pressed={filter === id} onClick={() => { setFilter(id); setMenu(undefined); }}><Icon size={16} />{label}<small>{count}</small></button>)}</div><div className="cw-find"><label className="cw-search"><Search size={17} /><input aria-label="搜索课件" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索课件、单元" />{search && <button aria-label="清空搜索" onClick={() => setSearch('')}><X size={14} /></button>}</label><select aria-label="筛选课件科目" value={subject} onChange={e => setSubject(e.target.value)}><option value="all">全部科目</option>{data.subjects.map(item => <option key={item.id} value={item.id}>{item.icon} {item.name}</option>)}</select></div></div>
    <div className="cw-section-heading"><h3>{filter === 'trash' ? '回收站' : filter === 'recent' ? '最近打开' : filter === 'favorites' ? '我的收藏' : '全部课件'}<span>{visible.length} 份</span></h3><span>{filter === 'trash' ? '手动清空前，随时可以恢复' : '按最近更新排序'}</span></div>
    {error ? <section className="panel"><Empty title="课件库暂时打不开" description={error}><Button onClick={() => { void reload(); }}>重新加载</Button></Empty></section> : loading ? <div className="cw-loading" role="status">正在加载课件…</div> : <div className="cw-grid">{visible.map(doc => {
      const currentSubject = data.subjects.find(item => item.id === doc.subjectId), bank = data.banks.find(item => item.id === doc.bankId);
      return <article className="cw-card" key={doc.id}>
        <button className="cw-card-cover" disabled={!!doc.trashedAt} onClick={() => navigate('/courseware/' + doc.id)} aria-label={'打开课件：' + doc.name}><CoursewareCover document={doc} /><span className="cw-file-chip">{doc.kind.toUpperCase()}<i />{doc.pageCount} 页</span>{!doc.trashedAt && <span className="cw-open-overlay"><Play size={23} fill="currentColor" />打开课件</span>}</button>
        <div className="cw-card-body"><div className="cw-card-meta"><Badge color={currentSubject?.color || 'purple'}>{currentSubject?.icon} {currentSubject?.name || '未分类'}</Badge>{doc.grade && <span>{doc.grade}</span>}{!doc.trashedAt && <button className={'cw-favorite ' + (doc.favorite ? 'selected' : '')} aria-label={(doc.favorite ? '取消收藏：' : '收藏：') + doc.name} onClick={() => { void change(doc, { favorite: !doc.favorite }); }}><Heart size={17} fill={doc.favorite ? 'currentColor' : 'none'} /></button>}</div><h3 title={doc.name}>{doc.name}</h3>{(doc.unit || doc.description) && <p>{doc.unit || doc.description}</p>}{bank && <div className="cw-card-bank">已关联 {bank.name}</div>}<div className="cw-card-footer"><small>{formatFileSize(doc.size)} · {new Date(doc.updatedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} 更新</small>{doc.trashedAt ? <><button title="恢复课件" aria-label={'恢复：' + doc.name} onClick={() => { void change(doc, { trashedAt: undefined }, '课件已恢复'); }}><RotateCcw size={16} /></button><button title="永久删除" aria-label={'永久删除：' + doc.name} onClick={() => setDeleting(doc)}><Trash2 size={16} /></button></> : <div className="cw-menu-anchor"><button aria-label={'课件操作：' + doc.name} aria-expanded={menu === doc.id} onClick={() => setMenu(menu === doc.id ? undefined : doc.id)}><MoreHorizontal size={21} /></button>{menu === doc.id && <><button className="cw-menu-dismiss" aria-label="关闭课件操作" onClick={() => setMenu(undefined)} /><div className="cw-menu"><button onClick={() => { setEditor({ document: doc }); setMenu(undefined); }}><Pencil size={15} />编辑课件信息</button><button onClick={() => { setEditor({ document: doc, replace: true }); setMenu(undefined); }}><FileUp size={15} />替换课件文件</button><button onClick={() => download(doc)}><Download size={15} />下载原文件</button><button onClick={() => { void change(doc, { trashedAt: Date.now() }, '已移入回收站，可随时恢复'); }}><Trash2 size={15} />移入回收站</button></div></>}</div>}</div></div>
      </article>;
    })}{filter === 'all' && !search && subject === 'all' && <button className="cw-upload-card" onClick={() => setEditor({})}><span><Upload size={27} /></span><strong>上传课件</strong><p>点击上传 PPTX / PDF</p><small>单个文件最大 100 MB · 最多 200 页</small></button>}</div>}
    {!loading && !error && !visible.length && !(filter === 'all' && !search && subject === 'all') && <section className="panel"><Empty title={filter === 'trash' ? '回收站空空的' : '这里还没有课件'} description={search ? '换个关键词，或试试其他科目。' : filter === 'recent' ? '打开一份课件，它就会出现在这里。' : filter === 'favorites' ? '点击课件卡片上的爱心，收藏常用课件。' : filter === 'trash' ? '' : '请上传课件。'} /></section>}
    {editor && <CoursewareEditor editor={editor} onClose={() => setEditor(undefined)} onSaved={() => { setEditor(undefined); void reload(); }} />}
    {deleting && <Confirm title="永久删除这份课件？" danger label="永久删除" onClose={() => setDeleting(undefined)} onConfirm={() => { void repository.purge(deleting).then(() => { forgetCourseware(deleting); setDeleting(undefined); void reload(); notify('课件及本地上课进度已删除'); }).catch(e => notify(e.message)); }}>将删除“{deleting.name}”的原文件和所有班级的上课进度，无法恢复。</Confirm>}
  </>;
}

function CoursewareEditor({ editor, onClose, onSaved }: { editor: Editor; onClose: () => void; onSaved: () => void }) {
  const { owner, data, notify, remote } = useWorkspace(), existing = editor.document;
  const needsFile = !existing || editor.replace;
  const [file, setFile] = useState<File>(), [name, setName] = useState(existing?.name || ''), [subjectId, setSubject] = useState(existing?.subjectId || data.subjects[0]?.id || '');
  const [bankId, setBank] = useState(existing?.bankId || ''), [grade, setGrade] = useState(existing?.grade || ''), [unit, setUnit] = useState(existing?.unit || ''), [description, setDescription] = useState(existing?.description || '');
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const pick = (selected?: File) => { if (!selected) return; try { validateCoursewareFile(selected); setFile(selected); if (!name) setName(selected.name.replace(/\.[^.]+$/, '')); setError(''); } catch (e) { setError((e as Error).message); } };
  const save = async () => {
    if (busy) return;
    setError('');
    try {
      if (!name.trim() || !data.subjects.some(s => s.id === subjectId)) throw new Error('请填写课件名称，并选择科目');
      if (needsFile && !file) throw new Error('请先选择 PPTX 或 PDF 文件');
      setBusy(file ? '正在解析课件并生成封面…' : '正在保存课件信息…');
      const prepared = file ? await prepareCourseware(file) : undefined, now = Date.now();
      const document: Courseware = { id: existing?.id || uid(), ownerId: owner, name: name.trim(), description: description.trim(), subjectId, grade: grade.trim(), unit: unit.trim(), bankId,
        kind: file ? validateCoursewareFile(file) : existing!.kind, fileName: file?.name || existing!.fileName, size: file?.size ?? existing!.size,
        pageCount: prepared?.deck.pageCount || existing!.pageCount, revision: file ? uid() : existing!.revision,
        serverVersion: existing?.serverVersion, createdAt: existing?.createdAt || now, updatedAt: now, lastOpenedAt: existing?.lastOpenedAt, favorite: existing?.favorite || false,
        ...(!file && existing?.demoKey ? { demoKey: existing.demoKey } : {}) };
      setBusy('正在保存原文件和封面…');
      try { await repository.save(document, file, prepared?.cover); } catch (e) { prepared?.deck.dispose?.(); throw e; }
      if (existing && file) forgetCourseware(existing);
      if (prepared) rememberCourseware(document, prepared.deck);
      notify(existing ? file ? '课件已替换，新版本的上课进度从头开始' : '课件信息已保存' : remote ? '课件已上传到服务器' : '课件已上传到当前浏览器');
      onSaved();
    } catch (e) { setError((e as Error).message || '课件无法读取，请检查文件格式后重试'); } finally { setBusy(''); }
  };
  return <Modal title={editor.replace ? '替换课件文件' : existing ? '编辑课件信息' : '上传一份新课件'} onClose={() => { if (!busy) onClose(); }} wide><form onSubmit={e => { e.preventDefault(); void save(); }}>
    <div className="modal-body form-stack cw-editor"><fieldset disabled={!!busy}>{needsFile && <><label className={'cw-dropzone ' + (file ? 'has-file' : '')} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) pick(e.dataTransfer.files[0]); }}><input type="file" accept=".pptx,.pdf" aria-label="选择课件文件" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} /><span><Upload size={25} /></span><strong>{file?.name || '点击选择，或把课件拖到这里'}</strong><small>{file ? formatFileSize(file.size) + ' · 点击可重新选择' : 'PPTX / PDF · 最大 100 MB · 最多 200 页'}</small></label><p className="field-hint">保留原文件，直接在网页演示。PPTX 以静态页面呈现，上传后请检查字体与排版。旧版 .ppt 请先另存为 .pptx。</p>{editor.replace && <div className="cw-editor-note">替换成功后，各班级将从新版第 1 页开始。原课件在新文件成功保存前仍可使用。</div>}</>}
      <label>课件名称<input required value={name} maxLength={100} onChange={e => setName(e.target.value)} placeholder="输入课件名称" /></label><div className="form-grid"><label>科目<select required value={subjectId} onChange={e => { setSubject(e.target.value); setBank(''); }}>{data.subjects.map(s => <option value={s.id} key={s.id}>{s.icon} {s.name}</option>)}</select></label><label>年级（选填）<input value={grade} maxLength={30} onChange={e => setGrade(e.target.value)} placeholder="例如：四年级" /></label></div>
      <label>单元 / 主题（选填）<input value={unit} maxLength={80} onChange={e => setUnit(e.target.value)} placeholder="例如：趣味成语 · 第一课" /></label><label>关联课堂 PK 题库<select value={bankId} onChange={e => setBank(e.target.value)}><option value="">暂不关联</option>{data.banks.filter(b => b.subjectId === subjectId).map(b => <option key={b.id} value={b.id}>{b.icon} {b.name}（{b.questions.length} 题）</option>)}</select></label><label>课件说明（选填）<textarea value={description} maxLength={300} onChange={e => setDescription(e.target.value)} rows={2} placeholder="输入课件说明" /></label></fieldset>
      {error && <div className="inline-error" role="alert">{error}</div>}{busy && <div className="cw-processing" role="status"><span className="cw-spinner" />{busy}请稍候。</div>}
    </div><footer><Button variant="secondary" disabled={!!busy} onClick={onClose}>取消</Button><Button type="submit" disabled={!!busy}>{busy ? '处理中…' : needsFile ? '保存并生成预览' : '保存信息'}</Button></footer>
  </form></Modal>;
}
