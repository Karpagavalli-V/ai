import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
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
        subtitle="Product safety signals, contamination alerts, temperature excursions, and packaging defects tied to batches."
        actions={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            disabled={loading || batches.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Report Incident
          </button>
        }
      />

      {/* Filter Bar */}
      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Severity:</label>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {SEVERITIES.map((sev) => (
              <option key={sev} value={sev}>
                {sev === 'ALL' ? 'All Severities' : sev}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Status:</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {STATUSES.map((st) => (
              <option key={st} value={st}>
                {st === 'ALL' ? 'All Statuses' : st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <LoadingState message="Loading incidents from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && incidents.length === 0 && (
        <EmptyState
          title="No incidents match the selected filters"
          description="Adjust severity/status filters or create a new safety incident."
        />
      )}

      {!loading && !error && incidents.length > 0 && (
        <div className="space-y-3">
          {incidents.map((incident) => (
            <div
              key={incident.incidentId}
              className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-800">
                    {incident.incidentId}
                  </span>
                  <StatusBadge value={incident.severity} />
                  <StatusBadge value={incident.status} />
                  <span className="text-xs text-slate-500">
                    • Batch{' '}
                    <Link
                      to={`/batches/${incident.batchId}`}
                      className="font-mono font-semibold text-indigo-700 hover:underline"
                    >
                      {incident.batchId}
                    </Link>
                  </span>
                </div>
                <span className="text-xs text-slate-500">
                  {formatDateTime(incident.createdAt)}
                </span>
              </div>

              <h3 className="mt-2 text-sm font-semibold text-slate-900">
                {incident.incidentType}
                {incident.product?.productName && (
                  <span className="ml-2 font-normal text-slate-500">
                    — {incident.product.productName} ({incident.product.manufacturerName})
                  </span>
                )}
              </h3>

              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                {incident.description}
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                <span>Reported by: {incident.reportedBy}</span>
                <div className="flex items-center gap-4">
                  <Link
                    to={`/batches/${incident.batchId}`}
                    className="font-medium text-slate-700 hover:text-slate-900"
                  >
                    Inspect Batch Trace →
                  </Link>
                  <Link
                    to={`/investigation?incidentId=${encodeURIComponent(incident.incidentId)}`}
                    className="font-medium text-indigo-700 hover:underline"
                  >
                    Investigate with AI →
                  </Link>
                </div>
              </div>
            </div>
          ))}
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
