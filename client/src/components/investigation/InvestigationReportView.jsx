import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileX2,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { StatusBadge } from '../common/StatusBadge.jsx';
import { formatDate, formatNumber } from '../../services/formatters.js';

export function InvestigationReportView({ report }) {
  if (!report) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
        No structured report has been generated yet.
      </div>
    );
  }

  const product = report.identifiedProduct || {};
  const batch = report.batchInformation || {};
  const risk = report.riskAssessment || {};

  return (
    <div className="space-y-5">
      {/* Risk Assessment & Lifecycle Summary */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">Risk Assessment & Summary</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Overall Risk:</span>
            <StatusBadge value={risk.overallRiskLevel || 'UNKNOWN'} />
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-700">
          {report.lifecycleSummary}
        </p>

        {risk.rationale && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
            <strong className="text-slate-900">Assessment Rationale:</strong> {risk.rationale}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-3">
            <div className="text-xs font-semibold text-emerald-900">Confirmed Facts</div>
            {risk.confirmedFacts?.length > 0 ? (
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {risk.confirmedFacts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">None confirmed.</p>
            )}
          </div>

          <div className="rounded-md border border-amber-200 bg-amber-50/40 p-3">
            <div className="text-xs font-semibold text-amber-900">Unverified Risks</div>
            {risk.unverifiedRisks?.length > 0 ? (
              <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                {risk.unverifiedRisks.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">No unverified risks listed.</p>
            )}
          </div>
        </div>
      </section>

      {/* Product & Batch Metadata */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Identified Product
          </h3>
          <dl className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Product Name</dt>
              <dd className="font-medium text-slate-900">{product.productName || 'Unknown'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Product ID</dt>
              <dd className="font-mono text-slate-800">{product.productId || '—'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Manufacturer</dt>
              <dd className="font-medium text-slate-900">
                {product.manufacturerName || '—'}{' '}
                {product.manufacturerId ? `(${product.manufacturerId})` : ''}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Category / GTIN</dt>
              <dd className="font-mono text-slate-800">
                {product.category || '—'} • {product.gtin || '—'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Batch Information
            </h3>
            {batch.batchId && (
              <Link
                to={`/batches/${encodeURIComponent(batch.batchId)}`}
                className="text-xs font-medium text-indigo-700 hover:underline"
              >
                Open Batch Trace →
              </Link>
            )}
          </div>
          <dl className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Batch ID</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {batch.batchId || report.batchId}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Current Status</dt>
              <dd>
                <StatusBadge value={batch.currentStatus || 'UNKNOWN'} />
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Production Quantity</dt>
              <dd className="font-mono text-slate-800">
                {batch.productionQuantity != null
                  ? `${formatNumber(batch.productionQuantity)} ${batch.unit || 'units'}`
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Mfg / Expiry</dt>
              <dd className="text-slate-800">
                {formatDate(batch.manufacturingDate)} / {formatDate(batch.expiryDate)}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Discrepancies */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Discrepancies & Anomalies ({report.discrepancies?.length || 0})
        </h3>
        {report.discrepancies?.length > 0 ? (
          <div className="mt-3 space-y-3">
            {report.discrepancies.map((item, idx) => (
              <div
                key={idx}
                className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{item.title}</span>
                  <StatusBadge value={item.classification} />
                </div>
                <p className="mt-1.5 leading-relaxed text-slate-700">{item.details}</p>
                {item.evidenceRefs?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {item.evidenceRefs.map((ref) => (
                      <span
                        key={ref}
                        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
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
          <p className="mt-2 text-xs text-slate-500">No discrepancies flagged.</p>
        )}
      </section>

      {/* Documents (Missing vs Verified) */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileX2 className="h-4 w-4 text-red-600" />
            Missing / Unverified Documents ({report.missingDocuments?.length || 0})
          </div>
          {report.missingDocuments?.length > 0 ? (
            <div className="mt-3 space-y-2.5 text-xs">
              {report.missingDocuments.map((doc, idx) => (
                <div
                  key={`${doc.documentId || doc.fileName}-${idx}`}
                  className="rounded border border-red-200 bg-red-50/50 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-red-900">
                      {doc.documentId || 'MISSING'}
                    </span>
                    <span className="text-[11px] font-medium text-red-700">
                      {doc.documentType}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-800">{doc.fileName}</div>
                  {doc.impact && <p className="mt-1 text-slate-700">{doc.impact}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No missing documents identified.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileCheck2 className="h-4 w-4 text-emerald-600" />
            Verified Documents ({report.verifiedDocuments?.length || 0})
          </div>
          {report.verifiedDocuments?.length > 0 ? (
            <div className="mt-3 space-y-2.5 text-xs">
              {report.verifiedDocuments.map((doc, idx) => (
                <div
                  key={`${doc.documentId}-${idx}`}
                  className="rounded border border-emerald-200 bg-emerald-50/40 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-emerald-900">
                      {doc.documentId}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700">
                      {doc.documentType}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-800">{doc.fileName}</div>
                  {doc.summary && <p className="mt-1 text-slate-700">{doc.summary}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No verified documents listed.</p>
          )}
        </div>
      </section>

      {/* Findings & Recommendations */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Evidence-Grounded Findings ({report.findings?.length || 0})
          </h3>
          {report.findings?.length > 0 ? (
            <div className="mt-3 space-y-2.5 text-xs">
              {report.findings.map((finding, idx) => (
                <div
                  key={`${finding.findingId}-${idx}`}
                  className="rounded border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-700">
                      {finding.findingId} • {finding.category}
                    </span>
                    <StatusBadge value={finding.confidence} />
                  </div>
                  <p className="mt-1.5 text-slate-800">{finding.statement}</p>
                  {finding.evidenceRefs?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {finding.evidenceRefs.map((ref) => (
                        <span
                          key={ref}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600"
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
            <p className="mt-2 text-xs text-slate-500">No findings recorded.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Recommendations ({report.recommendations?.length || 0})
          </h3>
          {report.recommendations?.length > 0 ? (
            <div className="mt-3 space-y-2.5 text-xs">
              {report.recommendations.map((rec, idx) => (
                <div key={idx} className="rounded border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge value={rec.priority} />
                    {rec.requiresHumanApproval && (
                      <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        Requires Human Approval (Phase 3)
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-medium text-slate-900">{rec.action}</p>
                  {rec.rationale && <p className="mt-1 text-slate-600">{rec.rationale}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No recommendations generated.</p>
          )}
        </div>
      </section>

      {/* Affected Organizations, Evidence References & Limitations */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Building2 className="h-4 w-4 text-slate-600" />
            Affected Organizations ({report.affectedOrganizations?.length || 0})
          </div>
          {report.affectedOrganizations?.length > 0 ? (
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {report.affectedOrganizations.map((org, idx) => (
                <div
                  key={`${org.organizationName}-${idx}`}
                  className="rounded border border-slate-200 bg-slate-50 p-2.5 text-xs"
                >
                  <div className="font-semibold text-slate-900">{org.organizationName}</div>
                  <div className="text-slate-600">
                    {org.role}
                    {org.location ? ` • ${org.location}` : ''}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-xs text-slate-500">None identified.</p>
          )}
        </div>

        <div className="border-t border-slate-200 pt-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Collected Evidence References ({report.evidenceReferences?.length || 0})
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(report.evidenceReferences || []).map((ref) => (
              <span
                key={ref}
                className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-800"
              >
                {ref}
              </span>
            ))}
          </div>
        </div>

        {report.limitations?.length > 0 && (
          <div className="border-t border-slate-200 pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Info className="h-3.5 w-3.5 text-slate-500" />
              Investigation Limitations & Notes
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-600">
              {report.limitations.map((lim, idx) => (
                <li key={idx}>{lim}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
