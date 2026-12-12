import type { Question } from '../domain/types';
import { uid } from '../domain/engine';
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
    const row = i + 2, text = cell(record, '题目'), options = ['A', 'B', 'C', 'D'].map(letter => cell(record, '选项' + letter));
    const answerText = cell(record, '正确答案').toUpperCase(), answer = 'ABCD'.indexOf(answerText);
    if (!text || options.some(x => !x)) { issues.push({ row, message: '题目及 A～D 四个选项不能为空' }); return; }
    if (answerText.length !== 1 || answer === -1) { issues.push({ row, message: '正确答案必须是 A、B、C、D 中的一个' }); return; }
    if (new Set(options).size !== 4) { issues.push({ row, message: '四个选项内容不能重复' }); return; }
    if (text.length > 1000 || options.some(x => x.length > 300)) { issues.push({ row, message: '题目超过 1000 字或选项超过 300 字' }); return; }
    values.push({ id: uid(), text, options, answer, explanation: cell(record, '解析') });
  });
  return { issues, values };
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
export const questionTemplate = [{ 题目: '画蛇添＿', 选项A: '足', 选项B: '脚', 选项C: '尾', 选项D: '头', 正确答案: 'A', 解析: '比喻做多余的事，反而坏事。' }, { 题目: '守株待＿', 选项A: '鹿', 选项B: '兔', 选项C: '羊', 选项D: '马', 正确答案: 'B', 解析: '比喻不主动努力，而存侥幸心理。' }];
