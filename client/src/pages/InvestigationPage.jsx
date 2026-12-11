import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  FileCheck2,
  Loader2,
  Play,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Panel,
} from '../components/common/UiStates.jsx';
import { InvestigationReportView } from '../components/investigation/InvestigationReportView.jsx';
import { ToolCallsTrace } from '../components/investigation/ToolCallsTrace.jsx';
import { SubmitApprovalDialog } from '../components/approval/SubmitApprovalDialog.jsx';
import { useAppContext } from '../context/AppContext.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { extractApiError } from '../services/apiClient.js';
import { formatDateTime } from '../services/formatters.js';
import {
  fetchApprovals,
  fetchBatches,
  fetchHealth,
  fetchIncidents,
  fetchInvestigationById,
  fetchInvestigations,
  resumeInvestigation,
  startInvestigation,
} from '../services/recallService.js';

function isOfflineDeterministicRun(inv) {
  if (!inv) return false;
  return (
    inv.executionMode === 'deterministic' ||
    String(inv.stoppingReason || '').startsWith('DETERMINISTIC_') ||
    inv.model === 'deterministic-offline' ||
    (inv.finalReport?.limitations || []).some((item) =>
      /deterministic evidence synthesis/i.test(String(item))
    )
  );
}

function hasOpenRouterQuotaError(inv) {
  return (inv?.errors || []).some(
    (err) =>
      err?.code === 'OPENAI_RATE_LIMITED' ||
      /429|free-models-per-day|rate limit exceeded/i.test(String(err?.message || ''))
  );
}

export function InvestigationPage() {
  const { auth } = useAppContext();
  const { id: routeInvestigationId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const initialIncidentParam = searchParams.get('incidentId') || '';
  const initialBatchParam = searchParams.get('batchId') || '';

  const [launchMode, setLaunchMode] = useState('agent');
  const [targetMode, setTargetMode] = useState(
    initialBatchParam && !initialIncidentParam ? 'batch' : 'incident'
  );
  const [selectedIncidentId, setSelectedIncidentId] = useState(initialIncidentParam);
  const [selectedBatchId, setSelectedBatchId] = useState(initialBatchParam);
  const [userRequest, setUserRequest] = useState('');
  const [selectedModel, setSelectedModel] = useState('__DEFAULT__');
  const [maxIterations, setMaxIterations] = useState('8');

  const [activeId, setActiveId] = useState(routeInvestigationId || '');
  const [activeTab, setActiveTab] = useState('report');
  const [approvalDialogOpen, setApprovalDialogOpen] = useState(false);
  const [selectedRecommendation, setSelectedRecommendation] = useState(null);
  const [selectedRecommendationIndex, setSelectedRecommendationIndex] = useState(null);

  const [running, setRunning] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [synthesizingDeterministic, setSynthesizingDeterministic] = useState(false);
  const [resumeInstruction, setResumeInstruction] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const {
    data: catalog,
    loading: catalogLoading,
    error: catalogError,
    refetch: refetchCatalog,
  } = useApiQuery(async () => {
    const [incidents, batches, investigations, health] = await Promise.all([
      fetchIncidents(),
      fetchBatches(),
      fetchInvestigations(),
      fetchHealth().catch(() => null),
    ]);
    return {
      incidents,
      batches,
      investigations,
      configuredModel: health?.agent?.model || 'recursive/flint-v1.1:free',
    };
  }, []);

  const {
    data: activeInvestigation,
    loading: detailLoading,
    error: detailError,
    refetch: refetchDetail,
  } = useApiQuery(async () => {
    if (!activeId) return null;
    return fetchInvestigationById(activeId);
  }, [activeId]);

  const {
    data: investigationApprovals,
    refetch: refetchApprovals,
  } = useApiQuery(async () => {
    if (!activeId || !auth.user) return [];
    return fetchApprovals({ investigationId: activeId }).catch(() => []);
  }, [activeId, auth.user?.actorId]);

  useEffect(() => {
    if (routeInvestigationId) {
      setActiveId(routeInvestigationId);
    }
  }, [routeInvestigationId]);

  useEffect(() => {
    const paramIncidentId = searchParams.get('incidentId') || '';
    const paramBatchId = searchParams.get('batchId') || '';
    if (paramIncidentId) {
      setTargetMode('incident');
      setSelectedIncidentId(paramIncidentId);
    } else if (paramBatchId) {
      setTargetMode('batch');
      setSelectedBatchId(paramBatchId);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!catalog) return;
    if (!selectedIncidentId && catalog.incidents.length > 0) {
      const demo = catalog.incidents.find((i) => i.batchId === 'HNY-2026-104');
      setSelectedIncidentId((demo || catalog.incidents[0]).incidentId);
    }
    if (!selectedBatchId && catalog.batches.length > 0) {
      const demoBatch = catalog.batches.find((b) => b.batchId === 'HNY-2026-104');
      setSelectedBatchId((demoBatch || catalog.batches[0]).batchId);
    }
    if (!activeId && !routeInvestigationId && catalog.investigations.length > 0) {
      setActiveId(catalog.investigations[0].investigationId);
    }
  }, [catalog, selectedIncidentId, selectedBatchId, activeId, routeInvestigationId]);

  async function handleStartInvestigation(event) {
    event.preventDefault();
    setRunning(true);
    setActionError('');
    setActionSuccess('');

    try {
      const payload = {
        mode: launchMode,
        ...(targetMode === 'incident'
          ? { incidentId: selectedIncidentId }
          : { batchId: selectedBatchId }),
        ...(userRequest.trim() ? { userRequest: userRequest.trim() } : {}),
        ...(launchMode === 'agent' && selectedModel !== '__DEFAULT__'
          ? { model: selectedModel }
          : {}),
        ...(launchMode === 'agent' ? { maxIterations: Number(maxIterations) } : {}),
      };

      const created = await startInvestigation(payload);
      if (hasOpenRouterQuotaError(created)) {
        const quotaMsg =
          'OpenRouter AI quota is exhausted (HTTP 429). Use Offline Deterministic mode below to collect MongoDB evidence and generate a full report with 0 AI calls.';
        setActionError(quotaMsg);
        toast.warning('OpenRouter quota reached (HTTP 429) — offline mode recommended.');
      } else if (created.agentStatus === 'FAILED' || created.agentStatus === 'TIMED_OUT') {
        toast.warning(`Investigation ${created.investigationId} ended with status ${created.agentStatus}`);
      } else if (launchMode === 'deterministic') {
        const msg = `Offline investigation ${created.investigationId} completed (${created.agentStatus}) using MongoDB records with no AI calls.`;
        setActionSuccess(msg);
        toast.success(msg);
      } else {
        toast.success(`Investigation ${created.investigationId} finished (${created.agentStatus})`);
      }
      setActiveId(created.investigationId);
      setActiveTab('report');
      navigate(`/investigation/${encodeURIComponent(created.investigationId)}`);
      await refetchCatalog();
    } catch (err) {
      setActionError(extractApiError(err, 'Failed to start investigation'));
    } finally {
      setRunning(false);
    }
  }

  async function handleResumeInvestigation(event) {
    event.preventDefault();
    if (!activeId) return;
    setResuming(true);
    setActionError('');
    setActionSuccess('');

    try {
      const updated = await resumeInvestigation(activeId, {
        instruction: resumeInstruction.trim(),
        additionalIterations: 4,
      });
      const msg = `Investigation ${updated.investigationId} resumed (${updated.agentStatus})`;
      setActionSuccess(msg);
      toast.success(msg);
      setResumeInstruction('');
      await Promise.all([refetchDetail(), refetchCatalog()]);
    } catch (err) {
      setActionError(extractApiError(err, 'Failed to resume investigation'));
    } finally {
      setResuming(false);
    }
  }

  async function handleGenerateDeterministicReport() {
    if (!activeId) return;
    setSynthesizingDeterministic(true);
    setActionError('');
    setActionSuccess('');

    try {
      const updated = await resumeInvestigation(activeId, {
        mode: 'deterministic',
      });
      const msg = `Offline deterministic report generated for ${updated.investigationId} (${updated.agentStatus}) from MongoDB records with 0 AI calls.`;
      setActionSuccess(msg);
      toast.success(msg);
      setActiveTab('report');
      await Promise.all([refetchDetail(), refetchCatalog()]);
    } catch (err) {
      setActionError(extractApiError(err, 'Failed to generate offline evidence report'));
    } finally {
      setSynthesizingDeterministic(false);
    }
  }

  if (catalogLoading) {
    return <LoadingState message="Loading incidents, batches, and investigation history..." />;
  }

  if (catalogError) {
    return <ErrorBanner message={catalogError} onRetry={refetchCatalog} />;
  }

  const incidents = catalog?.incidents || [];
  const batches = catalog?.batches || [];
  const investigations = catalog?.investigations || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Autonomous AI Investigation"
        description="Launch the single central RecallPilot AI agent. It dynamically queries MongoDB tools, inspects document evidence, and outputs a grounded investigation report."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/approvals">Approval Center</Link>
          </Button>
        }
      />

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-start gap-2.5 rounded-xl border border-success/30 bg-success/10 p-4 text-xs text-foreground">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <span>{actionSuccess}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-4">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                {launchMode === 'deterministic' ? (
                  <Database className="h-4 w-4 text-[#0B1F3A]" />
                ) : (
                  <Bot className="h-4 w-4 text-primary" />
                )}
                <span>New Investigation</span>
              </span>
            }
          >
            <form onSubmit={handleStartInvestigation} className="space-y-4">
              <div className="space-y-1.5">
                <Label className="text-xs">Investigation Mode</Label>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setLaunchMode('agent')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
                      launchMode === 'agent'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Bot className="h-3.5 w-3.5" />
                    <span>AI Agent</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLaunchMode('deterministic')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 transition-colors ${
                      launchMode === 'deterministic'
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Offline Mode</span>
                  </button>
                </div>
                {launchMode === 'deterministic' && (
                  <p className="rounded-lg border border-[#0B1F3A]/15 bg-[#0B1F3A]/5 px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
                    Executes MongoDB investigation tools directly and builds a complete 16-field
                    evidence report with <strong className="font-semibold">0 OpenRouter AI calls</strong>.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setTargetMode('incident')}
                  className={`rounded-md py-1.5 transition-colors ${
                    targetMode === 'incident'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  By Incident
                </button>
                <button
                  type="button"
                  onClick={() => setTargetMode('batch')}
                  className={`rounded-md py-1.5 transition-colors ${
                    targetMode === 'batch'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  By Batch
                </button>
              </div>

              {targetMode === 'incident' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="inv-incident" className="text-xs">
                    Select Incident
                  </Label>
                  <Select value={selectedIncidentId} onValueChange={setSelectedIncidentId}>
                    <SelectTrigger id="inv-incident" className="text-xs">
                      <SelectValue placeholder="Choose incident..." />
                    </SelectTrigger>
                    <SelectContent>
                      {incidents.map((inc) => (
                        <SelectItem key={inc.incidentId} value={inc.incidentId} className="text-xs">
                          {inc.incidentId} — {inc.batchId} ({inc.severity}: {inc.incidentType})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="inv-batch" className="text-xs">
                    Select or Enter Batch ID
                  </Label>
                  <Select
                    value={
                      batches.some((b) => b.batchId === selectedBatchId)
                        ? selectedBatchId
                        : '__CUSTOM__'
                    }
                    onValueChange={(value) => {
                      if (value !== '__CUSTOM__') {
                        setSelectedBatchId(value);
                      }
                    }}
                  >
                    <SelectTrigger id="inv-batch" className="text-xs">
                      <SelectValue placeholder="Choose batch..." />
                    </SelectTrigger>
                    <SelectContent>
                      {batches.map((b) => (
                        <SelectItem key={b.batchId} value={b.batchId} className="text-xs">
                          {b.batchId} — {b.product?.productName || b.productId}
                        </SelectItem>
                      ))}
                      <SelectItem value="__CUSTOM__" className="text-xs">
                        Custom / Unregistered Batch ID...
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="text"
                    required
                    value={selectedBatchId}
                    onChange={(e) => setSelectedBatchId(e.target.value)}
                    placeholder="e.g. HNY-2026-104"
                    className="font-mono text-xs"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="inv-instructions" className="text-xs">
                  Operator Instructions (Optional)
                </Label>
                <Textarea
                  id="inv-instructions"
                  rows={2}
                  value={userRequest}
                  onChange={(e) => setUserRequest(e.target.value)}
                  placeholder="e.g. Verify all quality certificates and reconcile shipment quantities."
                  className="text-xs"
                />
              </div>

              {launchMode === 'agent' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="inv-model" className="text-xs">
                      Agent Model
                    </Label>
                    <Select value={selectedModel} onValueChange={setSelectedModel}>
                      <SelectTrigger id="inv-model" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__DEFAULT__" className="text-xs">
                          Server Default ({catalog?.configuredModel || 'env OPENAI_MODEL'})
                        </SelectItem>
                        <SelectItem value="recursive/flint-v1.1:free" className="text-xs">
                          recursive/flint-v1.1:free (Free)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="inv-iters" className="text-xs">
                      Max Iterations
                    </Label>
                    <Select value={maxIterations} onValueChange={setMaxIterations}>
                      <SelectTrigger id="inv-iters" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[3, 5, 8, 10, 12].map((n) => (
                          <SelectItem key={n} value={String(n)} className="text-xs">
                            {n} iterations
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={
                  running ||
                  (targetMode === 'incident' ? !selectedIncidentId : !selectedBatchId.trim())
                }
                className={`w-full ${
                  launchMode === 'deterministic' ? 'bg-[#0B1F3A] text-white hover:bg-[#132E56]' : ''
                }`}
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {launchMode === 'deterministic'
                      ? 'Running Offline Investigation...'
                      : 'Running Autonomous Agent...'}
                  </>
                ) : (
                  <>
                    {launchMode === 'deterministic' ? (
                      <FileCheck2 className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    {launchMode === 'deterministic'
                      ? 'Run Offline Investigation (No AI Calls)'
                      : 'Start Investigation'}
                  </>
                )}
              </Button>
            </form>
          </Panel>

          <Panel
            title={`Persisted Runs (${investigations.length})`}
            bodyClassName="p-0"
          >
            {investigations.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted-foreground">
                No investigations executed yet.
              </div>
            ) : (
              <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
                {investigations.map((inv) => {
                  const isSelected = inv.investigationId === activeId;
                  return (
                    <button
                      key={inv.investigationId}
                      type="button"
                      onClick={() => {
                        setActionError('');
                        setActionSuccess('');
                        setActiveId(inv.investigationId);
                        navigate(`/investigation/${encodeURIComponent(inv.investigationId)}`);
                      }}
                      className={`block w-full px-4 py-3 text-left transition-colors ${
                        isSelected ? 'bg-accent' : 'hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {inv.investigationId}
                        </span>
                        <StatusBadge value={inv.agentStatus} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                        <span className="font-mono">{inv.batchId}</span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                              isOfflineDeterministicRun(inv)
                                ? 'bg-[#0B1F3A]/10 text-[#0B1F3A]'
                                : 'bg-info/10 text-info'
                            }`}
                          >
                            {isOfflineDeterministicRun(inv) ? 'Offline' : 'AI Agent'}
                          </span>
                          <span>{inv.toolCalls?.length || 0} tools</span>
                        </div>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{formatDateTime(inv.startedAt || inv.createdAt)}</span>
                        {inv.humanDecisionStatus && inv.humanDecisionStatus !== 'NOT_SUBMITTED' && (
                          <StatusBadge
                            value={inv.humanDecisionStatus}
                            className="px-1.5 py-0 text-[10px]"
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <div className="lg:col-span-8">
          {!activeId && (
            <EmptyState
              title="Select or start an investigation"
              hint="Choose an incident or batch on the left to execute the RecallPilot AI investigation loop."
            />
          )}

          {activeId && detailLoading && (
            <LoadingState message={`Loading investigation ${activeId}...`} />
          )}

          {activeId && detailError && (
            <ErrorBanner message={detailError} onRetry={refetchDetail} />
          )}

          {activeId && !detailLoading && !detailError && activeInvestigation && (
            <div className="space-y-5">
              <Panel>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-lg font-semibold text-foreground">
                        {activeInvestigation.investigationId}
                      </h2>
                      <StatusBadge value={activeInvestigation.agentStatus} />
                      <StatusBadge
                        value={activeInvestigation.humanDecisionStatus || 'NOT_SUBMITTED'}
                      />
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          isOfflineDeterministicRun(activeInvestigation)
                            ? 'border-[#0B1F3A]/20 bg-[#0B1F3A]/10 text-[#0B1F3A]'
                            : 'border-info/30 bg-info/10 text-info'
                        }`}
                      >
                        {isOfflineDeterministicRun(activeInvestigation) ? (
                          <>
                            <Database className="h-3 w-3" />
                            Offline Deterministic Mode
                          </>
                        ) : (
                          <>
                            <Bot className="h-3 w-3" />
                            AI Agent Mode
                          </>
                        )}
                      </span>
                      {activeInvestigation.incidentId && (
                        <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs text-foreground">
                          {activeInvestigation.incidentId}
                        </span>
                      )}
                      <Link
                        to={`/batches/${encodeURIComponent(activeInvestigation.batchId)}`}
                        className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs text-primary hover:underline"
                      >
                        {activeInvestigation.batchId}
                      </Link>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {activeInvestigation.userRequest}
                    </p>
                  </div>

                  <div className="shrink-0 space-y-0.5 text-xs text-muted-foreground sm:text-right">
                    <div>
                      Model:{' '}
                      <span className="font-mono text-foreground">{activeInvestigation.model}</span>
                    </div>
                    <div>
                      Iterations:{' '}
                      <span className="font-mono text-foreground">
                        {activeInvestigation.iterationCount}/{activeInvestigation.maxIterations}
                      </span>
                    </div>
                    <div>Started: {formatDateTime(activeInvestigation.startedAt)}</div>
                  </div>
                </div>

                {activeInvestigation.stoppingReason && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                    <span>
                      Stopping Reason:{' '}
                      <span className="font-mono font-medium text-foreground">
                        {activeInvestigation.stoppingReason}
                      </span>
                    </span>
                    <span>
                      Tools Used:{' '}
                      <span className="font-mono text-foreground">
                        {(activeInvestigation.selectedTools || []).join(', ') || 'None'}
                      </span>
                    </span>
                  </div>
                )}

                {activeInvestigation.humanDecisionStatus &&
                  activeInvestigation.humanDecisionStatus !== 'NOT_SUBMITTED' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <span>Human Decision:</span>
                        <StatusBadge value={activeInvestigation.humanDecisionStatus} />
                        {activeInvestigation.latestApprovalId && (
                          <Link
                            to={`/approvals?id=${encodeURIComponent(activeInvestigation.latestApprovalId)}`}
                            className="font-mono font-medium text-primary hover:underline"
                          >
                            {activeInvestigation.latestApprovalId}
                          </Link>
                        )}
                      </span>
                      {activeInvestigation.humanDecisionBy?.actorName && (
                        <span>
                          Decision Maker:{' '}
                          <span className="font-medium text-foreground">
                            {activeInvestigation.humanDecisionBy.actorName} (
                            {activeInvestigation.humanDecisionBy.actorRole})
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                {hasOpenRouterQuotaError(activeInvestigation) &&
                  !isOfflineDeterministicRun(activeInvestigation) && (
                    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-warning/50 bg-warning/15 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          <AlertTriangle className="h-4 w-4 text-warning-foreground" />
                          <span>OpenRouter AI Quota Exhausted (HTTP 429)</span>
                        </div>
                        <p className="leading-relaxed text-muted-foreground">
                          The configured free model reached its daily or rate limit before finishing AI
                          reasoning. Avoid repeatedly retrying AI Agent mode; run the Offline
                          Deterministic mode below to collect MongoDB evidence and generate the
                          report at ₹0 cost with 0 API calls.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleGenerateDeterministicReport}
                        disabled={resuming || synthesizingDeterministic || running}
                        className="shrink-0 bg-[#0B1F3A] text-white hover:bg-[#132E56]"
                      >
                        {synthesizingDeterministic ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Generating Offline...
                          </>
                        ) : (
                          <>
                            <FileCheck2 className="h-3.5 w-3.5" />
                            Generate Offline Report
                          </>
                        )}
                      </Button>
                    </div>
                  )}

                {activeInvestigation.errors?.length > 0 && (
                  <div className="mt-3 space-y-1 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                    <div className="font-semibold">Execution Errors Logged</div>
                    {activeInvestigation.errors.map((err, idx) => (
                      <div key={idx} className="font-mono text-[11px]">
                        [{err.stage}] {err.code}: {err.message}
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleResumeInvestigation}
                  className="mt-4 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row"
                >
                  <Input
                    type="text"
                    value={resumeInstruction}
                    onChange={(e) => setResumeInstruction(e.target.value)}
                    placeholder="Optional follow-up instruction to resume with the AI agent..."
                    className="flex-1 text-xs"
                  />
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    disabled={resuming || synthesizingDeterministic || running}
                  >
                    {resuming ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Resuming...
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" />
                        Resume Investigation
                      </>
                    )}
                  </Button>
                </form>

                <div className="mt-3 flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      Offline Deterministic Mode (MongoDB-Only)
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      {(activeInvestigation.toolCalls || []).some((c) => c.status === 'SUCCESS')
                        ? 'Preserves collected tool outputs, queries any missing MongoDB tools, and synthesizes the full report offline with 0 OpenRouter calls.'
                        : 'No tool calls ran yet — collects incident, product, batch, journey, shipment, and document evidence directly from MongoDB and builds the report with 0 OpenRouter calls.'}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleGenerateDeterministicReport}
                    disabled={resuming || synthesizingDeterministic || running}
                    className="shrink-0"
                  >
                    {synthesizingDeterministic ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating Report...
                      </>
                    ) : (
                      <>
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Generate Evidence Report (No AI Calls)
                      </>
                    )}
                  </Button>
                </div>
              </Panel>

              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList>
                  <TabsTrigger value="report">Investigation Report</TabsTrigger>
                  <TabsTrigger value="tools" className="gap-1.5">
                    <Wrench className="h-3.5 w-3.5" />
                    Tool Calls & Raw Outputs ({activeInvestigation.toolCalls?.length || 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="report">
                  <InvestigationReportView
                    report={activeInvestigation.finalReport}
                    executionMode={
                      isOfflineDeterministicRun(activeInvestigation) ? 'deterministic' : 'agent'
                    }
                    existingApprovals={investigationApprovals || []}
                    currentUser={auth.user}
                    onRequestSignIn={() => navigate('/login', { state: { from: location } })}
                    onSubmitApproval={(rec, idx) => {
                      setSelectedRecommendation(rec);
                      setSelectedRecommendationIndex(idx);
                      setApprovalDialogOpen(true);
                    }}
                  />
                </TabsContent>

                <TabsContent value="tools">
                  <ToolCallsTrace toolCalls={activeInvestigation.toolCalls || []} />
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      </div>

      <SubmitApprovalDialog
        open={approvalDialogOpen}
        onOpenChange={setApprovalDialogOpen}
        investigation={activeInvestigation}
        recommendation={selectedRecommendation}
        recommendationIndex={selectedRecommendationIndex}
        onSubmitted={() =>
          Promise.all([refetchApprovals(), refetchDetail(), refetchCatalog()])
        }
      />
    </div>
  );
}
