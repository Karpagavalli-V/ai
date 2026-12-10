import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Boxes,
  FileWarning,
  Package,
  ShieldAlert,
} from 'lucide-react';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ErrorBanner, LoadingState, PageHeader } from '../components/common/UiStates.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatDate, formatNumber } from '../services/formatters.js';
import {
  fetchBatchById,
  fetchBatches,
  fetchIncidents,
  fetchProducts,
} from '../services/recallService.js';

export function DashboardPage() {
  const {
    data: summary,
    loading,
    error,
    refetch,
  } = useApiQuery(async () => {
    const [products, batches, incidents] = await Promise.all([
      fetchProducts(),
      fetchBatches(),
      fetchIncidents(),
    ]);

    const demoBatchExists = batches.some((b) => b.batchId === 'HNY-2026-104');
    const demoBatch = demoBatchExists ? await fetchBatchById('HNY-2026-104') : null;

    return { products, batches, incidents, demoBatch };
  }, []);

  if (loading) {
    return <LoadingState message="Loading RecallPilot AI operational metrics..." />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={refetch} />;
  }

  const { products, batches, incidents, demoBatch } = summary;
  const openIncidents = incidents.filter((i) => i.status !== 'CLOSED' && i.status !== 'RESOLVED');
  const flaggedBatches = batches.filter((b) => (b.flaggedDocumentCount || 0) > 0);
  const underInvestigationCount = batches.filter((b) =>
    ['UNDER_INVESTIGATION', 'QUARANTINED', 'HOLD', 'RECALLED'].includes(b.currentStatus)
  ).length;

  const kpis = [
    {
      label: 'Registered Products',
      value: products.length,
      note: 'Synthetic product catalog',
      icon: Package,
      to: '/products',
    },
    {
      label: 'Tracked Batches',
      value: batches.length,
      note: `${underInvestigationCount} held or under investigation`,
      icon: Boxes,
      to: '/batches',
    },
    {
      label: 'Active Safety Incidents',
      value: openIncidents.length,
      note: `${incidents.filter((i) => i.severity === 'CRITICAL').length} critical severity`,
      icon: AlertOctagon,
      to: '/incidents',
    },
    {
      label: 'Document Discrepancies',
      value: batches.reduce((acc, b) => acc + (b.flaggedDocumentCount || 0), 0),
      note: `Across ${flaggedBatches.length} batch(es)`,
      icon: FileWarning,
      to: demoBatch ? `/batches/${demoBatch.batchId}` : '/batches',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supply-Chain Recall Operations Dashboard"
        subtitle="Real-time view of synthetic product catalogs, batch movements, compliance documents, and safety incidents stored in MongoDB."
      />

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              to={kpi.to}
              className="rounded-lg border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.label}</span>
                <Icon className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                {kpi.value}
              </div>
              <div className="mt-1 text-xs text-slate-500">{kpi.note}</div>
            </Link>
          );
        })}
      </div>

      {/* Demonstration Batch Highlight */}
      {demoBatch && (
        <div className="rounded-lg border border-amber-200 bg-white p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-amber-200 bg-amber-50 text-amber-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                    Active Demonstration Scenario
                  </span>
                  <StatusBadge value={demoBatch.currentStatus} />
                </div>
                <h2 className="mt-1 text-base font-semibold text-slate-900">
                  Batch {demoBatch.batchId} — {demoBatch.product?.productName} (
                  {demoBatch.product?.manufacturerName})
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {demoBatch.incidents?.[0]?.incidentType || 'Potential contamination'} •{' '}
                  {formatNumber(demoBatch.productionQuantity)} {demoBatch.unit} manufactured{' '}
                  {formatDate(demoBatch.manufacturingDate)} • {demoBatch.events?.length || 0}{' '}
                  supply-chain events •{' '}
                  {
                    (demoBatch.documents || []).filter((d) => d.verificationStatus === 'MISSING')
                      .length
                  }{' '}
                  missing certificate(s) •{' '}
                  {
                    (demoBatch.documents || []).filter(
                      (d) => d.verificationStatus === 'DISCREPANCY'
                    ).length
                  }{' '}
                  shipment/invoice discrepancy(ies)
                </p>
              </div>
            </div>
            <Link
              to={`/batches/${demoBatch.batchId}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Inspect Full Batch Trace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Two-Column Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent Incidents */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Recent Incidents</h2>
            <Link
              to="/incidents"
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              View all
            </Link>
          </div>
          <div className="divide-y divide-slate-200">
            {incidents.slice(0, 5).map((inc) => (
              <div key={inc.incidentId} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-800">
                      {inc.incidentId}
                    </span>
                    <StatusBadge value={inc.severity} />
                    <StatusBadge value={inc.status} />
                  </div>
                  <Link
                    to={`/batches/${inc.batchId}`}
                    className="font-mono text-xs font-medium text-indigo-700 hover:underline"
                  >
                    {inc.batchId}
                  </Link>
                </div>
                <p className="mt-1 text-sm font-medium text-slate-900">{inc.incidentType}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{inc.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Monitored Batches */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Monitored Batches</h2>
            <Link
              to="/batches"
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              View all
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Batch</th>
                  <th className="px-4 py-2.5 font-medium">Product</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {batches.slice(0, 6).map((batch) => (
                  <tr key={batch.batchId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono font-medium">
                      <Link
                        to={`/batches/${batch.batchId}`}
                        className="text-indigo-700 hover:underline"
                      >
                        {batch.batchId}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div className="font-medium text-slate-900">
                        {batch.product?.productName || batch.productId}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {batch.product?.manufacturerName}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge value={batch.currentStatus} />
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                      {batch.eventCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
