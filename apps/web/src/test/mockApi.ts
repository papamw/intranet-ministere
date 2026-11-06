import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  query: URLSearchParams;
  body: Record<string, unknown> | undefined;
  headers: Headers;
}
export type MockResponse = { status?: number; body?: unknown };
export type MockHandler = (req: MockRequest) => MockResponse;

/** Remplace `fetch` : chaque route (`"POST /auth/login"`) a son gestionnaire ; une requête non prévue échoue. */
export function mockApi(handlers: Record<string, MockHandler>) {
  const calls: (MockRequest & { path: string })[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = (init.method ?? 'GET').toUpperCase();
      const [path = '', search = ''] = url.replace(/^\/api/, '').split('?');
      const req: MockRequest = {
        method,
        query: new URLSearchParams(search),
        body: init.body ? JSON.parse(String(init.body)) : undefined,
        headers: new Headers(init.headers),
      };
      calls.push({ ...req, path });
      const handler = handlers[`${method} ${path}`];
      if (!handler) throw new Error(`Requête non prévue : ${method} ${path}`);
      const { status = 200, body } = handler(req);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return calls;
}
