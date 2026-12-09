import React from 'react';

/**
 * Custom vector logo for AB ENTERPRISE inspired by the company's angled AB monogram
 * combined with cooling airflow arcs for Air Conditioning & HVAC Solutions.
 */
export function BrandLogo({ variant = 'sidebar', collapsed = false }) {
  if (variant === 'print') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <svg width="56" height="44" viewBox="0 0 64 50" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="abPrintRed" x1="0" y1="0" x2="64" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#991b1b" />
              <stop offset="100%" stopColor="#dc2626" />
            </linearGradient>
            <linearGradient id="abPrintCyan" x1="0" y1="0" x2="64" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          {/* Stylized angled A */}
          <path d="M5 42L21 8H28L20 26H31L33 32H17L12 42H5Z" fill="url(#abPrintRed)" />
          {/* Stylized B */}
          <path
            d="M32 8H49C54.5 8 58 11 58 15.5C58 18.8 56 21.3 53 22.3C56.8 23.4 59 26.2 59 30.2C59 35.8 54.8 39 48.2 39H32V8ZM39 13.5V20H47.5C50.2 20 51.8 18.7 51.8 16.7C51.8 14.7 50.2 13.5 47.5 13.5H39ZM39 25.3V33.4H48C51 33.4 52.8 32 52.8 29.4C52.8 26.8 51 25.3 48 25.3H39Z"
            fill="url(#abPrintRed)"
          />
          {/* HVAC cooling airflow swoosh */}
          <path d="M6 46C22 43 42 43 58 46" stroke="url(#abPrintCyan)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <div>
          <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: '0.04em', color: '#7f1d1d', lineHeight: 1.1 }}>
            A B ENTERPRISE
          </div>
          <div style={{ fontSize: 11.5, fontWeight: 600, color: '#0369a1', letterSpacing: '0.03em', marginTop: 2 }}>
            The Complete Air Conditioning Solutions
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
      <div
        style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          border: '1px solid rgba(6, 182, 212, 0.35)',
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          boxShadow: '0 4px 12px rgba(6, 182, 212, 0.2)'
        }}
      >
        <svg width="30" height="24" viewBox="0 0 64 50" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="abLogoRed" x1="0" y1="0" x2="64" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ef4444" />
              <stop offset="100%" stopColor="#b91c1c" />
            </linearGradient>
            <linearGradient id="abLogoCyan" x1="0" y1="0" x2="64" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>
          <path d="M5 41L21 8H28L20 26H31L33 32H17L12 41H5Z" fill="url(#abLogoRed)" />
          <path
            d="M32 8H49C54.5 8 58 11 58 15.5C58 18.8 56 21.3 53 22.3C56.8 23.4 59 26.2 59 30.2C59 35.8 54.8 39 48.2 39H32V8ZM39 13.5V20H47.5C50.2 20 51.8 18.7 51.8 16.7C51.8 14.7 50.2 13.5 47.5 13.5H39ZM39 25.3V33.4H48C51 33.4 52.8 32 52.8 29.4C52.8 26.8 51 25.3 48 25.3H39Z"
            fill="#f8fafc"
          />
          <path d="M6 46C22 42.5 42 42.5 58 46" stroke="url(#abLogoCyan)" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </div>
      {!collapsed && (
        <div className="brand-text">
          <span className="brand-title">AB ENTERPRISE</span>
          <span className="brand-sub">Air Conditioning &amp; HVAC ERP</span>
        </div>
      )}
    </div>
  );
}
