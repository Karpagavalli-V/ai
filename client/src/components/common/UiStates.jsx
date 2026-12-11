import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function SyntheticDataBadge() {
  return (
    <Badge
      variant="outline"
      className="gap-1.5 border-warning/40 bg-warning/10 text-warning-foreground font-medium"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-warning" />
      Sample Data Workspace
    </Badge>
  );
}

export function PageHeader({ title, subtitle, description, actions, showBadge = true }) {
  const text = description ?? subtitle;
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-border/80 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          {showBadge && <SyntheticDataBadge />}
        </div>
        {text && <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{text}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, note, hint, icon, className }) {
  const footerText = hint ?? note;
  return (
    <div
      className={cn(
        'rounded-xl border border-border/80 bg-card p-5 text-card-foreground shadow-card transition-all duration-150',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon && (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
            {icon}
          </span>
        )}
      </div>
      <div className="mt-2.5 text-3xl font-bold tabular-nums tracking-tight text-foreground">
        {value}
      </div>
      {footerText && <div className="mt-1.5 text-xs text-muted-foreground">{footerText}</div>}
    </div>
  );
}

export function Panel({ title, description, children, action, className, bodyClassName }) {
  return (
    <section
      className={cn(
        'overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-card',
        className
      )}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 bg-muted/20 px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold text-foreground">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function LoadingState({ message = 'Loading records from MongoDB...', rows = 4 }) {
  return (
    <div className="rounded-xl border border-border bg-card p-6 shadow-card" aria-label="Loading">
      <div className="mb-4 flex items-center gap-2.5 text-sm font-medium text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>{message}</span>
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div>
          <p className="font-semibold text-foreground">Unable to load backend data</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title = 'No matching records', description, hint }) {
  const text = hint ?? description;
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card py-12 text-center shadow-card">
      <Inbox className="h-8 w-8 text-muted-foreground" />
      <p className="mt-3 text-sm font-medium text-foreground">{title}</p>
      {text && <p className="mt-1 max-w-md text-xs text-muted-foreground">{text}</p>}
    </div>
  );
}
