import { describe, expect, it } from 'vitest';
import { createWorkspace } from '../data/seed';
import { answerRound, finishMatch, makeMatch } from './engine';
import { DEFAULT_QUOTA } from './types';
import type { Question } from './types';
import { questionValidationError, removeQuestionOption } from './questions';

const question = (count: number): Question => ({ id: 'q' + count, text: '选择正确答案', options: Array.from({ length: count }, (_, index) => '选项' + index), answer: count - 1, explanation: '' });

describe('每道题独立设置选项', () => {
  it('允许 2～26 个选项，答案必须对应本题现有选项', () => {
    for (const count of [2, 3, 4, 6, 26]) expect(questionValidationError(question(count))).toBeUndefined();
    for (const count of [1, 27]) expect(questionValidationError(question(count))).toContain('2～26');
    for (const answer of [-1, 2, 0.5]) expect(questionValidationError({ ...question(2), answer })).toContain('正确答案');
    expect(questionValidationError({ ...question(2), options: ['同一个', ' 同一个 '] })).toContain('不能重复');
    expect(questionValidationError({ ...question(2), options: ['有效', ' '] })).toContain('不能为空');
  });

  it('删除正确答案前的选项时，答案仍指向原内容', () => {
    const draft = { options: ['甲', '乙', '丙', '丁'], answer: 2 };
    const next = removeQuestionOption(draft, 0);
    expect(next.options).toEqual(['乙', '丙', '丁']);
    expect(next.options[next.answer]).toBe('丙');
    expect(draft.options).toHaveLength(4);
  });

  it('删除正确选项后要求重新选择，不能少于两个选项', () => {
    expect(removeQuestionOption({ options: ['甲', '乙', '丙'], answer: 1 }, 1).answer).toBe(-1);
    expect(removeQuestionOption({ options: ['甲', '乙', '丙'], answer: 0 }, 2).answer).toBe(0);
    expect(() => removeQuestionOption({ options: ['甲', '乙'], answer: 0 }, 1)).toThrow('至少保留两个');
  });

  it('两选项和六选项题可以混合 PK，乱序后答案及计分仍正确', () => {
    const data = createWorkspace(); data.matches = [];
    const questions = [question(2), question(6)]; data.banks[0].questions = questions;
    let match = makeMatch(data, 'class0', 'chinese', data.banks[0].id, ['class0-s0', 'class0-s1'], 2, 10000, DEFAULT_QUOTA);
    for (const side of [0, 1] as const) {
      expect(match.players[side].questions.map(value => value.options.length).sort()).toEqual([2, 6]);
      for (const value of match.players[side].questions) {
        const original = questions.find(item => item.id === value.id)!;
        expect(value.options[value.answer]).toBe(original.options[original.answer]);
        expect(answerRound(match, side, value.id, value.options.length, match.startedAt + 1)).toBe(match);
        match = answerRound(match, side, value.id, value.answer, match.startedAt + 10);
      }
    }
    expect(finishMatch(match, match.startedAt + 20).players.map(player => player.score)).toEqual([20, 20]);
  });
});
