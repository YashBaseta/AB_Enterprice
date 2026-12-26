import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getStatusBadgeClass } from '../utils/formatters';

const DOT_COLOR_MAP = {
  'badge-emerald': 'var(--emerald)',
  'badge-cyan': 'var(--accent)',
  'badge-amber': 'var(--amber)',
  'badge-blue': 'var(--blue)',
  'badge-rose': 'var(--rose)',
  'badge-violet': 'var(--violet)',
  'badge-neutral': 'var(--text-muted)'
};

export function StatusDropdown({ value, options, onChange, ariaLabel }) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0, openUp: false });
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  const updatePosition = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const menuWidth = 196;
    const estimatedHeight = Math.min(options.length * 30 + 10, 380);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
    setMenuPos({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      openUp
    });
  };

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();

    const handleOutside = (e) => {
      if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => setOpen(false);

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`badge status-pill-btn ${getStatusBadgeClass(value)} ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span>{value}</span>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            className="status-dropdown-menu"
            style={{
              top: menuPos.top,
              left: menuPos.left,
              transform: menuPos.openUp ? 'translateY(-100%)' : 'none'
            }}
          >
            {options.map((opt) => {
              const active = opt === value;
              const dotColor = DOT_COLOR_MAP[getStatusBadgeClass(opt)] || 'var(--text-muted)';
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`status-dropdown-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    setOpen(false);
                    if (opt !== value) onChange(opt);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span className="status-dot" style={{ background: dotColor }} />
                    <span>{opt}</span>
                  </span>
                  {active && (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
