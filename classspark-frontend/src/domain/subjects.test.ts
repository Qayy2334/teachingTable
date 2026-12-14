import { describe, expect, it } from 'vitest';
import { createWorkspace } from '../data/seed';
import { makeMatch, finishMatch } from './engine';
import { DEFAULT_QUOTA } from './types';
import { removeSubject, reorderSubjects } from './subjects';

describe('删除科目', () => {
  it('删除空科目并清理该科目规则，保留其他教学数据和输入对象', () => {
    const data = createWorkspace();
    data.subjects.push({ id: 'unused', name: '未使用科目', icon: '', color: 'purple' });
    data.quotas = { 'class0:unused': DEFAULT_QUOTA, 'class0:chinese': DEFAULT_QUOTA };
    const next = removeSubject(data, 'unused', []);
    expect(next.subjects.some(subject => subject.id === 'unused')).toBe(false);
    expect(next.quotas).toEqual({ 'class0:chinese': DEFAULT_QUOTA });
    expect(next.banks).toBe(data.banks);
    expect(next.matches).toBe(data.matches);
    expect(next.students).toBe(data.students);
    expect(data.subjects.some(subject => subject.id === 'unused')).toBe(true);
    expect(data.quotas['class0:unused']).toBeDefined();
  });

  it('拒绝删除不存在的科目和最后一个科目', () => {
    const data = createWorkspace(false);
    expect(() => removeSubject(data, 'missing', [])).toThrow('科目不存在');
    data.subjects = [data.subjects[0]];
    expect(() => removeSubject(data, data.subjects[0].id, [])).toThrow('至少保留一个');
  });

  it('拒绝删除仍有题库的科目', () => {
    expect(() => removeSubject(createWorkspace(), 'chinese', [])).toThrow('还有题库');
  });

  it('保护进行中的比赛和所有状态的历史比赛', () => {
    const data = createWorkspace();
    const active = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 1, 10000, DEFAULT_QUOTA);
    data.activeMatch = active;
    expect(() => removeSubject(data, 'chinese', [])).toThrow('正在进行');
    data.activeMatch = undefined; data.banks = [];
    for (const status of ['completed', 'cancelled', 'revoked'] as const) {
      data.matches = [{ ...finishMatch(active), status }];
      expect(() => removeSubject(data, 'chinese', [])).toThrow('历史比赛');
    }
  });

  it('回收站内的课件仍会阻止删除；其他科目的课件不受影响', () => {
    const data = createWorkspace(false);
    const document = { subjectId: 'chinese', trashedAt: Date.now() };
    expect(() => removeSubject(data, 'chinese', [document])).toThrow('含回收站');
    expect(removeSubject(data, 'english', [document]).subjects.map(subject => subject.id)).toEqual(['chinese', 'math']);
  });
});

describe('科目拖动排序', () => {
  it('支持向前、向后和首尾拖动，保留科目对象和源数组', () => {
    const subjects = createWorkspace().subjects, original = subjects.map(s => s.id);
    expect(reorderSubjects(subjects, 'math', 'chinese', true).map(s => s.id)).toEqual(['math', 'chinese', 'english']);
    expect(reorderSubjects(subjects, 'chinese', 'math', false).map(s => s.id)).toEqual(['english', 'math', 'chinese']);
    expect(reorderSubjects(subjects, 'chinese', 'english', false)[1]).toBe(subjects[0]);
    expect(subjects.map(s => s.id)).toEqual(original);
  });
  it('放回原位置或目标不存在时不改变顺序', () => {
    const subjects = createWorkspace().subjects;
    expect(reorderSubjects(subjects, 'chinese', 'english', true)).toBe(subjects);
    expect(reorderSubjects(subjects, 'chinese', 'chinese', false)).toBe(subjects);
    expect(reorderSubjects(subjects, 'missing', 'chinese', true)).toBe(subjects);
  });
});
