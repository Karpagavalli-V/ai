import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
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
import { useApiQuery } from '../hooks/useApiQuery.js';
import { extractApiError } from '../services/apiClient.js';
import { formatDateTime } from '../services/formatters.js';
import {
  fetchBatches,
  fetchHealth,
  fetchIncidents,
  fetchInvestigationById,
  fetchInvestigations,
  resumeInvestigation,
  startInvestigation,
} from '../services/recallService.js';

export function InvestigationPage() {
  const { id: routeInvestigationId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialIncidentParam = searchParams.get('incidentId') || '';
  const initialBatchParam = searchParams.get('batchId') || '';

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

  const [running, setRunning] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [resumeInstruction, setResumeInstruction] = useState('');
  const [actionError, setActionError] = useState('');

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

    try {
      const payload = {
        ...(targetMode === 'incident'
          ? { incidentId: selectedIncidentId }
          : { batchId: selectedBatchId }),
        ...(userRequest.trim() ? { userRequest: userRequest.trim() } : {}),
        ...(selectedModel !== '__DEFAULT__' ? { model: selectedModel } : {}),
        maxIterations: Number(maxIterations),
      };

      const created = await startInvestigation(payload);
      toast.success(`Investigation ${created.investigationId} finished (${created.agentStatus})`);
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

    try {
      const updated = await resumeInvestigation(activeId, {
        instruction: resumeInstruction.trim(),
        additionalIterations: 4,
      });
      toast.success(`Investigation ${updated.investigationId} resumed`);
      setResumeInstruction('');
      await Promise.all([refetchDetail(), refetchCatalog()]);
    } catch (err) {
      setActionError(extractApiError(err, 'Failed to resume investigation'));
    } finally {
      setResuming(false);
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
            <Link to="/approvals">Approval Center (Phase 3)</Link>
          </Button>
        }
      />

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-4">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <Bot className="h-4 w-4 text-primary" />
                <span>New Agent Investigation</span>
              </span>
            }
          >
            <form onSubmit={handleStartInvestigation} className="space-y-4">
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

              <Button
                type="submit"
                disabled={
                  running ||
                  (targetMode === 'incident' ? !selectedIncidentId : !selectedBatchId.trim())
                }
                className="w-full"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Running Autonomous Agent...
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Start Investigation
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
                        <span>{inv.toolCalls?.length || 0} tools</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatDateTime(inv.startedAt || inv.createdAt)}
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
                    placeholder="Optional follow-up instruction to resume or re-check specific records..."
                    className="flex-1 text-xs"
                  />
                  <Button type="submit" variant="outline" size="sm" disabled={resuming}>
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
                  <InvestigationReportView report={activeInvestigation.finalReport} />
                </TabsContent>

                <TabsContent value="tools">
                  <ToolCallsTrace toolCalls={activeInvestigation.toolCalls || []} />
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
