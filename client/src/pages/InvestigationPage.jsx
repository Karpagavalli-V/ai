import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Loader2,
  Play,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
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
  const [selectedModel, setSelectedModel] = useState('');
  const [maxIterations, setMaxIterations] = useState(8);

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
        ...(selectedModel ? { model: selectedModel } : {}),
        maxIterations: Number(maxIterations),
      };

      const created = await startInvestigation(payload);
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
      await resumeInvestigation(activeId, {
        instruction: resumeInstruction.trim(),
        additionalIterations: 4,
      });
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
        title="Autonomous AI Investigation Engine"
        subtitle="Select an incident or batch to launch the RecallPilot AI agent. The agent dynamically selects MongoDB tools, traces evidence, and produces a grounded JSON report."
      />

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Sidebar: Launch Form + Investigation History */}
        <div className="space-y-6 lg:col-span-4">
          <form
            onSubmit={handleStartInvestigation}
            className="space-y-4 rounded-lg border border-slate-200 bg-white p-4"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
              <Bot className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">New Agent Investigation</h2>
            </div>

            <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTargetMode('incident')}
                className={`rounded py-1.5 ${
                  targetMode === 'incident'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Incident
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('batch')}
                className={`rounded py-1.5 ${
                  targetMode === 'batch'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Batch
              </button>
            </div>

            {targetMode === 'incident' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Select Incident
                </label>
                <select
                  required
                  value={selectedIncidentId}
                  onChange={(e) => setSelectedIncidentId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {incidents.map((inc) => (
                    <option key={inc.incidentId} value={inc.incidentId}>
                      {inc.incidentId} — {inc.batchId} ({inc.severity}: {inc.incidentType})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Select or Enter Batch ID
                </label>
                <select
                  value={
                    batches.some((b) => b.batchId === selectedBatchId)
                      ? selectedBatchId
                      : '__CUSTOM__'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__CUSTOM__') {
                      setSelectedBatchId(e.target.value);
                    }
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {batches.map((b) => (
                    <option key={b.batchId} value={b.batchId}>
                      {b.batchId} — {b.product?.productName || b.productId}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Custom / Unregistered Batch ID...</option>
                </select>
                <input
                  type="text"
                  required
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  placeholder="e.g. HNY-2026-104"
                  className="mt-2 w-full rounded-md border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Operator Instructions (Optional)
              </label>
              <textarea
                rows={2}
                value={userRequest}
                onChange={(e) => setUserRequest(e.target.value)}
                placeholder="e.g. Verify all quality certificates and reconcile shipment quantities."
                className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Agent Model</label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  <option value="">
                    Server Default ({catalog?.configuredModel || 'env OPENAI_MODEL'})
                  </option>
                  <option value="recursive/flint-v1.1:free">
                    recursive/flint-v1.1:free (Free)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Max Iterations
                </label>
                <select
                  value={maxIterations}
                  onChange={(e) => setMaxIterations(Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {[3, 5, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} iterations
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={running}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {running ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Running Autonomous Agent...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Start Investigation
                </>
              )}
            </button>
          </form>

          {/* Past Investigations */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Persisted Runs ({investigations.length})
              </h2>
            </div>

            {investigations.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                No investigations executed yet.
              </div>
            ) : (
              <div className="max-h-[420px] divide-y divide-slate-200 overflow-y-auto">
                {investigations.map((inv) => {
                  const isSelected = inv.investigationId === activeId;
                  return (
                    <button
                      key={inv.investigationId}
                      type="button"
                      onClick={() => {
                        setActiveId(inv.investigationId);
                        navigate(`/investigation/${encodeURIComponent(inv.investigationId)}`);
                      }}
                      className={`block w-full px-4 py-3 text-left transition-colors ${
                        isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {inv.investigationId}
                        </span>
                        <StatusBadge value={inv.agentStatus} />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs text-slate-600">
                        <span className="font-mono">{inv.batchId}</span>
                        <span>{inv.toolCalls?.length || 0} tools</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {formatDateTime(inv.startedAt || inv.createdAt)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Main Workspace: Active Investigation Result */}
        <div className="lg:col-span-8">
          {!activeId && (
            <EmptyState
              title="Select or start an investigation"
              description="Choose an incident or batch on the left to execute the RecallPilot AI investigation loop."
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
              {/* Investigation Header */}
              <div className="rounded-lg border border-slate-200 bg-white p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-lg font-semibold text-slate-900">
                        {activeInvestigation.investigationId}
                      </h2>
                      <StatusBadge value={activeInvestigation.agentStatus} />
                      {activeInvestigation.incidentId && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700">
                          {activeInvestigation.incidentId}
                        </span>
                      )}
                      <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-700">
                        {activeInvestigation.batchId}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      {activeInvestigation.userRequest}
                    </p>
                  </div>

                  <div className="shrink-0 text-xs text-slate-500 sm:text-right">
                    <div>
                      Model: <span className="font-mono text-slate-800">{activeInvestigation.model}</span>
                    </div>
                    <div>
                      Iterations:{' '}
                      <span className="font-mono text-slate-800">
                        {activeInvestigation.iterationCount}/{activeInvestigation.maxIterations}
                      </span>
                    </div>
                    <div>Started: {formatDateTime(activeInvestigation.startedAt)}</div>
                  </div>
                </div>

                {activeInvestigation.stoppingReason && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <span>
                      Stopping Reason:{' '}
                      <span className="font-mono font-medium text-slate-800">
                        {activeInvestigation.stoppingReason}
                      </span>
                    </span>
                    <span>
                      Tools Used:{' '}
                      <span className="font-mono text-slate-800">
                        {(activeInvestigation.selectedTools || []).join(', ') || 'None'}
                      </span>
                    </span>
                  </div>
                )}

                {activeInvestigation.errors?.length > 0 && (
                  <div className="mt-3 space-y-1 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                    <div className="font-semibold">Execution Errors Logged</div>
                    {activeInvestigation.errors.map((err, idx) => (
                      <div key={idx} className="font-mono text-[11px]">
                        [{err.stage}] {err.code}: {err.message}
                      </div>
                    ))}
                  </div>
                )}

                {/* Resume Investigation Control */}
                <form
                  onSubmit={handleResumeInvestigation}
                  className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-3 sm:flex-row"
                >
                  <input
                    type="text"
                    value={resumeInstruction}
                    onChange={(e) => setResumeInstruction(e.target.value)}
                    placeholder="Optional follow-up instruction to resume or re-check specific records..."
                    className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={resuming}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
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
                  </button>
                </form>
              </div>

              {/* Tabs: Report vs Tool Calls */}
              <div className="flex items-center gap-2 border-b border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveTab('report')}
                  className={`border-b-2 px-3 py-2 text-xs font-semibold ${
                    activeTab === 'report'
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Investigation Report
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('tools')}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                    activeTab === 'tools'
                      ? 'border-slate-900 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" />
                  Tool Calls & Raw Outputs ({activeInvestigation.toolCalls?.length || 0})
                </button>
              </div>

              {activeTab === 'report' ? (
                <InvestigationReportView report={activeInvestigation.finalReport} />
              ) : (
                <ToolCallsTrace toolCalls={activeInvestigation.toolCalls || []} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
