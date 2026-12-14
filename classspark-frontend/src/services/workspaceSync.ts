import type { Workspace } from '../domain/types';
import { mergeWorkspace } from '../domain/workspaceMerge';
import { ApiError, request } from './httpClient';

export type WorkspaceEnvelope = { workspace: Workspace; revision: number; serverTime: number };
export type WorkspaceEdit = { before: Workspace; after: Workspace };
type Transport = <T>(path: string, init?: RequestInit) => Promise<T>;

export async function saveWorkspaceEdit(edit: WorkspaceEdit, current: WorkspaceEnvelope, transport: Transport = request): Promise<WorkspaceEnvelope> {
  let latest = current;
  for (let attempt = 0; ; attempt++) {
    const merged = mergeWorkspace(edit.before, edit.after, latest.workspace);
    try { return await transport<WorkspaceEnvelope>('/workspace', { method: 'PUT', body: JSON.stringify({ revision: latest.revision, workspace: { ...merged, matches: [], activeMatch: undefined } }) }); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      if (attempt >= 2) throw new Error('另一台电脑仍在连续保存，请稍后重试。你的修改已保留。');
      latest = await transport<WorkspaceEnvelope>('/workspace');
    }
  }
}
export function downloadWorkspaceDraft(workspace: Workspace): void {
  const blob = new Blob([JSON.stringify({ format: 'classspark-unsaved-draft', exportedAt: new Date().toISOString(), workspace }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = '未保存的教学资料-' + Date.now() + '.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const draftKey = (owner: string) => 'classspark:pending:' + owner;
export function storeWorkspaceDraft(owner: string, edit?: WorkspaceEdit): boolean {
  try { if (edit) sessionStorage.setItem(draftKey(owner), JSON.stringify(edit)); else sessionStorage.removeItem(draftKey(owner)); return true; }
  catch { return false; }
}
export function readWorkspaceDraft(owner: string): WorkspaceEdit | undefined {
  try {
    const raw = sessionStorage.getItem(draftKey(owner));
    if (!raw) return;
    const edit = JSON.parse(raw) as WorkspaceEdit;
    if ([edit.before, edit.after].every(w => w?.version === 1 && ['classes', 'subjects', 'students', 'banks', 'matches'].every(key => Array.isArray(w[key as keyof Workspace])) && w.seats && w.quotas && w.profile)) return edit;
  } catch { /* Keep an unreadable draft untouched. */ }
}
