import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  History,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Panel,
} from '../components/common/UiStates.jsx';
import { useAppContext } from '../context/AppContext.jsx';
import { extractApiError } from '../services/apiClient.js';
import { formatDateTime } from '../services/formatters.js';
import {
  approveApprovalRequest,
  executeApprovalRequest,
  fetchApprovalById,
  fetchApprovals,
  rejectApprovalRequest,
} from '../services/recallService.js';

const ACTION_LABELS = {
  PLACE_BATCH_HOLD: 'Place Synthetic Batch Hold',
  QUARANTINE_BATCH: 'Quarantine Synthetic Batch',
  CREATE_QUALITY_VERIFICATION_TASK: 'Create Quality Verification Task',
  CREATE_SHIPMENT_RECONCILIATION_TASK: 'Create Shipment Reconciliation Task',
};

export function ApprovalCenterPage() {
  const { auth, setSignInOpen } = useAppContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedId = searchParams.get('id') || '';

  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTab, setActiveTab] = useState('PENDING');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState(highlightedId);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [approveNotes, setApproveNotes] = useState('');
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [executeDialogOpen, setExecuteDialogOpen] = useState(false);
  const [actionSubmitting, setActionSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const isApprover = auth.user?.role === 'QA_APPROVER';

  const loadApprovals = useCallback(async () => {
    if (!auth.user) {
      setApprovals([]);
      setSelectedDetail(null);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchApprovals({ limit: 200 });
      setApprovals(data);
    } catch (error) {
      setErrorMsg(extractApiError(error, 'Failed to load approval requests.'));
    } finally {
      setLoading(false);
    }
  }, [auth.user]);

  const loadSelectedDetail = useCallback(
    async (approvalId) => {
      if (!auth.user || !approvalId) {
        setSelectedDetail(null);
        return;
      }
      setDetailLoading(true);
      try {
        const record = await fetchApprovalById(approvalId);
        setSelectedDetail(record);
      } catch (error) {
        setErrorMsg(extractApiError(error, `Failed to load approval ${approvalId}.`));
      } finally {
        setDetailLoading(false);
      }
    },
    [auth.user]
  );

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  useEffect(() => {
    if (highlightedId) {
      setSelectedId(highlightedId);
    }
  }, [highlightedId]);

  const filteredApprovals = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return approvals.filter((item) => {
      if (activeTab !== 'ALL' && item.status !== activeTab) {
        return false;
      }
      if (!query) return true;
      return (
        item.approvalId?.toLowerCase().includes(query) ||
        item.batchId?.toLowerCase().includes(query) ||
        item.investigationId?.toLowerCase().includes(query) ||
        item.recommendationTitle?.toLowerCase().includes(query) ||
        item.actionType?.toLowerCase().includes(query)
      );
    });
  }, [approvals, activeTab, searchQuery]);

  useEffect(() => {
    if (approvals.length === 0) {
      setSelectedId('');
      setSelectedDetail(null);
      return;
    }

    if (selectedId && approvals.some((item) => item.approvalId === selectedId)) {
      const target = approvals.find((item) => item.approvalId === selectedId);
      if (highlightedId === selectedId && target && target.status !== activeTab) {
        setActiveTab('ALL');
      }
      loadSelectedDetail(selectedId);
      return;
    }

    const firstMatch = filteredApprovals[0] || approvals[0];
    if (firstMatch) {
      setSelectedId(firstMatch.approvalId);
      loadSelectedDetail(firstMatch.approvalId);
    }
  }, [approvals, filteredApprovals, selectedId, highlightedId, activeTab, loadSelectedDetail]);

  const counts = useMemo(() => {
    const tally = {
      ALL: approvals.length,
      PENDING: 0,
      APPROVED: 0,
      REJECTED: 0,
      EXECUTED: 0,
      EXECUTION_FAILED: 0,
    };
    for (const item of approvals) {
      if (Object.hasOwn(tally, item.status)) {
        tally[item.status] += 1;
      }
    }
    return tally;
  }, [approvals]);

  function handleSelectApproval(approvalId) {
    setSelectedId(approvalId);
    setSearchParams(approvalId ? { id: approvalId } : {});
  }

  async function refreshAfterMutation(approvalId, targetTab) {
    await loadApprovals();
    if (targetTab) {
      setActiveTab(targetTab);
    }
    await loadSelectedDetail(approvalId);
  }

  async function handleConfirmApprove(event) {
    event.preventDefault();
    if (!selectedDetail) return;

    setActionSubmitting(true);
    setModalError('');
    try {
      const updated = await approveApprovalRequest(selectedDetail.approvalId, {
        notes: approveNotes.trim(),
      });
      toast.success(
        `${updated.approvalId} approved. Execution remains separate until explicitly triggered.`
      );
      setApproveDialogOpen(false);
      setApproveNotes('');
      await refreshAfterMutation(updated.approvalId, 'APPROVED');
    } catch (error) {
      setModalError(extractApiError(error, 'Failed to approve request.'));
    } finally {
      setActionSubmitting(false);
    }
  }

  async function handleConfirmReject(event) {
    event.preventDefault();
    if (!selectedDetail) return;
    if (rejectReason.trim().length < 3) {
      setModalError('A clear rejection reason (at least 3 characters) is required.');
      return;
    }

    setActionSubmitting(true);
    setModalError('');
    try {
      const updated = await rejectApprovalRequest(selectedDetail.approvalId, {
        reason: rejectReason.trim(),
      });
      toast.success(`${updated.approvalId} rejected and recorded in audit trail.`);
      setRejectDialogOpen(false);
      setRejectReason('');
      await refreshAfterMutation(updated.approvalId, 'REJECTED');
    } catch (error) {
      setModalError(extractApiError(error, 'Failed to reject request.'));
    } finally {
      setActionSubmitting(false);
    }
  }

  async function handleConfirmExecute() {
    if (!selectedDetail) return;

    setActionSubmitting(true);
    setModalError('');
    try {
      const updated = await executeApprovalRequest(selectedDetail.approvalId, {
        confirmed: true,
      });
      toast.success(
        `${updated.approvalId} executed (${updated.executionResult?.summary || 'synthetic demo completed'}).`
      );
      setExecuteDialogOpen(false);
      await refreshAfterMutation(updated.approvalId, 'EXECUTED');
    } catch (error) {
      const message = extractApiError(error, 'Failed to execute approved action.');
      setModalError(message);
      await refreshAfterMutation(selectedDetail.approvalId);
    } finally {
      setActionSubmitting(false);
    }
  }

  if (auth.loading) {
    return <LoadingState message="Verifying operator session..." />;
  }

  if (!auth.user) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Human-in-the-Loop Approval Center"
          subtitle="Phase 3 • Review AI investigation recommendations and authorize synthetic corrective actions."
        />

        <Panel
          title="Operator Authentication Required"
          description="Approval endpoints enforce cryptographic session verification and RBAC role boundaries."
        >
          <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-border bg-muted/30 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" />
                <span>Sign in with a synthetic operator session to access Approval Center</span>
              </div>
              <p className="max-w-2xl text-muted-foreground">
                Only authenticated sessions verified by the Express backend may view, submit,
                approve, reject, or execute actions. User IDs supplied by frontend payloads are
                never trusted.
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human-in-the-Loop Approval Center"
        subtitle="Phase 3 • Review AI recommendations, record explicit human decisions, and execute permitted synthetic actions separately."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadApprovals}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Queue
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-medium text-muted-foreground">Authenticated Session:</span>
          <span className="font-semibold text-foreground">{auth.user.name}</span>
          <StatusBadge value={auth.user.role} />
          <span className="text-muted-foreground">({auth.user.title})</span>
        </div>
        {!isApprover && (
          <div className="flex items-center gap-2 text-warning-foreground">
            <AlertTriangle className="h-3.5 w-3.5 text-warning" />
            <span>
              Read/submit view only. Sign in as <code className="font-mono">QA_APPROVER</code> to
              approve, reject, or execute.
            </span>
            <Button type="button" variant="outline" size="sm" onClick={() => setSignInOpen(true)}>
              Switch Operator
            </Button>
          </div>
        )}
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="text-xs font-medium text-muted-foreground">Pending Review</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {counts.PENDING}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="text-xs font-medium text-muted-foreground">Approved (Ready)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-info">
            {counts.APPROVED}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="text-xs font-medium text-muted-foreground">Executed Actions</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-success">
            {counts.EXECUTED}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="text-xs font-medium text-muted-foreground">Rejected / Failed</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-destructive">
            {counts.REJECTED + counts.EXECUTION_FAILED}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-5">
          <Panel
            title="Approval Queue"
            description="Persisted approval requests from MongoDB"
            bodyClassName="space-y-4"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by approval ID, batch, or title..."
                className="pl-9 text-xs"
              />
            </div>

            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="grid w-full grid-cols-3 gap-1 sm:grid-cols-6">
                <TabsTrigger value="PENDING" className="text-[11px]">
                  Pending ({counts.PENDING})
                </TabsTrigger>
                <TabsTrigger value="APPROVED" className="text-[11px]">
                  Approved ({counts.APPROVED})
                </TabsTrigger>
                <TabsTrigger value="REJECTED" className="text-[11px]">
                  Rejected ({counts.REJECTED})
                </TabsTrigger>
                <TabsTrigger value="EXECUTED" className="text-[11px]">
                  Executed ({counts.EXECUTED})
                </TabsTrigger>
                <TabsTrigger value="EXECUTION_FAILED" className="text-[11px]">
                  Failed ({counts.EXECUTION_FAILED})
                </TabsTrigger>
                <TabsTrigger value="ALL" className="text-[11px]">
                  All ({counts.ALL})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {loading ? (
              <LoadingState message="Loading approval requests..." />
            ) : filteredApprovals.length === 0 ? (
              <div className="space-y-3">
                <EmptyState
                  title="No approval requests match this view"
                  description="Submit recommendations from an Investigation Report to initiate human approval review."
                />
                <div className="flex justify-center">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/investigation">Go to AI Investigations</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="max-h-[34rem] space-y-2 overflow-y-auto pr-1">
                {filteredApprovals.map((item) => {
                  const isSelected = selectedId === item.approvalId;
                  return (
                    <button
                      key={item.approvalId}
                      type="button"
                      onClick={() => handleSelectApproval(item.approvalId)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-muted/20 hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {item.approvalId}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge value={item.riskLevel} />
                          <StatusBadge value={item.status} />
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs font-medium text-foreground">
                        {item.recommendationTitle}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="font-mono">
                          {item.batchId} • {item.investigationId}
                        </span>
                        <span>{formatDateTime(item.requestedAt)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <div className="xl:col-span-7">
          {detailLoading ? (
            <LoadingState message="Loading approval details..." />
          ) : !selectedDetail ? (
            <EmptyState
              title="Select an Approval Request"
              description="Choose a request from the Approval Queue to inspect its evidence references, recommendation details, decision history, and allowed synthetic actions."
            />
          ) : (
            <div className="space-y-4">
              <Panel
                title={
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono">{selectedDetail.approvalId}</span>
                    <StatusBadge value={selectedDetail.status} />
                    <StatusBadge value={selectedDetail.riskLevel} />
                  </div>
                }
                description={
                  ACTION_LABELS[selectedDetail.actionType] || selectedDetail.actionType
                }
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedDetail.status === 'PENDING' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!isApprover}
                          onClick={() => {
                            setApproveNotes('');
                            setModalError('');
                            setApproveDialogOpen(true);
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={!isApprover}
                          onClick={() => {
                            setRejectReason('');
                            setModalError('');
                            setRejectDialogOpen(true);
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </>
                    )}

                    {selectedDetail.status === 'APPROVED' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isApprover}
                        onClick={() => {
                          setModalError('');
                          setExecuteDialogOpen(true);
                        }}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Execute Approved Action
                      </Button>
                    )}
                  </div>
                }
                bodyClassName="space-y-5 text-xs"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-border bg-muted/25 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Investigation
                    </div>
                    <Link
                      to={`/investigation/${encodeURIComponent(selectedDetail.investigationId)}`}
                      className="mt-1 inline-block font-mono font-semibold text-primary hover:underline"
                    >
                      {selectedDetail.investigationId}
                    </Link>
                  </div>

                  <div className="rounded-lg border border-border bg-muted/25 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Target Batch
                    </div>
                    <Link
                      to={`/batches/${encodeURIComponent(selectedDetail.batchId)}`}
                      className="mt-1 inline-block font-mono font-semibold text-primary hover:underline"
                    >
                      {selectedDetail.batchId}
                    </Link>
                  </div>

                  <div className="rounded-lg border border-border bg-muted/25 p-3">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                      Linked Incident
                    </div>
                    <div className="mt-1 font-mono font-semibold text-foreground">
                      {selectedDetail.incidentId || 'Direct Batch Investigation'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Recommendation &amp; Permitted Action
                    </span>
                    <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground">
                      {selectedDetail.actionType}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-foreground">
                    {selectedDetail.recommendationTitle}
                  </div>
                  {selectedDetail.recommendationDescription && (
                    <p className="leading-relaxed text-muted-foreground">
                      {selectedDetail.recommendationDescription}
                    </p>
                  )}
                  {selectedDetail.actionPayload?.notes && (
                    <p className="mt-1 border-t border-border pt-2 text-[11px] text-muted-foreground">
                      Analyst Notes: {selectedDetail.actionPayload.notes}
                    </p>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Supporting Evidence References ({selectedDetail.evidenceReferences?.length || 0})
                  </div>
                  {selectedDetail.evidenceReferences?.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selectedDetail.evidenceReferences.map((ref) => (
                        <span
                          key={ref}
                          className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-foreground"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-muted-foreground">None attached.</p>
                  )}
                </div>

                {selectedDetail.status === 'REJECTED' && selectedDetail.rejectionReason && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3">
                    <div className="font-semibold text-destructive">Rejection Reason</div>
                    <p className="mt-1 text-foreground">{selectedDetail.rejectionReason}</p>
                  </div>
                )}

                {selectedDetail.decisionNotes && (
                  <div className="rounded-lg border border-info/30 bg-info/10 p-3">
                    <div className="font-semibold text-info">Approver Notes</div>
                    <p className="mt-1 text-foreground">{selectedDetail.decisionNotes}</p>
                  </div>
                )}

                {selectedDetail.executionResult && (
                  <div
                    className={`rounded-lg border p-3.5 ${
                      selectedDetail.executionResult.success
                        ? 'border-success/30 bg-success/10'
                        : 'border-destructive/30 bg-destructive/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {selectedDetail.executionResult.success
                          ? 'Synthetic Action Execution Result'
                          : 'Execution Failure Result'}
                      </span>
                      <span className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[11px]">
                        SYNTHETIC DEMO RECORD ONLY
                      </span>
                    </div>
                    <p className="mt-1.5 text-foreground">
                      {selectedDetail.executionResult.summary}
                    </p>
                    {selectedDetail.executionResult.affectedRecordIds?.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-muted-foreground">Affected IDs:</span>
                        {selectedDetail.executionResult.affectedRecordIds.map((id) => (
                          <span
                            key={id}
                            className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px]"
                          >
                            {id}
                          </span>
                        ))}
                      </div>
                    )}
                    {selectedDetail.executedBy && (
                      <div className="mt-2 text-[11px] text-muted-foreground">
                        Executed by {selectedDetail.executedBy.actorName} (
                        {selectedDetail.executedBy.actorRole}) at{' '}
                        {formatDateTime(selectedDetail.executedAt)}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <History className="h-3.5 w-3.5" />
                    Decision History
                  </div>
                  <div className="space-y-2">
                    {(selectedDetail.decisionHistory || []).map((entry, idx) => (
                      <div
                        key={`${entry.event}-${idx}`}
                        className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-foreground">
                              {entry.event}
                            </span>
                            <StatusBadge value={entry.statusTo} />
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {entry.actorName} ({entry.actorRole})
                            {entry.reason ? ` — ${entry.reason}` : ''}
                          </div>
                        </div>
                        <div className="shrink-0 font-mono text-[11px] text-muted-foreground">
                          {formatDateTime(entry.timestamp)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Panel>
            </div>
          )}
        </div>
      </div>

      {/* Approve Request Dialog */}
      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Approve Request {selectedDetail?.approvalId}</DialogTitle>
            <DialogDescription>
              Approving records your explicit human authorization and moves this request to{' '}
              <code className="font-mono text-foreground">APPROVED</code>. Action execution remains
              a separate step requiring manual confirmation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmApprove} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="approve-notes">Approval Notes (Optional)</Label>
              <Textarea
                id="approve-notes"
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                rows={3}
                placeholder="Optional authorization rationale for the compliance audit log..."
                className="text-xs"
              />
            </div>
            {modalError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {modalError}
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setApproveDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={actionSubmitting}>
                {actionSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Approving...
                  </>
                ) : (
                  'Confirm Human Approval'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reject Request Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject Request {selectedDetail?.approvalId}</DialogTitle>
            <DialogDescription>
              A mandatory written rejection reason is required and will be logged immutably for
              governance review.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmReject} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reject-reason">Rejection Reason (Required)</Label>
              <Textarea
                id="reject-reason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                placeholder="State why this recommendation is rejected (e.g., awaiting lab COA re-upload)..."
                className="text-xs"
                required
              />
            </div>
            {modalError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {modalError}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRejectDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={actionSubmitting}>
                {actionSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Rejecting...
                  </>
                ) : (
                  'Reject Request'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Execute Approved Synthetic Action Confirmation */}
      <AlertDialog open={executeDialogOpen} onOpenChange={setExecuteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Execute Approved Action ({selectedDetail?.approvalId})
            </AlertDialogTitle>
            <AlertDialogDescription>
              You are about to execute{' '}
              <code className="font-mono text-foreground">{selectedDetail?.actionType}</code> on
              synthetic batch{' '}
              <code className="font-mono text-foreground">{selectedDetail?.batchId}</code>. This
              writes synthetic demo state updates to MongoDB only — no external communications or
              real-world actions will occur. Execution can only happen once.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {modalError && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {modalError}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionSubmitting}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              onClick={handleConfirmExecute}
              disabled={actionSubmitting}
            >
              {actionSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Executing...
                </>
              ) : (
                'Confirm & Execute Synthetic Action'
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
