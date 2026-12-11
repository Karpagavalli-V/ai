import { cn } from '@/lib/utils';

const BADGE_STYLES = {
  // Batch statuses
  RELEASED: 'bg-success/15 text-success border-success/30',
  DISTRIBUTED: 'bg-info/15 text-info border-info/30',
  IN_TRANSIT: 'bg-info/15 text-info border-info/30',
  UNDER_INVESTIGATION: 'bg-warning/15 text-warning-foreground border-warning/40',
  HOLD: 'bg-warning/15 text-warning-foreground border-warning/40',
  QUARANTINED: 'bg-destructive/15 text-destructive border-destructive/30',
  RECALLED: 'bg-destructive/15 text-destructive border-destructive/40',

  // Incident severities
  CRITICAL: 'bg-destructive/15 text-destructive border-destructive/40',
  HIGH: 'bg-warning/15 text-warning-foreground border-warning/40',
  MEDIUM: 'bg-info/15 text-info border-info/30',
  LOW: 'bg-muted text-muted-foreground border-border',

  // Incident statuses
  OPEN: 'bg-destructive/15 text-destructive border-destructive/30',
  INVESTIGATING: 'bg-warning/15 text-warning-foreground border-warning/40',
  PENDING_APPROVAL: 'bg-info/15 text-info border-info/30',
  RESOLVED: 'bg-success/15 text-success border-success/30',
  CLOSED: 'bg-muted text-muted-foreground border-border',

  // Document verification statuses
  VERIFIED: 'bg-success/15 text-success border-success/30',
  PENDING: 'bg-muted text-muted-foreground border-border',
  MISSING: 'bg-destructive/15 text-destructive border-destructive/40',
  DISCREPANCY: 'bg-warning/15 text-warning-foreground border-warning/40',
  REJECTED: 'bg-destructive/15 text-destructive border-destructive/30',

  // Investigation & tool statuses
  RUNNING: 'bg-info/15 text-info border-info/30',
  COMPLETED: 'bg-success/15 text-success border-success/30',
  FAILED: 'bg-destructive/15 text-destructive border-destructive/40',
  INSUFFICIENT_EVIDENCE: 'bg-warning/15 text-warning-foreground border-warning/40',
  MAX_ITERATIONS_REACHED: 'bg-warning/15 text-warning-foreground border-warning/40',
  TIMED_OUT: 'bg-destructive/15 text-destructive border-destructive/30',
  SUCCESS: 'bg-success/15 text-success border-success/30',
  ERROR: 'bg-destructive/15 text-destructive border-destructive/40',
  BLOCKED_DUPLICATE: 'bg-muted text-muted-foreground border-border',
  BLOCKED_UNAUTHORIZED: 'bg-destructive/15 text-destructive border-destructive/40',
  VALIDATION_ERROR: 'bg-warning/15 text-warning-foreground border-warning/40',
  CONFIRMED_DISCREPANCY: 'bg-warning/15 text-warning-foreground border-warning/40',
  UNVERIFIED_RISK: 'bg-info/15 text-info border-info/30',
  DATA_INTEGRITY_WARNING: 'bg-destructive/15 text-destructive border-destructive/40',
  CONFIRMED: 'bg-success/15 text-success border-success/30',
  UNVERIFIED: 'bg-muted text-muted-foreground border-border',
  IMMEDIATE: 'bg-destructive/15 text-destructive border-destructive/40',
  UNKNOWN: 'bg-muted text-muted-foreground border-border',

  // Phase 3 Approval & RBAC statuses
  NOT_SUBMITTED: 'bg-muted text-muted-foreground border-border',
  APPROVED: 'bg-info/15 text-info border-info/30',
  EXECUTED: 'bg-success/15 text-success border-success/30',
  EXECUTION_FAILED: 'bg-destructive/15 text-destructive border-destructive/40',
  QA_APPROVER: 'bg-primary/15 text-primary border-primary/30',
  QA_ANALYST: 'bg-info/15 text-info border-info/30',
  VIEWER: 'bg-muted text-muted-foreground border-border',

  // Phase 4 Audit Log statuses & categories
  APPROVAL: 'bg-info/15 text-info border-info/30',
  ACTION_EXECUTION: 'bg-primary/15 text-primary border-primary/30',
  SECURITY: 'bg-destructive/15 text-destructive border-destructive/30',
  DENIED: 'bg-destructive/15 text-destructive border-destructive/40',
  APPROVAL_REQUESTED: 'bg-info/15 text-info border-info/30',
  APPROVAL_APPROVED: 'bg-info/15 text-info border-info/30',
  APPROVAL_REJECTED: 'bg-warning/15 text-warning-foreground border-warning/40',
  APPROVAL_EXECUTED: 'bg-success/15 text-success border-success/30',
  APPROVAL_EXECUTION_FAILED: 'bg-destructive/15 text-destructive border-destructive/40',
  UNAUTHORIZED_APPROVAL_ATTEMPT: 'bg-destructive/15 text-destructive border-destructive/40',
};

export function StatusBadge({ value, className = '' }) {
  const normalized = String(value || 'UNKNOWN').toUpperCase();
  const label = normalized.replace(/_/g, ' ');
  const style = BADGE_STYLES[normalized] || 'bg-muted text-muted-foreground border-border';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize tracking-tight',
        style,
        className
      )}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-80" />
      {label.toLowerCase()}
    </span>
  );
}
