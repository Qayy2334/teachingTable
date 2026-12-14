import { describe, expect, it } from 'vitest';
import { createWorkspace } from '../data/seed';
import { answerRound, commitMatch, eligibility, finishMatch, getStandings, makeMatch, moveStudent, normalizeSeats, randomizeSeats, resizeSeats, weekKey } from './engine';
import type { Match, SeatPlan } from './types';
import { DEFAULT_QUOTA } from './types';
import { mergeQuestions, validateQuestions, validateStudents } from '../services/excel';

const fixture = () => { const data = createWorkspace(); data.matches = []; return data; };
describe('课堂排位规则', () => {
  it('双方抽相同题目，独立乱序后答案仍能正确定位', () => {
    const data = fixture();
    const match = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 10, 180000, DEFAULT_QUOTA);
    expect(match.players[0].questions.map(q => q.id).sort()).toEqual(match.players[1].questions.map(q => q.id).sort());
    for (const player of match.players) for (const question of player.questions) {
      const original = data.banks[0].questions.find(q => q.id === question.id)!;
      expect(question.options[question.answer]).toBe(original.options[original.answer]);
    }
  });
  it('同一道题重复点击只计一次，截止时间后的答案无效', () => {
    const data = fixture();
    const match = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 5, 180000, DEFAULT_QUOTA);
    const q = match.players[0].questions[0];
    const once = answerRound(match, 0, q.id, q.answer, match.startedAt + 10);
    const twice = answerRound(once, 0, q.id, q.answer, match.startedAt + 11);
    expect(twice.players[0].answers).toHaveLength(1);
    expect(answerRound(once, 1, once.players[1].questions[0].id, 0, match.startedAt + match.duration).players[1].answers).toHaveLength(0);
  });
  it('未答按错扣分，双方超时同分则平局，平局占场次但不计失败', () => {
    const data = fixture(); const active = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 10, 180000, DEFAULT_QUOTA);
    const result = finishMatch(active, active.startedAt + active.duration);
    expect(result.players[0].score).toBe(-50); expect(result.winner).toBeNull();
    data.matches = [result]; const standing = getStandings(data, 'class0', 'chinese').find(s => s.student.id === 'class0-s0')!;
    expect(standing).toMatchObject({ points: 0, played: 1, losses: 0, draws: 1 });
  });
  it('同分比较实际完成用时，结算幂等', () => {
    const data = fixture(); let active = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 1, 180000, DEFAULT_QUOTA);
    active = answerRound(active, 0, active.players[0].questions[0].id, active.players[0].questions[0].answer, active.startedAt + 3000);
    active = answerRound(active, 1, active.players[1].questions[0].id, active.players[1].questions[0].answer, active.startedAt + 4000);
    expect(finishMatch(active).winner).toBe(0);
    data.activeMatch = active; const once = commitMatch(data, active.id); const twice = commitMatch(once, active.id);
    expect(twice.matches).toHaveLength(1); expect(twice.activeMatch).toBeUndefined();
  });
  it('撤销需重放流水，零分输局撤销后不能凭空加 5 分', () => {
    const data = fixture(), start = Date.now() - 30000;
    const active = makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 1, 180000, DEFAULT_QUOTA);
    const record = finishMatch(active);
    data.matches = [{ ...record, id: 'loss', createdAt: start, winner: 1 }, { ...record, id: 'win', createdAt: start + 1, winner: 0 }];
    expect(getStandings(data, 'class0', 'chinese').find(s => s.student.id === 'class0-s0')?.points).toBe(10);
    data.matches[0].status = 'revoked';
    const row = getStandings(data, 'class0', 'chinese').find(s => s.student.id === 'class0-s0')!;
    expect(row.points).toBe(10); expect(row.played).toBe(1); expect(row.losses).toBe(0);
  });
  it('总榜按科目分别保底，汇总胜负平，按所选班级和周次隔离', () => {
    const data = fixture(), time = Date.parse('2026-12-13T16:00:00Z');
    const base = finishMatch(makeMatch(data, 'class0', 'chinese', 'idioms', ['class0-s0', 'class0-s1'], 1, 180000, DEFAULT_QUOTA));
    const match = (offset: number, subjectId: string, winner: Match['winner']): Match =>
      ({ ...base, id: String(offset), createdAt: time + offset, subjectId, winner });
    data.matches = [
      match(2, 'english', 0), match(1, 'english', 1), match(0, 'chinese', 0), match(3, 'chinese', null),
      match(-1, 'english', 1), { ...match(4, 'english', 1), classId: 'class1' },
      { ...match(5, 'chinese', 1), status: 'cancelled' }, { ...match(6, 'chinese', 1), status: 'revoked' },
    ];
    const total = () => getStandings(data, 'class0', null, '2026-12-14');
    const [first, second, absent] = total();
    expect(first).toMatchObject({ points: 20, played: 4, wins: 2, losses: 1, draws: 1, rank: 1 });
    expect(Object.fromEntries(first.subjectPoints)).toEqual({ chinese: 10, english: 10 });
    expect(second).toMatchObject({ points: 5, played: 4, wins: 1, losses: 2, draws: 1, rank: 2 });
    expect(absent).toMatchObject({ played: 0, rank: 0 });
    expect(getStandings(data, 'class0', null, '2026-12-07')[0].points).toBe(10);
    expect(getStandings(data, 'class0', 'chinese', '2026-12-14')[0]).toMatchObject({ points: 10, played: 2 });
    data.matches[0].status = 'revoked';
    expect(total().slice(0, 2).map(r => [r.points, r.rank])).toEqual([[10, 1], [10, 1]]);
  });
  it('分科、按周隔离；周一以 UTC+8 为分界', () => {
    expect(weekKey(Date.parse('2026-12-13T15:59:59Z'))).toBe('2026-12-07');
    expect(weekKey(Date.parse('2026-12-13T16:00:00Z'))).toBe('2026-12-14');
    const data = createWorkspace();
    expect(getStandings(data, 'class0', 'chinese', '2020-01-06').every(s => s.points === 0 && s.played === 0)).toBe(true);
    const row = getStandings(data, 'class0', 'chinese')[0];
    expect(eligibility({ ...row, played: 5 }, { mode: 'matches', limit: 5 })).toBeTruthy();
    expect(eligibility({ ...row, losses: 3 }, { mode: 'losses', limit: 3 })).toBeTruthy();
  });
});
describe('直接拖放排座', () => {
  it('旧锁定和空位设置不再限制随机排座，容量使用全部格子', () => {
    const students = fixture().students.filter(student => student.classId === 'class0').slice(0, 6);
    const plan: SeatPlan = { rows: 2, cols: 3, aisles: [], blocked: [5], locked: [0], assignments: { 0: students[0].id } };
    const result = randomizeSeats(plan, students, () => .23);
    expect(result.locked).toEqual([]); expect(result.blocked).toEqual([]);
    expect(new Set(Object.values(result.assignments)).size).toBe(6);
    expect(result.assignments[5]).toBeDefined();
    expect(() => randomizeSeats(plan, [...students, { ...students[0], id: 'extra' }])).toThrow('座位不足');
  });
  it('支持拖到空座、已有学生的座位，以及原来被锁定或禁用的座位', () => {
    const plan: SeatPlan = { rows: 2, cols: 2, aisles: [], blocked: [2], locked: [3], assignments: { 0: 'a', 1: 'b', 3: 'c' } };
    expect(moveStudent(plan, 'a', 1).assignments).toEqual({ 0: 'b', 1: 'a', 3: 'c' });
    expect(moveStudent(plan, 'c', 2).assignments).toEqual({ 0: 'a', 1: 'b', 2: 'c' });
    expect(moveStudent(plan, 'a', 3).assignments).toEqual({ 0: 'c', 1: 'b', 3: 'a' });
    expect(moveStudent(plan, 'a', null).assignments).toEqual({ 1: 'b', 3: 'c' });
    expect(moveStudent(plan, 'a', 0).assignments).toEqual(plan.assignments);
  });
  it('从待安排区拖入已有人的座位，原学生回到待安排区；重复拖动不复制学生', () => {
    const plan: SeatPlan = { rows: 1, cols: 2, aisles: [], blocked: [], locked: [], assignments: { 0: 'a' } };
    const first = moveStudent(plan, 'b', 0);
    expect(first.assignments).toEqual({ 0: 'b' });
    const second = moveStudent(first, 'b', 1);
    expect(second.assignments).toEqual({ 1: 'b' });
    expect(moveStudent(second, 'b', null).assignments).toEqual({});
  });
  it('清理旧限制、重复、归档和越界的座位数据，缩小布局后释放超出范围的学生', () => {
    const students = fixture().students.filter(student => student.classId === 'class0').slice(0, 2);
    const plan: SeatPlan = { rows: 2, cols: 2, aisles: [1], blocked: [0], locked: [0], assignments: { 0: students[0].id, 1: students[0].id, 2: students[1].id, 3: 'deleted-student', 8: 'outside' } };
    const clean = normalizeSeats(plan, students);
    expect(clean.assignments).toEqual({ 0: students[0].id, 2: students[1].id });
    expect(clean.locked).toEqual([]); expect(clean.blocked).toEqual([]);
    expect(resizeSeats(clean, 1, 2).assignments).toEqual({ 0: students[0].id });
    for (const target of [-1, 4, .5, NaN]) expect(() => moveStudent(clean, students[0].id, target)).toThrow('目标座位不存在');
  });
});
describe('导入校验与更新', () => {
  it('学号保留前导零，跨班可重复，同班不可重复', () => {
    const result = validateStudents([{ 班级: '一班', 学号: '001', 姓名: '张明' }, { 班级: '二班', 学号: '001', 姓名: '李华' }, { 班级: '一班', 学号: '001', 姓名: '王芳' }]);
    expect(result.values).toHaveLength(2); expect(result.values[0].number).toBe('001'); expect(result.issues[0].row).toBe(4);
  });
  it('错误答案与重复选项阻止导入；追加去重，替换保留文件内容', () => {
    const base = { 题目: '画蛇添＿', 选项A: '足', 选项B: '脚', 选项C: '尾', 选项D: '头', 正确答案: 'A' };
    expect(validateQuestions([{ ...base, 正确答案: 'E' }]).issues).toHaveLength(1);
    expect(validateQuestions([{ ...base, 选项D: '足' }]).issues).toHaveLength(1);
    const questions = validateQuestions([base]).values;
    expect(mergeQuestions(questions, questions, 'append')).toMatchObject({ duplicate: 1, added: 0 });
    expect(mergeQuestions(questions, [], 'replace')).toMatchObject({ values: [], removed: 1 });
  });
});
