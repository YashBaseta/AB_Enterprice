import React, { useEffect, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from './Icons';
import { formatDate, getStatusBadgeClass } from '../utils/formatters';

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function WhatsappPoHistorySection({ poId, onOpenSendModal }) {
  const { whatsappMessages, fetchPoWhatsappHistory, refreshWhatsappMessageStatus } = useErp();
  const [loading, setLoading] = useState(false);
  const [refreshingId, setRefreshingId] = useState(null);

  useEffect(() => {
    let active = true;
    if (!poId) return undefined;
    setLoading(true);
    fetchPoWhatsappHistory(poId)
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [poId, fetchPoWhatsappHistory]);

  const rows = (whatsappMessages || []).filter((m) => m.poId === poId);

  return (
    <div
      className="no-print"
      style={{
        marginTop: 18,
        border: '1px solid var(--border-color)',
        borderRadius: 10,
        padding: 14,
        background: 'var(--bg-surface-2)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Icon name="message" size={15} /> WhatsApp Cloud API Delivery History
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Official Meta Cloud API dispatches &amp; webhook delivery statuses ({rows.length} attempt{rows.length === 1 ? '' : 's'})
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              try {
                await fetchPoWhatsappHistory(poId);
              } finally {
                setLoading(false);
              }
            }}
          >
            <Icon name="refresh" size={13} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          {onOpenSendModal && (
            <button type="button" className="btn btn-success btn-sm" onClick={onOpenSendModal}>
              <Icon name="message" size={13} /> Send PO via WhatsApp
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '8px 0' }}>
          No official WhatsApp PO dispatches recorded yet.
        </div>
      ) : (
        <div className="table-wrap" style={{ background: 'var(--bg-surface)' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Sent / Attempted</th>
                <th>Recipient Phone</th>
                <th>Template / Attachment</th>
                <th>Status</th>
                <th>Meta Message ID</th>
                <th>Delivery Trail</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((msg) => (
                <tr key={msg.id}>
                  <td className="mono" style={{ fontSize: 11.5 }}>{formatDateTime(msg.sentAt || msg.createdAt)}</td>
                  <td className="mono" style={{ fontWeight: 600 }}>+{msg.recipientPhone}</td>
                  <td>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>{msg.documentFilename || 'Purchase-Order.pdf'}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {msg.templateName ? `Template: ${msg.templateName}` : 'Direct Document'}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${getStatusBadgeClass(msg.messageStatus)}`}>{msg.messageStatus}</span>
                    {msg.errorDetails && (
                      <div style={{ fontSize: 11, color: 'var(--rose)', marginTop: 4, maxWidth: 220 }}>
                        {msg.errorDetails}
                      </div>
                    )}
                  </td>
                  <td className="mono" style={{ fontSize: 11, maxWidth: 160, wordBreak: 'break-all' }}>
                    {msg.metaMessageId || '—'}
                  </td>
                  <td style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                    {msg.sentAt && <div>Sent: {formatDateTime(msg.sentAt)}</div>}
                    {msg.deliveredAt && <div>Delivered: {formatDateTime(msg.deliveredAt)}</div>}
                    {msg.readAt && <div>Read: {formatDateTime(msg.readAt)}</div>}
                    {msg.failedAt && <div style={{ color: 'var(--rose)' }}>Failed: {formatDate(msg.failedAt)}</div>}
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={refreshingId === msg.id}
                      onClick={async () => {
                        setRefreshingId(msg.id);
                        try {
                          await refreshWhatsappMessageStatus(msg.metaMessageId || msg.id);
                        } finally {
                          setRefreshingId(null);
                        }
                      }}
                    >
                      Sync Status
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
