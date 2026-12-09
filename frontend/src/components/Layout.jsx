import React, { useMemo, useState } from 'react';
import { useErp } from '../context/ErpContext';
import { MODULE_DEFINITIONS } from '../data/seedData';
import { Icon } from './Icons';
import { BrandLogo } from './BrandLogo';

export function Layout({ children }) {
  const {
    theme,
    toggleTheme,
    activePage,
    setActivePage,
    currentUser,
    currentRole,
    users,
    roles,
    loginAsUser,
    logout,
    canAccess,
    computed,
    backendConnected,
    customers,
    jobs,
    amcContracts,
    materials,
    toasts,
    dismissToast,
    resetDemoData
  } = useErp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);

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
    customers.forEach((c) => {
      if (
        c.companyName.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.gstNumber.toLowerCase().includes(q)
      ) {
        results.push({ type: 'Customer', label: c.companyName, sub: c.customerCode, page: 'customers' });
      }
    });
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
    computed.invoiceDetails.forEach((inv) => {
      if (inv.invoiceNumber.toLowerCase().includes(q) || inv.id.toLowerCase().includes(q)) {
        results.push({ type: inv.docType === 'Proforma' ? 'Proforma' : 'Invoice', label: `${inv.docType} #${inv.invoiceNumber}`, sub: inv.status, page: 'billing' });
      }
    });
    amcContracts.forEach((c) => {
      if (c.siteName.toLowerCase().includes(q) || c.contractNumber.toLowerCase().includes(q)) {
        results.push({ type: 'AMC', label: `${c.contractNumber} · ${c.siteName}`, sub: c.status, page: 'machines' });
      }
    });
    materials.forEach((m) => {
      if (m.name.toLowerCase().includes(q) || m.grade.toLowerCase().includes(q) || m.size.toLowerCase().includes(q)) {
        results.push({ type: 'HVAC Stock', label: `${m.name} (${m.size})`, sub: `${m.stockQty} ${m.uom}`, page: 'materials' });
      }
    });
    return results.slice(0, 10);
  }, [searchTerm, customers, jobs, computed.invoiceDetails, amcContracts, materials]);

  const getBadge = (id) => {
    if (id === 'jobs' && computed.delayedJobs > 0) {
      return <span className="nav-badge alert">{computed.delayedJobs} late</span>;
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
      <div
        className={`sidebar-overlay ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <BrandLogo variant="sidebar" collapsed={collapsed} />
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
            title="Sign Out / Login Screen"
          >
            <Icon name="logout" size={16} />
          </button>
        </div>
      </aside>

      <div className={`main-area ${collapsed ? 'sidebar-collapsed' : ''}`}>
        <header className="topbar no-print">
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

            <div className="search-box">
              <span className="search-box-icon">
                <Icon name="search" size={15} />
              </span>
              <input
                type="text"
                placeholder="Search projects, sites, customers, GST, AMC, AC units..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {globalResults.length > 0 && (
                <div className="search-dropdown">
                  {globalResults.map((res, i) => (
                    <button
                      key={`${res.type}-${i}`}
                      type="button"
                      className="search-result-item"
                      onClick={() => {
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
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <span
              className={`badge desktop-only ${backendConnected ? 'badge-emerald' : 'badge-neutral'}`}
              title={backendConnected ? 'Connected to Node.js + PostgreSQL backend' : 'Running in local browser memory (start server/ to persist to PostgreSQL)'}
            >
              {backendConnected ? 'PostgreSQL Live' : 'Local Session'}
            </span>
            <div className="desktop-only" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Role:</span>
              <select
                className="select"
                style={{ width: 'auto', padding: '6px 10px', fontSize: 12.5 }}
                value={currentUser?.id || ''}
                onChange={(e) => loginAsUser(e.target.value)}
                title="Switch active staff role to test RBAC"
              >
                {users
                  .filter((u) => u.status === 'Active')
                  .map((u) => {
                    const r = roles.find((rl) => rl.id === u.roleId);
                    return (
                      <option key={u.id} value={u.id}>
                        {u.name} ({r?.name})
                      </option>
                    );
                  })}
              </select>
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={resetDemoData}
              title="Reset Workspace Data"
            >
              <Icon name="refresh" size={16} />
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>

            <div style={{ position: 'relative' }}>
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

        <main className="page-content">{children}</main>
      </div>

      <div className="toast-stack no-print">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: 2 }}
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
