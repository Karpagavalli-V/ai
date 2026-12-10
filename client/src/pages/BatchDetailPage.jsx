import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  MapPin,
  PackageCheck,
} from 'lucide-react';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { ErrorBanner, LoadingState } from '../components/common/UiStates.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatDate, formatDateTime, formatNumber } from '../services/formatters.js';
import { fetchBatchById, fetchBatchEvents } from '../services/recallService.js';

export function BatchDetailPage() {
  const { batchId } = useParams();

  const {
    data,
    loading,
    error,
    refetch,
  } = useApiQuery(async () => {
    const [batch, events] = await Promise.all([
      fetchBatchById(batchId),
      fetchBatchEvents(batchId),
    ]);
    return { batch, events };
  }, [batchId]);

  if (loading) {
    return <LoadingState message={`Loading traceability data for ${batchId}...`} />;
  }

  if (error) {
    return <ErrorBanner message={error} onRetry={refetch} />;
  }

  const { batch, events } = data;
  const documents = batch.documents || [];
  const incidents = batch.incidents || [];

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/batches"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Batches
          </Link>

          <Link
            to={`/investigation?batchId=${encodeURIComponent(batch.batchId)}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Run AI Investigation
          </Link>
        </div>

        <div className="mt-3 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-semibold text-slate-900">{batch.batchId}</h1>
              <StatusBadge value={batch.currentStatus} />
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {batch.product?.productName} • Manufacturer:{' '}
              <span className="font-medium">{batch.product?.manufacturerName}</span> (
              {batch.product?.manufacturerId}) • GTIN:{' '}
              <span className="font-mono text-xs">{batch.product?.gtin}</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-3 text-xs sm:border-t-0 sm:pt-0">
            <div>
              <div className="text-slate-500">Quantity</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900">
                {formatNumber(batch.productionQuantity)} {batch.unit}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Manufactured</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {formatDate(batch.manufacturingDate)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Expiry</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {formatDate(batch.expiryDate)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Supply-Chain Event Timeline */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Supply-Chain Trace Timeline ({events.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">Chronological movement ledger</span>
        </div>

        <div className="divide-y divide-slate-200">
          {events.map((evt) => {
            const hasDiscrepancyNote = evt.notes?.toUpperCase().includes('DISCREPANCY');
            return (
              <div
                key={evt.eventId}
                className={`px-5 py-3.5 ${hasDiscrepancyNote ? 'bg-amber-50/50' : ''}`}
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-600">
                      {evt.eventId}
                    </span>
                    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
                      {evt.eventType.replace(/_/g, ' ')}
                    </span>
                    <span className="text-sm font-medium text-slate-900">
                      {evt.organizationName}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {formatDateTime(evt.timestamp)}
                  </div>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {evt.location}
                  </span>
                  <span>
                    Qty:{' '}
                    <strong className="font-mono text-slate-800">
                      {formatNumber(evt.quantity)}
                    </strong>
                  </span>
                  <span>
                    Ref: <span className="font-mono text-slate-800">{evt.referenceId}</span>
                  </span>
                </div>

                {evt.notes && (
                  <p
                    className={`mt-1.5 text-xs ${
                      hasDiscrepancyNote ? 'font-medium text-amber-900' : 'text-slate-500'
                    }`}
                  >
                    {evt.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Supporting Documents & Incidents */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Documents */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Document Metadata ({documents.length})
              </h2>
            </div>
            <span className="text-xs text-slate-500">OCR deferred to Phase 2</span>
          </div>
          <div className="divide-y divide-slate-200">
            {documents.map((doc) => (
              <div key={doc.documentId} className="px-5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {doc.documentId}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {doc.documentType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <StatusBadge value={doc.verificationStatus} />
                </div>
                <div className="mt-1 font-mono text-xs text-slate-800">{doc.fileName}</div>
                {doc.extractedData && Object.keys(doc.extractedData).length > 0 && (
                  <div className="mt-2 rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-600">
                    {Object.entries(doc.extractedData)
                      .filter(([key]) => key !== 'syntheticDemoMarker')
                      .map(([key, value]) => (
                        <div key={key}>
                          <span className="text-slate-500">{key}:</span>{' '}
                          <span className="text-slate-800">{String(value)}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Linked Incidents */}
        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-slate-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Linked Safety Incidents ({incidents.length})
              </h2>
            </div>
            <Link
              to="/incidents"
              className="text-xs font-medium text-indigo-700 hover:underline"
            >
              Manage incidents
            </Link>
          </div>
          {incidents.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No safety incidents recorded for this batch.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {incidents.map((inc) => (
                <div key={inc.incidentId} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {inc.incidentId}
                      </span>
                      <StatusBadge value={inc.severity} />
                      <StatusBadge value={inc.status} />
                    </div>
                    <span className="text-xs text-slate-500">
                      {formatDateTime(inc.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-slate-900">
                    {inc.incidentType}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {inc.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
