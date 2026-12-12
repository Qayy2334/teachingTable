import React, { Component } from 'react';
import type { ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WorkspaceProvider } from './hooks/useWorkspace';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles.css';
import './courseware.css';
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { if (this.state.failed) return <div className="fatal-error"><h1>页面暂时没有准备好</h1><p>请刷新页面重试。你的浏览器数据不会被自动清除。</p><button onClick={() => window.location.reload()}>刷新页面</button></div>; return this.props.children; }
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><WorkspaceProvider><App /></WorkspaceProvider></ErrorBoundary></React.StrictMode>);
