import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Bookmark, Calculator, Camera, ChartColumn, ChefHat, Database, Ellipsis, LayoutDashboard, NotebookPen, Settings, ShieldCheck, WifiOff, type LucideIcon } from 'lucide-react';
import { storagePersistent } from '../../services/storage/db';
import { href, type RouteId } from '../../hooks/route';
import { useStore } from '../../hooks/store';
import { compareDialog, compareStore } from '../../hooks/ui';
import { AddToDiaryDialog } from '../tracker/AddToDiaryDialog';
import { CompareDialog } from '../food/CompareDialog';
import { CustomFoodDialog } from '../food/CustomFoodDialog';
import { FoodDetailDialog } from '../food/FoodDetailDialog';
import { ImportDialog } from '../food/ImportDialog';
import { ProductDialog } from '../food/ProductDialog';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/controls';
import { Toaster } from '../ui/Toast';
import { Logo } from './Logo';

interface NavItem { id: RouteId; label: string; short?: string; icon: LucideIcon }
export const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dasbor', icon: LayoutDashboard },
  { id: 'catatan', label: 'Catatan Harian', short: 'Catatan', icon: NotebookPen },
  { id: 'pindai', label: 'AI Food Camera', short: 'Pindai AI', icon: Camera },
  { id: 'kalkulator', label: 'Kalkulator Makanan', short: 'Kalkulator', icon: Calculator },
  { id: 'resep', label: 'Pembuat Resep', short: 'Resep', icon: ChefHat },
  { id: 'database', label: 'Basis Data Pangan', icon: Database },
  { id: 'analisis', label: 'Analisis Gizi', icon: ChartColumn },
  { id: 'tersimpan', label: 'Makanan Tersimpan', icon: Bookmark },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
];
const MOBILE_MAIN: RouteId[] = ['dashboard', 'catatan', 'pindai', 'kalkulator'];

function useOnline(): boolean {
  return useSyncExternalStore(
    (fn) => { window.addEventListener('online', fn); window.addEventListener('offline', fn); return () => { window.removeEventListener('online', fn); window.removeEventListener('offline', fn); }; },
    () => navigator.onLine,
    () => true,
  );
}

export function Shell({ route, children }: { route: RouteId; children: ReactNode }) {
  const [more, setMore] = useState(false);
  const compare = useStore(compareStore);
  const online = useOnline();

  useEffect(() => {
    window.scrollTo({ top: 0 });
    document.getElementById('main')?.focus({ preventScroll: true });
    setMore(false);
  }, [route]);

  const link = (n: NavItem, mobile = false) => (
    <a key={n.id} href={href(n.id)} aria-current={route === n.id ? 'page' : undefined}>
      <n.icon size={mobile ? 22 : 18} aria-hidden="true" />
      <span>{mobile ? (n.short ?? n.label) : n.label}</span>
    </a>
  );
  const moreActive = !MOBILE_MAIN.includes(route);

  return (
    <div className="app">
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Lewati ke konten</a>
      <aside className="sidebar" aria-label="Navigasi utama">
        <a className="brand" href={href('dashboard')} aria-label="GiziKalk, ke dasbor"><Logo size={32} /><span className="brand-name">GiziKalk</span></a>
        <nav className="nav">{NAV.map((n) => link(n))}</nav>
        <div className="sidebar-foot stack-s">
          <a className="small" href={href('sumber')} aria-current={route === 'sumber' ? 'page' : undefined}><ShieldCheck size={14} style={{ verticalAlign: '-2px' }} aria-hidden="true" /> Sumber data</a>
          <p className="tiny muted">{online ? 'Data tersimpan di perangkat ini.' : <><WifiOff size={12} style={{ verticalAlign: '-1px' }} aria-hidden="true" /> Mode luring aktif. Pencarian produk kemasan tidak tersedia.</>}</p>
        </div>
      </aside>

      <div className="mobile-bar">
        <a className="brand" style={{ padding: 0 }} href={href('dashboard')} aria-label="GiziKalk, ke dasbor"><Logo size={26} /><span className="brand-name" style={{ fontSize: 18 }}>GiziKalk</span></a>
        {!online && <span className="tiny muted"><WifiOff size={12} aria-hidden="true" /> luring</span>}
      </div>

      <main className="main" id="main" tabIndex={-1} style={{ outline: 'none' }}>
        {!storagePersistent() && <div className="page" style={{ paddingBottom: 0, paddingTop: 16 }}><Notice kind="err">Penyimpanan peramban tidak tersedia, jadi data hanya bertahan selama halaman terbuka. Ekspor cadangan di Pengaturan.</Notice></div>}
        {children}
      </main>

      <nav className="bottom-nav" aria-label="Navigasi bawah">
        {MOBILE_MAIN.map((id) => link(NAV.find((n) => n.id === id) as NavItem, true))}
        <button type="button" aria-current={moreActive ? 'page' : undefined} aria-haspopup="dialog" onClick={() => setMore(true)}><Ellipsis size={22} aria-hidden="true" /><span>Lainnya</span></button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="Menu lainnya">
        <nav className="nav" aria-label="Menu lainnya">
          {NAV.filter((n) => !MOBILE_MAIN.includes(n.id)).map((n) => link(n))}
          <a href={href('sumber')} aria-current={route === 'sumber' ? 'page' : undefined}><ShieldCheck size={18} aria-hidden="true" /><span>Sumber data</span></a>
        </nav>
      </Dialog>

      {compare.length > 0 && (
        <div className="compare-bar" role="region" aria-label="Perbandingan makanan">
          <span className="small strong">{compare.length} makanan dipilih</span>
          <span className="grow" />
          <button type="button" className="btn btn-small" onClick={() => compareStore.set([])}>Kosongkan</button>
          <button type="button" className="btn btn-small btn-primary" disabled={compare.length < 2} onClick={() => compareDialog.set(true)}>Bandingkan</button>
        </div>
      )}

      <AddToDiaryDialog />
      <ImportDialog />
      <CustomFoodDialog />
      <ProductDialog />
      <CompareDialog />
      <FoodDetailDialog />
      <Toaster />
    </div>
  );
}
