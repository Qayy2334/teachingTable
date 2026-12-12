import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useWorkspace } from './hooks/useWorkspace';
import { useEffect } from 'react';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Classes } from './pages/Classes';
import { Banks } from './pages/Banks';
import { Arena } from './pages/Arena';
import { Battle } from './pages/Battle';
import { Leaderboard } from './pages/Leaderboard';
import { Seating } from './pages/Seating';
import { History } from './pages/History';
import { Settings } from './pages/Settings';
import { CoursewareLibrary } from './pages/CoursewareLibrary';
import { CoursewareViewer } from './pages/CoursewareViewer';
import { Auth } from './pages/Auth';
import { Toasts } from './components/ui';
export default function App() {
  return <BrowserRouter><ScrollToTop /><Routes><Route path="/auth" element={<><Auth /><Toasts /></>} /><Route path="/battle" element={<><ServerGate><Battle /></ServerGate><Toasts /></>} /><Route path="/courseware/:id" element={<><ServerGate><CoursewareViewer /></ServerGate><Toasts /></>} /><Route element={<ServerGate><Layout /></ServerGate>}><Route index element={<Dashboard />} /><Route path="classes" element={<Classes />} /><Route path="courseware" element={<CoursewareLibrary />} /><Route path="banks" element={<Banks />} /><Route path="arena" element={<Arena />} /><Route path="leaderboard" element={<Leaderboard />} /><Route path="seating" element={<Seating />} /><Route path="history" element={<History />} /><Route path="settings" element={<Settings />} /><Route path="*" element={<Navigate to="/" replace />} /></Route></Routes></BrowserRouter>;
}
function ScrollToTop() { const { pathname } = useLocation(); useEffect(() => { window.scrollTo(0, 0); }, [pathname]); return null; }

function ServerGate({ children }: { children: ReactNode }) { const { remote, loading, authenticated } = useWorkspace(); if (remote && loading) return <div className="cw-view-error">正在连接服务器…</div>; if (remote && !authenticated) return <Navigate to="/auth" replace />; return children; }
