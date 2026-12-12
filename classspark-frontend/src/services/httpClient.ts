export const apiEnabled = !!import.meta.env.VITE_API_BASE_URL;
const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
let csrf: string | undefined;
let csrfLoading: Promise<string> | undefined;
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
async function csrfToken() {
  if (csrf) return csrf;
  if (!csrfLoading) csrfLoading = fetch(base + '/auth/csrf', { credentials: 'include' }).then(async response => {
    if (!response.ok) throw new ApiError(response.status, '无法连接服务器');
    const value = await response.json() as { token: string }; csrf = value.token; return value.token;
  }).finally(() => { csrfLoading = undefined; });
  return csrfLoading;
}
export async function response(path: string, init: RequestInit = {}, retried = false): Promise<Response> {
  const headers = new Headers(init.headers), method = (init.method || 'GET').toUpperCase();
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers.set('X-XSRF-TOKEN', await csrfToken());
  let result: Response;
  try { result = await fetch(base + path, { ...init, credentials: 'include', headers, signal: init.signal || AbortSignal.timeout(init.body instanceof FormData ? 180000 : 30000) }); }
  catch { throw new ApiError(0, '无法连接服务器，请检查网络后重试'); }
  if (!result.ok) {
    if (result.status === 403) csrf = undefined;
    let message = '请求失败：' + result.status;
    try { const body = await result.json() as {message?: string}; message = body.message || message; } catch { /* proxy error may not be JSON */ }
    if (result.status === 403 && message.includes('请求校验失败') && !retried) return response(path, init, true);
    throw new ApiError(result.status, message);
  }
  if (path === '/auth/login' || path === '/auth/register' || path === '/auth/logout') csrf = undefined;
  return result;
}
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const result = await response(path, init);
  const body = await result.text();
  return body ? JSON.parse(body) as T : undefined as T;
}
