import React, { useState } from 'react';
import { useErp } from '../context/ErpContext';
import { Icon } from './Icons';
import { BrandLogo } from './BrandLogo';
import { COMPANY_INFO } from '../utils/formatters';

export function LoginScreen() {
  const { loginWithCredentials, backendConnected, backendChecking, refreshFromBackend, theme, toggleTheme } = useErp();
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await loginWithCredentials(userId, password);
      if (!res?.ok) {
        setError(res?.error || 'Invalid User ID or password.');
      }
    } finally {
      setSubmitting(false);
    }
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

        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              marginBottom: 14,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--rose-soft)',
              border: '1px solid rgba(244, 63, 94, 0.35)',
              color: 'var(--rose)',
              fontSize: 13,
              fontWeight: 500
            }}
          >
            <Icon name="alert" size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-user-id">
              User ID
            </label>
            <input
              id="login-user-id"
              type="text"
              className="input"
              placeholder="Enter User ID"
              autoComplete="username"
              autoFocus
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                if (error) setError('');
              }}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="input"
                style={{ paddingRight: 40 }}
                placeholder="Enter password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: 6,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} size={16} />
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ padding: '10px 16px', marginTop: 2 }}
            disabled={submitting}
          >
            {submitting ? 'Signing In...' : 'Sign In to AB ENTERPRISE'}
          </button>
        </form>

        <div
          style={{
            marginTop: 18,
            paddingTop: 14,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--text-muted)'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Icon name="lock" size={14} />
            <span>Authorized AB ENTERPRISE staff access only</span>
          </span>
          <span
            className={`badge ${backendConnected ? 'badge-emerald' : backendChecking ? 'badge-amber' : 'badge-rose'}`}
            style={{ cursor: !backendConnected && !backendChecking ? 'pointer' : 'default' }}
            onClick={() => {
              if (!backendConnected && !backendChecking) refreshFromBackend();
            }}
            title={backendConnected ? 'Connected to PostgreSQL' : 'Click to retry database connection'}
          >
            {backendConnected ? 'PostgreSQL Live' : backendChecking ? 'Connecting DB...' : 'DB Offline (Retry)'}
          </span>
        </div>
      </div>
    </div>
  );
}
