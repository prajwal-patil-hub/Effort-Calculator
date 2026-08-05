import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A numeric input that keeps its own text state while focused.
 *
 * A plain controlled `<input type="number" value={n}>` cannot be cleared —
 * deleting the last character parses to NaN, snaps back to 0, and the caret
 * jumps. Holding the raw string until blur avoids that entirely.
 */
export function NumberField({
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  placeholder,
  allowEmpty = false,
  ariaLabel,
  className,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** When true an empty box means `null` ("not recorded") rather than 0. */
  allowEmpty?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value === null ? '' : String(value));
  }, [value]);

  function commit(raw: string) {
    if (raw.trim() === '') {
      onChange(allowEmpty ? null : 0);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      onChange(allowEmpty ? null : 0);
      return;
    }
    let next = parsed;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    onChange(next);
  }

  return (
    <input
      type="number"
      className={className}
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={text}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => {
        setText(e.target.value);
        commit(e.target.value);
      }}
      onBlur={(e) => {
        focused.current = false;
        commit(e.target.value);
        const parsed = Number(e.target.value);
        setText(e.target.value.trim() === '' || !Number.isFinite(parsed) ? (allowEmpty ? '' : '0') : String(parsed));
      }}
    />
  );
}

export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn btn-icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/** Colour dot matching an issue-type category. */
export function CategoryDot({ category }: { category: string }) {
  const known = ['bug', 'change', 'ops', 'discovery'];
  return <span className={`dot dot-${known.includes(category) ? category : 'other'}`} />;
}
