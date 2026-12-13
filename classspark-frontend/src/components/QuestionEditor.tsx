import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { uid } from '../domain/engine';
import { MAX_OPTIONS, MIN_OPTIONS, OPTION_LABELS, questionValidationError, removeQuestionOption } from '../domain/questions';
import type { Question } from '../domain/types';
import { Badge, Button, Modal } from './ui';

export function QuestionEditor({ question, onSave, onClose }: { question?: Question; onSave: (value: Question) => string | undefined; onClose: () => void }) {
  const [options, setOptions] = useState(() => question ? [...question.options] : ['', '', '', '']);
  const [answer, setAnswer] = useState(question?.answer ?? 0);
  const [error, setError] = useState('');
  return <Modal title={question ? '编辑题目' : '新增题目'} wide onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const value: Question = { id: question?.id ?? uid(), text: String(form.get('text') || '').trim(), options: options.map(option => option.trim()), answer, explanation: String(form.get('explanation') || '').trim() };
      const issue = questionValidationError(value);
      if (issue) { setError(issue); return; }
      setError(onSave(value) || '');
    }}>
      <div className="modal-body form-stack">
        <label>题目<textarea name="text" required maxLength={1000} rows={3} placeholder="请输入题目内容" defaultValue={question?.text || ''} /></label>
        <div className="button-group"><Badge>{options.length} 个选项</Badge><Button variant="secondary" disabled={options.length >= MAX_OPTIONS} onClick={() => { setOptions([...options, '']); setError(''); }}><Plus size={16} />添加选项</Button></div>
        <div className="form-grid">{options.map((option, index) => <div className="question-option-editor" key={index}>
          <label>选项 {OPTION_LABELS[index]}<input aria-label={'选项 ' + OPTION_LABELS[index]} required maxLength={300} value={option} onChange={event => { setOptions(options.map((value, position) => position === index ? event.target.value : value)); setError(''); }} /></label>
          <button type="button" className="icon-button" aria-label={'删除选项 ' + OPTION_LABELS[index]} disabled={options.length <= MIN_OPTIONS} onClick={() => {
            const next = removeQuestionOption({ options, answer }, index);
            setOptions(next.options); setAnswer(next.answer);
            setError(next.answer === -1 ? '请重新选择正确答案' : '');
          }}><Trash2 size={16} /></button>
        </div>)}</div>
        <label>正确答案<select name="answer" required value={answer} onChange={event => { setAnswer(Number(event.target.value)); setError(''); }}><option value={-1} disabled>请选择正确答案</option>{options.map((_, index) => <option value={index} key={index}>{OPTION_LABELS[index]}</option>)}</select></label>
        <label>解析（选填）<textarea name="explanation" rows={2} maxLength={2000} defaultValue={question?.explanation || ''} /></label>
        {error && <div className="inline-error" role="alert">{error}</div>}
      </div>
      <footer><Button variant="secondary" onClick={onClose}>取消</Button><Button type="submit">保存题目</Button></footer>
    </form>
  </Modal>;
}
