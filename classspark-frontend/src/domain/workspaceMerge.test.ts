import { describe, expect, it } from 'vitest';
import { createWorkspace } from '../data/seed';
import { mergeWorkspace } from './workspaceMerge';

const copy = <T>(value: T): T => structuredClone(value);
describe('多电脑教学数据合并', () => {
  it('拖动科目排序与另一台电脑编辑题目可以合并', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.subjects = [local.subjects[2], local.subjects[0], local.subjects[1]]; server.banks[0].questions[0].text = '另一台的题目';
    const next = mergeWorkspace(before, local, server);
    expect(next.subjects.map(s => s.id)).toEqual(['math', 'chinese', 'english']);
    expect(next.banks[0].questions[0].text).toBe('另一台的题目');
  });
  it('科目排序保留另一台新增的科目，新增科目追加到最后', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.subjects.reverse(); server.subjects.push({ id: '000-new', name: '科学', icon: '', color: 'green' });
    expect(mergeWorkspace(before, local, server).subjects.map(s => s.id)).toEqual(['math', 'english', 'chinese', '000-new']);
    const edited = copy(before); edited.subjects.push({ id: 'local-new', name: '美术', icon: '', color: 'green' });
    server.subjects = [server.subjects[2], server.subjects[0], server.subjects[1], server.subjects[3]];
    expect(mergeWorkspace(before, edited, server).subjects.map(s => s.id)).toEqual(['math', 'chinese', 'english', '000-new', 'local-new']);
  });
  it('两台电脑对科目排序不同则保留冲突，同样顺序可以安全确认', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.subjects.reverse(); server.subjects = [server.subjects[1], server.subjects[0], server.subjects[2]];
    expect(() => mergeWorkspace(before, local, server)).toThrow('科目排序');
    server.subjects = copy(local.subjects);
    expect(mergeWorkspace(before, local, server).subjects.map(s => s.id)).toEqual(local.subjects.map(s => s.id));
  });
  it('排序遇到另一台删除科目时不恢复已删除科目', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.subjects.reverse(); server.subjects = server.subjects.filter(s => s.id !== 'english');
    server.banks = server.banks.filter(b => b.subjectId !== 'english');
    expect(mergeWorkspace(before, local, server).subjects.map(s => s.id)).toEqual(['math', 'chinese']);
  });

  it('题库改名与另一电脑编辑题目可合并，关联 ID 保持不变', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].name = '新的成语题库名称'; server.banks[0].questions[0].text = '另一台电脑修改的题目';
    const next = mergeWorkspace(before, local, server);
    expect(next.banks[0].name).toBe('新的成语题库名称');
    expect(next.banks[0].questions[0].text).toBe('另一台电脑修改的题目');
    expect(next.banks[0].id).toBe(before.banks[0].id);
  });
  it('两台电脑将同一题库改成不同名字时保留冲突，不能覆盖', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].name = '甲的名称'; server.banks[0].name = '乙的名称';
    expect(() => mergeWorkspace(before, local, server)).toThrow('题库「');
    expect(server.banks[0].name).toBe('乙的名称');
  });

  it('不同题库修改同时保留，比赛字段始终使用服务器版本', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].questions[0].text = '电脑甲的问题'; server.banks[1].questions[0].text = '电脑乙的问题';
    server.matches = before.matches.slice(0, 1);
    const next = mergeWorkspace(before, local, server);
    expect(next.banks[0].questions[0].text).toBe('电脑甲的问题'); expect(next.banks[1].questions[0].text).toBe('电脑乙的问题');
    expect(next.matches).toBe(server.matches); expect(next.activeMatch).toBe(server.activeMatch);
    expect(before.banks[0].questions[0].text).not.toBe('电脑甲的问题');
  });
  it('同题库不同题目的编辑、导入和删除互不覆盖', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].questions[0].text = '甲修改'; server.banks[0].questions[1].text = '乙修改';
    local.banks[0].questions.push({ ...copy(local.banks[0].questions[0]), id: 'new-local' });
    server.banks[0].questions = server.banks[0].questions.filter((_, i) => i !== 2);
    const next = mergeWorkspace(before, local, server).banks[0];
    expect(next.questions[0].text).toBe('甲修改'); expect(next.questions[1].text).toBe('乙修改');
    expect(next.questions.some(q => q.id === before.banks[0].questions[2].id)).toBe(false);
    expect(next.questions.some(q => q.id === 'new-local')).toBe(true);
  });
  it('同题的不同内容不能拼接，选项与答案必须作为一个整体', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].questions[0].answer = (local.banks[0].questions[0].answer + 1) % 4;
    server.banks[0].questions[0].options.reverse();
    expect(() => mergeWorkspace(before, local, server)).toThrow('题目「');
  });
  it('相同修改可重复确认，但编辑不能复活另一电脑删除的题目或题库', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].questions[0].text = '同样的修改'; server.banks[0].questions[0].text = '同样的修改';
    expect(mergeWorkspace(before, local, server).banks[0].questions[0].text).toBe('同样的修改');
    server.banks[0].questions.shift(); expect(() => mergeWorkspace(before, local, server)).toThrow('题目「');
    server.banks.shift(); expect(() => mergeWorkspace(before, local, server)).toThrow('题库「');
  });
  it('本地删除与服务器编辑冲突时禁止静默删除', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.banks[0].questions.shift(); server.banks[0].questions[0].text = '远端修改';
    expect(() => mergeWorkspace(before, local, server)).toThrow('题目「');
    local.banks.shift(); expect(() => mergeWorkspace(before, local, server)).toThrow('题库「');
  });
  it('队列中的后续修改只应用自身差异，保留前次合并的远端内容', () => {
    const before = createWorkspace(), first = copy(before), second = copy(before), server = copy(before);
    first.banks[0].questions[0].text = '甲第一步'; second.banks[0].questions[0].text = '甲第一步'; second.profile.school = '甲第二步';
    server.banks[1].questions[0].text = '乙的修改';
    const accepted = mergeWorkspace(before, first, server), next = mergeWorkspace(first, second, accepted);
    expect(next.banks[0].questions[0].text).toBe('甲第一步'); expect(next.banks[1].questions[0].text).toBe('乙的修改'); expect(next.profile.school).toBe('甲第二步');
  });
  it('新增学生遇到班级删除时保留冲突，不能产生孤立数据', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before), classId = before.classes[0].id;
    local.students.push({ id: 'new-student', classId, number: 'new', name: '新学生', avatar: 1 });
    server.classes = server.classes.filter(c => c.id !== classId); server.students = server.students.filter(s => s.classId !== classId);
    delete server.seats[classId]; server.quotas = {};
    expect(() => mergeWorkspace(before, local, server)).toThrow('关联的班级');
  });
  it('同名新班级和同班重复学号不能在合并时悄悄重复', () => {
    const before = createWorkspace(), local = copy(before), server = copy(before);
    local.classes.push({ id: 'local-class', name: '新班', color: 'purple', description: '' }); server.classes.push({ id: 'server-class', name: '新班', color: 'purple', description: '' });
    expect(() => mergeWorkspace(before, local, server)).toThrow('班级名称或学生学号');
  });
});
