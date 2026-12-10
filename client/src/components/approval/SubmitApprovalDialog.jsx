import { useEffect, useMemo, useState } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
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
import {
  createApprovalRequest,
  fetchApprovalActionTypes,
} from '../../services/recallService.js';
import { StatusBadge } from '../common/StatusBadge.jsx';

const DEFAULT_ACTIONS = [
  {
    actionType: 'PLACE_BATCH_HOLD',
    label: 'Place Synthetic Batch Hold',
    description:
      'Sets synthetic batch status to HOLD and logs a discrepancy event for human review.',
  },
  {
    actionType: 'QUARANTINE_BATCH',
    label: 'Quarantine Synthetic Batch',
    description:
      'Sets synthetic batch status to QUARANTINED and logs a QUARANTINE_PLACED supply-chain event.',
  },
  {
    actionType: 'CREATE_QUALITY_VERIFICATION_TASK',
    label: 'Create Quality Verification Task',
    description:
      'Creates a synthetic pending inspection document record and logs a QUALITY_INSPECTION event.',
  },
  {
    actionType: 'CREATE_SHIPMENT_RECONCILIATION_TASK',
    label: 'Create Shipment Reconciliation Task',
    description:
      'Creates a synthetic pending shipment reconciliation document and logs a discrepancy flag event.',
  },
];

function inferDefaultActionType(recommendationText = '') {
  const text = String(recommendationText).toLowerCase();
  if (text.includes('quarantine')) return 'QUARANTINE_BATCH';
  if (text.includes('certificate') || text.includes('quality') || text.includes('lab') || text.includes('coa')) {
    return 'CREATE_QUALITY_VERIFICATION_TASK';
  }
  if (
    text.includes('shipment') ||
    text.includes('reconcil') ||
    text.includes('quantity') ||
    text.includes('manifest')
  ) {
    return 'CREATE_SHIPMENT_RECONCILIATION_TASK';
  }
  return 'PLACE_BATCH_HOLD';
}

export function SubmitApprovalDialog({
  open,
  onOpenChange,
  investigation,
  recommendation,
  recommendationIndex,
  onSubmitted,
}) {
  const [actionCatalog, setActionCatalog] = useState(DEFAULT_ACTIONS);
  const [actionType, setActionType] = useState('PLACE_BATCH_HOLD');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setNotes('');
    setActionType(inferDefaultActionType(recommendation?.action || ''));

    let cancelled = false;
    fetchApprovalActionTypes()
      .then((catalog) => {
        if (!cancelled && Array.isArray(catalog?.allowedActions) && catalog.allowedActions.length > 0) {
          setActionCatalog(catalog.allowedActions);
        }
      })
      .catch(() => {
        // Keep safe built-in allowlist labels if catalog fetch fails transiently.
      });

    return () => {
      cancelled = true;
    };
  }, [open, recommendation]);

  const evidenceRefs = useMemo(() => {
    const refs = new Set(investigation?.finalReport?.evidenceReferences || []);
    if (investigation?.batchId) refs.add(investigation.batchId);
    if (investigation?.incidentId) refs.add(investigation.incidentId);
    return Array.from(refs);
  }, [investigation]);

  const selectedActionMeta = actionCatalog.find((item) => item.actionType === actionType);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!investigation || !recommendation) return;

    setSubmitting(true);
    setErrorMsg('');
    try {
      const created = await createApprovalRequest({
        investigationId: investigation.investigationId,
        batchId: investigation.batchId,
        incidentId: investigation.incidentId || null,
        recommendationIndex:
          typeof recommendationIndex === 'number' ? recommendationIndex : undefined,
        recommendationTitle: recommendation.action,
        recommendationDescription: recommendation.rationale || '',
        actionType,
        riskLevel: recommendation.priority || 'HIGH',
        evidenceReferences: evidenceRefs,
        actionPayload: notes.trim() ? { notes: notes.trim() } : {},
      });

      toast.success(`Submitted ${created.approvalId} for human review (PENDING).`);
      onOpenChange(false);
      if (onSubmitted) {
        await onSubmitted(created);
      }
    } catch (error) {
      setErrorMsg(extractApiError(error, 'Failed to submit approval request.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Submit Recommendation for Human Approval</DialogTitle>
          <DialogDescription>
            Creates a <code className="font-mono text-foreground">PENDING</code> approval request
            without altering the original investigation report or executing any action automatically.
          </DialogDescription>
        </DialogHeader>

        {recommendation && investigation && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-semibold text-foreground">
                  {investigation.investigationId} • {investigation.batchId}
                </span>
                <StatusBadge value={recommendation.priority || 'HIGH'} />
              </div>
              <p className="mt-1.5 font-medium text-foreground">{recommendation.action}</p>
              {recommendation.rationale && (
                <p className="mt-1 text-muted-foreground">{recommendation.rationale}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="approval-action-type">Permitted Synthetic Action Type</Label>
              <Select value={actionType} onValueChange={setActionType}>
                <SelectTrigger id="approval-action-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {actionCatalog.map((item) => (
                    <SelectItem key={item.actionType} value={item.actionType}>
                      {item.label} ({item.actionType})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedActionMeta && (
                <p className="text-[11px] text-muted-foreground">
                  {selectedActionMeta.description}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Attached Evidence References ({evidenceRefs.length})</Label>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border bg-card p-2">
                {evidenceRefs.map((ref) => (
                  <span
                    key={ref}
                    className="rounded border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-foreground"
                  >
                    {ref}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="approval-submission-notes">Submission Context (Optional)</Label>
              <Textarea
                id="approval-submission-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Optional analyst context for the QA Approver..."
                className="text-xs"
              />
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-info/30 bg-info/10 p-2.5 text-[11px] text-foreground">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" />
              <span>
                Phase 3 Safety Boundary: Approval and execution are separate steps. No external
                emails, supplier notifications, or physical recalls will ever be executed.
              </span>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {errorMsg}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  'Submit for Human Review'
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
