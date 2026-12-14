import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Workspace } from '../domain/types';
import { currentOwner, workspaceRepository } from '../services/workspaceRepository';
import { apiEnabled, request } from '../services/httpClient';
import { createWorkspace } from '../data/seed';
import { mergeWorkspace } from '../domain/workspaceMerge';
import { downloadWorkspaceDraft, readWorkspaceDraft, saveWorkspaceEdit, storeWorkspaceDraft } from '../services/workspaceSync';
import type { WorkspaceEdit, WorkspaceEnvelope as Envelope } from '../services/workspaceSync';

type Change = (data: Workspace) => Workspace;
type Pending = { edit?: WorkspaceEdit; apply?: Change; path?: string; body?: unknown; resolve?: (data: Workspace) => void; reject?: (error: Error) => void };
type ContextValue = { data: Workspace; update: (fn: Change, recover?: boolean) => boolean; owner: string; switchOwner: (id: string) => void; notify: (message: string) => void; storageError: string; toast: string; classId: string; subjectId: string; setClassId: (id: string) => void; setSubjectId: (id: string) => void; remote: boolean; loading: boolean; authenticated: boolean; saving: boolean; serverNow: () => number; command: (path: string, body?: unknown, apply?: Change) => Promise<Workspace>; retrySave: () => void; saveBlocked: boolean; hasUnsavedChanges: boolean; downloadDraft: () => void; reloadFromServer: () => Promise<void> };
const Context = createContext<ContextValue | null>(null);
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [storageError, setStorageError] = useState(''), [toast, setToast] = useState('');
  const [store, setStore] = useState(() => {
    const owner = currentOwner();
    if (apiEnabled && owner !== 'demo') return { owner, data: createWorkspace(false), recovery: false };
    try { return { owner, data: workspaceRepository.load(owner), recovery: false }; }
    catch { return { owner, data: createWorkspace(owner === 'demo'), recovery: true }; }
  });
  const remote = apiEnabled && store.owner !== 'demo';
  const [loading, setLoading] = useState(remote), [authenticated, setAuthenticated] = useState(false), [saving, setSaving] = useState(false);
  const [classId, setClassId] = useState(store.data.classes.find(c => !c.archived)?.id || ''), [subjectId, setSubjectId] = useState(store.data.subjects[0]?.id || '');
  const base = useRef(store.data), version = useRef(0), offset = useRef(0), pending = useRef<Pending[]>([]), running = useRef(false), blocked = useRef(false), epoch = useRef(0);
  const ownerRef = useRef(store.owner);
  const visiblePending = () => pending.current.reduce((value, item) => {
    if (item.edit) {
      try { return mergeWorkspace(item.edit.before, item.edit.after, value); }
      catch { return { ...item.edit.after, matches: value.matches, activeMatch: value.activeMatch }; }
    }
    return item.apply ? item.apply(value) : value;
  }, base.current);
  const persistPending = () => {
    const edits = pending.current.flatMap(item => item.edit ? [item.edit] : []);
    return storeWorkspaceDraft(ownerRef.current, edits.length ? { before: edits[0].before, after: edits[edits.length - 1].after } : undefined);
  };
  const renderPending = () => { persistPending(); setStore(s => ({ ...s, data: visiblePending() })); };
  const accept = (result: Envelope) => { base.current = result.workspace; version.current = result.revision; offset.current = result.serverTime - Date.now(); };
  const pump = async () => {
    if (running.current || blocked.current) return;
    running.current = true; setSaving(true); let savedMetadata = false; const generation = epoch.current;
    while (pending.current.length && generation === epoch.current) {
      const item = pending.current[0];
      try {
        const result = item.path ? await request<Envelope>(item.path, { method: 'POST', body: JSON.stringify({ ...(item.body as object || {}), revision: version.current }) }) : await saveWorkspaceEdit(item.edit!, { workspace: base.current, revision: version.current, serverTime: Date.now() + offset.current });
        if (generation !== epoch.current) { item.reject?.(new Error('账号已切换')); break; }
        accept(result); if (!item.path) savedMetadata = true; pending.current.shift(); renderPending(); item.resolve?.(base.current); setStorageError('');
      } catch (e) {
        if (generation !== epoch.current) break;
        const error = e as Error;
        if (item.path) { pending.current.shift(); item.reject?.(error); renderPending(); }
        else { blocked.current = true; const retained = persistPending(); setStorageError(error.message + (retained ? ' 本机修改已暂存在本标签页。' : ' 请勿刷新，先下载未保存内容。')); }
        setToast(error.message); if (blocked.current) break;
      }
    }
    running.current = false; setSaving(false); if (savedMetadata && !pending.current.length && !blocked.current) setToast('已保存到服务器');
  };
  useEffect(() => {
    if (!remote) return;
    let alive = true; setLoading(true); setAuthenticated(false); epoch.current++; pending.current = []; blocked.current = false; setStorageError('');
    (async () => {
      const me = await request<{id: string}>('/me'), result = await request<Envelope>('/workspace');
      if (!alive) return;
      accept(result); ownerRef.current = me.id; localStorage.setItem('classspark:owner', me.id); setStore(s => ({ ...s, owner: me.id, data: result.workspace })); setAuthenticated(true);
      const draft = readWorkspaceDraft(me.id);
      if (draft) { pending.current = [{ edit: draft }]; renderPending(); void pump(); }
    })().catch(e => { if (alive) setStorageError(e.message); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; epoch.current++; };
  }, [remote]);
  useEffect(() => {
    if (!store.data.classes.some(c => c.id === classId && !c.archived)) setClassId(store.data.classes.find(c => !c.archived)?.id || '');
    if (!store.data.subjects.some(s => s.id === subjectId)) setSubjectId(store.data.subjects[0]?.id || '');
  }, [store.owner, store.data.classes, store.data.subjects, classId, subjectId]);
  const [, refreshClock] = useState(0);
  useEffect(() => { const timer = setInterval(() => refreshClock(n => n + 1), 30000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (remote) return;
    if (store.recovery) { setStorageError('检测到本地数据异常。原数据保留，请先导出备份或重置。'); return; }
    try { workspaceRepository.save(store.owner, store.data); setStorageError(''); }
    catch { setStorageError('浏览器存储空间不足，最近的修改尚未保存，请先导出备份。'); }
  }, [store, remote]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 3200); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { if (pending.current.some(item => item.edit)) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, []);
  const update = (fn: Change, recover = false) => {
    if (!remote) { setStore(s => ({ ...s, data: fn(s.data), recovery: recover ? false : s.recovery })); return true; }
    if (!authenticated || blocked.current) { setToast('请先处理未保存的修改，再继续操作'); return false; }
    // Evaluate UI actions once: imports, new subjects and seating may create IDs
    // or random assignments. Replaying those callbacks would change their result.
    const visible = visiblePending();
    const next = fn(visible);
    pending.current.push({ edit: { before: visible, after: next } }); renderPending(); void pump(); return true;
  };
  const command: ContextValue['command'] = (path, body, apply) => new Promise((resolve, reject) => {
    if (!remote || !authenticated || blocked.current) { reject(new Error('请先登录并处理未保存的修改')); return; }
    pending.current.push({ path, body, apply, resolve, reject }); renderPending(); void pump();
  });
  const reloadFromServer = async () => {
    if (!remote || !authenticated || running.current) throw new Error('请等待当前请求完成后重试');
    const generation = epoch.current;
    if (pending.current.some(item => item.edit)) downloadWorkspaceDraft(visiblePending());
    blocked.current = true; setSaving(true);
    try {
      const result = await request<Envelope>('/workspace');
      if (generation !== epoch.current) throw new Error('账号已切换');
      for (const item of pending.current) item.reject?.(new Error('已取消未保存的操作，请重新执行'));
      pending.current = []; accept(result); blocked.current = false; renderPending(); setStorageError(''); setToast('已读取服务器最新数据');
    } finally { setSaving(false); }
  };
  const switchOwner = (owner: string) => {
    if (running.current || pending.current.length) { setToast('请等待保存完成后切换账号'); return; }
    localStorage.setItem('classspark:owner', owner); epoch.current++; base.current = apiEnabled && owner !== 'demo' ? createWorkspace(false) : workspaceRepository.load(owner);
    setAuthenticated(false); setStore({ owner, data: base.current, recovery: false });
    // Switching between two server accounts also needs a fresh /me request.
    if (apiEnabled && owner !== 'demo') window.location.assign('/');
  };
  return <Context.Provider value={{ data: store.data, update, owner: store.owner, switchOwner, notify: message => setToast(remote && pending.current.length ? '正在保存到服务器…' : message), storageError, toast, classId, subjectId, setClassId, setSubjectId, remote, loading, authenticated, saving, saveBlocked: blocked.current, hasUnsavedChanges: pending.current.some(item => !!item.edit), downloadDraft: () => downloadWorkspaceDraft(visiblePending()), reloadFromServer, serverNow: () => Date.now() + offset.current, command, retrySave: () => { blocked.current = false; void pump(); } }}>{children}</Context.Provider>;
}
export function useWorkspace() { const value = useContext(Context); if (!value) throw new Error('WorkspaceProvider missing'); return value; }
