import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Armchair, ArrowUpRight, BookOpen, ChevronDown, CircleHelp, Clock3, LayoutDashboard, Presentation, LogOut, Menu, Settings2, Sparkles, Swords, Trophy, Users, X } from 'lucide-react';
import { request } from '../services/httpClient';
import { useWorkspace } from '../hooks/useWorkspace';
import { Badge, Toasts } from './ui';
const navigation = [
  { to: '/', label: '工作台', english: 'Overview', icon: LayoutDashboard },
  { to: '/classes', label: '我的班级', english: 'Classes', icon: Users },
  { to: '/banks', label: '我的题库', english: 'Question banks', icon: BookOpen },
  { to: '/courseware', label: '我的课件', english: 'Courseware library', icon: Presentation },
  { to: '/arena', label: '课堂 PK', english: 'Classroom arena', icon: Swords },
  { to: '/leaderboard', label: '每周排行榜', english: 'Weekly leaderboard', icon: Trophy },
  { to: '/seating', label: '班级座位表', english: 'Seating chart', icon: Armchair },
  { to: '/history', label: '比赛记录', english: 'Match history', icon: Clock3 },
];
export function Layout() {
  const { data, storageError, owner, classId, subjectId, setClassId, setSubjectId, remote, saving, retrySave, notify } = useWorkspace(), location = useLocation(), navigate = useNavigate();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!data.classes.some(c => c.id === classId && !c.archived)) setClassId(data.classes.find(c => !c.archived)?.id || ''); if (!data.subjects.some(s => s.id === subjectId)) setSubjectId(data.subjects[0]?.id || ''); }, [data.classes, data.subjects, classId, subjectId]);
  useEffect(() => setOpen(false), [location.pathname]);
  const current = navigation.find(x => x.to === location.pathname);
  return <div className="app-layout">
    {open && <button aria-label="关闭导航" className="nav-scrim" onClick={() => setOpen(false)} />}
    <aside className={'sidebar ' + (open ? 'sidebar-open' : '')}>
      <NavLink to="/" className="brand"><span className="brand-mark"><Sparkles size={25} strokeWidth={2.2} /></span><span>课趣<span className="brand-en">ClassSpark</span></span></NavLink>
      <div className="sidebar-label">教学空间</div>
      <nav>{navigation.map(item => <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => 'nav-item ' + (isActive ? 'active' : '')}><item.icon size={20} strokeWidth={1.8} /><span>{item.label}</span></NavLink>)}</nav>
      
      <div className="sidebar-bottom"><NavLink to="/settings" className="nav-item"><Settings2 size={20} /><span>设置与数据</span></NavLink><button className="nav-item" onClick={() => { if (saving) { notify('请等待保存完成'); return; } if (remote) { void request('/auth/logout', {method:'POST'}).then(() => { localStorage.removeItem('classspark:owner'); window.location.assign('/auth'); }).catch(e => notify(e.message)); } else navigate('/auth'); }}><LogOut size={20} /><span>切换账号</span></button></div>
      
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label="打开导航" onClick={() => setOpen(!open)}>{open ? <X size={21} /> : <Menu size={21} />}</button><span className="breadcrumb-home">教学空间</span><span className="breadcrumb-divider">/</span><span>{current?.label || '设置与数据'}</span></div><div className="topbar-right"><span className="today-date">{new Date().toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'long' })}</span>{owner === 'demo' ? <Badge color="green">示例空间</Badge> : remote && <Badge color="green">{saving ? '正在保存' : '服务器模式'}</Badge>}<button className="icon-button help-button" title="查看使用说明" onClick={() => navigate('/settings')}><CircleHelp size={21} /></button><span className="topbar-line" /><button className="profile-button" onClick={() => navigate('/settings')}><span className="teacher-avatar">👩🏻‍🏫</span><span><strong>{data.profile.name}</strong><small>{data.profile.school || '我的教学空间'}</small></span><ChevronDown size={15} /></button></div></header>
      {storageError && <div className="error-banner" role="alert">{storageError}{remote && <button onClick={retrySave}>重试保存</button>}</div>}
      {data.activeMatch && location.pathname !== '/arena' && <button className="resume-banner" onClick={() => navigate('/battle')}>有一场比赛正在进行，点击返回比赛 <ArrowUpRight size={16} /></button>}
      <main className="page-content"><Outlet context={{ classId, subjectId, setClassId, setSubjectId }} /></main>
      
    </div><Toasts />
  </div>;
}
