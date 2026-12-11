import { UserCheck } from 'lucide-react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { StatusBadge } from '../common/StatusBadge.jsx';

export const OPERATOR_ROLE_OPTIONS = Object.freeze([
  {
    role: 'QA_APPROVER',
    label: 'QA Approver — Priya Nair (QA_APPROVER)',
    name: 'Priya Nair',
    fallbackEmail: 'priya.nair@recallpilot.demo',
    fallbackActorId: 'USR-APPROVER-01',
    title: 'QA Director & Authorized Recall Approver',
    scopeSummary: 'Can investigate, approve or reject decisions, and execute synthetic demo actions.',
    dotClass: 'bg-[#0B1F3A]',
  },
  {
    role: 'QA_ANALYST',
    label: 'QA Analyst — Arjun Mehta (QA_ANALYST)',
    name: 'Arjun Mehta',
    fallbackEmail: 'arjun.mehta@recallpilot.demo',
    fallbackActorId: 'USR-ANALYST-01',
    title: 'Supply-Chain Safety Analyst',
    scopeSummary: 'Can run investigations, submit recommendations for review, and inspect audit logs.',
    dotClass: 'bg-sky-600',
  },
  {
    role: 'VIEWER',
    label: 'Viewer — Meera Rao (VIEWER)',
    name: 'Meera Rao',
    fallbackEmail: 'meera.rao@recallpilot.demo',
    fallbackActorId: 'USR-VIEWER-01',
    title: 'Regulatory Compliance Observer',
    scopeSummary: 'Read-only access to products, batches, incidents, and investigation reports.',
    dotClass: 'bg-slate-400',
  },
]);

/**
 * Resolve the selected role against live `/api/auth/operators` metadata when available,
 * keeping backend `operators.js` authoritative for identity and RBAC.
 */
export function resolveOperatorByRole(role, operators = []) {
  const option = OPERATOR_ROLE_OPTIONS.find((item) => item.role === role);
  if (!option) return null;

  const backendOp = Array.isArray(operators)
    ? operators.find((op) => op.role === option.role)
    : null;

  return {
    role: backendOp?.role || option.role,
    label: option.label,
    name: backendOp?.name || option.name,
    email: backendOp?.email || option.fallbackEmail,
    actorId: backendOp?.actorId || option.fallbackActorId,
    title: backendOp?.title || option.title,
    scopeSummary: option.scopeSummary,
    dotClass: option.dotClass,
  };
}

export function RoleSelectField({
  id = 'operator-role',
  label = 'Role',
  value,
  onChange,
  operators = [],
  error = '',
  disabled = false,
  compact = false,
}) {
  const selectedOperator = resolveOperatorByRole(value, operators);
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-foreground">
        {label}
      </Label>

      <div className="relative">
        <UserCheck className="pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Select
          value={value || ''}
          onValueChange={(nextRole) => onChange(nextRole)}
          disabled={disabled}
        >
          <SelectTrigger
            id={id}
            aria-invalid={Boolean(error)}
            aria-describedby={errorId}
            className={cn(
              'h-10 w-full bg-background pl-9 text-left text-sm transition-colors',
              'border-input focus:ring-1 focus:ring-[#0B1F3A]',
              error && 'border-destructive focus:ring-destructive'
            )}
          >
            <SelectValue placeholder="Select your role" />
          </SelectTrigger>

          <SelectContent className="z-[60] max-w-[calc(100vw-2rem)]">
            {OPERATOR_ROLE_OPTIONS.map((option) => (
              <SelectItem
                key={option.role}
                value={option.role}
                className="cursor-pointer py-2.5 pr-8 pl-3 text-sm"
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectedOperator && !compact && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-border/80 bg-muted/35 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-medium text-foreground">
              <span className={cn('h-2 w-2 rounded-full', selectedOperator.dotClass)} />
              {selectedOperator.title}
            </span>
            <StatusBadge value={selectedOperator.role} />
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            {selectedOperator.scopeSummary}
          </p>
        </div>
      )}

      {error && (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
