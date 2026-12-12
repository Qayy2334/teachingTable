import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, CircleHelp, Clock3, Flag, Play, Settings2, ShieldCheck, Shuffle, Swords, Users } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWorkspace } from '../hooks/useWorkspace';
import { eligibility, getStandings, makeMatch, shuffle } from '../domain/engine';
import { coursewareReturnPath, readCoursewareLaunch } from '../domain/courseware';
import { DEFAULT_QUOTA } from '../domain/types';
import type { Quota } from '../domain/types';
import { Avatar, Badge, Button, ClassSelect, Empty, PageHeading, SubjectTabs, useScope } from '../components/ui';

export function Arena() {
  const { data, update, notify, setClassId, setSubjectId, remote, command } = useWorkspace(), { classId, subjectId } = useScope(), navigate = useNavigate();
  const location = useLocation();
  const lesson = useMemo(() => readCoursewareLaunch(location.state), [location.state]);
  useEffect(() => { if (!lesson) return; if (data.classes.some(c => c.id === lesson.classId && !c.archived)) setClassId(lesson.classId); if (data.subjects.some(s => s.id === lesson.subjectId)) setSubjectId(lesson.subjectId); }, [lesson]);
  const banks = data.banks.filter(b => b.subjectId === subjectId);
  const [bankId, setBankId] = useState(banks[0]?.id || ''), [count, setCount] = useState(10), [minutes, setMinutes] = useState(3), [selected, setSelected] = useState<string[]>([]), [quota, setQuota] = useState<Quota>(data.quotas[classId + ':' + subjectId] || DEFAULT_QUOTA), [error, setError] = useState('');
  useEffect(() => { setSelected([]); setError(''); setQuota(data.quotas[classId + ':' + subjectId] || DEFAULT_QUOTA); }, [classId, subjectId]);
  useEffect(() => { if (!banks.some(b => b.id === bankId)) setBankId(banks[0]?.id || ''); }, [subjectId, data.banks, bankId]);
  useEffect(() => { if (lesson && subjectId === lesson.subjectId && banks.some(b => b.id === lesson.bankId)) setBankId(lesson.bankId); }, [lesson, subjectId]);
  const bank = banks.find(b => b.id === bankId), standings = getStandings(data, classId, subjectId), roster = data.students.filter(s => s.classId === classId && !s.archived);
  const choose = (id: string) => { const row = standings.find(s => s.student.id === id), reason = eligibility(row, quota); if (reason) { notify(reason); return; } setSelected(previous => previous.includes(id) ? previous.filter(x => x !== id) : previous.length < 2 ? [...previous, id] : [previous[0], id]); };
  const [starting, setStarting] = useState(false);
  const launch = async () => {
    if (starting) return; setStarting(true);
    setError('');
    try {
      if (data.activeMatch) { navigate('/battle'); return; }
      if (selected.length !== 2) throw new Error('请选择两名参赛学生');
      if (remote) { await command('/matches', { requestId: crypto.randomUUID(), classId, subjectId, bankId, studentIds: selected, count, duration: minutes * 60000, quota, ...(lesson ? {coursewareContext: lesson} : {}) }); navigate('/battle'); return; }
      const match = makeMatch(data, classId, subjectId, bankId, selected as [string, string], count, minutes * 60000, quota);
      if (lesson) match.coursewareContext = lesson;
      update(d => ({ ...d, quotas: { ...d.quotas, [classId + ':' + subjectId]: quota }, activeMatch: match }));
      navigate('/battle');
    } catch (e) { setError((e as Error).message); } finally { setStarting(false); }
  };
  return <>
    <PageHeading title="课堂 PK"><ClassSelect /></PageHeading>
    {lesson && <div className="gentle-banner cw-arena-context"><BookOpen size={24} /><div><strong>课件课堂 · 第 {lesson.page + 1} 页</strong><p>选好两位同学再开赛，结束后可以回到这一页继续上课。</p></div><Button variant="secondary" onClick={() => navigate(coursewareReturnPath(lesson))}>返回课件</Button></div>}
    <SubjectTabs />
    {data.activeMatch && <div className="gentle-banner"><Swords size={24} /><div><strong>有一场比赛还在进行</strong><p>比赛计时仍在继续，返回即可接着答题。</p></div><Button onClick={() => navigate('/battle')}>返回比赛</Button></div>}
    {!data.classes.length ? <section className="panel"><Empty title="暂无班级" description="请先创建班级并导入学生名单。"><Button onClick={() => navigate('/classes')}>前往我的班级</Button></Empty></section> : <div className="arena-setup-grid">
      <section className="panel match-settings"><div className="panel-heading"><div><h3><Settings2 size={19} />比赛设置</h3></div></div>
        <div className="form-stack"><label>选择题库<select value={bankId} onChange={e => setBankId(e.target.value)} aria-label="比赛题库">{banks.map(b => <option value={b.id} key={b.id}>{b.icon} {b.name}（{b.questions.length} 题）</option>)}{!banks.length && <option value="">当前科目暂无题库</option>}</select></label>{!banks.length && <button className="text-link" onClick={() => navigate('/banks')}>去创建题库</button>}
          <div className="form-grid"><label>每人题量<div className="input-unit"><input aria-label="每人题量" type="number" min={1} max={100} value={count} onChange={e => setCount(Number(e.target.value))} /><span>道</span></div></label><label>比赛时限<div className="input-unit"><input aria-label="比赛时限（分钟）" type="number" min={1} max={30} value={minutes} onChange={e => setMinutes(Number(e.target.value))} /><span>分钟</span></div></label></div>
          {bank && count > bank.questions.length && <div className="inline-error">这个题库只有 {bank.questions.length} 道题，请减少题量。</div>}
          <div className="form-divider" /><label>本周参赛规则<select aria-label="本周参赛规则" value={quota.mode} onChange={e => setQuota({ ...quota, mode: e.target.value as Quota['mode'] })}><option value="unlimited">不限次数</option><option value="matches">最多参加指定场次</option><option value="losses">失败达到指定次数后停止参赛</option></select></label>
          {quota.mode !== 'unlimited' && <label>{quota.mode === 'matches' ? '每人每周最多参赛' : '每人每周最多失败'}<div className="input-unit"><input type="number" min={1} max={100} value={quota.limit} onChange={e => setQuota({ ...quota, limit: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} /><span>场</span></div></label>}
          <p className="field-hint"><CircleHelp size={14} />按本班、本科目、本周累计；修改规则不会清空已发生的场次。</p>
        </div>
        <div className="match-rules"><strong><ShieldCheck size={17} />比赛规则</strong><p>同一组题目，双方分别打乱顺序。</p><p>答对 +10，答错及超时未答 −5。</p><p>先比场内得分，同分再比完成用时。</p><p>排位胜 +10、负 −5，最低为 0。</p></div>
      </section>
      <section className="panel player-selection"><div className="panel-heading"><div><h3><Users size={19} />选择参赛学生</h3><p>先选左方，再选右方；点击已选学生可取消</p></div><Button variant="secondary" disabled={roster.filter(s => !eligibility(standings.find(x => x.student.id === s.id), quota)).length < 2} onClick={() => { const eligible = roster.filter(s => !eligibility(standings.find(x => x.student.id === s.id), quota)); setSelected(shuffle(eligible).slice(0, 2).map(s => s.id)); }}><Shuffle size={15} />随机选择</Button></div>
        <div className="versus-preview">{[0, 1].map(side => { const student = roster.find(s => s.id === selected[side]); return <div key={side} className={'player-preview player-preview-' + side}><span className="player-side-label">{side === 0 ? '左方选手' : '右方选手'}</span>{student ? <><Avatar index={student.avatar} size="xl" /><strong>{student.name}</strong><small>学号 {student.number}</small></> : <><div className="avatar avatar-xl empty-avatar">?</div><strong>未选择学生</strong><small>在下方点击选择</small></>}</div>; })}<span className="versus-symbol">VS</span></div>
        <div className="student-picker">{roster.map(s => { const standing = standings.find(x => x.student.id === s.id), reason = eligibility(standing, quota), selectedIndex = selected.indexOf(s.id); return <button key={s.id} className={'student-pick ' + (selectedIndex >= 0 ? 'picked picked-' + selectedIndex : '')} disabled={!!reason} title={reason || s.number + ' · ' + s.name} onClick={() => choose(s.id)}><Avatar index={s.avatar} /><div><strong>{s.name}</strong><small>{reason || '学号 ' + s.number + ' · ' + (standing?.points || 0) + ' 分'}</small></div>{selectedIndex >= 0 && <span className="pick-check"><Check size={12} /></span>}</button>; })}</div>{!roster.length && <Empty title="班级还没有学生" description="先到我的班级添加或导入学生。" />}
        <div className="launch-section">{error && <div className="inline-error" role="alert">{error}</div>}<Button className="launch-button" disabled={starting || !bank || count < 1 || count > bank.questions.length || selected.length !== 2 || !Number.isFinite(minutes) || minutes < 1 || minutes > 30} onClick={launch}><Play size={20} fill="currentColor" />{data.activeMatch ? '返回正在进行的比赛' : '开始课堂 PK'}</Button><small><Flag size={13} />双方准备好后点击，计时随即开始</small></div>
      </section>
    </div>}
  </>;
}
