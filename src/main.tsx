import '@fontsource-variable/manrope/index.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initStorage } from './services/storage/db';

async function boot() {
  try { await initStorage(); } catch { /* collections fall back to memory and report it */ }
  createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    // `updateViaCache: 'none'` ensures GitHub Pages deployments never serve stale sw.js from HTTP cache.
    const register = () => {
      void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' })
        .then((reg) => { void reg.update(); })
        .catch(() => undefined);
    };
    if (document.readyState === 'complete') register(); else window.addEventListener('load', register, { once: true });
  }
}
void boot();
