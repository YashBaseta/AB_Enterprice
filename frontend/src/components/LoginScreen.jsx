import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from './Icons';
import { BrandLogo } from './BrandLogo';
import { COMPANY_INFO } from '../utils/formatters';

export function LoginScreen() {
  const { users, roles, loginAsUser, theme, toggleTheme } = useErp();
  const [selectedUserId, setSelectedUserId] = useState(users[0]?.id || '');
  const [password, setPassword] = useState('admin123');

  const handleSubmit = (e) => {
    e.preventDefault();
    loginAsUser(selectedUserId);
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
          <BrandLogo variant="sidebar" />
          <button type="button" className="icon-btn" onClick={toggleTheme} title="Toggle Theme">
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
          </button>
        </div>

        <h2 style={{ margin: '0 0 6px', fontSize: 19 }}>AB ENTERPRISE — Sign In</h2>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--text-secondary)' }}>
          {COMPANY_INFO.tagline} · Nava Naroda, Ahmedabad ({COMPANY_INFO.gstin})
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Staff Account</label>
            <select
              className="select"
              value={selectedUserId}
              onChange={(e) => {
                setSelectedUserId(e.target.value);
                const u = users.find((x) => x.id === e.target.value);
                if (u) setPassword(u.passwordHint);
              }}
            >
              {users
                .filter((u) => u.status === 'Active')
                .map((u) => {
                  const role = roles.find((r) => r.id === u.roleId);
                  return (
                    <option key={u.id} value={u.id}>
                      {u.name} — {role?.name} ({u.email})
                    </option>
                  );
                })}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Password (Demo Pre-filled)</label>
            <input
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ padding: '10px 16px' }}>
            Sign In to AB ENTERPRISE
          </button>
        </form>

        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase' }}>
            One-Click Demo Role Access
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {users
              .filter((u) => u.status === 'Active')
              .slice(0, 5)
              .map((u) => {
                const role = roles.find((r) => r.id === u.roleId);
                return (
                  <button
                    key={u.id}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => loginAsUser(u.id)}
                  >
                    {role?.name}
                  </button>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
