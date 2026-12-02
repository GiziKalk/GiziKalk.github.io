import { useEffect, useId, useState, type ReactNode } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import { numberToInput, parseNumberInput } from '../../utils/format';

export function Field({ label, hint, error, htmlFor, children }: { label?: string; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="field">
      {label && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {error ? <p className="err" role="alert">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

interface NumProps {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  label?: string;
  hint?: ReactNode;
  error?: ReactNode;
  suffix?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

/** Decimal field that accepts "12,5" and "12.5". Emits undefined while empty or not a number. */
export function NumField({ value, onChange, label, hint, error, suffix, placeholder, disabled, ariaLabel }: NumProps) {
  const id = useId();
  const [text, setText] = useState(numberToInput(value));
  const [bad, setBad] = useState(false);

  useEffect(() => {
    const parsed = parseNumberInput(text);
    const same = parsed === undefined || Number.isNaN(parsed) ? value === undefined : parsed === value;
    if (!same) { setText(numberToInput(value)); setBad(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const input = (
    <div className="input-affix">
      <input
        id={id} className="input num" inputMode="decimal" autoComplete="off" value={text} placeholder={placeholder}
        disabled={disabled} aria-label={label ? undefined : ariaLabel} aria-invalid={bad || !!error}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const p = parseNumberInput(t);
          if (p !== undefined && Number.isNaN(p)) { setBad(true); onChange(undefined); } else { setBad(false); onChange(p); }
        }}
      />
      {suffix && <span>{suffix}</span>}
    </div>
  );
  return label || hint || error || bad
    ? <Field label={label} htmlFor={id} hint={hint} error={bad ? 'Masukkan angka, mis. 12,5' : error}>{input}</Field>
    : input;
}

export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Notice({ kind = 'warn', children }: { kind?: 'warn' | 'info' | 'err'; children: ReactNode }) {
  const Icon = kind === 'info' ? Info : TriangleAlert;
  return (
    <div className={`notice${kind === 'info' ? ' notice-info' : kind === 'err' ? ' notice-err' : ''}`} role={kind === 'err' ? 'alert' : undefined}>
      <Icon size={17} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Meter({ value, max, over }: { value: number; max: number; over?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <div className={`meter${over ? ' over' : ''}`} role="presentation"><span style={{ width: `${pct}%` }} /></div>;
}
