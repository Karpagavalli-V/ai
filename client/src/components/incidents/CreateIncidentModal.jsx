import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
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

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const created = await createIncident(form);
      toast.success(`Incident ${created.incidentId} recorded in MongoDB`);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Failed to submit incident'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Report Safety Incident</DialogTitle>
          <DialogDescription>
            Creates a synthetic incident linked to an existing batch in MongoDB.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="inc-batch">Target Batch</Label>
            <Select
              value={form.batchId}
              onValueChange={(value) => setForm((prev) => ({ ...prev, batchId: value }))}
            >
              <SelectTrigger id="inc-batch">
                <SelectValue placeholder="Select a batch..." />
              </SelectTrigger>
              <SelectContent>
                {batches.map((batch) => (
                  <SelectItem key={batch.batchId} value={batch.batchId}>
                    {batch.batchId} — {batch.product?.productName || batch.productId}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="inc-type">Incident Type</Label>
              <Input
                id="inc-type"
                type="text"
                required
                minLength={2}
                placeholder="e.g. Potential contamination"
                value={form.incidentType}
                onChange={(e) => setForm((prev) => ({ ...prev, incidentType: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="inc-severity">Severity</Label>
              <Select
                value={form.severity}
                onValueChange={(value) => setForm((prev) => ({ ...prev, severity: value }))}
              >
                <SelectTrigger id="inc-severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((sev) => (
                    <SelectItem key={sev} value={sev}>
                      {sev}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inc-reporter">Reported By</Label>
            <Input
              id="inc-reporter"
              type="text"
              value={form.reportedBy}
              onChange={(e) => setForm((prev) => ({ ...prev, reportedBy: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inc-desc">Incident Description (min 10 characters)</Label>
            <Textarea
              id="inc-desc"
              required
              minLength={10}
              rows={3}
              placeholder="Describe the observed product safety issue, affected region, or quality signal..."
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !form.batchId}>
              {submitting ? 'Creating...' : 'Create Incident'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
