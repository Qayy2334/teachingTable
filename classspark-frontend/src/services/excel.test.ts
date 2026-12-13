import { describe, expect, it } from 'vitest';
import { createWorkbook, questionTemplate, questionsToRows, readSheet, studentTemplate, validateQuestions, validateStudents } from './excel';

describe('真实 XLSX 文件往返', () => {
  it('学生模板导出再读取保留中文、跨班学号与前导零', async () => {
    const blob = await createWorkbook(studentTemplate);
    const file = new File([blob], 'students.xlsx');
    const rows = await readSheet(file, ['班级', '学号', '姓名']);
    const result = validateStudents(rows);
    expect(result.issues).toEqual([]); expect(result.values).toHaveLength(2);
    expect(result.values[0]).toMatchObject({ className: '四年级（1）班', number: '001', name: '张明' });
    expect(result.values[1].number).toBe('001');
  });
  it('题库模板往返后答案与解析一致', async () => {
    const file = new File([await createWorkbook(questionTemplate)], 'questions.xlsx');
    const rows = await readSheet(file, ['题目', '选项A', '选项B', '选项C', '选项D', '正确答案']);
    const result = validateQuestions(rows);
    expect(result.issues).toEqual([]); expect(result.values[0].answer).toBe(0); expect(result.values[1].answer).toBe(1);
    expect(result.values[0].options[0]).toBe('足'); expect(result.values[0].explanation).toContain('多余');
  });
  it('缺失表头时拒绝导入', async () => {
    const file = new File([await createWorkbook([{ 姓名: '测试同学' }])], 'wrong.xlsx');
    await expect(readSheet(file, ['班级', '学号', '姓名'])).rejects.toThrow('缺少列');
  });
  it('同一份 XLSX 中两选项、四选项和六选项题导出再导入不丢选项', async () => {
    const questions = [2, 4, 6].map(count => ({ id: 'q' + count, text: count + '选项题', options: Array.from({ length: count }, (_, index) => '选项' + index), answer: count - 1, explanation: '解析' }));
    const file = new File([await createWorkbook(questionsToRows(questions))], 'mixed.xlsx');
    const rows = await readSheet(file, ['题目', '选项A', '选项B', '正确答案']);
    const result = validateQuestions(rows);
    expect(result.issues).toEqual([]);
    expect(result.values.map(value => value.options)).toEqual(questions.map(value => value.options));
    expect(result.values.map(value => value.answer)).toEqual([1, 3, 5]);
    expect(rows[0]['选项F']).toBe('');
    expect(rows[2]['正确答案']).toBe('F');
  });
  it('仅有 A/B 表头也可以导入，模板展示四选项和两选项两种题目', async () => {
    const file = new File([await createWorkbook([{ 题目: '判断题', 选项A: '对', 选项B: '错', 正确答案: 'b' }])], 'two.xlsx');
    const rows = await readSheet(file, ['题目', '选项A', '选项B', '正确答案']);
    expect(validateQuestions(rows).values[0]).toMatchObject({ options: ['对', '错'], answer: 1 });
    expect(validateQuestions(questionTemplate).values.map(value => value.options.length)).toEqual([4, 2]);
  });
  it('拒绝中间空选项、超出本题范围的答案和不支持的选项列名', () => {
    const base = { 题目: '测试', 选项A: '甲', 选项B: '乙', 正确答案: 'B' };
    expect(validateQuestions([{ ...base, 选项D: '丁' }]).issues[0].message).toContain('连续填写');
    expect(validateQuestions([{ ...base, 正确答案: 'C' }]).issues[0].message).toContain('正确答案');
    expect(validateQuestions([{ ...base, 选项AA: '超出范围' }]).issues[0].message).toContain('选项列名');
  });
});
