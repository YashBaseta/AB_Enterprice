import React, { useEffect, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Modal } from './Modal';
import { Icon } from './Icons';
import { getStatusBadgeClass } from '../utils/formatters';
import { captureActivePrintPdfBase64, normalizeWhatsappNumber } from '../utils/shareDocument';

export function SendDocumentWhatsAppModal({ target, onClose }) {
  const { whatsappConfig, sendDocumentViaWhatsapp, addToast } = useErp();
  const [phoneInput, setPhoneInput] = useState(() => target?.phone || '');
  const [caption, setCaption] = useState(() => target?.caption || '');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setPhoneInput(target?.phone || '');
    setCaption(target?.caption || '');
    setResult(null);
    setErrorMsg('');
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    const normalized = normalizeWhatsappNumber(phoneInput);
    if (!normalized) {
      setErrorMsg('Enter a valid WhatsApp phone number with country code (e.g. 919876543210).');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const captured = await captureActivePrintPdfBase64(target.fileName);
      const res = await sendDocumentViaWhatsapp({
        documentType: target.documentType || 'Business Document',
        documentNumber: target.documentNumber || target.fileName || '',
        documentId: target.documentId || '',
        recipientName: target.recipientName || 'Customer',
        recipientPhone: normalized,
        filename: captured.filename,
        pdfBase64: captured.pdfBase64,
        caption,
        idempotencyKey: `wa-doc-${target.documentNumber || target.fileName}-${Date.now()}`
      });
      setResult(res);
      if (res.ok) {
        addToast(`Sent ${captured.filename} via WhatsApp Cloud API.`, 'success');
      } else {
        setErrorMsg(res.error || 'Failed to send PDF via WhatsApp Cloud API.');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not generate or send PDF.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={`Send via WhatsApp Cloud API — ${target.documentNumber || target.fileName}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" form="send-doc-wa-form" className="btn btn-success" disabled={submitting}>
            <Icon name="message" size={15} /> {submitting ? 'Uploading & Sending...' : 'Send PDF via WhatsApp'}
          </button>
        </>
      }
    >
      <form id="send-doc-wa-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          Uploads the generated <strong>{target.fileName}.pdf</strong> directly to the official Meta WhatsApp Cloud API (no browser redirect required).
        </div>
        <div style={{ fontSize: 11.5, color: whatsappConfig?.configured ? 'var(--emerald)' : 'var(--amber)' }}>
          Meta Cloud API: {whatsappConfig?.configured ? `Configured (${whatsappConfig.phoneNumberIdPreview})` : 'Not configured in backend .env'}
        </div>
        <div className="form-group">
          <label className="form-label">Recipient WhatsApp Number (with Country Code) *</label>
          <input
            type="tel"
            className="input mono"
            required
            placeholder="e.g. 919876543210 or 10-digit number"
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              if (errorMsg) setErrorMsg('');
            }}
          />
        </div>
        <div className="form-group">
          <label className="form-label">Document Caption (Optional)</label>
          <input
            className="input"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Optional message accompanying the PDF"
          />
        </div>
        {errorMsg && <div style={{ fontSize: 12, color: 'var(--rose)' }}>{errorMsg}</div>}
        {result?.ok && (
          <div style={{ padding: 10, borderRadius: 8, background: 'rgba(16, 185, 129, 0.08)', border: '1px solid var(--emerald)', fontSize: 12 }}>
            <div><strong>Meta Message ID:</strong> <span className="mono">{result.message?.metaMessageId}</span></div>
            <div>
              <strong>Status:</strong>{' '}
              <span className={`badge ${getStatusBadgeClass(result.message?.messageStatus)}`}>{result.message?.messageStatus}</span>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
