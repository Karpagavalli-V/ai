import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PageHeader, Panel } from './UiStates.jsx';

export function PlaceholderPhaseView({
  icon: Icon,
  phaseLabel,
  title,
  summary,
  plannedCapabilities,
}) {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={title}
        description={summary}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/investigation">Open AI Investigation</Link>
          </Button>
        }
      />

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Icon className="h-4 w-4 text-primary" />
            <span>{title}</span>
          </span>
        }
        action={
          <span className="inline-flex items-center gap-1 rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-xs font-medium text-info">
            <Clock className="h-3 w-3" />
            {phaseLabel}
          </span>
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">{summary}</p>

        <div className="mt-5 rounded-lg border border-border bg-muted/40 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Planned Module Scope
          </h3>
          <ul className="mt-3 space-y-2 text-sm text-foreground">
            {plannedCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
          <span>
            Live supply-chain records and autonomous investigation APIs are active in MongoDB.
          </span>
          <Link
            to="/batches/HNY-2026-104"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            Inspect Demo Batch HNY-2026-104
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </Panel>
    </div>
  );
}
