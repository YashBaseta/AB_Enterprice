import React, { useEffect, useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Modal } from './Modal';
import { Icon } from './Icons';
import { WhatsappPoHistorySection } from './WhatsappPoHistorySection';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';
import { normalizeWhatsappNumber } from '../utils/shareDocument';

function makeIdempotencyKey(poId) {
  return `wa-po-${poId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function SendPoWhatsAppModal({
  po,
  poType = 'procurement',
  vendorName = '',
  defaultPhone = '',
  onClose
}) {
  const {
    whatsappConfig,
    sendPoViaWhatsapp,
    downloadBackendPoPdf,
    addToast
  } = useErp();

  const [phoneInput, setPhoneInput] = useState(() => defaultPhone || '');
  const [sendMode, setSendMode] = useState('template');
  const [submitting, setSubmitting] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [sendResult, setSendResult] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => makeIdempotencyKey(po?.id || 'po'));

  useEffect(() => {
    setPhoneInput(defaultPhone || '');
    setValidationError('');
    setSendResult(null);
    setIdempotencyKey(makeIdempotencyKey(po?.id || 'po'));
  }, [po?.id, defaultPhone]);

  const normalizedPreview = useMemo(() => normalizeWhatsappNumber(phoneInput), [phoneInput]);

  if (!po) return null;

  const validatePhone = () => {
    const raw = String(phoneInput || '').trim();
    if (!raw) {
      setValidationError('Vendor WhatsApp phone number is required.');
      return null;
    }
    if (/[a-zA-Z]/.test(raw)) {
      setValidationError('Phone number must contain only digits and optional leading + country code.');
      return null;
    }
    const normalized = normalizeWhatsappNumber(raw);
    if (!normalized) {
      setValidationError('Enter a valid WhatsApp number with country code (e.g. 919876543210 or 10-digit mobile).');
      return null;
    }
    setValidationError('');
    return normalized;
  };

  const handleOpenPdf = async (download = false) => {
    setPdfBusy(true);
    try {
      await downloadBackendPoPdf(po.id, poType, `${po.poNumber || 'Purchase-Order'}.pdf`, download);
    } finally {
      setPdfBusy(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const validPhone = validatePhone();
    if (!validPhone) return;

    setSubmitting(true);
    setSendResult(null);
    try {
      const res = await sendPoViaWhatsapp({
        poId: po.id,
        poType,
        vendorPhone: validPhone,
        sendMode,
        idempotencyKey
      });
      setSendResult(res);
      if (res.ok) {
        addToast(
          res.duplicatePrevented
            ? `PO ${po.poNumber} was already submitted for this send request (duplicate prevented).`
            : `PO ${po.poNumber} submitted to WhatsApp Cloud API (${res.message?.metaMessageId}).`,
          'success'
        );
      } else {
        addToast(res.error || 'Failed to send PO via WhatsApp.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const poDateStr = formatDate(po.poDate || po.date);

  return (
    <Modal
      large
      title={`Send PO via WhatsApp — ${po.poNumber}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="submit"
            form="send-po-whatsapp-form"
            className="btn btn-success"
            disabled={submitting}
          >
            <Icon name="message" size={15} /> {submitting ? 'Sending PO PDF...' : 'Send PO'}
          </button>
        </>
      }
    >
      <form id="send-po-whatsapp-form" onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Summary Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 10,
            padding: 12,
            borderRadius: 10,
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border-color)'
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>PO NUMBER</div>
            <div className="mono" style={{ fontWeight: 700, fontSize: 13.5 }}>{po.poNumber}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>VENDOR</div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{vendorName || po.vendorCompany || po.vendorName || 'Vendor'}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>PO DATE &amp; STATUS</div>
            <div style={{ fontSize: 12.5 }}>
              {poDateStr} · <span className={`badge ${getStatusBadgeClass(po.status)}`}>{po.status}</span>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>META CLOUD API</div>
            <div style={{ fontSize: 12, fontWeight: 600, color: whatsappConfig?.configured ? 'var(--emerald)' : 'var(--amber)' }}>
              {whatsappConfig?.configured
                ? `Connected (${whatsappConfig.phoneNumberIdPreview})`
                : 'Credentials Not Configured'}
            </div>
          </div>
        </div>

        {/* Phone Number + PDF Actions */}
        <div className="form-grid">
          <div className="form-group">
            <label className="form-label">Vendor WhatsApp Number (with Country Code) *</label>
            <input
              type="tel"
              className="input mono"
              placeholder="e.g. 919876543210 or 9876543210"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                if (validationError) setValidationError('');
              }}
              required
            />
            {validationError ? (
              <div style={{ fontSize: 11.5, color: 'var(--rose)', marginTop: 4 }}>{validationError}</div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                {normalizedPreview
                  ? `Will dispatch to Meta recipient ID: +${normalizedPreview}`
                  : '10-digit Indian numbers automatically prefix +91. Include country code for international numbers.'}
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Attached Purchase Order PDF</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={pdfBusy}
                onClick={() => handleOpenPdf(false)}
              >
                <Icon name="eye" size={14} /> Preview PO PDF
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={pdfBusy}
                onClick={() => handleOpenPdf(true)}
              >
                <Icon name="download" size={14} /> Download PDF
              </button>
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {po.poNumber}.pdf
              </span>
            </div>
          </div>
        </div>

        {/* Utility Template Info */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            border: '1px solid var(--border-color)',
            background: 'var(--bg-surface)',
            fontSize: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap'
          }}
        >
          <div>
            <strong>Delivery Mode:</strong>{' '}
            {sendMode === 'template' ? (
              <span>
                Approved Utility Template (<code className="mono">{whatsappConfig?.poTemplateName || 'purchase_order_dispatch'}</code>) with official PO PDF document header
              </span>
            ) : (
              <span>Direct Document Message (only permitted inside an active 24h WhatsApp customer-service window)</span>
            )}
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={sendMode === 'document'}
              onChange={(e) => setSendMode(e.target.checked ? 'document' : 'template')}
            />
            Session-window direct document
          </label>
        </div>

        {/* Live API Outcome */}
        {sendResult && (
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              border: `1px solid ${sendResult.ok ? 'var(--emerald)' : 'var(--rose)'}`,
              background: sendResult.ok ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)',
              fontSize: 12.5
            }}
          >
            {sendResult.ok ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontWeight: 700, color: 'var(--emerald)' }}>
                  PO PDF submitted via Official WhatsApp Cloud API
                </div>
                <div>
                  <strong>Meta Message ID:</strong> <span className="mono">{sendResult.message?.metaMessageId || '—'}</span>
                </div>
                <div>
                  <strong>Current Status:</strong>{' '}
                  <span className={`badge ${getStatusBadgeClass(sendResult.message?.messageStatus)}`}>
                    {sendResult.message?.messageStatus}
                  </span>{' '}
                  <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                    (Awaiting Meta webhook confirmation for Delivered / Read)
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ fontWeight: 700, color: 'var(--rose)' }}>WhatsApp Send Failed</div>
                <div style={{ marginTop: 4 }}>{sendResult.error}</div>
              </div>
            )}
          </div>
        )}

        <WhatsappPoHistorySection poId={po.id} />
      </form>
    </Modal>
  );
}
