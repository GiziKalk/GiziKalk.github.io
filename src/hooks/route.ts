import { useMemo, useSyncExternalStore } from 'react';

export const ROUTES = ['dashboard', 'pindai', 'kalkulator', 'resep', 'database', 'catatan', 'analisis', 'tersimpan', 'pengaturan', 'sumber'] as const;
export type RouteId = (typeof ROUTES)[number];
const isRoute = (s: string): s is RouteId => (ROUTES as readonly string[]).includes(s);

/** Hash routing keeps every URL working on static hosting (GitHub Pages) without server rewrites. */
export function parseHash(hash: string): { id: RouteId; params: URLSearchParams } {
  const raw = hash.replace(/^#\/?/, '');
  const [path = '', query = ''] = raw.split('?');
  return { id: isRoute(path) ? path : 'dashboard', params: new URLSearchParams(query) };
}

export function href(id: RouteId, params?: Record<string, string>): string {
  const q = params && Object.keys(params).length ? `?${new URLSearchParams(params).toString()}` : '';
  return `#/${id}${q}`;
}

export function navigate(id: RouteId, params?: Record<string, string>): void {
  location.hash = href(id, params).slice(1);
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useRoute(): { id: RouteId; params: URLSearchParams } {
  const hash = useSyncExternalStore(subscribe, () => location.hash, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}
