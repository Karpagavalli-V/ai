import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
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
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
} from '../components/common/UiStates.jsx';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { formatNumber } from '../services/formatters.js';
import { fetchProducts } from '../services/recallService.js';

export function ProductsPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');

  const { data: products, loading, error, refetch } = useApiQuery(() => fetchProducts(), []);

  const categories = useMemo(() => {
    if (!products) return ['ALL'];
    const unique = Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort();
    return ['ALL', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = category === 'ALL' || product.category === category;
      if (!matchesCategory) return false;
      if (!term) return true;
      return (
        product.productId.toLowerCase().includes(term) ||
        product.productName.toLowerCase().includes(term) ||
        product.manufacturerName.toLowerCase().includes(term) ||
        product.gtin.toLowerCase().includes(term)
      );
    });
  }, [products, search, category]);

  return (
    <div>
      <PageHeader
        title="Products Registry"
        description="Synthetic catalog of food, spice, dairy, beverage, and nutraceutical SKUs linked to production batches in MongoDB."
      />

      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search by product, ID, manufacturer, or GTIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label="Search products"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">Category:</span>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-52 bg-background" aria-label="Category filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat === 'ALL' ? 'All Categories' : cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading && <LoadingState message="Loading products from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && filteredProducts.length === 0 && (
        <EmptyState
          title="No products matched your filters"
          hint="Try clearing the search query or selecting All Categories."
        />
      )}

      {!loading && !error && filteredProducts.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Product ID
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Product Details
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Category
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  Manufacturer
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-semibold uppercase tracking-wider">
                  GTIN
                </TableHead>
                <TableHead className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                  Batches
                </TableHead>
                <TableHead className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                  Total Units
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredProducts.map((product) => (
                <TableRow key={product.productId}>
                  <TableCell className="px-4 py-3 font-mono text-xs font-semibold text-foreground">
                    {product.productId}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="font-medium text-foreground">{product.productName}</div>
                    <div className="mt-0.5 max-w-md whitespace-normal text-xs text-muted-foreground">
                      {product.description}
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-xs text-muted-foreground">
                    {product.category}
                  </TableCell>
                  <TableCell className="px-4 py-3">
                    <div className="text-sm font-medium text-foreground">
                      {product.manufacturerName}
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {product.manufacturerId}
                    </div>
                  </TableCell>
                  <TableCell className="px-4 py-3 font-mono text-xs text-muted-foreground">
                    {product.gtin}
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right">
                    <Link
                      to={`/batches?productId=${encodeURIComponent(product.productId)}`}
                      className="inline-flex items-center rounded-md border border-border bg-accent/60 px-2.5 py-0.5 font-mono text-xs font-medium text-primary transition-colors hover:bg-accent"
                    >
                      {product.batchCount} batch{product.batchCount === 1 ? '' : 'es'}
                    </Link>
                  </TableCell>
                  <TableCell className="px-4 py-3 text-right font-mono text-xs text-foreground">
                    {formatNumber(product.totalProductionUnits)}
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
