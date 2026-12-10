import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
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
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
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
        subtitle="Synthetic catalog of food, spice, dairy, beverage, and nutraceutical SKUs linked to production batches."
      />

      {/* Filter Bar */}
      <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search by product, ID, manufacturer, or GTIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-slate-300 py-1.5 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600">Category:</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'All Categories' : cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && <LoadingState message="Loading products from MongoDB..." />}
      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {!loading && !error && filteredProducts.length === 0 && (
        <EmptyState
          title="No products matched your filters"
          description="Try clearing the search query or selecting All Categories."
        />
      )}

      {!loading && !error && filteredProducts.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product ID</th>
                  <th className="px-4 py-3">Product Details</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Manufacturer</th>
                  <th className="px-4 py-3">GTIN</th>
                  <th className="px-4 py-3 text-right">Batches</th>
                  <th className="px-4 py-3 text-right">Total Units</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredProducts.map((product) => (
                  <tr key={product.productId} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                      {product.productId}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{product.productName}</div>
                      <div className="mt-0.5 max-w-md text-xs text-slate-500">
                        {product.description}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{product.category}</td>
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-slate-900">
                        {product.manufacturerName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {product.manufacturerId}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{product.gtin}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/batches?productId=${encodeURIComponent(product.productId)}`}
                        className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                      >
                        {product.batchCount} batch{product.batchCount === 1 ? '' : 'es'}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-700">
                      {formatNumber(product.totalProductionUnits)}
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
