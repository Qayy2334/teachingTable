import type { Question } from './types';

export const OPTION_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = OPTION_LABELS.length;

export function questionValidationError(question: Pick<Question, 'text' | 'options' | 'answer' | 'explanation'>): string | undefined {
  if (!question.text.trim()) return '题目不能为空';
  if (question.options.length < MIN_OPTIONS || question.options.length > MAX_OPTIONS) return '每道题需要 2～26 个选项';
  const options = question.options.map(option => option.trim());
  if (options.some(option => !option)) return '选项不能为空，请删除不用的选项';
  if (new Set(options).size !== options.length) return '选项内容不能重复';
  if (!Number.isInteger(question.answer) || question.answer < 0 || question.answer >= options.length) return '请从现有选项中选择正确答案';
  if (question.text.length > 1000 || options.some(option => option.length > 300)) return '题目超过 1000 字或选项超过 300 字';
  if (question.explanation.length > 2000) return '解析不能超过 2000 字';
}

export function removeQuestionOption(draft: { options: string[]; answer: number }, index: number) {
  if (draft.options.length <= MIN_OPTIONS) throw new Error('至少保留两个选项');
  if (!Number.isInteger(index) || index < 0 || index >= draft.options.length) throw new Error('选项不存在');
  return {
    options: draft.options.filter((_, position) => position !== index),
    answer: draft.answer === index ? -1 : draft.answer > index ? draft.answer - 1 : draft.answer,
  };
}
