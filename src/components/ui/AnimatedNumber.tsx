import { useEffect, useRef, useState } from 'react';
import { fmtNum } from '../../utils/format';

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The exact value is always in the DOM for screen readers; only the visible digits tween (≈220 ms). */
export function AnimatedNumber({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);

  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (reduced() || !Number.isFinite(value) || !Number.isFinite(from) || from === value) { setShown(value); return; }
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 220);
      setShown(from + (value - from) * (1 - (1 - k) ** 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{fmtNum(shown, decimals)}</span>
      <span className="sr-only">{fmtNum(value, decimals)}</span>
    </>
  );
}
