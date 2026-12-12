import { describe, expect, it } from 'vitest';
import { createWorkbook, questionTemplate, readSheet, studentTemplate, validateQuestions, validateStudents } from './excel';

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
});
