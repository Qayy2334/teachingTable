import type { Workspace } from './types';

export function removeSubject(data: Workspace, subjectId: string, courseware: readonly { subjectId: string }[]): Workspace {
  if (!data.subjects.some(subject => subject.id === subjectId)) throw new Error('科目不存在，请刷新页面');
  if (data.subjects.length <= 1) throw new Error('至少保留一个科目');
  if (data.activeMatch?.subjectId === subjectId) throw new Error('该科目有正在进行的比赛，不能删除');
  if (data.banks.some(bank => bank.subjectId === subjectId)) throw new Error('该科目下还有题库，请先处理题库后再删除');
  if (data.matches.some(match => match.subjectId === subjectId)) throw new Error('该科目有历史比赛记录，需保留科目以查看历史积分');
  if (courseware.some(document => document.subjectId === subjectId)) throw new Error('该科目下还有课件（含回收站），请先调整课件所属科目或清理课件');
  return {
    ...data,
    subjects: data.subjects.filter(subject => subject.id !== subjectId),
    quotas: Object.fromEntries(Object.entries(data.quotas).filter(([key]) => key.split(':')[1] !== subjectId)),
  };
}

export function reorderSubjects<T extends { id: string }>(subjects: T[], sourceId: string, targetId: string, before: boolean): T[] {
  if (sourceId === targetId) return subjects;
  const source = subjects.find(subject => subject.id === sourceId);
  if (!source || !subjects.some(subject => subject.id === targetId)) return subjects;
  const next = subjects.filter(subject => subject.id !== sourceId);
  next.splice(next.findIndex(subject => subject.id === targetId) + (before ? 0 : 1), 0, source);
  return next.every((subject, i) => subject === subjects[i]) ? subjects : next;
}
