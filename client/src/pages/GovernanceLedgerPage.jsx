import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import {
  downloadGovernanceTabCsv,
  fetchGovernanceWorkbook,
  syncGovernanceWebhook,
} from '../services/recallService.js';

const STATUS_BADGE_HEADERS = new Set([
  'Current Status',
  'Severity',
  'Status',
  'Agent Status',
  'Human Decision Status',
  'Risk Level',
  'Outcome',
  'Verification Status',
]);

const ID_HEADERS = new Set([
  'Product ID',
  'Batch ID',
  'Incident ID',
  'Investigation ID',
  'Approval ID',
  'Audit ID',
  'Document ID',
  'Event ID',
  'GTIN',
  'Latest Approval ID',
  'Reference ID',
  'Target ID',
]);

function renderCellValue(header, value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (!text) {
    return <span className="text-muted-foreground/60">—</span>;
  }

  if (STATUS_BADGE_HEADERS.has(header)) {
    return <StatusBadge value={text} />;
  }

  if (header === 'Batch ID' && text !== '—') {
    return (
      <Link
        to={`/batches/${encodeURIComponent(text)}`}
        className="font-mono text-xs font-semibold text-primary hover:underline"
      >
        {text}
      </Link>
    );
  }

  if (header === 'Investigation ID' && text.startsWith('INVG-')) {
    return (
      <Link
        to={`/investigation/${encodeURIComponent(text)}`}
        className="font-mono text-xs font-semibold text-primary hover:underline"
      >
        {text}
      </Link>
    );
  }

  if (header === 'Approval ID' && text.startsWith('APR-')) {
    return (
      <Link
        to={`/approvals?id=${encodeURIComponent(text)}`}
        className="font-mono text-xs font-semibold text-primary hover:underline"
      >
        {text}
      </Link>
    );
  }

  if (ID_HEADERS.has(header)) {
    return <span className="font-mono text-xs text-foreground">{text}</span>;
  }

  if (header === 'Execution Mode') {
    return (
      <span className="inline-flex rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] uppercase text-foreground">
        {text}
      </span>
    );
  }

  return (
    <span className="block max-w-[360px] truncate text-xs text-foreground" title={text}>
      {text}
    </span>
  );
}

export function GovernanceLedgerPage() {
  const { auth, setSignInOpen } = useAppContext();
  const [workbook, setWorkbook] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [syncingWebhook, setSyncingWebhook] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTabName, setActiveTabName] = useState('Overview');
  const [searchQuery, setSearchQuery] = useState('');

  const canPushWebhook =
    auth.user?.role === 'QA_APPROVER' || auth.user?.role === 'QA_ANALYST';

  const loadWorkbook = useCallback(async () => {
    if (!auth.user) {
      setWorkbook(null);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchGovernanceWorkbook();
      setWorkbook(data);
    } catch (error) {
      setErrorMsg(extractApiError(error, 'Failed to load governance spreadsheet ledger.'));
    } finally {
      setLoading(false);
    }
  }, [auth.user]);

  useEffect(() => {
    loadWorkbook();
  }, [loadWorkbook]);

  const tabs = workbook?.tabs || [];
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.name === activeTabName) || tabs[0] || null,
    [tabs, activeTabName]
  );

  const filteredRows = useMemo(() => {
    if (!activeTab) return [];
    const term = searchQuery.trim().toLowerCase();
    if (!term) return activeTab.rows || [];
    return (activeTab.rows || []).filter((row) =>
      row.some((cell) => String(cell ?? '').toLowerCase().includes(term))
    );
  }, [activeTab, searchQuery]);

  async function handleDownloadCsv() {
    if (!activeTab) return;
    setDownloading(true);
    try {
      const fileName = await downloadGovernanceTabCsv(activeTab.name);
      toast.success(`Downloaded ${fileName} for Excel.`);
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to export Excel CSV.'));
    } finally {
      setDownloading(false);
    }
  }

  async function handleSyncWebhook() {
    setSyncingWebhook(true);
    try {
      const res = await syncGovernanceWebhook();
      toast.success(res.message || 'Google Sheet refreshed via webhook.');
      await loadWorkbook();
    } catch (error) {
      toast.error(extractApiError(error, 'Failed to push webhook update.'));
    } finally {
      setSyncingWebhook(false);
    }
  }

  if (auth.loading) {
    return <LoadingState message="Verifying operator session..." />;
  }

  if (!auth.user) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Excel & Google Sheets Governance Ledger"
          subtitle="Live 9-tab spreadsheet view backed by MongoDB Atlas, with Excel (.csv) export and Google Sheets sync."
        />
        <Panel
          title="Operator Authentication Required"
          description="Governance ledger tabs include approval decisions and audit records protected by session RBAC."
        >
          <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-border bg-muted/30 p-5 sm:flex-row sm:items-center">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <KeyRound className="h-4 w-4 text-primary" />
                <span>Sign in with QA Approver, QA Analyst, or Viewer role to open the ledger</span>
              </div>
              <p className="max-w-2xl text-muted-foreground">
                Every authorized operator role can view all 9 spreadsheet tabs, export Excel CSVs,
                and open the live Google Sheet mirror.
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

  const counts = workbook?.counts || {};
  const integration = workbook?.integration || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Excel & Google Sheets Governance Ledger"
        subtitle="Live 9-tab spreadsheet view mirrored one-way from MongoDB Atlas, visible across QA Approver, QA Analyst, and Viewer roles."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadWorkbook}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Live Data
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadCsv}
              disabled={downloading || !activeTab}
            >
              <Download className="h-3.5 w-3.5" />
              {downloading ? 'Exporting...' : `Export ${activeTab?.name || 'Tab'} (.csv)`}
            </Button>
            {integration.webhookConfigured && canPushWebhook && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSyncWebhook}
                disabled={syncingWebhook}
              >
                <UploadCloud className="h-3.5 w-3.5" />
                {syncingWebhook ? 'Syncing Sheet...' : 'Push to Google Sheet'}
              </Button>
            )}
            {integration.spreadsheetUrl && (
              <Button asChild size="sm">
                <a href={integration.spreadsheetUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Live Google Sheet
                </a>
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-medium text-muted-foreground">Signed-In Role:</span>
          <span className="font-semibold text-foreground">{auth.user.name}</span>
          <StatusBadge value={auth.user.role} />
          <span className="text-muted-foreground">
            • Last Live DB Snapshot: {workbook?.syncedAt ? formatDateTime(workbook.syncedAt) : '—'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-border bg-muted/40 px-2.5 py-1 font-medium text-foreground">
            <Database className="h-3.5 w-3.5 text-primary" />
            <span>MongoDB Atlas Authoritative</span>
          </span>
          {integration.webhookConfigured ? (
            <span className="inline-flex items-center gap-1.5 rounded border border-success/30 bg-success/10 px-2.5 py-1 font-medium text-success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Google Sheet Auto-Sync Webhook Active</span>
            </span>
          ) : (
            <span
              title="Set GOOGLE_SHEETS_WEBHOOK_URL in server/.env using server/src/docs/google-apps-script-sync.gs to push mutations automatically."
              className="inline-flex items-center gap-1.5 rounded border border-border bg-muted/40 px-2.5 py-1 text-muted-foreground"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Google Sheet: Manual / CLI Snapshot Sync Mode</span>
            </span>
          )}
        </div>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={loadWorkbook} />}

      {loading && !workbook ? (
        <LoadingState message="Loading live MongoDB workbook tabs..." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Products & Batches"
              value={`${counts.products ?? 0} / ${counts.batches ?? 0}`}
              hint={`${counts.quarantinedOrHoldBatches ?? 0} batches on hold or quarantined`}
              icon={<FileSpreadsheet className="h-4 w-4" />}
            />
            <StatCard
              label="Active Incidents"
              value={counts.activeIncidents ?? 0}
              hint={`${counts.investigations ?? 0} investigations (${counts.completedInvestigations ?? 0} completed)`}
              icon={<Database className="h-4 w-4" />}
            />
            <StatCard
              label="Approvals Ledger"
              value={`${counts.pendingApprovals ?? 0} Pending`}
              hint={`${counts.executedApprovals ?? 0} executed • ${counts.rejectedApprovals ?? 0} rejected`}
              icon={<ShieldCheck className="h-4 w-4" />}
            />
            <StatCard
              label="Governance Records"
              value={`${counts.auditLogs ?? 0} Audits`}
              hint={`${counts.documents ?? 0} documents • ${counts.events ?? 0} chain events`}
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
          </div>

          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                <span>Workbook Sheet Explorer ({tabs.length} Tabs)</span>
              </span>
            }
            description="Select any tab below to inspect live MongoDB Atlas rows cleanly inside the app or export that sheet as an Excel-ready CSV file."
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
                {tabs.map((tab) => {
                  const isSelected = activeTab?.name === tab.name;
                  return (
                    <button
                      key={tab.name}
                      type="button"
                      onClick={() => {
                        setActiveTabName(tab.name);
                        setSearchQuery('');
                      }}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        isSelected
                          ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                          : 'border-border bg-background text-foreground hover:bg-muted/60'
                      }`}
                    >
                      <span>{tab.name.replace(/_/g, ' ')}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                          isSelected
                            ? 'bg-primary-foreground/20 text-primary-foreground'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {tab.rowCount}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative max-w-sm flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Filter rows in ${activeTab?.name || 'sheet'}...`}
                    className="h-9 pl-9 text-xs"
                  />
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    Showing <strong className="text-foreground">{filteredRows.length}</strong> of{' '}
                    <strong className="text-foreground">{activeTab?.rowCount ?? 0}</strong> rows
                    {' • '}
                    {activeTab?.colCount ?? 0} columns
                  </span>
                </div>
              </div>

              {!activeTab || filteredRows.length === 0 ? (
                <EmptyState
                  title="No matching rows in this sheet tab"
                  description="Clear the search filter or switch to another workbook tab."
                />
              ) : (
                <div className="max-h-[540px] overflow-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs">
                      <TableRow>
                        <TableHead className="w-12 text-center font-mono text-[11px] text-muted-foreground">
                          #
                        </TableHead>
                        {activeTab.headers.map((header) => (
                          <TableHead
                            key={header}
                            className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wide text-foreground"
                          >
                            {header}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRows.map((row, rowIdx) => (
                        <TableRow key={`${activeTab.name}-${rowIdx}`} className="hover:bg-muted/30">
                          <TableCell className="text-center font-mono text-[11px] text-muted-foreground">
                            {rowIdx + 1}
                          </TableCell>
                          {activeTab.headers.map((header, colIdx) => (
                            <TableCell key={`${rowIdx}-${header}`} className="py-2.5 align-middle">
                              {renderCellValue(header, row[colIdx])}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
