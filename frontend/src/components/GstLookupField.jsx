import React, { useState } from 'react';
import { formatDate, getStatusBadgeClass, normalizeGstinInput, validateGstinFormat } from '../utils/formatters';

export function GstLookupField({
  gstin,
  onGstinChange,
  onVerify,
  verifiedRecord,
  lastVerifiedAt,
  registrationStatus,
  registrationType,
  onOpenComparison,
  onResultFetched,
  label = 'GST Number',
  placeholder = '24AAKCV1779Q1ZG'
}) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultInfo, setResultInfo] = useState(null);

  const activeData = resultInfo?.data || verifiedRecord || null;
  const activeStatus = activeData?.registrationStatus || registrationStatus || '';
  const activeType = activeData?.registrationType || activeData?.taxpayerType || registrationType || '';
  const activeVerifiedAt = activeData?.verifiedAt || lastVerifiedAt || '';

  const runFetch = async (refresh = false) => {
    setErrorMsg('');
    const check = validateGstinFormat(gstin);
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }
    setLoading(true);
    try {
      const res = await onVerify(check.gstin, { refresh });
      if (res?.data) {
        setResultInfo(res);
        onResultFetched?.(res);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to fetch GST details.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <label className="form-label" style={{ margin: 0 }}>{label}</label>
        {activeStatus && (
          <span className={`badge ${getStatusBadgeClass(activeStatus)}`} style={{ fontSize: 10.5 }}>
            GST: {activeStatus}{activeType ? ` · ${activeType}` : ''}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          className="input mono"
          maxLength={15}
          value={gstin}
          onChange={(e) => {
            setErrorMsg('');
            onGstinChange(normalizeGstinInput(e.target.value));
          }}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ whiteSpace: 'nowrap', height: 36 }}
          disabled={loading}
          onClick={() => runFetch(false)}
        >
          {loading ? 'Fetching...' : 'Fetch GST Details'}
        </button>
        {activeData && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ whiteSpace: 'nowrap', height: 36 }}
            disabled={loading}
            onClick={() => runFetch(true)}
            title="Bypass cache and re-verify live on GST portal"
          >
            Re-verify
          </button>
        )}
      </div>

      {errorMsg && (
        <div style={{ fontSize: 12, color: 'var(--rose)', fontWeight: 500 }}>
          {errorMsg}
        </div>
      )}

      {resultInfo?.warning && (
        <div
          style={{
            fontSize: 12,
            color: 'var(--amber)',
            background: 'var(--amber-soft)',
            padding: '6px 10px',
            borderRadius: 'var(--radius-sm)'
          }}
        >
          {resultInfo.warning}
        </div>
      )}

      {activeData && (
        <div
          style={{
            fontSize: 11.5,
            color: 'var(--text-secondary)',
            background: 'var(--bg-surface-2)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: 4
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span>
              <strong>Legal Name:</strong> {activeData.legalName || '—'}
              {activeData.tradeName && activeData.tradeName !== activeData.legalName
                ? ` (Trade: ${activeData.tradeName})`
                : ''}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              {resultInfo?.cached && <span className="badge badge-neutral" style={{ fontSize: 10 }}>Cached</span>}
              {onOpenComparison && resultInfo?.data && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => onOpenComparison(resultInfo.data)}
                >
                  Compare Fields
                </button>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, color: 'var(--text-muted)' }}>
            {activeData.constitution && <span>Constitution: {activeData.constitution}</span>}
            {activeData.registrationDate && <span>Reg Date: {formatDate(activeData.registrationDate)}</span>}
            {activeVerifiedAt && <span>Verified: {formatDate(activeVerifiedAt.slice(0, 10))}</span>}
          </div>
          {Array.isArray(activeData.natureOfBusinessActivities) && activeData.natureOfBusinessActivities.length > 0 && (
            <div style={{ color: 'var(--text-muted)' }}>
              Activities: {activeData.natureOfBusinessActivities.join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
