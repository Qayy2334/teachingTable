import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkspace } from '../data/seed';
import { ApiError } from './httpClient';
import { readWorkspaceDraft, saveWorkspaceEdit, storeWorkspaceDraft } from './workspaceSync';
import type { WorkspaceEnvelope } from './workspaceSync';

const copy = <T>(value: T): T => structuredClone(value);
const envelope = (): WorkspaceEnvelope => ({ workspace: createWorkspace(), revision: 1, serverTime: 1000 });
afterEach(() => vi.unstubAllGlobals());
describe('版本冲突后的保存与恢复', () => {
  it('409后重新读取并合并，以最新版本保存，最多重试两次', async () => {
    const original = envelope(), local = copy(original.workspace), server = copy(original); local.banks[0].questions[0].text = '本机题目'; server.workspace.banks[1].questions[0].text = '其他电脑题目'; server.revision = 2;
    const calls: { path: string; body?: string }[] = [];
    const transport = async <T>(path: string, init?: RequestInit): Promise<T> => {
      calls.push({ path, body: init?.body as string | undefined });
      if (!init) return copy(server) as T;
      const body = JSON.parse(init.body as string);
      if (body.revision !== server.revision) throw new ApiError(409, '版本冲突');
      server.workspace = body.workspace; server.revision++; return copy(server) as T;
    };
    const result = await saveWorkspaceEdit({ before: original.workspace, after: local }, original, transport);
    expect(calls.map(c => c.body ? 'PUT' : 'GET')).toEqual(['PUT', 'GET', 'PUT']);
    expect(result.workspace.banks[0].questions[0].text).toBe('本机题目'); expect(result.workspace.banks[1].questions[0].text).toBe('其他电脑题目');
    expect(JSON.parse(calls[2].body!).revision).toBe(2);
  });
  it('同题冲突只读取最新数据，绝不强制写入，原草稿不变', async () => {
    const original = envelope(), local = copy(original.workspace), server = copy(original);local.banks[0].questions[0].text = '本机';server.workspace.banks[0].questions[0].text = '其他电脑';server.revision = 2;
    let writes = 0;
    const transport = async <T>(_path: string, init?: RequestInit): Promise<T> => { if (init) { writes++; throw new ApiError(409, '冲突'); } return server as T; };
    await expect(saveWorkspaceEdit({ before: original.workspace, after: local }, original, transport)).rejects.toThrow('题目「');
    expect(writes).toBe(1);expect(local.banks[0].questions[0].text).toBe('本机');expect(server.workspace.banks[0].questions[0].text).toBe('其他电脑');
  });
  it('网络断开或业务校验失败不重复发送写请求，丢失响应后重试相同内容可安全确认', async () => {
    const original = envelope(), after = copy(original.workspace);after.profile.school = '新学校';
    for (const status of [0, 400, 401]) {
      let calls = 0;const transport = async <T>(): Promise<T> => { calls++;throw new ApiError(status, '失败'); };
      await expect(saveWorkspaceEdit({ before: original.workspace, after }, original, transport)).rejects.toThrow('失败');expect(calls).toBe(1);
    }
    const server = { ...original, workspace: after, revision: 2 };
    const transport = async <T>(_path: string, init?: RequestInit): Promise<T> => { if (init && JSON.parse(init.body as string).revision === 1) throw new ApiError(409, '冲突');return server as T; };
    expect((await saveWorkspaceEdit({ before: original.workspace, after }, original, transport)).workspace.profile.school).toBe('新学校');
  });
  it('持续更新时有重试上限，保留草稿', async () => {
    const original = envelope();let writes = 0, reads = 0;
    const transport = async <T>(_path: string, init?: RequestInit): Promise<T> => { if (init) { writes++;throw new ApiError(409, '冲突'); }reads++;return { ...original, revision: reads + 1 } as T; };
    await expect(saveWorkspaceEdit({ before: original.workspace, after: copy(original.workspace) }, original, transport)).rejects.toThrow('仍在连续保存');expect(writes).toBe(3);expect(reads).toBe(2);
  });
  it('恢复副本按账号和标签页保存，刷新可读，成功后清理；存储失败不伪报成功', () => {
    const values = new Map<string, string>();vi.stubGlobal('sessionStorage', { setItem: (k: string, v: string) => values.set(k, v), getItem: (k: string) => values.get(k) || null, removeItem: (k: string) => values.delete(k) });
    const edit = { before: createWorkspace(), after: createWorkspace() };edit.after.profile.school = '未保存学校';
    expect(storeWorkspaceDraft('teacher-a', edit)).toBe(true);expect(readWorkspaceDraft('teacher-b')).toBeUndefined();expect(readWorkspaceDraft('teacher-a')?.after.profile.school).toBe('未保存学校');
    storeWorkspaceDraft('teacher-a');expect(readWorkspaceDraft('teacher-a')).toBeUndefined();
    vi.stubGlobal('sessionStorage', { setItem: () => { throw new Error('空间不足'); } });expect(storeWorkspaceDraft('teacher-a', edit)).toBe(false);
  });
});
