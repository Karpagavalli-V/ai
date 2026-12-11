import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from '../components/common/UiStates.jsx';
import { CreateIncidentModal } from '../components/incidents/CreateIncidentModal.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatDateTime } from '../services/formatters.js';
import { fetchBatches, fetchIncidents } from '../services/recallService.js';

const SEVERITIES = ['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const STATUSES = ['ALL', 'OPEN', 'INVESTIGATING', 'PENDING_APPROVAL', 'RESOLVED', 'CLOSED'];

export function IncidentsPage() {
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const {
    data,
    loading,
    error,
    refetch,
  } = useApiQuery(async () => {
    const [incidents, batches] = await Promise.all([
      fetchIncidents({
        ...(severityFilter !== 'ALL' ? { severity: severityFilter } : {}),
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      }),
      fetchBatches(),
    ]);
    return { incidents, batches };
  }, [severityFilter, statusFilter]);

  const incidents = data?.incidents || [];
  const batches = data?.batches || [];

  return (
    <div>
      <PageHeader
        title="Safety Incidents"
        description="Product safety signals, contamination alerts, temperature excursions, and packaging defects tied to batches."
        actions={
          <Button
            type="button"
            size="sm"
            onClick={() => setModalOpen(true)}
            disabled={loading || batches.length === 0}
          >
            <Plus className="h-4 w-4" />
            Report Incident
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-3.5 shadow-card">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">Severity:</span>
          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-44 bg-background" aria-label="Severity filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SEVERITIES.map((sev) => (
                <SelectItem key={sev} value={sev}>
                  {sev === 'ALL' ? 'All Severities' : sev}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">Status:</span>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-52 bg-background" aria-label="Status filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {st === 'ALL' ? 'All Statuses' : st.replace(/_/g, ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading && <LoadingState message="Loading incidents from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && incidents.length === 0 && (
        <EmptyState
          title="No incidents match the selected filters"
          hint="Adjust severity or status filters, or report a new safety incident."
        />
      )}

      {!loading && !error && incidents.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Incident
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Batch &amp; Product
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Reported By
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Severity
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {incidents.map((incident) => (
                <TableRow key={incident.incidentId}>
                  <TableCell className="max-w-md whitespace-normal px-4 py-3">
                    <div className="font-semibold text-foreground">{incident.incidentType}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      <span className="font-mono font-medium">{incident.incidentId}</span> •{' '}
                      {formatDateTime(incident.createdAt)}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {incident.description}
                    </p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3">
                    <Link
                      to={`/batches/${incident.batchId}`}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {incident.batchId}
                    </Link>
                    {incident.product?.productName && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {incident.product.productName}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                    {incident.reportedBy}
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3">
                    <StatusBadge value={incident.severity} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3">
                    <StatusBadge value={incident.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link to={`/batches/${incident.batchId}`}>Trace</Link>
                      </Button>
                      <Button asChild size="sm">
                        <Link
                          to={`/investigation?incidentId=${encodeURIComponent(incident.incidentId)}`}
                        >
                          <Bot className="h-3.5 w-3.5" />
                          Investigate
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CreateIncidentModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        batches={batches}
        defaultBatchId="HNY-2026-104"
        onCreated={() => refetch()}
      />
    </div>
  );
}
