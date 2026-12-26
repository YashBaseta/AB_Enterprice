import React, { useMemo, useState } from 'react';
import { Modal } from './Modal';

function normalizeVal(val) {
  return String(val ?? '').trim();
}

export function buildGstComparisonRows(existing = {}, gstData = {}, entityType = 'customer') {
  const existingName = entityType === 'supplier' ? existing.name : existing.companyName;
  const rows = [
    {
      key: 'name',
      label: 'Business Name',
      appValue: normalizeVal(existingName),
      portalValue: normalizeVal(gstData.legalName || gstData.tradeName)
    },
    {
      key: 'tradeName',
      label: 'Trade Name',
      appValue: normalizeVal(existing.tradeName),
      portalValue: normalizeVal(gstData.tradeName || gstData.legalName)
    },
    {
      key: 'gstNumber',
      label: 'GSTIN',
      appValue: normalizeVal(existing.gstNumber || existing.gstin).toUpperCase(),
      portalValue: normalizeVal(gstData.gstin).toUpperCase()
    },
    {
      key: 'address',
      label: 'Registered Address',
      appValue: normalizeVal(existing.address || existing.businessAddress),
      portalValue: normalizeVal(gstData.registeredAddress)
    },
    {
      key: 'state',
      label: 'State',
      appValue: normalizeVal(existing.state),
      portalValue: normalizeVal(gstData.stateName)
    },
    {
      key: 'registrationStatus',
      label: 'Registration Status',
      appValue: normalizeVal(existing.registrationStatus),
      portalValue: normalizeVal(gstData.registrationStatus)
    },
    {
      key: 'registrationType',
      label: 'Registration Type',
      appValue: normalizeVal(existing.registrationType),
      portalValue: normalizeVal(gstData.registrationType || gstData.taxpayerType)
    }
  ];

  return rows.map((row) => {
    const hasApp = Boolean(row.appValue);
    const hasPortal = Boolean(row.portalValue);
    let diffState = 'match';
    if (hasApp && hasPortal) {
      diffState = row.appValue.toLowerCase() === row.portalValue.toLowerCase() ? 'match' : 'different';
    } else if (!hasApp && hasPortal) {
      diffState = 'missing_app';
    } else if (hasApp && !hasPortal) {
      diffState = 'missing_portal';
    } else {
      diffState = 'both_empty';
    }
    return { ...row, diffState };
  });
}

export function GstComparisonModal({
  isOpen,
  entityType = 'customer',
  existingData = {},
  gstData = null,
  onApply,
  onClose
}) {
  const rows = useMemo(
    () => (gstData ? buildGstComparisonRows(existingData, gstData, entityType) : []),
    [existingData, gstData, entityType]
  );

  const [selectedKeys, setSelectedKeys] = useState(() => {
    const initial = new Set();
    rows.forEach((r) => {
      if ((r.diffState === 'different' || r.diffState === 'missing_app') && r.portalValue) {
        initial.add(r.key);
      }
    });
    return initial;
  });

  React.useEffect(() => {
    const next = new Set();
    rows.forEach((r) => {
      if ((r.diffState === 'different' || r.diffState === 'missing_app') && r.portalValue) {
        next.add(r.key);
      }
    });
    setSelectedKeys(next);
  }, [rows]);

  if (!isOpen || !gstData) return null;

  const toggleKey = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderBadge = (diffState) => {
    switch (diffState) {
      case 'match':
        return <span className="badge badge-emerald">Match</span>;
      case 'different':
        return <span className="badge badge-amber">Different</span>;
      case 'missing_app':
        return <span className="badge badge-cyan">Missing in App</span>;
      case 'missing_portal':
        return <span className="badge badge-neutral">Missing on Portal</span>;
      default:
        return <span className="badge badge-neutral">—</span>;
    }
  };

  const handleApplyKeys = (keysToApply) => {
    const selectedSet = new Set(keysToApply);
    const patch = {
      stateCode: gstData.stateCode || existingData.stateCode || '',
      registrationDate: gstData.registrationDate || existingData.registrationDate || '',
      businessAddress: gstData.registeredAddress || existingData.businessAddress || '',
      lastGstVerifiedAt: gstData.verifiedAt || new Date().toISOString(),
      gstDetails: gstData
    };

    rows.forEach((r) => {
      if (!selectedSet.has(r.key) || !r.portalValue) return;
      if (r.key === 'name') {
        if (entityType === 'supplier') patch.name = r.portalValue;
        else patch.companyName = r.portalValue;
      } else {
        patch[r.key] = r.portalValue;
      }
    });

    // Keep legalName synced when updating Business Name or missing
    if (selectedSet.has('name') || !existingData.legalName) {
      patch.legalName = gstData.legalName || '';
    }

    onApply(patch);
  };

  return (
    <Modal
      large
      title={`GST Portal Comparison (Tally Style) — ${gstData.gstin}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={selectedKeys.size === 0}
            onClick={() => handleApplyKeys(Array.from(selectedKeys))}
          >
            Update Selected Fields ({selectedKeys.size})
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              handleApplyKeys(rows.filter((r) => Boolean(r.portalValue)).map((r) => r.key))
            }
          >
            Update All Fields
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            fontSize: 12.5,
            color: 'var(--text-secondary)',
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8
          }}
        >
          <span>
            Review differences between your saved/entered details and live GST Portal records before applying.
          </span>
          {gstData.isCancelled && (
            <span className="badge badge-rose">GSTIN Cancelled</span>
          )}
          {gstData.isSuspended && (
            <span className="badge badge-amber">GSTIN Suspended</span>
          )}
        </div>

        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 38 }}>Use</th>
                <th>Field</th>
                <th>Existing Application Details</th>
                <th>GST Portal Details</th>
                <th>Comparison</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const canSelect = Boolean(r.portalValue) && r.diffState !== 'match';
                return (
                  <tr
                    key={r.key}
                    style={{
                      background:
                        r.diffState === 'different'
                          ? 'rgba(245, 158, 11, 0.06)'
                          : r.diffState === 'missing_app'
                            ? 'rgba(6, 182, 212, 0.06)'
                            : 'transparent'
                    }}
                  >
                    <td>
                      <input
                        type="checkbox"
                        disabled={!canSelect}
                        checked={selectedKeys.has(r.key)}
                        onChange={() => toggleKey(r.key)}
                      />
                    </td>
                    <td style={{ fontWeight: 600 }}>{r.label}</td>
                    <td style={{ color: r.appValue ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                      {r.appValue || '— Missing —'}
                    </td>
                    <td style={{ color: r.portalValue ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: r.diffState !== 'match' && r.portalValue ? 600 : 400 }}>
                      {r.portalValue || '— Not Provided —'}
                    </td>
                    <td>{renderBadge(r.diffState)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
