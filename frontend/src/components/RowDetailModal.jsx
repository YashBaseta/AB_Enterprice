import React from 'react';
import { Modal } from './Modal';
import { getStatusBadgeClass } from '../utils/formatters';

export function shouldIgnoreRowClick(event) {
  if (!event || !event.target) return false;
  return Boolean(
    event.target.closest(
      'button, a, input, select, textarea, label, [role="button"], .status-pill-btn, .status-dropdown-menu'
    )
  );
}

export function RowDetailModal({ detail, onClose }) {
  if (!detail) return null;

  const {
    title,
    subtitle,
    badge,
    badgeClass,
    fields = [],
    itemsTitle,
    itemColumns = [],
    items = [],
    notes,
    actions = []
  } = detail;

  const hasItems = Array.isArray(items) && items.length > 0 && itemColumns.length > 0;

  return (
    <Modal
      large={hasItems || fields.length > 8}
      title={title || 'Record Details'}
      onClose={onClose}
      footer={
        <>
          {actions.map((act, idx) => (
            <button
              key={idx}
              type="button"
              className={`btn ${act.variant ? `btn-${act.variant}` : 'btn-secondary'}`}
              onClick={() => {
                onClose?.();
                act.onClick?.();
              }}
            >
              {act.label}
            </button>
          ))}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="row-detail-root">
        {(subtitle || badge) && (
          <div className="detail-header-strip">
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 500 }}>
              {subtitle}
            </div>
            {badge && (
              <span className={`badge ${badgeClass || getStatusBadgeClass(badge)}`}>
                {badge}
              </span>
            )}
          </div>
        )}

        {fields.length > 0 && (
          <div className="detail-grid">
            {fields.map((f, idx) => (
              <div key={idx} className={`detail-field ${f.full ? 'full' : ''}`}>
                <div className="detail-label">{f.label}</div>
                <div
                  className={`detail-value ${f.mono ? 'mono' : ''}`}
                  style={f.color ? { color: f.color } : undefined}
                >
                  {f.value !== undefined && f.value !== null && String(f.value).trim() !== ''
                    ? f.value
                    : '—'}
                </div>
              </div>
            ))}
          </div>
        )}

        {hasItems && (
          <div style={{ marginTop: 16 }}>
            {itemsTitle && (
              <div className="detail-section-title">{itemsTitle}</div>
            )}
            <div className="card table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {itemColumns.map((col) => (
                      <th key={col.key} className={col.align === 'right' ? 'text-right' : ''}>
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {itemColumns.map((col) => (
                        <td
                          key={col.key}
                          className={`${col.align === 'right' ? 'text-right' : ''} ${col.mono ? 'mono' : ''}`.trim()}
                        >
                          {col.render ? col.render(row, rIdx) : (row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {notes && String(notes).trim() !== '' && (
          <div className="detail-notes-box">
            <div className="detail-label">Notes &amp; Remarks</div>
            <div style={{ fontSize: 13, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
              {notes}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
