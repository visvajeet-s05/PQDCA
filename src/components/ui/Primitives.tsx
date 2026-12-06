import React from 'react';
import type { RouteId } from '../../context/WorkspaceContext';

export const PageHeader: React.FC<{
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}> = ({ title, subtitle, actions }) => (
  <div className="page-header">
    <div>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
    {actions && (
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {actions}
      </div>
    )}
  </div>
);

export const Panel: React.FC<{
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, actions, children, className = '' }) => (
  <section className={`panel ${className}`}>
    {(title || actions) && (
      <div className="panel-header">
        <div>
          {title && <h2 className="panel-title">{title}</h2>}
          {subtitle && <div className="panel-sub">{subtitle}</div>}
        </div>
        {actions && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {actions}
          </div>
        )}
      </div>
    )}
    {children}
  </section>
);

export const MetricCard: React.FC<{
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'ok' | 'warn' | 'err' | 'pred';
  onClickRoute?: RouteId;
  onNavigate?: (route: RouteId) => void;
}> = ({ label, value, sub, tone = 'default', onClickRoute, onNavigate }) => {
  const toneClass =
    tone === 'ok'
      ? 'status-ok'
      : tone === 'warn'
        ? 'status-warn'
        : tone === 'err'
          ? 'status-err'
          : tone === 'pred'
            ? 'status-pred'
            : '';

  if (onClickRoute && onNavigate) {
    return (
      <button
        type="button"
        className="kpi-card"
        onClick={() => onNavigate(onClickRoute)}
        title={`Open ${onClickRoute}`}
      >
        <div className="kpi-label">{label}</div>
        <div className={`kpi-value ${toneClass}`}>{value}</div>
        {sub && <div className="kpi-sub">{sub}</div>}
      </button>
    );
  }

  return (
    <div className="kpi-card">
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value ${toneClass}`}>{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div
    className="notice-box"
    style={{
      padding: '24px 20px',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: 10,
    }}
  >
    <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
      {title}
    </div>
    <div style={{ color: 'var(--text-secondary)', maxWidth: '64ch' }}>
      {description}
    </div>
    {actionLabel && onAction && (
      <button type="button" className="btn-primary" onClick={onAction}>
        {actionLabel}
      </button>
    )}
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}> = ({
  open,
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
  children,
}) => {
  if (!open) return null;
  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-dialog-title" style={{ fontSize: 16, fontWeight: 700 }}>
          {title}
        </h3>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{message}</div>
        {children}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
