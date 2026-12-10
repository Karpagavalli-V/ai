import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from '../components/common/UiStates.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatDate, formatNumber } from '../services/formatters.js';
import { fetchBatches } from '../services/recallService.js';

const STATUS_OPTIONS = [
  'ALL',
  'UNDER_INVESTIGATION',
  'QUARANTINED',
  'HOLD',
  'DISTRIBUTED',
  'IN_TRANSIT',
  'RELEASED',
  'RECALLED',
];

export function BatchesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialProductFilter = searchParams.get('productId') || '';

  const [search, setSearch] = useState(initialProductFilter);
  const [status, setStatus] = useState('ALL');

  const {
    data: batches,
    loading,
    error,
    refetch,
  } = useApiQuery(
    () =>
      fetchBatches({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(status !== 'ALL' ? { status } : {}),
      }),
    [search, status]
  );

  function handleClearProductParam(value) {
    setSearch(value);
    if (searchParams.has('productId')) {
      setSearchParams({});
    }
  }

  return (
    <div>
      <PageHeader
        title="Production Batches"
        subtitle="Trace production lots, compliance status, supply-chain event counts, and flagged document discrepancies."
      />

      {/* Filter Bar */}
      <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search batch ID, product name, or manufacturer..."
            value={search}
            onChange={(e) => handleClearProductParam(e.target.value)}
            className="w-full rounded-md border border-slate-300 py-1.5 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Status:</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === 'ALL' ? 'All Statuses' : opt.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <LoadingState message="Loading batches from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && (!batches || batches.length === 0) && (
        <EmptyState
          title="No batches found"
          description="Try resetting your status filter or search query."
        />
      )}

      {!loading && !error && batches && batches.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Batch ID</th>
                  <th className="px-4 py-3">Product & Manufacturer</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Mfg / Expiry</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3">Trace Signals</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {batches.map((batch) => (
                  <tr key={batch.batchId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      <Link
                        to={`/batches/${batch.batchId}`}
                        className="text-indigo-700 hover:underline"
                      >
                        {batch.batchId}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {batch.product?.productName || batch.productId}
                      </div>
                      <div className="text-xs text-slate-500">
                        {batch.product?.manufacturerName} ({batch.productId})
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={batch.currentStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>Mfg: {formatDate(batch.manufacturingDate)}</div>
                      <div>Exp: {formatDate(batch.expiryDate)}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700">
                      {formatNumber(batch.productionQuantity)} {batch.unit}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {batch.eventCount} events
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {batch.documentCount} docs
                        </span>
                        {batch.flaggedDocumentCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            {batch.flaggedDocumentCount} flagged
                          </span>
                        )}
                        {batch.incidentCount > 0 && (
                          <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-medium text-red-700">
                            {batch.incidentCount} incident{batch.incidentCount > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/batches/${batch.batchId}`}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        Inspect
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
