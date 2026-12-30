import React, { useEffect } from 'react';
import { Icon } from './Icons';

export function Modal({ title, onClose, children, footer, large = false, printable = false, printTitle = '' }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!printable || !printTitle) return;
    const prevTitle = document.title;
    const cleanTitle = String(printTitle).trim().replace(/[\\/:*?"<>|]+/g, '-');
    if (cleanTitle) {
      document.title = cleanTitle;
    }
    return () => {
      document.title = prevTitle;
    };
  }, [printable, printTitle]);

  return (
    <div
      className={`modal-backdrop ${printable ? 'modal-backdrop-printable' : 'no-print'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className={`modal ${large ? 'modal-lg' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Modal dialog'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`modal-header ${printable ? 'no-print' : ''}`}>
          <h3 className="modal-title">{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className={`modal-footer ${printable ? 'no-print' : ''}`}>{footer}</div>}
      </div>
    </div>
  );
}
