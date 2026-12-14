import type { QuestionBank, Subject, Workspace } from './types';

export class WorkspaceConflict extends Error {
  constructor(label: string) { super(`${label}在另一台电脑上有修改或删除，无法自动合并。`); this.name = 'WorkspaceConflict'; }
}
function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]));
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every(key => equal(left[key], right[key]));
}
function value<T>(before: T, local: T, server: T, label: string): T {
  if (equal(local, before)) return server;
  if (equal(server, before) || equal(local, server)) return local;
  throw new WorkspaceConflict(label);
}
function fields<T extends object>(before: T, local: T, server: T, label: string): T {
  const result = Object.create(null) as Record<string, unknown>;
  for (const key of new Set([...Object.keys(before), ...Object.keys(local), ...Object.keys(server)])) result[key] = value((before as Record<string, unknown>)[key], (local as Record<string, unknown>)[key], (server as Record<string, unknown>)[key], label);
  return result as T;
}
function records<T extends { id: string }>(before: T[], local: T[], server: T[], label: (record: T) => string, merge?: (before: T, local: T, server: T) => T): T[] {
  const old = new Map(before.map(x => [x.id, x])), ours = new Map(local.map(x => [x.id, x])), theirs = new Map(server.map(x => [x.id, x]));
  const order = new Set([...server.map(x => x.id), ...local.map(x => x.id), ...before.map(x => x.id)]), result: T[] = [];
  for (const id of order) {
    const a = old.get(id), b = ours.get(id), c = theirs.get(id);
    const item = a && b && c && merge ? merge(a, b, c) : value(a, b, c, label((b || c || a)!));
    if (item !== undefined) result.push(item);
  }
  return result;
}
function bank(before: QuestionBank, local: QuestionBank, server: QuestionBank): QuestionBank {
  const label = `题库「${local.name}」`;
  const { questions: aq, updatedAt: at, ...a } = before, { questions: bq, updatedAt: bt, ...b } = local, { questions: cq, updatedAt: ct, ...c } = server;
  return { ...fields(a, b, c, label), updatedAt: Math.max(at, bt, ct), questions: records(aq, bq, cq, q => `题目「${q.text.slice(0, 30)}」`) };
}
function dictionary<T>(before: Record<string, T>, local: Record<string, T>, server: Record<string, T>, label: string): Record<string, T> {
  const result = Object.create(null) as Record<string, T>;
  for (const key of new Set([...Object.keys(before), ...Object.keys(local), ...Object.keys(server)])) {
    const item = value(before[key], local[key], server[key], label);
    if (item !== undefined) result[key] = item;
  }
  return result;
}
function subjectOrder(before: Subject[], local: Subject[], server: Subject[], merged: Subject[]): Subject[] {
  const oldIds = new Set(before.map(s => s.id)), localIds = new Set(local.map(s => s.id)), serverIds = new Set(server.map(s => s.id));
  const shared = (subjects: Subject[]) => subjects.filter(s => oldIds.has(s.id) && localIds.has(s.id) && serverIds.has(s.id)).map(s => s.id);
  const oldOrder = shared(before), localOrder = shared(local), serverOrder = shared(server);
  const localMoved = !equal(oldOrder, localOrder), serverMoved = !equal(oldOrder, serverOrder);
  if (localMoved && serverMoved && !equal(localOrder, serverOrder)) throw new WorkspaceConflict('科目排序');
  const preferred = localMoved ? local : server, byId = new Map(merged.map(s => [s.id, s]));
  const order = new Set([...preferred.map(s => s.id), ...merged.map(s => s.id)]);
  return [...order].flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
}
/** Apply only the local edits since `before`; snapshots of matches always come from the server. */
export function mergeWorkspace(before: Workspace, local: Workspace, server: Workspace): Workspace {
  const next: Workspace = { ...server,
    classes: records(before.classes, local.classes, server.classes, c => `班级「${c.name}」`),
    subjects: subjectOrder(before.subjects, local.subjects, server.subjects, records(before.subjects, local.subjects, server.subjects, s => `科目「${s.name}」`)),
    students: records(before.students, local.students, server.students, s => `学生「${s.name}」`),
    banks: records(before.banks, local.banks, server.banks, b => `题库「${b.name}」`, bank),
    seats: dictionary(before.seats, local.seats, server.seats, '这个班级的座位表'),
    quotas: dictionary(before.quotas, local.quotas, server.quotas, '参赛规则'),
    profile: fields(before.profile, local.profile, server.profile, '教师资料'),
  };
  const classes = new Set(next.classes.map(c => c.id)), subjects = new Set(next.subjects.map(s => s.id)), students = new Map(next.students.map(s => [s.id, s]));
  if (next.students.some(s => !classes.has(s.classId)) || next.banks.some(b => !subjects.has(b.subjectId)) || Object.keys(next.quotas).some(key => { const [c, s] = key.split(':'); return !classes.has(c) || !subjects.has(s); }) || Object.entries(next.seats).some(([classId, plan]) => !classes.has(classId) || Object.values(plan.assignments).some(id => students.get(id)?.classId !== classId))) throw new WorkspaceConflict('关联的班级、科目或学生');
  const classNames = next.classes.map(c => c.name), studentNumbers = next.students.map(s => s.classId + ':' + s.number);
  if (new Set(classNames).size !== classNames.length || new Set(studentNumbers).size !== studentNumbers.length) throw new WorkspaceConflict('班级名称或学生学号');
  return next;
}
