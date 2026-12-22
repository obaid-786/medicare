import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { cn } from '../lib/utils';

export function Spinner({ label = 'Loading…', className }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 py-8 text-sm text-slate-500', className)}>
      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center">
      <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="flex-1">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-secondary">
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, children }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center">
      <Icon className="h-8 w-8 text-slate-400" aria-hidden="true" />
      <p className="font-medium text-slate-700">{title}</p>
      {children && <p className="max-w-md text-sm text-slate-500">{children}</p>}
    </div>
  );
}

const STATUS_STYLES = {
  Pending: 'bg-amber-100 text-amber-800 ring-amber-200',
  'Sent to Doctor': 'bg-sky-100 text-sky-800 ring-sky-200',
  Reviewed: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
};

export function StatusBadge({ status }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 ring-slate-200',
      )}
    >
      {status}
    </span>
  );
}

const DOT_STYLES = {
  open: 'bg-emerald-500',
  connecting: 'bg-amber-400 animate-pulse',
  reconnecting: 'bg-amber-400 animate-pulse',
  closed: 'bg-red-500',
  idle: 'bg-slate-300',
};
const DOT_LABELS = {
  open: 'Connected',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  closed: 'Disconnected',
  idle: 'Offline',
};

export function StatusDot({ status, showLabel = true, className }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', className)} role="status">
      <span className={cn('h-2.5 w-2.5 rounded-full', DOT_STYLES[status] || DOT_STYLES.idle)} aria-hidden="true" />
      <span className={showLabel ? '' : 'sr-only'}>{DOT_LABELS[status] || status}</span>
    </span>
  );
}

export function PageHeader({ icon: Icon, title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        {Icon && (
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-600 text-white">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
        )}
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}