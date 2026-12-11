import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  const initialQuery = searchParams.get('search') || searchParams.get('productId') || '';

  const [search, setSearch] = useState(initialQuery);
  const [status, setStatus] = useState('ALL');
  const skipNextParamSyncRef = useRef(false);

  useEffect(() => {
    if (skipNextParamSyncRef.current) {
      skipNextParamSyncRef.current = false;
      return;
    }
    const paramQuery = searchParams.get('search') || searchParams.get('productId') || '';
    setSearch(paramQuery);
  }, [searchParams]);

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

  function handleSearchChange(value) {
    setSearch(value);
    if (searchParams.has('productId') || searchParams.has('search')) {
      skipNextParamSyncRef.current = true;
      setSearchParams({}, { replace: true });
    }
  }

  return (
    <div>
      <PageHeader
        title="Production Batches"
        description="Trace production lots, compliance status, supply-chain event counts, and flagged document discrepancies."
      />

      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search batch ID, product name, or manufacturer..."
            value={search}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="pl-9"
            aria-label="Search batches"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">Status:</span>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-52 bg-background" aria-label="Status filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt === 'ALL' ? 'All Statuses' : opt.replace(/_/g, ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading && <LoadingState message="Loading batches from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && (!batches || batches.length === 0) && (
        <EmptyState
          title="No batches found"
          hint="Try resetting your status filter or search query."
        />
      )}

      {!loading && !error && batches && batches.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Batch ID
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Product &amp; Manufacturer
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Mfg / Expiry
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                  Quantity
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Trace Signals
                </TableHead>
                <TableHead className="whitespace-nowrap px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.map((batch) => (
                <TableRow key={batch.batchId}>
                  <TableCell className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold">
                    <Link
                      to={`/batches/${batch.batchId}`}
                      className="text-primary hover:underline"
                    >
                      {batch.batchId}
                    </Link>
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="font-medium text-foreground">
                      {batch.product?.productName || batch.productId}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {batch.product?.manufacturerName} ({batch.productId})
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3">
                    <StatusBadge value={batch.currentStatus} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                    <div>Mfg: {formatDate(batch.manufacturingDate)}</div>
                    <div>Exp: {formatDate(batch.expiryDate)}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums text-foreground">
                    {formatNumber(batch.productionQuantity)} {batch.unit}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-muted-foreground">
                        {batch.eventCount} events
                      </span>
                      <span className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-muted-foreground">
                        {batch.documentCount} docs
                      </span>
                      {batch.flaggedDocumentCount > 0 && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-warning/40 bg-warning/10 px-2 py-0.5 font-medium text-warning-foreground">
                          <AlertTriangle className="h-3 w-3" />
                          {batch.flaggedDocumentCount} flagged
                        </span>
                      )}
                      {batch.incidentCount > 0 && (
                        <span className="whitespace-nowrap rounded-md border border-destructive/30 bg-destructive/10 px-2 py-0.5 font-medium text-destructive">
                          {batch.incidentCount} incident{batch.incidentCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/batches/${batch.batchId}`}>
                        Inspect
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
