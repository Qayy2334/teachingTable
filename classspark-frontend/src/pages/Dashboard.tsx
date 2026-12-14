import { ArrowUpRight, Armchair, BookOpen, CalendarDays, Plus, Presentation, Swords, Trophy, Upload, Users, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useWorkspace } from '../hooks/useWorkspace';
import { getStandings, weekKey, dateLabel } from '../domain/engine';
import { Avatar, Badge, Button, ClassSelect, Empty, SubjectTabs, useRankingScope, useScope } from '../components/ui';
import { ImportModal } from '../components/ImportModal';

export function Dashboard() {
  const ranking = useRankingScope();
  const { data } = useWorkspace(), { classId, subjectId, setClassId } = useScope(), navigate = useNavigate();
  const [importing, setImporting] = useState(false);
  const roster = data.students.filter(s => !s.archived), standings = getStandings(data, classId, ranking.total ? null : subjectId).filter(row => row.played > 0), completed = data.matches.filter(m => m.status === 'completed'), weekMatches = completed.filter(m => weekKey(m.createdAt) === weekKey());
  const classMatches = weekMatches.filter(m => m.classId === classId);
  const counts = Array.from({ length: 7 }, (_, i) => { const day = new Date(Date.parse(weekKey() + 'T00:00:00+08:00') + i * 86400_000); return classMatches.filter(m => new Date(m.createdAt + 8 * 3600_000).toISOString().slice(0, 10) === day.toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })).length; });
  const max = Math.max(...counts, 4), recent = [...completed].sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);
  return <div className="dashboard">
    <div className="greeting-row"><h1>工作台</h1><div className="heading-actions"><ClassSelect /><Button onClick={() => navigate('/arena')}><Swords size={18} />开始课堂 PK</Button></div></div>
    <div className="dashboard-grid">
      <div className="dashboard-primary">
        
        <div className="stats-grid">{[{ label: '我的班级', value: data.classes.filter(c => !c.archived).length, unit: '个', icon: Users, color: 'purple' }, { label: '本周课堂 PK', value: weekMatches.length, unit: '场', icon: Swords, color: 'green' }, { label: '我的题库', value: data.banks.length, unit: '个', icon: BookOpen, color: 'yellow' }].map(stat => <div key={stat.label} className={'stat-card stat-' + stat.color}><div className="stat-top"><span>{stat.label}</span><stat.icon size={20} /></div><div className="stat-value">{stat.value}<span>{stat.unit}</span></div></div>)}</div>
        <section className="panel activity-panel"><div className="panel-heading"><div><h3>本周比赛统计</h3></div><Badge color="gray"><CalendarDays size={13} />本周</Badge></div><div className="activity-chart"><div className="chart-axis">{[max, Math.round(max * .75), Math.round(max * .5), Math.round(max * .25), 0].map((x, i) => <span key={i}>{x}</span>)}</div><div className="chart-bars">{counts.map((count, i) => <div className="chart-day" key={i}><div className="bar-track"><div className={'chart-bar bar-' + i % 3} style={{ height: count ? Math.max(count / max * 100, 5) + '%' : '3%' }} title={count + ' 场比赛'}><span>{count || ''}</span></div></div><small>{['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i]}</small></div>)}</div></div><div className="chart-legend"><i className="legend-dot purple-dot" />完成的课堂 PK</div></section>
        <section className="panel"><div className="panel-heading"><div><h3>我的班级</h3></div><button className="text-link" onClick={() => navigate('/classes')}>查看全部 <ArrowUpRight size={15} /></button></div><div className="class-mini-grid">{data.classes.filter(c => !c.archived).slice(0, 3).map((c, i) => <button key={c.id} className={'class-mini class-mini-' + c.color} onClick={() => { setClassId(c.id); navigate('/classes'); }}><span className="class-mini-art">{['🏡', '🌳', '🎒'][i % 3]}</span><strong>{c.name}</strong><span>{roster.filter(s => s.classId === c.id).length} 位同学 <ArrowUpRight size={14} /></span></button>)}{!data.classes.length && <Empty title="创建第一个班级" description="创建班级或导入学生名单。"><Button onClick={() => setImporting(true)}>导入学生</Button></Empty>}</div></section>
        <section className="panel"><div className="panel-heading"><div><h3>最近比赛</h3></div><button className="text-link" onClick={() => navigate('/history')}>全部记录 <ArrowUpRight size={15} /></button></div>{recent.length ? <div className="recent-list">{recent.map(m => <div className="recent-item" key={m.id}><span className="recent-match-icon"><Swords size={19} /></span><div><strong>{m.players[0].name}<span className="muted vs-small"> vs </span>{m.players[1].name}</strong><small>{m.bankName} · {dateLabel(m.createdAt)}</small></div><Badge color={m.winner === null ? 'gray' : 'green'}>{m.winner === null ? '平局' : m.players[m.winner].name + ' 获胜'}</Badge></div>)}</div> : <Empty title="暂无比赛记录" description="完成比赛后显示结果。" />}</section>
      </div>
      <aside className="dashboard-rail">
        <section className="panel quick-panel"><div className="panel-heading"><h3>课堂快捷入口</h3><Zap size={17} className="purple-text" /></div><button className="quick-action" onClick={() => setImporting(true)}><span className="quick-icon purple-soft"><Upload size={20} /></span><span><strong>导入学生名单</strong></span><Plus size={16} /></button><button className="quick-action" onClick={() => navigate('/courseware')}><span className="quick-icon purple-soft"><Presentation size={20} /></span><span><strong>打开我的课件</strong></span><Plus size={16} /></button><button className="quick-action" onClick={() => navigate('/banks')}><span className="quick-icon green-soft"><BookOpen size={20} /></span><span><strong>管理我的题库</strong></span><Plus size={16} /></button><button className="quick-action" onClick={() => navigate('/seating')}><span className="quick-icon yellow-soft"><Armchair size={20} /></span><span><strong>调整班级座位</strong></span><Plus size={16} /></button></section>
        <section className="panel mini-leaderboard"><div className="panel-heading"><div><h3>本周排名</h3></div></div><SubjectTabs ranking={ranking} /><div className="mini-podium">{!standings.length && <span>暂无排名</span>}{standings.slice(0, 3).map((s, i) => <div className={'mini-winner place-' + i} key={s.student.id}>{i === 0 && <span className="winner-crown">👑</span>}<Avatar index={s.student.avatar} size={i === 0 ? 'lg' : 'md'} /><strong>{s.student.name}</strong><span>{s.points} <small>分</small></span><div className="mini-podium-base">{s.rank}</div></div>)}</div><Button variant="secondary" className="full-width" onClick={() => navigate(ranking.total ? '/leaderboard?scope=total' : '/leaderboard')}><Trophy size={16} />查看班级周榜</Button></section>
        
      </aside>
    </div>{importing && <ImportModal kind="students" onClose={() => setImporting(false)} />}
  </div>;
}
