import { lazy, Suspense, type ReactNode } from 'react';

export const MacroDonut = lazy(() => import('./Charts').then((m) => ({ default: m.MacroDonut })));
export const EnergyBars = lazy(() => import('./Charts').then((m) => ({ default: m.EnergyBars })));
export const ProteinLine = lazy(() => import('./Charts').then((m) => ({ default: m.ProteinLine })));
export const MacroLines = lazy(() => import('./Charts').then((m) => ({ default: m.MacroLines })));
export const MealBars = lazy(() => import('./Charts').then((m) => ({ default: m.MealBars })));

/** Fixed-size box so the layout does not jump while the chart code loads. */
export function ChartBox({ label, children, height }: { label: string; children: ReactNode; height?: number }) {
  return (
    <div className="chart-box" role="img" aria-label={label} style={height ? { height } : undefined}>
      <Suspense fallback={<div className="skeleton" style={{ height: '100%' }} />}>{children}</Suspense>
    </div>
  );
}
