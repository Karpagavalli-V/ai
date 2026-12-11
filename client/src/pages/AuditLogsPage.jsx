import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileClock,
  FileSpreadsheet,
  FilterX,
  KeyRound,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  Panel,
  StatCard,
} from '../components/common/UiStates.jsx';
import { useAppContext } from '../context/AppContext.jsx';
import { extractApiError } from '../services/apiClient.js';
import { formatDateTime } from '../services/formatters.js';
import { fetchAuditLogById, fetchAuditLogs } from '../services/recallService.js';

const CATEGORY_OPTIONS = ['ALL', 'APPROVAL', 'ACTION_EXECUTION', 'SECURITY'];
const EVENT_TYPE_OPTIONS = [
  'ALL',
  'APPROVAL_REQUESTED',
  'APPROVAL_APPROVED',
  'APPROVAL_REJECTED',
  'APPROVAL_EXECUTED',
  'APPROVAL_EXECUTION_FAILED',
  'UNAUTHORIZED_APPROVAL_ATTEMPT',
];
const OUTCOME_OPTIONS = ['ALL', 'SUCCESS', 'DENIED', 'FAILED'];

const INITIAL_FILTERS = {
  search: '',
  category: 'ALL',
  eventType: 'ALL',
  outcome: 'ALL',
  actor: '',
  investigationId: '',
  batchId: '',
  startDate: '',
  endDate: '',
  sortOrder: 'desc',
};

export function AuditLogsPage() {
  const { auth, setSignInOpen } = useAppContext();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState({
    totalEvents: 0,
    approvalEvents: 0,
    executionEvents: 0,
    securityEvents: 0,
  });
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 1,
  });

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const loadAuditLogs = useCallback(async () => {
    if (!auth.user) {
      setLogs([]);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const response = await fetchAuditLogs({
        ...filters,
        page,
        limit,
        sortBy: 'timestamp',
      });

      setLogs(response.data || []);
      setSummary(
        response.summary || {
          totalEvents: 0,
          approvalEvents: 0,
          executionEvents: 0,
          securityEvents: 0,
        }
      );
      setPagination({
        total: response.total ?? 0,
        page: response.page ?? 1,
        limit: response.limit ?? limit,
        totalPages: response.totalPages ?? 1,
      });
    } catch (error) {
      setErrorMsg(extractApiError(error, 'Failed to load persisted audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [auth.user, filters, page, limit]);

  useEffect(() => {
    loadAuditLogs();
  }, [loadAuditLogs]);

  function updateFilter(key, value) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  }

  function handleResetFilters() {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  }

  async function handleInspectEvent(auditId) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError('');
    setSelectedEvent(null);
    try {
      const detail = await fetchAuditLogById(auditId);
      setSelectedEvent(detail);
    } catch (error) {
      setDetailError(extractApiError(error, `Failed to load audit event ${auditId}.`));
    } finally {
      setDetailLoading(false);
    }
  }

  if (auth.loading) {
    return <LoadingState message="Verifying operator session..." />;
  }

  if (!auth.user) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Compliance & Operational Audit Logs"
          subtitle="Phase 4 • Read-only chronological ledger of approval submissions, human decisions, action executions, and security denials."
        />

        <Panel
          title="Operator Authentication Required"
          description="Audit log endpoints enforce session verification and RBAC read authorization."
        >
          <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-border bg-muted/30 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" />
                <span>Sign in with an authorized operator session to view Audit Logs</span>
              </div>
              <p className="max-w-2xl text-muted-foreground">
                Audit records are read-only at the API and application layer. Sign in using an
                authorized QA Director, Safety Analyst, or Compliance Observer session.
              </p>
            </div>
            <Button onClick={() => setSignInOpen(true)} className="shrink-0">
              <ShieldCheck className="h-4 w-4" />
              Sign In Operator
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  const startRow = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const endRow = Math.min(pagination.page * pagination.limit, pagination.total);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance & Operational Audit Logs"
        subtitle="Phase 4 • Read-only append-only trace of human approval decisions, synthetic executions, and security checks."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/ledger">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Excel &amp; Sheets
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadAuditLogs}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Logs
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-medium text-muted-foreground">Session Auditor:</span>
          <span className="font-semibold text-foreground">{auth.user.name}</span>
          <StatusBadge value={auth.user.role} />
          <span className="text-muted-foreground">• Read-Only Compliance View</span>
        </div>
        <span className="rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
          Application-Level Append-Only (No Edit/Delete APIs)
        </span>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={loadAuditLogs} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Total Audit Events"
          value={summary.totalEvents}
          hint="All persisted MongoDB audit records"
          icon={<FileClock className="h-4 w-4" />}
        />
        <StatCard
          label="Approval Events"
          value={summary.approvalEvents}
          hint="Submitted, approved & rejected decisions"
          icon={<CheckSquare className="h-4 w-4" />}
        />
        <StatCard
          label="Execution Events"
          value={summary.executionEvents}
          hint="Synthetic action successes & failures"
          icon={<Play className="h-4 w-4" />}
        />
        <StatCard
          label="Security Events"
          value={summary.securityEvents}
          hint="Unauthorized RBAC attempts denied"
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      <Panel
        title="Filter & Search Audit Trail"
        description="Server-side filtering across event metadata, actors, investigation IDs, batch IDs, and timestamps"
        action={
          <Button type="button" variant="ghost" size="sm" onClick={handleResetFilters}>
            <FilterX className="h-3.5 w-3.5" />
            Reset Filters
          </Button>
        }
        bodyClassName="space-y-4"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="audit-search" className="text-xs">
              Search Keyword
            </Label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="audit-search"
                value={filters.search}
                onChange={(e) => updateFilter('search', e.target.value)}
                placeholder="Audit ID, summary, target..."
                className="pl-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Category</Label>
            <Select
              value={filters.category}
              onValueChange={(val) => updateFilter('category', val)}
            >
              <SelectTrigger className="text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_OPTIONS.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat === 'ALL' ? 'All Categories' : cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Event Type</Label>
            <Select
              value={filters.eventType}
              onValueChange={(val) => updateFilter('eventType', val)}
            >
              <SelectTrigger className="text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EVENT_TYPE_OPTIONS.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type === 'ALL' ? 'All Event Types' : type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Outcome</Label>
            <Select
              value={filters.outcome}
              onValueChange={(val) => updateFilter('outcome', val)}
            >
              <SelectTrigger className="text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OUTCOME_OPTIONS.map((outcome) => (
                  <SelectItem key={outcome} value={outcome}>
                    {outcome === 'ALL' ? 'All Outcomes' : outcome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="audit-actor" className="text-xs">
              Actor Name / ID / Role
            </Label>
            <Input
              id="audit-actor"
              value={filters.actor}
              onChange={(e) => updateFilter('actor', e.target.value)}
              placeholder="e.g. Priya, QA_APPROVER"
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="audit-investigation" className="text-xs">
              Investigation ID
            </Label>
            <Input
              id="audit-investigation"
              value={filters.investigationId}
              onChange={(e) => updateFilter('investigationId', e.target.value)}
              placeholder="e.g. INVG-2026-001"
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="audit-batch" className="text-xs">
              Batch ID
            </Label>
            <Input
              id="audit-batch"
              value={filters.batchId}
              onChange={(e) => updateFilter('batchId', e.target.value)}
              placeholder="e.g. HNY-2026-104"
              className="font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="audit-from" className="text-xs">
                From Date
              </Label>
              <Input
                id="audit-from"
                type="date"
                value={filters.startDate}
                onChange={(e) => updateFilter('startDate', e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="audit-to" className="text-xs">
                To Date
              </Label>
              <Input
                id="audit-to"
                type="date"
                value={filters.endDate}
                onChange={(e) => updateFilter('endDate', e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
        </div>
      </Panel>

      <Panel
        title="Audit Event Timeline"
        description={`Showing ${startRow}–${endRow} of ${pagination.total} matching audit events`}
        action={
          <div className="flex items-center gap-2">
            <Select
              value={filters.sortOrder}
              onValueChange={(val) => updateFilter('sortOrder', val)}
            >
              <SelectTrigger className="h-8 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc">Newest First</SelectItem>
                <SelectItem value="asc">Oldest First</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={String(limit)}
              onValueChange={(val) => {
                setLimit(Number(val));
                setPage(1);
              }}
            >
              <SelectTrigger className="h-8 w-28 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10 / page</SelectItem>
                <SelectItem value="20">20 / page</SelectItem>
                <SelectItem value="50">50 / page</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
        bodyClassName="p-0"
      >
        {loading ? (
          <div className="p-5">
            <LoadingState message="Loading audit trail..." />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No audit events match your filters"
              description="Approval submissions, decisions, synthetic executions, and RBAC security denials automatically record persisted events here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4 text-xs">Timestamp &amp; ID</TableHead>
                  <TableHead className="px-4 text-xs">Actor &amp; Role</TableHead>
                  <TableHead className="px-4 text-xs">Event Type</TableHead>
                  <TableHead className="px-4 text-xs">Target Record</TableHead>
                  <TableHead className="px-4 text-xs">References</TableHead>
                  <TableHead className="px-4 text-xs">Outcome</TableHead>
                  <TableHead className="px-4 text-right text-xs">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((entry) => (
                  <TableRow key={entry.auditId} className="text-xs">
                    <TableCell className="px-4 py-3 whitespace-nowrap">
                      <div className="font-mono font-medium text-foreground">
                        {formatDateTime(entry.timestamp)}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {entry.auditId}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {entry.actor?.actorName || 'Unknown'}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <StatusBadge value={entry.actor?.actorRole || 'UNKNOWN'} />
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <StatusBadge value={entry.eventType} />
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {entry.category}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="text-[11px] text-muted-foreground">{entry.targetType}</div>
                      {entry.targetType === 'ApprovalRequest' && entry.targetId?.startsWith('APR-') ? (
                        <Link
                          to={`/approvals?id=${encodeURIComponent(entry.targetId)}`}
                          className="font-mono font-semibold text-primary hover:underline"
                        >
                          {entry.targetId}
                        </Link>
                      ) : (
                        <span className="font-mono font-semibold text-foreground">
                          {entry.targetId}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="flex flex-col gap-1 font-mono text-[11px]">
                        {entry.batchId ? (
                          <Link
                            to={`/batches/${encodeURIComponent(entry.batchId)}`}
                            className="text-primary hover:underline"
                          >
                            {entry.batchId}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {entry.investigationId && (
                          <Link
                            to={`/investigation/${encodeURIComponent(entry.investigationId)}`}
                            className="text-primary hover:underline"
                          >
                            {entry.investigationId}
                          </Link>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <StatusBadge value={entry.outcome} />
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleInspectEvent(entry.auditId)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs">
          <div className="text-muted-foreground">
            Page <span className="font-semibold text-foreground">{pagination.page}</span> of{' '}
            <span className="font-semibold text-foreground">{pagination.totalPages}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Panel>

      {/* Detailed Audit Event Inspector Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileClock className="h-5 w-5 text-primary" />
              <span>Audit Event Detail</span>
              {selectedEvent?.auditId && (
                <span className="font-mono text-sm text-muted-foreground">
                  ({selectedEvent.auditId})
                </span>
              )}
            </DialogTitle>
            <DialogDescription>
              Persisted read-only event snapshot retrieved live from MongoDB.
            </DialogDescription>
          </DialogHeader>

          {detailLoading ? (
            <LoadingState message="Fetching full audit record..." />
          ) : detailError ? (
            <ErrorBanner message={detailError} />
          ) : selectedEvent ? (
            <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge value={selectedEvent.eventType} />
                <StatusBadge value={selectedEvent.outcome} />
                <StatusBadge value={selectedEvent.category} />
              </div>

              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Event Summary
                </div>
                <p className="mt-1 text-foreground">{selectedEvent.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Timestamp
                  </div>
                  <div className="mt-1 font-mono text-foreground">
                    {formatDateTime(selectedEvent.timestamp)}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                    {selectedEvent.timestamp}
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Actor Identity
                  </div>
                  <div className="mt-1 font-semibold text-foreground">
                    {selectedEvent.actor?.actorName}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <StatusBadge value={selectedEvent.actor?.actorRole} />
                    <span className="font-mono">{selectedEvent.actor?.actorId}</span>
                  </div>
                  {selectedEvent.actor?.actorEmail && (
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {selectedEvent.actor.actorEmail}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Target Record
                  </div>
                  <div className="mt-1 text-muted-foreground">{selectedEvent.targetType}</div>
                  {selectedEvent.targetType === 'ApprovalRequest' &&
                  selectedEvent.targetId?.startsWith('APR-') ? (
                    <Link
                      to={`/approvals?id=${encodeURIComponent(selectedEvent.targetId)}`}
                      onClick={() => setDetailOpen(false)}
                      className="font-mono font-semibold text-primary hover:underline"
                    >
                      {selectedEvent.targetId}
                    </Link>
                  ) : (
                    <div className="font-mono font-semibold text-foreground">
                      {selectedEvent.targetId}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    Investigation &amp; Batch Links
                  </div>
                  <div className="mt-1 space-y-1 font-mono text-[11px]">
                    <div>
                      Batch:{' '}
                      {selectedEvent.batchId ? (
                        <Link
                          to={`/batches/${encodeURIComponent(selectedEvent.batchId)}`}
                          onClick={() => setDetailOpen(false)}
                          className="text-primary hover:underline"
                        >
                          {selectedEvent.batchId}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </div>
                    <div>
                      Investigation:{' '}
                      {selectedEvent.investigationId ? (
                        <Link
                          to={`/investigation/${encodeURIComponent(selectedEvent.investigationId)}`}
                          onClick={() => setDetailOpen(false)}
                          className="text-primary hover:underline"
                        >
                          {selectedEvent.investigationId}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </div>
                    <div>Incident: {selectedEvent.incidentId || 'None'}</div>
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Structured Metadata
                </div>
                <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] text-foreground">
                  {JSON.stringify(selectedEvent.metadata || {}, null, 2)}
                </pre>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDetailOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
