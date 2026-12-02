/** Plate rim with four measuring ticks, and a leaf resting on it. */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="11.5" stroke="currentColor" strokeWidth="2" />
      <path d="M16 1.8v3M16 27.2v3M1.8 16h3M27.2 16h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M10.2 21.4C10 15.2 14 11 21.8 10.4c.3 7.6-3.4 11.8-11.6 11Z" fill="currentColor" />
      <path d="M11.4 21c2.4-3.8 5.2-6.4 8.6-8.2" stroke="var(--ivory, #f7f8f3)" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
