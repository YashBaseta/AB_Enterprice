import React, { useState } from 'react';
import { formatINR } from '../utils/formatters';

export function RevenueExpenseChart({ data }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const maxVal = Math.max(...data.flatMap((d) => [d.revenue, d.expense]), 100000);
  const chartHeight = 225;
  const width = 620;
  const padLeft = 58;
  const padBottom = 34;
  const padTop = 22;
  const plotW = width - padLeft - 18;
  const plotH = chartHeight - padTop - padBottom;
  const groupW = plotW / Math.max(data.length, 1);
  const barW = Math.min(22, groupW * 0.27);

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  // Net profit polyline points
  const profitPoints = data
    .map((d, idx) => {
      const cx = padLeft + idx * groupW + groupW / 2;
      const profit = Math.max(0, d.revenue - d.expense);
      const y = padTop + plotH - (profit / maxVal) * plotH;
      return `${cx},${y}`;
    })
    .join(' ');

  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${width} ${chartHeight}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {ticks.map((t) => {
          const y = padTop + plotH * (1 - t);
          const val = Math.round(maxVal * t);
          return (
            <g key={t}>
              <line x1={padLeft} y1={y} x2={width - 14} y2={y} stroke="var(--border)" strokeDasharray="3 3" />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="11.5"
                fontFamily="var(--font-mono)"
              >
                {val >= 100000 ? `${(val / 100000).toFixed(1)}L` : `${Math.round(val / 1000)}k`}
              </text>
            </g>
          );
        })}

        {data.map((d, idx) => {
          const cx = padLeft + idx * groupW + groupW / 2;
          const revH = (d.revenue / maxVal) * plotH;
          const expH = (d.expense / maxVal) * plotH;
          const isHovered = hoverIdx === idx;
          return (
            <g
              key={d.month}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              {isHovered && (
                <rect
                  x={padLeft + idx * groupW + 5}
                  y={padTop - 4}
                  width={groupW - 10}
                  height={plotH + 8}
                  rx="7"
                  fill="var(--bg-hover)"
                />
              )}
              <rect
                x={cx - barW - 2}
                y={padTop + plotH - revH}
                width={barW}
                height={Math.max(2, revH)}
                rx="4"
                fill="url(#revGrad)"
                opacity={hoverIdx !== null && !isHovered ? 0.6 : 1}
                style={{ transition: 'opacity 180ms ease' }}
              />
              <rect
                x={cx + 2}
                y={padTop + plotH - expH}
                width={barW}
                height={Math.max(2, expH)}
                rx="4"
                fill="url(#expGrad)"
                opacity={hoverIdx !== null && !isHovered ? 0.6 : 1}
                style={{ transition: 'opacity 180ms ease' }}
              />
              <text
                x={cx}
                y={chartHeight - 10}
                textAnchor="middle"
                fill={isHovered ? 'var(--text-primary)' : 'var(--text-secondary)'}
                fontWeight={isHovered ? '600' : '400'}
                fontSize="11.5"
              >
                {d.month}
              </text>
            </g>
          );
        })}

        {/* Net Surplus Trend Overlay */}
        {data.length > 1 && (
          <polyline
            fill="none"
            stroke="#10b981"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={profitPoints}
            style={{ pointerEvents: 'none' }}
          />
        )}
        {data.map((d, idx) => {
          const cx = padLeft + idx * groupW + groupW / 2;
          const profit = Math.max(0, d.revenue - d.expense);
          const y = padTop + plotH - (profit / maxVal) * plotH;
          return (
            <circle
              key={`pt-${d.month}`}
              cx={cx}
              cy={y}
              r={hoverIdx === idx ? 5 : 3.5}
              fill="#10b981"
              stroke="var(--bg-surface)"
              strokeWidth="1.5"
              style={{ pointerEvents: 'none' }}
            />
          );
        })}
      </svg>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: '#06b6d4' }} /> Revenue
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: '#f59e0b' }} /> Expenses
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 3, borderRadius: 2, background: '#10b981' }} /> Net Surplus
          </span>
        </div>
        {hoverIdx !== null && data[hoverIdx] ? (
          <div
            className="mono"
            style={{
              fontSize: 12,
              padding: '4px 10px',
              borderRadius: 6,
              background: 'var(--bg-surface-2)',
              border: '1px solid var(--border-strong)'
            }}
          >
            {data[hoverIdx].month}: Rev {formatINR(data[hoverIdx].revenue)} · Exp {formatINR(data[hoverIdx].expense)} · Net{' '}
            <span style={{ color: data[hoverIdx].revenue - data[hoverIdx].expense >= 0 ? 'var(--emerald)' : 'var(--rose)' }}>
              {formatINR(data[hoverIdx].revenue - data[hoverIdx].expense)}
            </span>
          </div>
        ) : (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Hover bars for monthly breakdown</div>
        )}
      </div>
    </div>
  );
}

export function DonutBreakdown({ items, centerLabel, centerValue }) {
  const [activeIdx, setActiveIdx] = useState(null);
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <svg width="144" height="144" viewBox="0 0 144 144" style={{ flexShrink: 0 }}>
        <circle cx="72" cy="72" r={r} fill="none" stroke="var(--bg-surface-3)" strokeWidth="16" />
        {items.map((item, idx) => {
          const seg = (item.value / total) * c;
          const isAct = activeIdx === idx;
          const el = (
            <circle
              key={item.label}
              cx="72"
              cy="72"
              r={r}
              fill="none"
              stroke={item.color}
              strokeWidth={isAct ? '19' : '16'}
              strokeDasharray={`${Math.max(0, seg - 1.5)} ${c}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 72 72)"
              style={{ cursor: 'pointer', transition: 'stroke-width 0.14s ease' }}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
            />
          );
          offset += seg;
          return el;
        })}
        <text x="72" y="67" textAnchor="middle" fill="var(--text-muted)" fontSize="11.5">
          {activeIdx !== null ? items[activeIdx].label.split('/')[0].trim() : centerLabel}
        </text>
        <text x="72" y="86" textAnchor="middle" fill="var(--text-primary)" fontSize="17" fontWeight="700" fontFamily="var(--font-mono)">
          {activeIdx !== null ? items[activeIdx].value : centerValue}
        </text>
      </svg>

      <div style={{ flex: 1, minWidth: 165, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.map((item, idx) => {
          const pct = Math.round((item.value / total) * 100);
          return (
            <div
              key={item.label}
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseLeave={() => setActiveIdx(null)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12.5,
                padding: '4px 8px',
                borderRadius: 6,
                background: activeIdx === idx ? 'var(--bg-hover)' : 'transparent',
                cursor: 'pointer'
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-secondary)' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: item.color }} />
                {item.label}
              </span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {item.displayValue ?? item.value}{' '}
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 400 }}>({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Sparkline({ values = [], color = 'var(--accent)' }) {
  if (values.length < 2) return null;
  const w = 96;
  const h = 28;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 3 - ((v - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: 'visible', flexShrink: 0 }}>
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}
