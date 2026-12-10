import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { extractApiError } from '../../services/apiClient.js';
import { createIncident } from '../../services/recallService.js';

const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function CreateIncidentModal({ isOpen, onClose, batches, defaultBatchId = '', onCreated }) {
  const [form, setForm] = useState({
    batchId: defaultBatchId || '',
    incidentType: '',
    severity: 'HIGH',
    description: '',
    reportedBy: 'QA Operations (Synthetic)',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setForm({
        batchId: defaultBatchId || batches[0]?.batchId || '',
        incidentType: '',
        severity: 'HIGH',
        description: '',
        reportedBy: 'QA Operations (Synthetic)',
      });
      setError('');
    }
  }, [isOpen, defaultBatchId, batches]);

  if (!isOpen) {
    return null;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const created = await createIncident(form);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Failed to submit incident'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Report Safety Incident</h2>
            <p className="text-xs text-slate-500">
              Creates a synthetic incident linked to an existing batch in MongoDB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">Target Batch</label>
            <select
              required
              value={form.batchId}
              onChange={(e) => setForm((prev) => ({ ...prev, batchId: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="" disabled>
                Select a batch...
              </option>
              {batches.map((batch) => (
                <option key={batch.batchId} value={batch.batchId}>
                  {batch.batchId} — {batch.product?.productName || batch.productId}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Incident Type</label>
              <input
                type="text"
                required
                minLength={2}
                placeholder="e.g. Potential contamination"
                value={form.incidentType}
                onChange={(e) => setForm((prev) => ({ ...prev, incidentType: e.target.value }))}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Severity</label>
              <select
                value={form.severity}
                onChange={(e) => setForm((prev) => ({ ...prev, severity: e.target.value }))}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                {SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Reported By</label>
            <input
              type="text"
              value={form.reportedBy}
              onChange={(e) => setForm((prev) => ({ ...prev, reportedBy: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Incident Description (min 10 characters)
            </label>
            <textarea
              required
              minLength={10}
              rows={3}
              placeholder="Describe the observed product safety issue, affected region, or quality signal..."
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create Incident'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
