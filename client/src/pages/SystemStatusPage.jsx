import { Link } from 'react-router-dom';
import { FileSpreadsheet, RefreshCw, Server } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { PageHeader, Panel } from '../components/common/UiStates.jsx';
import { useAppContext } from '../context/AppContext.jsx';
import { formatDateTime } from '../services/formatters.js';

export function SystemStatusPage() {
  const { health, refreshHealth } = useAppContext();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="System & Agent Diagnostics"
        description="Read-only runtime telemetry from GET /api/health showing active Express, MongoDB Atlas, and OpenRouter model configuration."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/ledger">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel &amp; Sheets
              </Link>
            </Button>
            <Button variant="outline" size="sm" onClick={refreshHealth}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Health
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <Server className="h-4 w-4 text-primary" />
              <span>Backend & Database</span>
            </span>
          }
        >
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">API Status</dt>
              <dd>
                <StatusBadge value={health.connected ? 'COMPLETED' : 'FAILED'} />
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Database Status</dt>
              <dd className="font-mono text-foreground">{health.databaseStatus}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Database Name</dt>
              <dd className="font-mono text-foreground">{health.databaseName || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Uptime</dt>
              <dd className="font-mono text-foreground">
                {health.uptimeSeconds != null ? `${health.uptimeSeconds}s` : '—'}
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Autonomous Agent Runtime">
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Active Phase</dt>
              <dd className="font-medium text-foreground">{health.phase || 'Phase 2'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Configured Model</dt>
              <dd className="font-mono text-foreground">{health.agentModel || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Provider Credential</dt>
              <dd>
                <StatusBadge value={health.apiKeyConfigured ? 'VERIFIED' : 'MISSING'} />
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Last Health Check</dt>
              <dd className="text-foreground">
                {health.lastChecked ? formatDateTime(health.lastChecked) : '—'}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}
