import React, { useState } from 'react';

export function ComboInput({
  value,
  onChange,
  options = [],
  type = 'text',
  required = false,
  min,
  max,
  step,
  placeholder = '',
  className = 'input',
  ariaLabel = 'Toggle options'
}) {
  const [open, setOpen] = useState(false);

  const normalizedOptions = options.map((opt) =>
    typeof opt === 'object' && opt !== null ? opt : { value: opt, label: String(opt) }
  );

  return (
    <div
      style={{ position: 'relative', display: 'flex', alignItems: 'center' }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <input
        type={type}
        min={min}
        max={max}
        step={step}
        required={required}
        className={className}
        style={{ paddingRight: 34 }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        style={{
          position: 'absolute',
          right: 4,
          width: 28,
          height: 28,
          display: 'grid',
          placeItems: 'center',
          border: 'none',
          borderRadius: 6,
          background: 'transparent',
          color: 'var(--text-secondary)',
          cursor: 'pointer'
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div
          className="status-dropdown-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            width: '100%',
            zIndex: 50
          }}
        >
          {normalizedOptions.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-muted)' }}>
              No saved options — enter manually
            </div>
          ) : (
            normalizedOptions.map((opt) => {
              const active = String(value) === String(opt.value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  className={`status-dropdown-item ${active ? 'active' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
