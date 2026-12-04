import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Base path. Default "./" (relative), so the same build works wherever it is hosted: a user site
 * (<name>.github.io), a project site (/<repo>/), or any sub-folder. This is safe because routing is hash-based
 * and the page URL path never changes. Set BASE_PATH (e.g. "/gizikalk/") only to force an absolute base.
 */
function normalizeBase(raw: string | undefined): string {
  const b = raw?.trim();
  if (!b || b === './') return './';
  return `${b.startsWith('/') ? b : `/${b}`}${b.endsWith('/') ? '' : '/'}`;
}
const base = normalizeBase(process.env.BASE_PATH);

/** Emits a service worker that precaches every built file, so the app also opens offline after the first visit. */
function offlineServiceWorker(): Plugin {
  return {
    name: 'gizikalk-offline-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const shell = ['./', 'manifest.webmanifest', 'favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
      const assets = [...new Set([...shell, ...built])];
      const version = Date.now().toString(36);
      const source = `const VERSION = 'gizikalk-${version}';
const ASSETS = ${JSON.stringify(assets)};
// Hashed files never change, and servers often send "Vary: Origin", which would make module requests miss the cache.
const MATCH = { ignoreVary: true };
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => Promise.all(ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined))))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gizikalk-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('./index.html', MATCH).then((hit) => hit || caches.match('./', MATCH))));
    return;
  }
  event.respondWith(
    caches.match(req, MATCH).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  define: { __BUILD_TIME__: JSON.stringify(`${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`) },
  base,
  plugins: [react(), offlineServiceWorker()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@tensorflow/tfjs') || id.includes('@tensorflow-models/mobilenet')) return 'tfjs-vision';
        },
      },
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'worker/src/**/*.test.ts'] },
});
