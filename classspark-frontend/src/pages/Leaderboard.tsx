import { useState } from 'react';
import { CalendarDays, Download, Medal, Trophy } from 'lucide-react';
import { useWorkspace } from '../hooks/useWorkspace';
import { getStandings, weekEnd, weekKey } from '../domain/engine';
import { Avatar, Badge, Button, ClassSelect, Empty, PageHeading, SubjectTabs, useRankingScope, useScope } from '../components/ui';
import { downloadWorkbook } from '../services/excel';

export function Leaderboard() {
  const ranking = useRankingScope();
  const { data, notify } = useWorkspace(), { classId, subjectId } = useScope(), [week, setWeek] = useState(weekKey());
  const weeks = [...new Set([weekKey(), ...data.matches.map(m => weekKey(m.createdAt))])].sort().reverse();
  const rows = getStandings(data, classId, ranking.total ? null : subjectId, week), participants = rows.filter(x => x.played > 0), currentClass = data.classes.find(c => c.id === classId), subject = data.subjects.find(s => s.id === subjectId);
  const podium = [participants[1], participants[0], participants[2]];
  const label = ranking.total ? '全科总分' : subject?.name || '单科';
  async function exportRankings() {
    try {
      const records = rows.map(row => ({
        排名: row.played ? row.rank : '—', 学号: row.student.number, 姓名: row.student.name,
        [ranking.total ? '周总分' : '周积分']: row.points,
        ...(ranking.total ? Object.fromEntries(data.subjects.map(s => [s.name + '积分', row.subjectPoints.get(s.id) ?? 0])) : {}),
        参赛: row.played, 胜场: row.wins, 负场: row.losses, 平局: row.draws,
      }));
      await downloadWorkbook(records, (currentClass?.name || '班级') + '-' + label + '-' + week + '-周榜.xlsx');
    } catch { notify('导出失败，请重试'); }
  }
  return <>
    <PageHeading title="每周排行榜"><ClassSelect /><Button variant="secondary" disabled={!rows.length} onClick={exportRankings}><Download size={16} />导出周榜</Button></PageHeading>
    <div className="page-filter-row"><SubjectTabs ranking={ranking} /><div className="week-picker"><CalendarDays size={17} /><select aria-label="选择榜单周次" value={week} onChange={e => setWeek(e.target.value)}>{weeks.map(w => <option key={w} value={w}>{w === weekKey() ? '本周' : '历史周榜'} · {w.slice(5).replace('-', '/')} – {weekEnd(w)}</option>)}</select></div></div>
    <div className="leaderboard-layout"><section className="panel leaderboard-main"><div className="leaderboard-panel-heading"><Badge color="yellow"><Trophy size={14} />{label}周榜</Badge><p>{currentClass?.name || '请选择班级'}</p></div>{participants.length ? <div className="large-podium">{podium.map((row, i) => row ? <div className={'podium-person podium-person-' + i} key={row.student.id}>{i === 1 && <span className="podium-crown">👑</span>}<Avatar index={row.student.avatar} size="xl" /><strong>{row.student.name}</strong><span className="podium-points">{row.points}<small>分</small></span><div className="podium-block"><span>{row.rank}</span></div></div> : <div className={'podium-person podium-person-' + i + ' podium-empty'} key={i}><p>暂无排名</p></div>)}</div> : <Empty title="暂无排名" description="完成比赛后生成排名。" />}
      <div className="table-scroll"><table className="ranking-table"><thead><tr><th>排名</th><th>学生</th><th>{ranking.total ? '周总分' : '周积分'}</th><th>参赛</th><th>胜 / 负 / 平</th></tr></thead><tbody>{rows.map(row => <tr key={row.student.id}><td><span className={'rank-number ' + (row.played && row.rank <= 3 ? 'rank-top rank-top-' + row.rank : '')}>{row.played ? row.rank : '—'}</span></td><td><div className="student-cell"><Avatar index={row.student.avatar} /><div><strong>{row.student.name}</strong><small>{row.student.number}{row.student.archived ? ' · 已归档' : ''}</small></div></div></td><td><strong className="ranking-score">{row.points}</strong></td><td>{row.played}</td><td><span className="green-text">{row.wins}</span><span className="table-slash">/</span>{row.losses}<span className="table-slash">/</span>{row.draws}</td></tr>)}</tbody></table></div>
    </section><aside className="leaderboard-rail"><section className="panel ranking-rules"><h3><Medal size={19} />排名规则</h3><div><span className="rule-icon green-soft">+10</span><p><strong>赢一场</strong><small>获得 10 排位积分</small></p></div><div><span className="rule-icon purple-soft">−5</span><p><strong>输一场</strong><small>扣除 5 分，最低为 0</small></p></div><div><span className="rule-icon yellow-soft">＝</span><p><strong>平局</strong><small>积分不变，不计失败</small></p></div><p className="ranking-rule-note">{ranking.total ? '总分为本班各科周积分之和，每科最低 0 分。' : '按班级、科目独立排名。'}同分并列，每周一 00:00（UTC+8）更新。</p></section></aside></div>
  </>;
}
