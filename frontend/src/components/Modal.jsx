import React from 'react';
import { Icon } from './Icons';

export function Modal({ title, onClose, children, footer, large = false, printable = false }) {
  return (
    <div
      className={`modal-backdrop ${printable ? 'modal-backdrop-printable' : 'no-print'}`}
      onClick={onClose}
    >
      <div className={`modal ${large ? 'modal-lg' : ''}`} onClick={(e) => e.stopPropagation()}>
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
