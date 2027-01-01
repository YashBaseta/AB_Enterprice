import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { MODULE_DEFINITIONS } from '../data/seedData';
import { Icon } from './Icons';
import { BrandLogo } from './BrandLogo';

export function Layout({ onOpenProcurementRequest, children }) {
  const {
    activePage,
    setActivePage,
    currentUser,
    currentRole,
    isAuthenticated,
    logout,
    canAccess,
    computed,
    backendConnected,
    backendChecking,
    backendError,
    refreshFromBackend,
    customers,
    jobs,
    amcContracts,
    materials,
    ewayBills,
    materialRequests,
    procurementOrders,
    markProcurementNotificationRead,
    toasts,
    dismissToast
  } = useErp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const searchBoxRef = useRef(null);
  const notifBoxRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const handleOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchTerm('');
      }
      if (notifBoxRef.current && !notifBoxRef.current.contains(e.target)) {
        setShowNotifs(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setSearchTerm('');
        setShowNotifs(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const visibleModules = useMemo(
    () => MODULE_DEFINITIONS.filter((m) => canAccess(m.id)),
    [currentRole]
  );

  const sections = useMemo(() => {
    const grouped = [];
    visibleModules.forEach((m) => {
      let sec = grouped.find((g) => g.section === m.section);
      if (!sec) {
        sec = { section: m.section, items: [] };
        grouped.push(sec);
      }
      sec.items.push(m);
    });
    return grouped;
  }, [visibleModules]);

  const globalResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    const results = [];
    if (canAccess('customers')) {
      customers.forEach((c) => {
        if (
          c.companyName.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q) ||
          c.gstNumber.toLowerCase().includes(q)
        ) {
          results.push({ type: 'Customer', label: c.companyName, sub: c.customerCode, page: 'customers' });
        }
      });
    }
    if (canAccess('jobs')) {
      jobs.forEach((j) => {
        if (
          j.jobNumber.toLowerCase().includes(q) ||
          j.partName.toLowerCase().includes(q) ||
          j.drawingNumber.toLowerCase().includes(q) ||
          (j.siteLocation || '').toLowerCase().includes(q)
        ) {
          results.push({ type: 'Project', label: `${j.jobNumber} · ${j.partName}`, sub: j.status, page: 'jobs' });
        }
      });
    }
    if (canAccess('billing')) {
      computed.invoiceDetails.forEach((inv) => {
        if (inv.invoiceNumber.toLowerCase().includes(q) || inv.id.toLowerCase().includes(q)) {
          results.push({ type: inv.docType === 'Proforma' ? 'Proforma' : 'Invoice', label: `${inv.docType} #${inv.invoiceNumber}`, sub: inv.status, page: 'billing' });
        }
      });
      (ewayBills || []).forEach((ewb) => {
        if (
          String(ewb.ewbNumber || '').toLowerCase().includes(q) ||
          String(ewb.portalEwbNo || '').toLowerCase().includes(q) ||
          String(ewb.toName || '').toLowerCase().includes(q)
        ) {
          results.push({ type: 'E-Way Bill', label: `${ewb.portalEwbNo || ewb.ewbNumber} · ${ewb.toName}`, sub: ewb.status, page: 'billing' });
        }
      });
    }
    if (canAccess('machines')) {
      amcContracts.forEach((c) => {
        if (c.siteName.toLowerCase().includes(q) || c.contractNumber.toLowerCase().includes(q)) {
          results.push({ type: 'AMC', label: `${c.contractNumber} · ${c.siteName}`, sub: c.status, page: 'machines' });
        }
      });
    }
    if (canAccess('materials')) {
      materials.forEach((m) => {
        if (m.name.toLowerCase().includes(q) || m.grade.toLowerCase().includes(q) || m.size.toLowerCase().includes(q)) {
          results.push({ type: 'HVAC Stock', label: `${m.name} (${m.size})`, sub: `${m.stockQty} ${m.uom}`, page: 'materials' });
        }
      });
    }
    if (canAccess('material_requests') || canAccess('procurement')) {
      (materialRequests || []).forEach((mr) => {
        if (
          mr.requestNumber.toLowerCase().includes(q) ||
          mr.projectName.toLowerCase().includes(q) ||
          mr.technicianName.toLowerCase().includes(q)
        ) {
          results.push({
            type: 'Material Req',
            label: `${mr.requestNumber} · ${mr.projectName}`,
            sub: mr.status,
            page: canAccess('procurement') ? 'procurement' : 'material_requests',
            requestId: canAccess('procurement') ? mr.id : null
          });
        }
      });
      (procurementOrders || []).forEach((po) => {
        if (po.poNumber.toLowerCase().includes(q) || po.vendorName.toLowerCase().includes(q)) {
          results.push({
            type: 'Material PO',
            label: `${po.poNumber} · ${po.vendorName}`,
            sub: po.status,
            page: canAccess('procurement') ? 'procurement' : 'material_requests'
          });
        }
      });
    }
    return results.slice(0, 10);
  }, [searchTerm, customers, jobs, computed.invoiceDetails, ewayBills, amcContracts, materials, materialRequests, procurementOrders, currentRole, isAuthenticated]);

  const getBadge = (id) => {
    if (id === 'jobs' && computed.delayedJobs > 0) {
      return <span className="nav-badge alert">{computed.delayedJobs} late</span>;
    }
    if (id === 'procurement') {
      const pending = (materialRequests || []).filter((m) => m.status === 'Pending Admin Review').length;
      if (pending > 0) return <span className="nav-badge alert">{pending} new</span>;
    }
    if (id === 'materials' && computed.lowStockMaterials.length > 0) {
      return <span className="nav-badge alert">{computed.lowStockMaterials.length} low</span>;
    }
    if (id === 'tooling' && computed.lowStockTooling.length > 0) {
      return <span className="nav-badge alert">{computed.lowStockTooling.length} low</span>;
    }
    if (id === 'machines') {
      const due = amcContracts.filter((c) => c.status === 'PM Due' || c.status === 'Breakdown Call').length;
      if (due > 0) return <span className="nav-badge alert">{due} due</span>;
    }
    return null;
  };

  const initials = (currentUser?.name || 'AB')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      <a className="skip-link no-print" href="#main-content">
        Skip to main content
      </a>
      <div
        className={`sidebar-overlay no-print ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar no-print ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand" style={{ justifyContent: 'space-between' }}>
          <BrandLogo variant="sidebar" collapsed={collapsed} />
          <button
            type="button"
            className="icon-btn mobile-only"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {sections.map((sec) => (
            <div key={sec.section}>
              <div className="nav-section-label">{sec.section}</div>
              {sec.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                  onClick={() => {
                    setActivePage(item.id);
                    setMobileOpen(false);
                  }}
                  title={item.label}
                >
                  <span className="nav-icon">
                    <Icon name={item.id} size={17} />
                  </span>
                  <span className="nav-label">{item.label}</span>
                  {getBadge(item.id)}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="avatar-circle">{initials}</div>
          <div className="sidebar-user-meta" style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentUser?.name}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{currentRole?.name}</div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={logout}
            title="Sign Out"
          >
            <Icon name="logout" size={16} />
          </button>
        </div>
      </aside>

      <div className={`main-area ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <header className={`topbar no-print ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-only"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Icon name="menu" size={18} />
            </button>
            <button
              type="button"
              className="icon-btn desktop-only"
              onClick={() => setCollapsed((c) => !c)}
              aria-label="Toggle sidebar"
              title="Collapse / Expand Sidebar"
            >
              <Icon name="menu" size={18} />
            </button>

            <div className="search-box" ref={searchBoxRef}>
              <span className="search-box-icon">
                <Icon name="search" size={15} />
              </span>
              <input
                type="text"
                aria-label="Global search"
                placeholder="Search projects, customers, GST, AMC..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm.trim().length > 0 && (
                <div className="search-dropdown">
                  {globalResults.length === 0 ? (
                    <div style={{ padding: '12px 14px', fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                      No matching records found.
                    </div>
                  ) : (
                    globalResults.map((res, i) => (
                      <button
                        key={`${res.type}-${i}`}
                        type="button"
                        className="search-result-item"
                        onClick={() => {
                          if (res.requestId && onOpenProcurementRequest) {
                            onOpenProcurementRequest(res.requestId);
                          }
                          if (canAccess(res.page)) {
                            setActivePage(res.page);
                          }
                          setSearchTerm('');
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{res.label}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{res.sub}</div>
                        </div>
                        <span className="badge badge-neutral">{res.type}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <span
              className={`badge desktop-only ${backendConnected ? 'badge-emerald' : backendChecking ? 'badge-amber' : 'badge-rose'}`}
              title={
                backendConnected
                  ? 'Connected to Node.js + PostgreSQL backend'
                  : backendChecking
                    ? 'Connecting to PostgreSQL backend...'
                    : `Offline (${backendError || 'Backend unreachable'})`
              }
            >
              {backendConnected ? 'PostgreSQL Live' : backendChecking ? 'Syncing DB...' : 'Offline (Local Only)'}
            </span>
            <span
              className="badge badge-cyan desktop-only"
              title={`Signed in as ${currentUser?.username || currentUser?.name}`}
            >
              {currentUser?.username || currentUser?.name} · {currentRole?.name}
            </span>

            <button
              type="button"
              className="icon-btn"
              onClick={() => refreshFromBackend()}
              disabled={backendChecking}
              title="Refresh & Sync Data from PostgreSQL"
            >
              <Icon name="refresh" size={16} />
            </button>


            <div style={{ position: 'relative' }} ref={notifBoxRef}>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowNotifs((s) => !s)}
                title="HVAC Alerts & Notifications"
              >
                <Icon name="bell" size={16} />
                {computed.notifications.length > 0 && <span className="notif-dot" />}
              </button>

              {showNotifs && (
                <div className="popover-panel">
                  <div className="card-header">
                    <span className="card-title">Alerts ({computed.notifications.length})</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowNotifs(false)}>
                      Close
                    </button>
                  </div>
                  <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                    {computed.notifications.length === 0 ? (
                      <div style={{ padding: 18, color: 'var(--text-muted)', textAlign: 'center' }}>
                        All HVAC sites & AMC metrics are healthy.
                      </div>
                    ) : (
                      computed.notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="search-result-item"
                          onClick={() => {
                            if (n.notifId) markProcurementNotificationRead(n.notifId);
                            if (n.requestId && onOpenProcurementRequest) {
                              onOpenProcurementRequest(n.requestId);
                            }
                            if (canAccess(n.targetPage)) setActivePage(n.targetPage);
                            setShowNotifs(false);
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 12.5 }}>{n.title}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{n.subtitle}</div>
                          </div>
                          <span className={`badge ${n.severity === 'danger' ? 'badge-rose' : 'badge-amber'}`}>
                            {n.severity === 'danger' ? 'Action' : 'Alert'}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="page-content">
          {!backendConnected && !backendChecking && (
            <div
              className="no-print"
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '10px 14px',
                marginBottom: 16,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--rose-soft)',
                border: '1px solid rgba(244, 63, 94, 0.35)',
                color: 'var(--rose)',
                fontSize: 13
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alert" size={16} />
                <span>
                  <strong>Database Offline (Local Session):</strong> Changes made right now are saved only in this browser and will <strong>NOT</strong> be stored in PostgreSQL.
                  {backendError ? ` (${backendError})` : ''}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => refreshFromBackend()}
              >
                <Icon name="refresh" size={14} /> Reconnect &amp; Sync DB
              </button>
            </div>
          )}
          <div key={activePage} className="page-stage">
            {children}
          </div>
        </main>

        <footer className="app-footer no-print">
          <span>
            <strong>AB ENTERPRISE</strong> · The Complete Air Conditioning &amp; HVAC ERP · Nava Naroda, Ahmedabad
          </span>
          <span className="mono">GSTIN: 24CBCPB8424N1ZN</span>
        </footer>
      </div>

      <div className="toast-stack no-print">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm toast-close-btn"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(t.id)}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
