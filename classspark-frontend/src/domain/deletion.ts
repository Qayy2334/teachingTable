import type { Workspace } from './types';

function selection(ids: string[], available: string[]) {
  const selected = new Set(ids), valid = new Set(available);
  if (!selected.size) throw new Error('请先选择要删除的内容');
  if ([...selected].some(id => !valid.has(id))) throw new Error('部分内容已变更，请刷新后重试');
  return selected;
}
export function deleteStudents(data: Workspace, classId: string, ids: string[]): Workspace {
  const selected = selection(ids, data.students.filter(s => s.classId === classId).map(s => s.id));
  if (data.activeMatch?.players.some(p => selected.has(p.studentId))) throw new Error('所选学生正在比赛，请先结束或取消比赛');
  return { ...data, students: data.students.filter(s => !selected.has(s.id)), seats: Object.fromEntries(Object.entries(data.seats).map(([key, plan]) => {
    const assignments = Object.fromEntries(Object.entries(plan.assignments).filter(([, id]) => !selected.has(id)));
    return [key, { ...plan, assignments, locked: plan.locked.filter(i => assignments[i] !== undefined) }];
  })) };
}
export function deleteClass(data: Workspace, id: string): Workspace {
  const schoolClass = data.classes.find(c => c.id === id);
  if (!schoolClass) throw new Error('班级不存在，请刷新后重试');
  if (data.activeMatch?.classId === id) throw new Error('这个班级正在比赛，请先结束或取消比赛');
  return { ...data, classes: data.classes.filter(c => c.id !== id), students: data.students.filter(s => s.classId !== id), seats: Object.fromEntries(Object.entries(data.seats).filter(([key]) => key !== id)), quotas: Object.fromEntries(Object.entries(data.quotas).filter(([key]) => !key.startsWith(id + ':'))), matches: data.matches.map(m => m.classId === id ? { ...m, className: m.className || schoolClass.name } : m) };
}
export function deleteBank(data: Workspace, id: string): Workspace {
  if (!data.banks.some(b => b.id === id)) throw new Error('题库不存在，请刷新后重试');
  if (data.activeMatch?.bankId === id) throw new Error('这个题库正在用于比赛，请先结束或取消比赛');
  return { ...data, banks: data.banks.filter(b => b.id !== id) };
}
export function deleteQuestions(data: Workspace, bankId: string, ids: string[]): Workspace {
  const bank = data.banks.find(b => b.id === bankId);
  if (!bank) throw new Error('题库不存在，请刷新后重试');
  const selected = selection(ids, bank.questions.map(q => q.id));
  return { ...data, banks: data.banks.map(b => b.id === bankId ? { ...b, updatedAt: Date.now(), questions: b.questions.filter(q => !selected.has(q.id)) } : b) };
}
