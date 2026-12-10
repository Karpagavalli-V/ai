import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  FileText,
  MapPin,
  PackageCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  Panel,
} from '../components/common/UiStates.jsx';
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

  const summaryCards = [
    { label: 'Batch Status', value: <StatusBadge value={batch.currentStatus} /> },
    {
      label: 'Production Quantity',
      value: (
        <span className="font-mono">
          {formatNumber(batch.productionQuantity)} {batch.unit}
        </span>
      ),
    },
    { label: 'Manufactured Date', value: formatDate(batch.manufacturingDate) },
    { label: 'Expiry Date', value: formatDate(batch.expiryDate) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/batches"
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Batches
        </Link>

        <PageHeader
          title={`Batch ${batch.batchId}`}
          description={`${batch.product?.productName || batch.productId} • Manufacturer: ${batch.product?.manufacturerName || 'Unknown'} (${batch.product?.manufacturerId || '—'}) • GTIN: ${batch.product?.gtin || '—'}`}
          actions={
            <Button asChild size="sm">
              <Link to={`/investigation?batchId=${encodeURIComponent(batch.batchId)}`}>
                <Bot className="h-4 w-4" />
                Run AI Investigation
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-border bg-card p-4 shadow-card"
            >
              <div className="text-xs font-medium text-muted-foreground">{card.label}</div>
              <div className="mt-1.5 text-base font-semibold text-foreground">{card.value}</div>
            </div>
          ))}
        </div>
      </div>

      <Tabs defaultValue="timeline">
        <TabsList>
          <TabsTrigger value="timeline">Supply-Chain Timeline ({events.length})</TabsTrigger>
          <TabsTrigger value="documents">Documents ({documents.length})</TabsTrigger>
          <TabsTrigger value="incidents">Linked Incidents ({incidents.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-primary" />
                <span>Chronological Supply-Chain Movement Ledger</span>
              </span>
            }
            bodyClassName="p-0"
          >
            {events.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No supply-chain events recorded for this batch" />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {events.map((evt) => {
                  const hasDiscrepancyNote = evt.notes?.toUpperCase().includes('DISCREPANCY');
                  return (
                    <div
                      key={evt.eventId}
                      className={`px-5 py-4 ${hasDiscrepancyNote ? 'bg-warning/10' : ''}`}
                    >
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-muted-foreground">
                            {evt.eventId}
                          </span>
                          <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                            {evt.eventType.replace(/_/g, ' ')}
                          </span>
                          <span className="text-sm font-medium text-foreground">
                            {evt.organizationName}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {formatDateTime(evt.timestamp)}
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {evt.location}
                        </span>
                        <span>
                          Qty:{' '}
                          <strong className="font-mono text-foreground">
                            {formatNumber(evt.quantity)}
                          </strong>
                        </span>
                        <span>
                          Ref: <span className="font-mono text-foreground">{evt.referenceId}</span>
                        </span>
                      </div>

                      {evt.notes && (
                        <p
                          className={`mt-2 text-xs ${
                            hasDiscrepancyNote
                              ? 'font-medium text-warning-foreground'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {evt.notes}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="documents">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                <span>Compliance Documents & Extracted Metadata</span>
              </span>
            }
            bodyClassName="p-0"
          >
            {documents.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No compliance documents linked to this batch" />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {documents.map((doc) => (
                  <div key={doc.documentId} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {doc.documentId}
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">
                          {doc.documentType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <StatusBadge value={doc.verificationStatus} />
                    </div>
                    <div className="mt-1 font-mono text-xs text-foreground">{doc.fileName}</div>
                    {doc.extractedData && Object.keys(doc.extractedData).length > 0 && (
                      <div className="mt-2.5 grid gap-1.5 rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] sm:grid-cols-2">
                        {Object.entries(doc.extractedData)
                          .filter(([key]) => key !== 'syntheticDemoMarker')
                          .map(([key, value]) => (
                            <div key={key} className="truncate">
                              <span className="text-muted-foreground">{key}:</span>{' '}
                              <span className="text-foreground">{String(value)}</span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="incidents">
          <Panel
            title={
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <span>Linked Safety Incidents</span>
              </span>
            }
            action={
              <Link to="/incidents" className="text-xs font-medium text-primary hover:underline">
                Manage incidents
              </Link>
            }
            bodyClassName="p-0"
          >
            {incidents.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No safety incidents recorded for this batch" />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {incidents.map((inc) => (
                  <div key={inc.incidentId} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {inc.incidentId}
                        </span>
                        <StatusBadge value={inc.severity} />
                        <StatusBadge value={inc.status} />
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(inc.createdAt)}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-foreground">
                      {inc.incidentType}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {inc.description}
                    </p>
                    <div className="mt-2.5">
                      <Link
                        to={`/investigation?incidentId=${encodeURIComponent(inc.incidentId)}`}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Investigate with AI →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
