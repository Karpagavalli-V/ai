import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Bot,
  Boxes,
  CheckSquare,
  FileClock,
  FileSpreadsheet,
  FileWarning,
  Package,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button } from '@/components/ui/button';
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
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatDate, formatNumber } from '../services/formatters.js';
import {
  fetchBatchById,
  fetchBatches,
  fetchIncidents,
  fetchInvestigations,
  fetchProducts,
} from '../services/recallService.js';

export function DashboardPage() {
  const {
    data: summary,
    loading,
    error,
    refetch,
  } = useApiQuery(async () => {
    const [products, batches, incidents, investigations] = await Promise.all([
      fetchProducts(),
      fetchBatches(),
      fetchIncidents(),
      fetchInvestigations().catch(() => []),
    ]);

    const demoBatchExists = batches.some((b) => b.batchId === 'HNY-2026-104');
    const demoBatch = demoBatchExists ? await fetchBatchById('HNY-2026-104') : null;

    return { products, batches, incidents, investigations, demoBatch };
  }, []);

  if (loading) {
    return <LoadingState message="Loading RecallPilot AI operational metrics..." />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={refetch} />;
  }

  const { products, batches, incidents, investigations, demoBatch } = summary;
  const openIncidents = incidents.filter((i) => i.status !== 'CLOSED' && i.status !== 'RESOLVED');
  const flaggedBatches = batches.filter((b) => (b.flaggedDocumentCount || 0) > 0);
  const underInvestigationCount = batches.filter((b) =>
    ['UNDER_INVESTIGATION', 'QUARANTINED', 'HOLD', 'RECALLED'].includes(b.currentStatus)
  ).length;

  const severityColors = {
    CRITICAL: 'var(--destructive)',
    HIGH: 'var(--warning)',
    MEDIUM: 'var(--info)',
    LOW: 'var(--muted-foreground)',
  };

  const severityCounts = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((level) => ({
    severity: level,
    count: incidents.filter((inc) => inc.severity === level).length,
    fill: severityColors[level],
  }));

  const kpis = [
    {
      label: 'Registered Products',
      value: String(products.length),
      hint: 'Sample SKU catalog in MongoDB',
      icon: <Package className="h-4 w-4" />,
      to: '/products',
    },
    {
      label: 'Tracked Batches',
      value: String(batches.length),
      hint: `${underInvestigationCount} held or under investigation`,
      icon: <Boxes className="h-4 w-4" />,
      to: '/batches',
    },
    {
      label: 'Active Safety Incidents',
      value: String(openIncidents.length),
      hint: `${incidents.filter((i) => i.severity === 'CRITICAL').length} critical severity`,
      icon: <AlertOctagon className="h-4 w-4" />,
      to: '/incidents',
    },
    {
      label: 'Document Discrepancies',
      value: String(batches.reduce((acc, b) => acc + (b.flaggedDocumentCount || 0), 0)),
      hint: `Across ${flaggedBatches.length} batch(es)`,
      icon: <FileWarning className="h-4 w-4" />,
      to: demoBatch ? `/batches/${demoBatch.batchId}` : '/batches',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview Dashboard"
        description="Operational overview of sample product catalogs, supply-chain traceability events, compliance documents, and safety incidents in this demonstration workspace."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/ledger">
                <FileSpreadsheet className="h-4 w-4" />
                Excel &amp; Sheets
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/investigation">
                <Bot className="h-4 w-4" />
                Open AI Investigation
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <Link key={kpi.label} to={kpi.to} className="block rounded-xl focus:outline-none">
            <StatCard
              label={kpi.label}
              value={kpi.value}
              hint={kpi.hint}
              icon={kpi.icon}
              className="h-full hover:border-primary/40"
            />
          </Link>
        ))}
      </div>

      {demoBatch && (
        <div className="rounded-xl border border-border/80 border-l-4 border-l-warning bg-card p-5 shadow-card">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-warning/40 bg-warning/10 text-warning-foreground">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-warning-foreground">
                    Active Demonstration Scenario
                  </span>
                  <StatusBadge value={demoBatch.currentStatus} />
                </div>
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Batch {demoBatch.batchId} — {demoBatch.product?.productName} (
                  {demoBatch.product?.manufacturerName})
                </h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1 text-foreground">
                    <span className="text-muted-foreground">Signal:</span>{' '}
                    <span className="font-medium">
                      {demoBatch.incidents?.[0]?.incidentType || 'Potential contamination'}
                    </span>
                  </span>
                  <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-foreground">
                    {formatNumber(demoBatch.productionQuantity)} {demoBatch.unit} •{' '}
                    {formatDate(demoBatch.manufacturingDate)}
                  </span>
                  <span className="rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-foreground">
                    {demoBatch.events?.length || 0} supply-chain events
                  </span>
                  <span className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 font-medium text-destructive">
                    {
                      (demoBatch.documents || []).filter((d) => d.verificationStatus === 'MISSING')
                        .length
                    }{' '}
                    missing cert
                  </span>
                  <span className="rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1 font-medium text-warning-foreground">
                    {
                      (demoBatch.documents || []).filter(
                        (d) => d.verificationStatus === 'DISCREPANCY'
                      ).length
                    }{' '}
                    discrepancy
                  </span>
                </div>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/batches/${demoBatch.batchId}`}>
                  Inspect Batch Trace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link
                  to={
                    demoBatch.incidents?.[0]?.incidentId
                      ? `/investigation?incidentId=${encodeURIComponent(demoBatch.incidents[0].incidentId)}`
                      : `/investigation?batchId=${encodeURIComponent(demoBatch.batchId)}`
                  }
                >
                  <Bot className="h-3.5 w-3.5" />
                  Investigate
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            step: '01',
            title: 'Supply-Chain Trace',
            desc: 'Inspect batches, manifests & COAs',
            to: '/batches',
            icon: <Boxes className="h-4 w-4 text-primary" />,
          },
          {
            step: '02',
            title: 'AI Investigation',
            desc: 'Agent tools or offline synthesis',
            to: '/investigation',
            icon: <Bot className="h-4 w-4 text-primary" />,
          },
          {
            step: '03',
            title: 'Human Approvals',
            desc: 'RBAC review & synthetic execution',
            to: '/approvals',
            icon: <CheckSquare className="h-4 w-4 text-primary" />,
          },
          {
            step: '04',
            title: 'Audit Ledger',
            desc: 'Append-only decision history',
            to: '/audit-logs',
            icon: <FileClock className="h-4 w-4 text-primary" />,
          },
        ].map((item) => (
          <Link
            key={item.step}
            to={item.to}
            className="group flex items-center gap-3 rounded-xl border border-border/80 bg-card px-4 py-3 shadow-card transition-all hover:border-primary/40"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-primary/15">
              {item.icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground group-hover:text-primary">
                <span className="font-mono text-[10px] text-muted-foreground">{item.step}</span>
                <span className="truncate">{item.title}</span>
              </div>
              <div className="truncate text-[11px] text-muted-foreground">{item.desc}</div>
            </div>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel
          title="Incidents by Severity"
          description="Live breakdown computed from MongoDB incident records"
          className="lg:col-span-2"
        >
          {incidents.length === 0 ? (
            <EmptyState title="No incidents recorded yet" />
          ) : (
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={severityCounts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="severity" stroke="var(--muted-foreground)" fontSize={12} />
                  <YAxis allowDecimals={false} stroke="var(--muted-foreground)" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--card)',
                      borderColor: 'var(--border)',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {severityCounts.map((entry) => (
                      <Cell key={entry.severity} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel
          title="Recent AI Investigations"
          action={
            <Link to="/investigation" className="text-xs font-medium text-primary hover:underline">
              Open workspace
            </Link>
          }
        >
          {investigations.length === 0 ? (
            <EmptyState
              title="No persisted investigations yet"
              hint="Start an autonomous AI investigation on batch HNY-2026-104."
            />
          ) : (
            <ul className="space-y-2.5">
              {investigations.slice(0, 4).map((inv) => (
                <li key={inv.investigationId}>
                  <Link
                    to={`/investigation/${encodeURIComponent(inv.investigationId)}`}
                    className="block rounded-lg border border-border bg-muted/30 p-3 transition-colors hover:border-primary/40 hover:bg-muted/50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {inv.investigationId}
                      </span>
                      <StatusBadge value={inv.agentStatus} />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                      <span className="font-mono">{inv.batchId}</span>
                      <span>{inv.toolCalls?.length || 0} tool calls</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel
          title="Recent Safety Incidents"
          action={
            <Link to="/incidents" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          }
          bodyClassName="p-0"
        >
          <div className="divide-y divide-border">
            {incidents.slice(0, 5).map((inc) => (
              <div key={inc.incidentId} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {inc.incidentId}
                    </span>
                    <StatusBadge value={inc.severity} />
                    <StatusBadge value={inc.status} />
                  </div>
                  <Link
                    to={`/batches/${inc.batchId}`}
                    className="font-mono text-xs font-medium text-primary hover:underline"
                  >
                    {inc.batchId}
                  </Link>
                </div>
                <p className="mt-1.5 text-sm font-medium text-foreground">{inc.incidentType}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {inc.description}
                </p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title="Monitored Batches"
          action={
            <Link to="/batches" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          }
          bodyClassName="p-0"
        >
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="px-4 py-2.5 text-xs">Batch</TableHead>
                <TableHead className="px-4 py-2.5 text-xs">Product</TableHead>
                <TableHead className="px-4 py-2.5 text-xs">Status</TableHead>
                <TableHead className="px-4 py-2.5 text-right text-xs">Events</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.slice(0, 6).map((batch) => (
                <TableRow key={batch.batchId}>
                  <TableCell className="px-4 py-2.5 font-mono text-xs font-medium">
                    <Link
                      to={`/batches/${batch.batchId}`}
                      className="text-primary hover:underline"
                    >
                      {batch.batchId}
                    </Link>
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-xs">
                    <div className="font-medium text-foreground">
                      {batch.product?.productName || batch.productId}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {batch.product?.manufacturerName}
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-2.5">
                    <StatusBadge value={batch.currentStatus} />
                  </TableCell>
                  <TableCell className="px-4 py-2.5 text-right font-mono text-xs text-muted-foreground">
                    {batch.eventCount}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      </div>
    </div>
  );
}
