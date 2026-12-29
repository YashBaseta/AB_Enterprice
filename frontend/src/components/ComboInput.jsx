import React, { useState } from 'react';

export function ComboInput({
  value,
  onChange,
  onSelectOption,
  options = [],
  type = 'text',
  required = false,
  min,
  max,
  step,
  placeholder = '',
  className = 'input',
  ariaLabel = 'Toggle options',
  filterOnType = false,
  wideMenu = false
}) {
  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);

  const normalizedOptions = options.map((opt) =>
    typeof opt === 'object' && opt !== null ? opt : { value: opt, label: String(opt) }
  );

  const q = String(value || '').trim().toLowerCase();
  const visibleOptions =
    filterOnType && filterActive && q
      ? normalizedOptions.filter(
          (opt) =>
            String(opt.label || '').toLowerCase().includes(q) ||
            String(opt.meta || '').toLowerCase().includes(q) ||
            String(opt.value || '').toLowerCase().includes(q)
        )
      : normalizedOptions;

  return (
    <div
      style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%', minWidth: 0 }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
          setFilterActive(false);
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
        style={{ paddingRight: 34, minWidth: 0 }}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const nextVal = e.target.value;
          onChange(nextVal);
          if (filterOnType && nextVal.trim()) {
            const lq = nextVal.trim().toLowerCase();
            const hasMatch = normalizedOptions.some(
              (opt) =>
                String(opt.label || '').toLowerCase().includes(lq) ||
                String(opt.meta || '').toLowerCase().includes(lq)
            );
            setFilterActive(true);
            setOpen(hasMatch);
          } else if (filterOnType) {
            setFilterActive(false);
            setOpen(false);
          }
        }}
      />
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => {
          setFilterActive(false);
          setOpen((v) => !v);
        }}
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
            minWidth: '100%',
            width: wideMenu ? 'max-content' : '100%',
            maxWidth: wideMenu ? 'min(440px, calc(100vw - 56px))' : '100%',
            maxHeight: 260,
            overflowY: 'auto',
            zIndex: 50
          }}
        >
          {visibleOptions.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-muted)' }}>
              No saved options — enter manually
            </div>
          ) : (
            visibleOptions.map((opt) => {
              const active = !opt.key && String(value) === String(opt.value);
              return (
                <button
                  key={String(opt.key ?? opt.value)}
                  type="button"
                  className={`status-dropdown-item ${active ? 'active' : ''}`}
                  style={wideMenu ? { whiteSpace: 'normal', alignItems: 'flex-start' } : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (onSelectOption) onSelectOption(opt);
                    else onChange(opt.value);
                    setOpen(false);
                    setFilterActive(false);
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span>{opt.label}</span>
                    {opt.meta && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
                        {opt.meta}
                      </span>
                    )}
                  </div>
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
