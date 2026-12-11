import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CheckSquare,
  FileCheck2,
  FileX2,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { Panel } from '../common/UiStates.jsx';
import { formatDate, formatNumber } from '../../services/formatters.js';

function normalizeActionText(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function InvestigationReportView({
  report,
  executionMode = null,
  existingApprovals = [],
  currentUser = null,
  onSubmitApproval = null,
  onRequestSignIn = null,
}) {
  if (!report) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground shadow-card">
        No structured report has been generated yet.
      </div>
    );
  }

  const product = report.identifiedProduct || {};
  const batch = report.batchInformation || {};
  const risk = report.riskAssessment || {};
  const isOfflineMode =
    executionMode === 'deterministic' ||
    (!executionMode &&
      (report.limitations || []).some((item) =>
        /deterministic evidence synthesis/i.test(String(item))
      ));

  return (
    <div className="space-y-5">
      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <span>Risk Assessment & Lifecycle Summary</span>
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isOfflineMode
                  ? 'border-[#0B1F3A]/20 bg-[#0B1F3A]/10 text-[#0B1F3A]'
                  : 'border-info/30 bg-info/10 text-info'
              }`}
            >
              {isOfflineMode ? 'Offline Deterministic Mode' : 'AI Agent Mode'}
            </span>
            <span className="text-xs text-muted-foreground">Overall Risk:</span>
            <StatusBadge value={risk.overallRiskLevel || 'UNKNOWN'} />
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-foreground">{report.lifecycleSummary}</p>

        {risk.rationale && (
          <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-foreground">
            <strong className="font-semibold">Assessment Rationale:</strong> {risk.rationale}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-success/30 bg-success/5 p-3.5">
            <div className="text-xs font-semibold text-foreground">Confirmed Facts</div>
            {risk.confirmedFacts?.length > 0 ? (
              <ul className="mt-2 space-y-1.5 text-xs text-foreground">
                {risk.confirmedFacts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">None confirmed.</p>
            )}
          </div>

          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3.5">
            <div className="text-xs font-semibold text-foreground">Unverified Risks</div>
            {risk.unverifiedRisks?.length > 0 ? (
              <ul className="mt-2 space-y-1.5 text-xs text-foreground">
                {risk.unverifiedRisks.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-foreground" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">No unverified risks listed.</p>
            )}
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Identified Product">
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Product Name</dt>
              <dd className="font-medium text-foreground">{product.productName || 'Unknown'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Product ID</dt>
              <dd className="font-mono text-foreground">{product.productId || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Manufacturer</dt>
              <dd className="font-medium text-foreground">
                {product.manufacturerName || '—'}{' '}
                {product.manufacturerId ? `(${product.manufacturerId})` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Category / GTIN</dt>
              <dd className="font-mono text-foreground">
                {product.category || '—'} • {product.gtin || '—'}
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel
          title="Batch Information"
          action={
            batch.batchId && (
              <Link
                to={`/batches/${encodeURIComponent(batch.batchId)}`}
                className="text-xs font-medium text-primary hover:underline"
              >
                Open Batch Trace →
              </Link>
            )
          }
        >
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Batch ID</dt>
              <dd className="font-mono font-semibold text-foreground">
                {batch.batchId || report.batchId}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Current Status</dt>
              <dd>
                <StatusBadge value={batch.currentStatus || 'UNKNOWN'} />
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Production Quantity</dt>
              <dd className="font-mono text-foreground">
                {batch.productionQuantity != null
                  ? `${formatNumber(batch.productionQuantity)} ${batch.unit || 'units'}`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Mfg / Expiry</dt>
              <dd className="text-foreground">
                {formatDate(batch.manufacturingDate)} / {formatDate(batch.expiryDate)}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <Panel title={`Discrepancies & Anomalies (${report.discrepancies?.length || 0})`}>
        {report.discrepancies?.length > 0 ? (
          <div className="space-y-3">
            {report.discrepancies.map((item, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-border bg-muted/30 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{item.title}</span>
                  <StatusBadge value={item.classification} />
                </div>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{item.details}</p>
                {item.evidenceRefs?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {item.evidenceRefs.map((ref) => (
                      <span
                        key={ref}
                        className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-foreground"
                      >
                        {ref}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">No discrepancies flagged.</p>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <FileX2 className="h-4 w-4 text-destructive" />
              <span>Missing / Unverified Documents ({report.missingDocuments?.length || 0})</span>
            </span>
          }
        >
          {report.missingDocuments?.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {report.missingDocuments.map((doc, idx) => (
                <div
                  key={`${doc.documentId || doc.fileName}-${idx}`}
                  className="rounded-lg border border-destructive/30 bg-destructive/5 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-destructive">
                      {doc.documentId || 'MISSING'}
                    </span>
                    <span className="text-[11px] font-medium text-destructive">
                      {doc.documentType}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-foreground">{doc.fileName}</div>
                  {doc.impact && <p className="mt-1 text-muted-foreground">{doc.impact}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No missing documents identified.</p>
          )}
        </Panel>

        <Panel
          title={
            <span className="inline-flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-success" />
              <span>Verified Documents ({report.verifiedDocuments?.length || 0})</span>
            </span>
          }
        >
          {report.verifiedDocuments?.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {report.verifiedDocuments.map((doc, idx) => (
                <div
                  key={`${doc.documentId}-${idx}`}
                  className="rounded-lg border border-success/30 bg-success/5 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-success">
                      {doc.documentId}
                    </span>
                    <span className="text-[11px] font-medium text-success">
                      {doc.documentType}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-foreground">{doc.fileName}</div>
                  {doc.summary && <p className="mt-1 text-muted-foreground">{doc.summary}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No verified documents listed.</p>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title={`Evidence-Grounded Findings (${report.findings?.length || 0})`}>
          {report.findings?.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {report.findings.map((finding, idx) => (
                <div
                  key={`${finding.findingId}-${idx}`}
                  className="rounded-lg border border-border bg-muted/30 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-foreground">
                      {finding.findingId} • {finding.category}
                    </span>
                    <StatusBadge value={finding.confidence} />
                  </div>
                  <p className="mt-1.5 text-foreground">{finding.statement}</p>
                  {finding.evidenceRefs?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {finding.evidenceRefs.map((ref) => (
                        <span
                          key={ref}
                          className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No findings recorded.</p>
          )}
        </Panel>

        <Panel title={`Recommendations (${report.recommendations?.length || 0})`}>
          {report.recommendations?.length > 0 ? (
            <div className="space-y-2.5 text-xs">
              {report.recommendations.map((rec, idx) => {
                const normalizedRecAction = normalizeActionText(rec.action);
                const linkedApproval = existingApprovals.find(
                  (item) => normalizeActionText(item.recommendationTitle) === normalizedRecAction
                );
                const canSubmit =
                  currentUser?.role === 'QA_ANALYST' || currentUser?.role === 'QA_APPROVER';

                return (
                  <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge value={rec.priority} />
                      {rec.requiresHumanApproval && (
                        <span className="rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[11px] font-medium text-info">
                          Requires Human Approval
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 font-medium text-foreground">{rec.action}</p>
                    {rec.rationale && <p className="mt-1 text-muted-foreground">{rec.rationale}</p>}

                    {(linkedApproval || onSubmitApproval) && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                        {linkedApproval ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {linkedApproval.approvalId}
                            </span>
                            <StatusBadge value={linkedApproval.status} />
                            <Link
                              to={`/approvals?id=${encodeURIComponent(linkedApproval.approvalId)}`}
                              className="text-[11px] font-medium text-primary hover:underline"
                            >
                              Open in Approval Center
                            </Link>
                          </div>
                        ) : !currentUser ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onRequestSignIn && onRequestSignIn()}
                          >
                            <CheckSquare className="h-3.5 w-3.5" />
                            Sign In to Request Approval
                          </Button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!canSubmit}
                              onClick={() => onSubmitApproval(rec, idx)}
                            >
                              <CheckSquare className="h-3.5 w-3.5" />
                              Submit for Human Approval
                            </Button>
                            {!canSubmit && (
                              <span className="text-[11px] text-muted-foreground">
                                Viewer role cannot submit approval requests.
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No recommendations generated.</p>
          )}
        </Panel>
      </div>

      <Panel
        title={
          <span className="inline-flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            <span>Affected Organizations & Evidence References</span>
          </span>
        }
        bodyClassName="space-y-4"
      >
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Affected Organizations ({report.affectedOrganizations?.length || 0})
          </div>
          {report.affectedOrganizations?.length > 0 ? (
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {report.affectedOrganizations.map((org, idx) => (
                <div
                  key={`${org.organizationName}-${idx}`}
                  className="rounded-lg border border-border bg-muted/30 p-3 text-xs"
                >
                  <div className="font-semibold text-foreground">{org.organizationName}</div>
                  <div className="text-muted-foreground">
                    {org.role}
                    {org.location ? ` • ${org.location}` : ''}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-muted-foreground">None identified.</p>
          )}
        </div>

        <div className="border-t border-border pt-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Collected Evidence References ({report.evidenceReferences?.length || 0})
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(report.evidenceReferences || []).map((ref) => (
              <span
                key={ref}
                className="rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-foreground"
              >
                {ref}
              </span>
            ))}
          </div>
        </div>

        {report.limitations?.length > 0 && (
          <div className="border-t border-border pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Info className="h-3.5 w-3.5 text-primary" />
              Investigation Limitations & Notes
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              {report.limitations.map((lim, idx) => (
                <li key={idx}>{lim}</li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </div>
  );
}
