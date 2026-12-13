import type { Question } from '../domain/types';
import { uid } from '../domain/engine';
import { OPTION_LABELS, questionValidationError } from '../domain/questions';
export type StudentRow = { className: string; number: string; name: string; row: number };
export type ImportIssue = { row: number; message: string };
type Row = Record<string, unknown>;
const cell = (row: Row, key: string) => String(row[key] ?? '').trim();
export function validateStudents(rows: Row[]) {
  const issues: ImportIssue[] = [], values: StudentRow[] = [], seen = new Set<string>();
  rows.forEach((record, i) => {
    const className = cell(record, '班级'), number = cell(record, '学号'), name = cell(record, '姓名'), row = i + 2;
    if (!className || !number || !name) { issues.push({ row, message: '班级、学号、姓名均为必填项' }); return; }
    if (className.length > 40 || name.length > 30 || number.length > 40) { issues.push({ row, message: '班级、学号或姓名过长' }); return; }
    const key = JSON.stringify([className, number]);
    if (seen.has(key)) { issues.push({ row, message: '同一班级内学号重复：' + number }); return; }
    seen.add(key); values.push({ className, number, name, row });
  });
  return { issues, values };
}
export function validateQuestions(rows: Row[]) {
  const issues: ImportIssue[] = [], values: Question[] = [];
  rows.forEach((record, i) => {
    const row = i + 2;
    if (Object.keys(record).some(key => key.startsWith('选项') && (key.length !== 3 || !OPTION_LABELS.includes(key.slice(2))) && cell(record, key))) {
      issues.push({ row, message: '选项列名应为选项A至选项Z' }); return;
    }
    const cells = [...OPTION_LABELS].map(letter => cell(record, '选项' + letter));
    const last = cells.reduce((previous, value, index) => value ? index : previous, -1);
    const options = cells.slice(0, last + 1);
    if (options.some(value => !value)) { issues.push({ row, message: '选项应从 A 开始连续填写，不用的末尾选项留空' }); return; }
    const answerText = cell(record, '正确答案').toUpperCase();
    const question: Question = { id: uid(), text: cell(record, '题目'), options, answer: answerText.length === 1 ? OPTION_LABELS.indexOf(answerText) : -1, explanation: cell(record, '解析') };
    const issue = questionValidationError(question);
    if (issue) { issues.push({ row, message: issue }); return; }
    values.push(question);
  });
  return { issues, values };
}
export function questionsToRows(questions: Question[]): Record<string, string | number>[] {
  const count = Math.max(2, ...questions.map(question => question.options.length));
  return questions.map(question => ({
    题目: question.text,
    ...Object.fromEntries([...OPTION_LABELS].slice(0, count).map((letter, index) => ['选项' + letter, question.options[index] ?? ''])),
    正确答案: OPTION_LABELS[question.answer],
    解析: question.explanation,
  }));
}
export const questionSignature = (q: Question) => JSON.stringify([q.text.trim(), q.options.map(x => x.trim()), q.answer]);
export function mergeQuestions(old: Question[], incoming: Question[], mode: 'append' | 'replace') {
  const values = mode === 'append' ? [...old] : [];
  const seen = new Set(values.map(questionSignature)); let duplicate = 0;
  incoming.forEach(q => { const key = questionSignature(q); if (seen.has(key)) duplicate++; else { seen.add(key); values.push(q); } });
  return { values, duplicate, added: values.length - (mode === 'append' ? old.length : 0), removed: mode === 'replace' ? old.filter(q => !values.some(x => questionSignature(x) === questionSignature(q))).length : 0 };
}
export async function readSheet(file: File, required: string[]): Promise<Row[]> {
  if (file.size > 5 * 1024 * 1024) throw new Error('文件不能超过 5 MB');
  if (!/\.xlsx$/i.test(file.name)) throw new Error('请选择 .xlsx 文件；旧版 .xls 请先另存为 .xlsx');
  const { readSheet: readXlsx } = await import('read-excel-file/universal-single-thread');
  const grid = await readXlsx(file, { worker: false, parseNumber: value => value });
  const header = (grid[0] || []).map(x => String(x ?? '').trim());
  const missing = required.filter(x => !header.includes(x));
  if (missing.length) throw new Error('缺少列：' + missing.join('、') + '。请使用提供的模板。');
  if (new Set(header.filter(Boolean)).size !== header.filter(Boolean).length) throw new Error('列名重复，请检查第一行表头');
  const rows = grid.slice(1).map(row => Object.fromEntries(header.map((key, i) => [key, row[i] ?? ''])));
  if (!rows.length) throw new Error('工作表中没有数据');
  if (rows.length > 2000) throw new Error('单次最多导入 2000 行，请拆分文件');
  return rows;
}
export async function createWorkbook(rows: Record<string, string | number>[]) {
  if (!rows.length) throw new Error('没有可导出的数据');
  const { default: writeXlsx } = await import('write-excel-file/universal');
  const headers = Object.keys(rows[0]);
  const grid = [headers.map(key => ({ value: key, fontWeight: 'bold' as const, backgroundColor: '#F1E8FA', textColor: '#7347AA' })), ...rows.map(row => headers.map(key => ({ value: row[key] ?? '' })))];
  return writeXlsx(grid, { sheet: '数据', columns: headers.map(key => ({ width: key === '题目' || key === '解析' ? 45 : 18 })) }).toBlob();
}
export async function downloadWorkbook(rows: Record<string, string | number>[], filename: string) {
  const blob = await createWorkbook(rows);
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; link.style.display = 'none';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const studentTemplate = [{ 班级: '四年级（1）班', 学号: '001', 姓名: '张明' }, { 班级: '四年级（2）班', 学号: '001', 姓名: '李华' }];
export const questionTemplate = [{ 题目: '画蛇添＿', 选项A: '足', 选项B: '脚', 选项C: '尾', 选项D: '头', 正确答案: 'A', 解析: '比喻做多余的事，反而坏事。' }, { 题目: '守株待＿', 选项A: '鹿', 选项B: '兔', 选项C: '', 选项D: '', 正确答案: 'B', 解析: '比喻不主动努力，而存侥幸心理。' }];
