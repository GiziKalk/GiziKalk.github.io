import { Component, lazy, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { Shell } from './components/layout/Shell';
import { useRoute, type RouteId } from './hooks/route';

const PAGES: Record<RouteId, ReturnType<typeof lazy>> = {
  dashboard: lazy(() => import('./pages/Dashboard')),
  pindai: lazy(() => import('./pages/AiScanner')),
  kalkulator: lazy(() => import('./pages/Calculator')),
  resep: lazy(() => import('./pages/Recipe')),
  database: lazy(() => import('./pages/Database')),
  catatan: lazy(() => import('./pages/Tracker')),
  analisis: lazy(() => import('./pages/Analysis')),
  tersimpan: lazy(() => import('./pages/Saved')),
  pengaturan: lazy(() => import('./pages/Settings')),
  sumber: lazy(() => import('./pages/Sources')),
};

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { key: string; error: Error | null }) {
    return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null;
  }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page"><div className="empty" role="alert">
        <h3>Halaman ini mengalami kesalahan</h3>
        <p>Data Anda aman di penyimpanan. Coba muat ulang halaman.</p>
        <button type="button" className="btn btn-primary" onClick={() => location.reload()}>Muat ulang</button>
      </div></div>
    );
  }
}

export default function App() {
  const { id } = useRoute();
  const Page = PAGES[id];
  return (
    <Shell route={id}>
      <Boundary resetKey={id}>
        <Suspense fallback={<div className="page"><div className="skeleton" style={{ height: 36, width: 260, marginBottom: 20 }} /><div className="skeleton" style={{ height: 220 }} /></div>}>
          <Page key={id} />
        </Suspense>
      </Boundary>
    </Shell>
  );
}
