import { OPTION_LABELS } from '../domain/questions';
import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, UploadCloud } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { uid } from '../domain/engine';
import type { Question } from '../domain/types';
import { downloadWorkbook, mergeQuestions, questionTemplate, readSheet, studentTemplate, validateQuestions, validateStudents } from '../services/excel';
import type { ImportIssue, StudentRow } from '../services/excel';
import { Badge, Button, Modal } from './ui';

export function ImportModal({ kind, bankId, onClose }: { kind: 'students' | 'questions'; bankId?: string; onClose: () => void }) {
  const { data, update, notify, saveBlocked } = useWorkspace();
  const bank = data.banks.find(b => b.id === bankId);
  const input = useRef<HTMLInputElement>(null);
  const [filename, setFilename] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [issues, setIssues] = useState<ImportIssue[]>([]), [students, setStudents] = useState<StudentRow[]>([]), [questions, setQuestions] = useState<Question[]>([]);
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const values = kind === 'students' ? students : questions;
  const merged = mergeQuestions(bank?.questions || [], questions, mode);
  const newClasses = [...new Set(students.map(s => s.className))].filter(name => !data.classes.some(c => c.name === name && !c.archived));
  const existingStudents = students.filter(row => data.students.some(s => s.number === row.number && data.classes.find(c => c.id === s.classId)?.name === row.className)).length;
  const read = async (file?: File) => {
    if (!file) return; setBusy(true); setError(''); setIssues([]); setStudents([]); setQuestions([]); setConfirmReplace(false); setFilename(file.name);
    try {
      const rows = await readSheet(file, kind === 'students' ? ['班级', '学号', '姓名'] : ['题目', '选项A', '选项B', '正确答案']);
      if (kind === 'students') { const parsed = validateStudents(rows); setStudents(parsed.values); setIssues(parsed.issues); }
      else { const parsed = validateQuestions(rows); setQuestions(parsed.values); setIssues(parsed.issues); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const commit = () => {
    if (saveBlocked) { setError('请先处理页面上的保存冲突，导入预览已保留'); return; }
    if (issues.length || !values.length || (kind === 'questions' && !bank)) return;
    if (kind === 'students') {
      update(previous => {
        const classes = [...previous.classes], roster = [...previous.students];
        students.forEach(row => {
          let target = classes.find(c => c.name === row.className && !c.archived);
          if (!target) { target = { id: uid(), name: row.className, description: '', color: ['purple', 'green', 'yellow'][classes.length % 3] }; classes.push(target); }
          const old = roster.findIndex(s => s.classId === target.id && s.number === row.number);
          if (old >= 0) roster[old] = { ...roster[old], name: row.name, archived: false };
          else roster.push({ id: uid(), classId: target.id, number: row.number, name: row.name, avatar: roster.length % 8 });
        });
        return { ...previous, classes, students: roster };
      });
      notify('名单导入成功，原有比赛记录和积分已保留');
    } else {
      update(previous => ({ ...previous, banks: previous.banks.map(b => b.id === bankId ? { ...b, questions: mergeQuestions(b.questions, questions, mode).values, updatedAt: Date.now() } : b) }));
      notify('题库导入成功，历史比赛不受影响');
    }
    onClose();
  };
  return <Modal title={kind === 'students' ? '导入班级与学生' : '导入题目 · ' + bank?.name} wide onClose={onClose}>
    <div className="modal-body import-body">
      <div className="import-steps"><span className="active"><b>1</b>上传文件</span><i /><span className={filename && !busy && !error ? 'active' : ''}><b>2</b>校验与预览</span><i /><span><b>3</b>确认导入</span></div>
      <div className="import-guide"><div><FileSpreadsheet size={22} /><div><strong>先下载模板，轻松整理数据</strong><p>{kind === 'students' ? '支持一份文件导入多个班级；学号请按文本填写。' : '每行一道单选题；从选项A开始连续填写，不用的末尾选项留空，正确答案填写对应字母。'}</p></div></div><Button variant="secondary" onClick={async () => { try { await downloadWorkbook(kind === 'students' ? studentTemplate : questionTemplate, kind === 'students' ? '课趣-学生名单模板.xlsx' : '课趣-题库模板.xlsx'); } catch { setError('模板下载失败，请重试'); } }}><Download size={16} />下载模板</Button></div>
      <input ref={input} type="file" accept=".xlsx" aria-label="选择 Excel 文件" className="file-input" onChange={e => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      <button className="upload-zone" disabled={busy} onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!busy) void read(e.dataTransfer.files[0]); }}><UploadCloud size={32} /><strong>{busy ? '正在读取与校验…' : filename || '点击上传，或将 Excel 拖到这里'}</strong><small>支持 .xlsx，最大 5 MB，最多 2000 行；旧版 .xls 请先另存为 .xlsx</small></button>
      {error && <div className="inline-error" role="alert"><AlertCircle size={18} />{error}</div>}
      {issues.length > 0 && <div className="import-errors"><strong><AlertCircle size={17} />发现 {issues.length} 处问题，请修改后重新上传</strong><ul>{issues.slice(0, 50).map((x, i) => <li key={i}>第 {x.row} 行：{x.message}</li>)}</ul>{issues.length > 50 && <small>显示前 50 处问题，共 {issues.length} 处。</small>}</div>}
      {values.length > 0 && <>
        <div className="import-summary"><CheckCircle2 size={19} /><strong>{values.length} 条有效数据</strong>{kind === 'students' ? <span>新建 {newClasses.length} 个班级 · 新增 {students.length - existingStudents} 名学生 · 更新 {existingStudents} 名学生</span> : <span>新增 {merged.added} 题 · 跳过 {merged.duplicate} 道重复题{mode === 'replace' ? ' · 移除 ' + merged.removed + ' 道旧题' : ''}</span>}</div>
        {kind === 'questions' && <div className="import-mode"><label><input type="radio" checked={mode === 'append'} onChange={() => { setMode('append'); setConfirmReplace(false); }} />追加题目 <small>保留原有题目</small></label><label><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />整库替换 <small>以本次文件为准</small></label></div>}
        <div className="table-scroll import-preview"><table><thead><tr>{kind === 'students' ? <><th>Excel 行号</th><th>班级</th><th>学号</th><th>姓名</th></> : <><th>题目</th><th>正确答案</th><th>选项</th></>}</tr></thead><tbody>{kind === 'students' ? students.slice(0, 50).map((s, i) => <tr key={i}><td>{s.row}</td><td>{s.className}</td><td>{s.number}</td><td>{s.name}</td></tr>) : questions.slice(0, 50).map(q => <tr key={q.id}><td>{q.text}</td><td><Badge>{OPTION_LABELS[q.answer]}</Badge></td><td>{q.options.join(' / ')}</td></tr>)}</tbody></table></div>
        {values.length > 50 && <p className="muted small">预览前 50 条；确认后导入全部 {values.length} 条有效数据。</p>}
        {kind === 'questions' && mode === 'replace' && <label className="checkbox-label"><input type="checkbox" checked={confirmReplace} onChange={e => setConfirmReplace(e.target.checked)} />我确认替换当前题库；历史比赛的题目与结果继续保留。</label>}
        {kind === 'students' && <p className="muted small">没有出现在文件中的原有学生会继续保留，避免名单遗漏导致误删除。</p>}
      </>}
    </div><footer><Button variant="secondary" onClick={onClose}>取消</Button><Button disabled={saveBlocked || busy || !values.length || !!issues.length || !!error || (kind === 'questions' && mode === 'replace' && !confirmReplace)} onClick={commit}>确认导入 {values.length ? values.length + ' 条' : ''}</Button></footer>
  </Modal>;
}
