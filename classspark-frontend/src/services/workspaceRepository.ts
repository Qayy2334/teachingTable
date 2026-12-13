import { apiEnabled, request } from './httpClient';
import type { Account, Workspace } from '../domain/types';
import { createWorkspace } from '../data/seed';
import { uid } from '../domain/id';

// This boundary is the only place that persists application data.
// Replace the gateway with API-backed domain operations when the backend is ready.
export interface WorkspaceRepository { load(ownerId: string): Workspace; save(ownerId: string, data: Workspace): void; }
export const workspaceRepository: WorkspaceRepository = {
  load(ownerId) {
    const raw = localStorage.getItem('classspark:workspace:' + ownerId);
    if (raw) {
      const value = JSON.parse(raw) as Workspace;
      if (value.version !== 1 || !Array.isArray(value.students) || !Array.isArray(value.matches) || !Array.isArray(value.classes) || !Array.isArray(value.banks) || !Array.isArray(value.subjects) || !value.seats || !value.quotas || !value.profile) throw new Error('本地数据格式不正确，请从设置中恢复备份');
      return value;
    }
    return createWorkspace(ownerId === 'demo');
  },
  save(ownerId, data) { localStorage.setItem('classspark:workspace:' + ownerId, JSON.stringify(data)); },
};
export function currentOwner(): string { return localStorage.getItem('classspark:owner') || (apiEnabled ? 'server' : 'demo'); }
function accounts(): Account[] { return JSON.parse(localStorage.getItem('classspark:accounts') || '[]'); }
async function hashPassword(password: string, salt: string) {
  const bytes = new TextEncoder().encode(salt + password);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function register(email: string, password: string, name: string): Promise<Account> {
  if (apiEnabled) return request<Account>('/auth/register', { method: 'POST', body: JSON.stringify({email,password,name}) });
  const users = accounts(); email = email.trim().toLowerCase();
  if (users.some(a => a.email === email)) throw new Error('这个邮箱已在本浏览器注册');
  if (password.length < 8) throw new Error('密码至少需要 8 位');
  const salt = uid(), id = uid();
  const user: Account = { id, email, name, salt, hash: await hashPassword(password, salt) };
  localStorage.setItem('classspark:accounts', JSON.stringify([...users, user]));
  const data = createWorkspace(false); data.profile.name = name;
  workspaceRepository.save(id, data);
  return user;
}
export async function login(email: string, password: string): Promise<Account> {
  if (apiEnabled) return request<Account>('/auth/login', { method: 'POST', body: JSON.stringify({email,password}) });
  const user = accounts().find(a => a.email === email.trim().toLowerCase());
  if (!user || await hashPassword(password, user.salt) !== user.hash) throw new Error('邮箱或密码不正确');
  return user;
}
