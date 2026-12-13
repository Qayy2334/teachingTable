import { describe, expect, it } from 'vitest';
import { createWorkspace } from '../data/seed';
import { makeMatch, finishMatch } from './engine';
import { DEFAULT_QUOTA, DEFAULT_SEATS } from './types';
import { deleteBank, deleteClass, deleteQuestions, deleteStudents } from './deletion';

function fixture() {
  const data = createWorkspace();
  const active = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 1, 10000, DEFAULT_QUOTA);
  data.matches = [finishMatch(active)];
  data.seats.class0 = { ...DEFAULT_SEATS, assignments: { 0: 'class0-s0', 1: 'class0-s1' }, locked: [0] };
  data.quotas['class0:chinese'] = DEFAULT_QUOTA;
  return { data, active };
}
describe('教学数据删除', () => {
  it('批量删除学生及座位，保留比赛快照和其他班级，且不修改原对象', () => {
    const { data } = fixture(), next = deleteStudents(data, 'class0', ['class0-s0', 'class0-s1']);
    expect(next.students).toHaveLength(data.students.length - 2);
    expect(next.seats.class0.assignments).toEqual({}); expect(next.seats.class0.locked).toEqual([]);
    expect(next.matches).toBe(data.matches); expect(data.seats.class0.assignments[0]).toBe('class0-s0');
    expect(next.students.filter(s => s.classId !== 'class0')).toEqual(data.students.filter(s => s.classId !== 'class0'));
  });
  it('拒绝空批次、跨班级和部分失效的学生选择，整批不变', () => {
    const { data } = fixture(), count = data.students.length;
    expect(() => deleteStudents(data, 'class0', [])).toThrow('请先选择');
    expect(() => deleteStudents(data, 'class1', ['class0-s0'])).toThrow('部分内容');
    expect(() => deleteStudents(data, 'class0', ['class0-s0', 'missing'])).toThrow('部分内容');
    expect(data.students).toHaveLength(count);
  });
  it('保护进行中比赛的班级、题库和选手，其他学生可删除', () => {
    const { data, active } = fixture(); data.activeMatch = active;
    expect(() => deleteStudents(data, 'class0', ['class0-s0'])).toThrow('正在比赛');
    expect(() => deleteClass(data, 'class0')).toThrow('正在比赛');
    expect(() => deleteBank(data, 'idioms')).toThrow('正在用于比赛');
    expect(deleteStudents(data, 'class0', ['class0-s2']).activeMatch).toBe(active);
  });
  it('删除班级会清理名单、座位和规则，历史记录保留班级名称', () => {
    const { data } = fixture(), name = data.classes.find(c => c.id === 'class0')!.name;
    const next = deleteClass(data, 'class0');
    expect(next.classes.some(c => c.id === 'class0')).toBe(false);
    expect(next.students.some(s => s.classId === 'class0')).toBe(false);
    expect(next.seats.class0).toBeUndefined(); expect(next.quotas['class0:chinese']).toBeUndefined();
    expect(next.matches[0].className).toBe(name); expect(next.matches[0].players).toBe(data.matches[0].players);
    expect(() => deleteClass(next, 'class0')).toThrow('不存在');
  });
  it('删除题库和批量题目均保留历史及当前比赛快照', () => {
    const { data, active } = fixture(); data.activeMatch = active;
    const bank = data.banks.find(b => b.id === 'idioms')!;
    const ids = bank.questions.slice(0, 2).map(q => q.id);
    const next = deleteQuestions(data, bank.id, ids);
    expect(next.banks.find(b => b.id === bank.id)!.questions).toHaveLength(bank.questions.length - 2);
    expect(next.activeMatch).toBe(active); expect(next.matches).toBe(data.matches);
    expect(() => deleteQuestions(data, bank.id, [ids[0], 'missing'])).toThrow('部分内容');
    data.activeMatch = undefined;
    const removed = deleteBank(data, bank.id); expect(removed.matches).toBe(data.matches);
    expect(removed.banks.some(b => b.id === bank.id)).toBe(false);
  });
});
