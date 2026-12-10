const BADGE_STYLES = {
  // Batch statuses
  RELEASED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  DISTRIBUTED: 'bg-sky-50 text-sky-700 border-sky-200',
  IN_TRANSIT: 'bg-blue-50 text-blue-700 border-blue-200',
  UNDER_INVESTIGATION: 'bg-amber-50 text-amber-800 border-amber-300',
  HOLD: 'bg-orange-50 text-orange-800 border-orange-300',
  QUARANTINED: 'bg-rose-50 text-rose-800 border-rose-300',
  RECALLED: 'bg-red-100 text-red-900 border-red-300',

  // Incident severities
  CRITICAL: 'bg-red-100 text-red-800 border-red-300',
  HIGH: 'bg-orange-50 text-orange-800 border-orange-300',
  MEDIUM: 'bg-amber-50 text-amber-800 border-amber-300',
  LOW: 'bg-slate-100 text-slate-700 border-slate-300',

  // Incident statuses
  OPEN: 'bg-red-50 text-red-700 border-red-200',
  INVESTIGATING: 'bg-amber-50 text-amber-800 border-amber-200',
  PENDING_APPROVAL: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-300',

  // Document verification statuses
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-slate-100 text-slate-700 border-slate-300',
  MISSING: 'bg-red-100 text-red-800 border-red-300',
  DISCREPANCY: 'bg-amber-100 text-amber-900 border-amber-300',
  REJECTED: 'bg-rose-100 text-rose-800 border-rose-300',

  // Investigation & tool statuses
  RUNNING: 'bg-blue-50 text-blue-700 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  FAILED: 'bg-red-100 text-red-800 border-red-300',
  INSUFFICIENT_EVIDENCE: 'bg-amber-50 text-amber-800 border-amber-300',
  MAX_ITERATIONS_REACHED: 'bg-orange-50 text-orange-800 border-orange-300',
  TIMED_OUT: 'bg-rose-50 text-rose-800 border-rose-300',
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ERROR: 'bg-red-100 text-red-800 border-red-300',
  BLOCKED_DUPLICATE: 'bg-slate-100 text-slate-700 border-slate-300',
  BLOCKED_UNAUTHORIZED: 'bg-red-100 text-red-800 border-red-300',
  VALIDATION_ERROR: 'bg-amber-100 text-amber-900 border-amber-300',
  CONFIRMED_DISCREPANCY: 'bg-amber-100 text-amber-900 border-amber-300',
  UNVERIFIED_RISK: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  DATA_INTEGRITY_WARNING: 'bg-rose-100 text-rose-800 border-rose-300',
  CONFIRMED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  UNVERIFIED: 'bg-slate-100 text-slate-700 border-slate-300',
  IMMEDIATE: 'bg-red-100 text-red-800 border-red-300',
  UNKNOWN: 'bg-slate-100 text-slate-600 border-slate-300',
};

export function StatusBadge({ value, className = '' }) {
  const normalized = String(value || 'UNKNOWN').toUpperCase();
  const label = normalized.replace(/_/g, ' ');
  const style =
    BADGE_STYLES[normalized] || 'bg-slate-100 text-slate-700 border-slate-300';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${style} ${className}`}
    >
      {label}
    </span>
  );
}
