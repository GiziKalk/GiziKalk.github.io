const formatters = new Map<number, Intl.NumberFormat>();
function nf(decimals: number): Intl.NumberFormat {
  let f = formatters.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: decimals });
    formatters.set(decimals, f);
  }
  return f;
}

/** Rounds ONLY for display. Tiny positive values are shown as "<0,1" instead of a misleading "0". */
export function fmtNum(v: number, decimals = 1): string {
  if (!Number.isFinite(v)) return '—';
  const step = 10 ** -decimals;
  if (v > 0 && v < step / 2) return `<${nf(decimals).format(step)}`;
  return nf(decimals).format(v);
}

/**
 * Parses what a person types in a number field. Accepts "12,5" and "12.5".
 * '' → undefined (empty). Anything else that is not a plain number → NaN.
 */
export function parseNumberInput(s: string): number | undefined {
  const t = s.trim();
  if (t === '') return undefined;
  if (!/^-?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return Number.NaN;
  return Number(t.replace(',', '.'));
}

export function numberToInput(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v)) return '';
  return String(Math.round(v * 1e6) / 1e6).replace('.', ',');
}

export function pct(v: number, decimals = 0): string {
  return `${fmtNum(v * 100, decimals)}%`;
}
