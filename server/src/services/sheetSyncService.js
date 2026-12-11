import { getEnv } from '../config/env.js';
import {
  ApprovalRequest,
  AuditLog,
  Batch,
  Document,
  Incident,
  Investigation,
  Product,
  SupplyChainEvent,
} from '../models/index.js';

function formatIsoTimestamp(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function formatShortDate(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10);
}

function asString(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

function asNumberOrString(value) {
  if (value === null || value === undefined || value === '') return '';
  return typeof value === 'number' ? value : String(value);
}

function columnLetter(colIndexOneBased) {
  let result = '';
  let n = colIndexOneBased;
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function defaultModels() {
  return {
    Product,
    Batch,
    Incident,
    Investigation,
    ApprovalRequest,
    AuditLog,
    Document,
    SupplyChainEvent,
  };
}

/**
 * Build a clean 9-tab governance workbook snapshot from MongoDB models (read-only).
 * Preserves MongoDB as authoritative source of truth and outputs deterministic tabular rows
 * compatible with `gsheets mutate batch` and Google Apps Script webhooks.
 */
export async function buildGovernanceWorkbook({
  models = defaultModels(),
  syncedAt = new Date(),
  includeClearOps = false,
  clearRowLimit = 500,
} = {}) {
  const syncedAtIso = formatIsoTimestamp(syncedAt);

  const [
    products,
    batches,
    incidents,
    investigations,
    approvals,
    auditLogs,
    documents,
    events,
  ] = await Promise.all([
    models.Product.find().sort({ productId: 1 }).lean(),
    models.Batch.find().sort({ batchId: 1 }).lean(),
    models.Incident.find().sort({ incidentId: 1 }).lean(),
    models.Investigation.find().sort({ investigationId: 1 }).lean(),
    models.ApprovalRequest.find().sort({ approvalId: 1 }).lean(),
    models.AuditLog.find().sort({ timestamp: -1, auditId: -1 }).lean(),
    models.Document.find().sort({ documentId: 1 }).lean(),
    models.SupplyChainEvent.find().sort({ timestamp: 1, eventId: 1 }).lean(),
  ]);

  const productNameById = new Map(products.map((p) => [p.productId, p.productName]));

  const overviewRows = [
    ['RecallPilot AI — Live Governance & Recall Ledger', '', '', '', ''],
    [
      `Source: MongoDB Atlas (recallpilot) | Synced At (UTC): ${syncedAtIso} | Mode: One-Way Governance Mirror`,
      '',
      '',
      '',
      '',
    ],
    ['', '', '', '', ''],
    ['Category', 'Governance Metric', 'Live Count', 'Source Range', 'Human Reviewer Note'],
    ['Registry', 'Total Products', '=COUNTA(Products!A2:A)', 'Products!A2:A', 'Product catalog (read-only demo registry)'],
    ['Registry', 'Total Batches', '=COUNTA(Batches!A2:A)', 'Batches!A2:A', 'Production lots tracked across facilities'],
    [
      'Batches',
      'Batches QUARANTINED / HOLD',
      '=COUNTIF(Batches!G2:G, "QUARANTINED") + COUNTIF(Batches!G2:G, "HOLD")',
      'Batches!G2:G',
      'Quarantined or held pending QA review',
    ],
    [
      'Batches',
      'Batches UNDER_INVESTIGATION',
      '=COUNTIF(Batches!G2:G, "UNDER_INVESTIGATION")',
      'Batches!G2:G',
      'Active traceability & compliance checks',
    ],
    [
      'Batches',
      'Batches RELEASED / DISTRIBUTED / IN_TRANSIT',
      '=COUNTIF(Batches!G2:G, "RELEASED") + COUNTIF(Batches!G2:G, "DISTRIBUTED") + COUNTIF(Batches!G2:G, "IN_TRANSIT")',
      'Batches!G2:G',
      'Active / released logistics batches',
    ],
    ['Incidents', 'Total Incidents', '=COUNTA(Incidents!A2:A)', 'Incidents!A2:A', 'Safety, quality, and transit incident tickets'],
    [
      'Incidents',
      'Active Incidents (OPEN / INVESTIGATING / PENDING_APPROVAL)',
      '=COUNTIF(Incidents!E2:E, "OPEN") + COUNTIF(Incidents!E2:E, "INVESTIGATING") + COUNTIF(Incidents!E2:E, "PENDING_APPROVAL")',
      'Incidents!E2:E',
      'Unclosed safety/quality incidents',
    ],
    ['Investigations', 'Total Investigations', '=COUNTA(Investigations!A2:A)', 'Investigations!A2:A', 'Autonomous + deterministic investigation runs'],
    [
      'Investigations',
      'Completed Investigations',
      '=COUNTIF(Investigations!E2:E, "COMPLETED")',
      'Investigations!E2:E',
      'Evidence-backed investigation reports ready',
    ],
    [
      'Investigations',
      'Failed / Insufficient Evidence Runs',
      '=COUNTIF(Investigations!E2:E, "FAILED") + COUNTIF(Investigations!E2:E, "INSUFFICIENT_EVIDENCE")',
      'Investigations!E2:E',
      'Rate-limited or incomplete investigation runs',
    ],
    ['Approvals', 'Pending Human Approvals', '=COUNTIF(Approvals!H2:H, "PENDING")', 'Approvals!H2:H', 'Awaiting QA Approver review in Approval Center'],
    ['Approvals', 'Approved (Ready to Execute)', '=COUNTIF(Approvals!H2:H, "APPROVED")', 'Approvals!H2:H', 'Human-approved requests awaiting explicit execution'],
    ['Approvals', 'Executed Actions', '=COUNTIF(Approvals!H2:H, "EXECUTED")', 'Approvals!H2:H', 'Explicitly executed permitted synthetic actions'],
    ['Approvals', 'Rejected Requests', '=COUNTIF(Approvals!H2:H, "REJECTED")', 'Approvals!H2:H', 'Rejected by QA Approver with mandatory rationale'],
    ['Approvals', 'Failed Executions', '=COUNTIF(Approvals!H2:H, "EXECUTION_FAILED")', 'Approvals!H2:H', 'Halted/failed synthetic executions (auditable)'],
    ['Documents', 'Documents MISSING', '=COUNTIF(Documents!E2:E, "MISSING")', 'Documents!E2:E', 'Verification gap only (NOT proof of contamination)'],
    ['Documents', 'Documents DISCREPANCY', '=COUNTIF(Documents!E2:E, "DISCREPANCY")', 'Documents!E2:E', 'Quantity or certificate mismatches flagged'],
    ['Governance', 'Audit Log Events', '=COUNTA(Audit_Logs!A2:A)', 'Audit_Logs!A2:A', 'Append-only application audit trail events'],
    ['Traceability', 'Supply-Chain Events', '=COUNTA(SupplyChain_Events!A2:A)', 'SupplyChain_Events!A2:A', 'Manufacturing, warehouse, shipment, retail events'],
    ['', '', '', '', ''],
    ['SAFETY & GOVERNANCE ARCHITECTURE', '', '', '', ''],
    [
      'Source of Truth',
      'MongoDB Atlas (recallpilot)',
      'Authoritative',
      'App + API',
      'Enforces RBAC, signed sessions, two-step Approve -> Execute lock, and AuditLogs',
    ],
    [
      'Sheet Sync Mode',
      'One-Way Mirror',
      'MongoDB -> Sheets',
      'All 8 Data Tabs',
      'Refreshed via RecallPilot sheets export/webhook; prevents bypassing QA approval RBAC',
    ],
    [
      'Compliance Guardrail',
      'Missing Documents != Contamination',
      'Enforced',
      'Investigations & Documents',
      'Missing lab/QC records are flagged strictly as documentation gaps pending verification',
    ],
  ];

  const productsRows = [
    ['Product ID', 'Product Name', 'Category', 'Manufacturer ID', 'Manufacturer Name', 'GTIN', 'Description', 'Demo Data', 'Updated At'],
    ...products.map((p) => [
      asString(p.productId),
      asString(p.productName),
      asString(p.category),
      asString(p.manufacturerId),
      asString(p.manufacturerName),
      asString(p.gtin),
      asString(p.description),
      p.isSynthetic ? 'TRUE' : 'FALSE',
      formatIsoTimestamp(p.updatedAt || p.createdAt),
    ]),
  ];

  const batchesRows = [
    ['Batch ID', 'Product ID', 'Product Name', 'Mfg Date', 'Expiry Date', 'Quantity', 'Current Status', 'Unit', 'Demo Data', 'Updated At'],
    ...batches.map((b) => [
      asString(b.batchId),
      asString(b.productId),
      asString(productNameById.get(b.productId) || ''),
      formatShortDate(b.manufacturingDate),
      formatShortDate(b.expiryDate),
      asNumberOrString(b.productionQuantity),
      asString(b.currentStatus),
      asString(b.unit),
      b.isSynthetic ? 'TRUE' : 'FALSE',
      formatIsoTimestamp(b.updatedAt || b.createdAt),
    ]),
  ];

  const incidentsRows = [
    ['Incident ID', 'Batch ID', 'Incident Type', 'Severity', 'Status', 'Reported By', 'Description', 'Created At', 'Updated At'],
    ...incidents.map((i) => [
      asString(i.incidentId),
      asString(i.batchId),
      asString(i.incidentType),
      asString(i.severity),
      asString(i.status),
      asString(i.reportedBy),
      asString(i.description),
      formatIsoTimestamp(i.createdAt),
      formatIsoTimestamp(i.updatedAt || i.createdAt),
    ]),
  ];

  const investigationsRows = [
    [
      'Investigation ID',
      'Incident ID',
      'Batch ID',
      'Execution Mode',
      'Agent Status',
      'Human Decision Status',
      'Latest Approval ID',
      'Risk Level',
      'Model',
      'Iterations',
      'Findings Count',
      'Recommendations Count',
      'Discrepancies Count',
      'Human Decision Summary',
      'Stopping Reason',
      'Completed / Updated At',
    ],
    ...investigations.map((inv) => [
      asString(inv.investigationId),
      asString(inv.incidentId),
      asString(inv.batchId),
      asString(inv.executionMode || 'agent'),
      asString(inv.agentStatus),
      asString(inv.humanDecisionStatus || 'NOT_SUBMITTED'),
      asString(inv.latestApprovalId),
      asString(inv.finalReport?.riskAssessment?.overallRiskLevel || ''),
      asString(inv.model),
      asNumberOrString(inv.iterationCount),
      Array.isArray(inv.finalReport?.findings)
        ? inv.finalReport.findings.length
        : Array.isArray(inv.findings)
          ? inv.findings.length
          : 0,
      Array.isArray(inv.finalReport?.recommendations) ? inv.finalReport.recommendations.length : 0,
      Array.isArray(inv.finalReport?.discrepancies) ? inv.finalReport.discrepancies.length : 0,
      asString(inv.humanDecisionSummary),
      asString(inv.stoppingReason),
      formatIsoTimestamp(inv.completedAt || inv.updatedAt || inv.createdAt),
    ]),
  ];

  const approvalsRows = [
    [
      'Approval ID',
      'Investigation ID',
      'Incident ID',
      'Batch ID',
      'Action Type',
      'Risk Level',
      'Recommendation Title',
      'Status',
      'Requested By',
      'Requested At',
      'Decided By',
      'Decision At',
      'Decision / Rejection Notes',
      'Executed By',
      'Executed At',
      'Execution Result',
    ],
    ...approvals.map((a) => [
      asString(a.approvalId),
      asString(a.investigationId),
      asString(a.incidentId),
      asString(a.batchId),
      asString(a.actionType),
      asString(a.riskLevel),
      asString(a.recommendationTitle),
      asString(a.status),
      a.requestedBy?.actorName ? `${a.requestedBy.actorName} (${a.requestedBy.actorRole || ''})` : '',
      formatIsoTimestamp(a.requestedAt),
      a.decisionBy?.actorName ? `${a.decisionBy.actorName} (${a.decisionBy.actorRole || ''})` : '',
      formatIsoTimestamp(a.decisionAt),
      asString(a.rejectionReason || a.decisionNotes),
      a.executedBy?.actorName ? `${a.executedBy.actorName} (${a.executedBy.actorRole || ''})` : '',
      formatIsoTimestamp(a.executedAt),
      asString(a.executionResult?.summary || a.executionResult?.errorMessage),
    ]),
  ];

  const auditLogsRows = [
    [
      'Audit ID',
      'Timestamp',
      'Category',
      'Event Type',
      'Outcome',
      'Actor Name',
      'Actor Role',
      'Target Type',
      'Target ID',
      'Investigation ID',
      'Incident ID',
      'Batch ID',
      'Summary',
    ],
    ...auditLogs.map((l) => [
      asString(l.auditId),
      formatIsoTimestamp(l.timestamp || l.createdAt),
      asString(l.category),
      asString(l.eventType),
      asString(l.outcome),
      asString(l.actor?.actorName),
      asString(l.actor?.actorRole),
      asString(l.targetType),
      asString(l.targetId),
      asString(l.investigationId),
      asString(l.incidentId),
      asString(l.batchId),
      asString(l.summary),
    ]),
  ];

  const documentsRows = [
    ['Document ID', 'Batch ID', 'Document Type', 'File Name', 'Verification Status', 'File Path', 'Extracted Data Summary', 'Updated At'],
    ...documents.map((d) => [
      asString(d.documentId),
      asString(d.batchId),
      asString(d.documentType),
      asString(d.fileName),
      asString(d.verificationStatus),
      asString(d.filePath),
      d.extractedData && typeof d.extractedData === 'object' ? JSON.stringify(d.extractedData) : asString(d.extractedData),
      formatIsoTimestamp(d.updatedAt || d.createdAt),
    ]),
  ];

  const eventsRows = [
    ['Event ID', 'Batch ID', 'Event Type', 'Timestamp', 'Organization', 'Location', 'Quantity', 'Reference ID', 'Notes'],
    ...events.map((e) => [
      asString(e.eventId),
      asString(e.batchId),
      asString(e.eventType),
      formatIsoTimestamp(e.timestamp || e.createdAt),
      asString(e.organizationName),
      asString(e.location),
      asNumberOrString(e.quantity),
      asString(e.referenceId),
      asString(e.notes),
    ]),
  ];

  const tabs = [
    { name: 'Overview', rows: overviewRows, valueInput: 'USER_ENTERED' },
    { name: 'Products', rows: productsRows, valueInput: 'RAW' },
    { name: 'Batches', rows: batchesRows, valueInput: 'RAW' },
    { name: 'Incidents', rows: incidentsRows, valueInput: 'RAW' },
    { name: 'Investigations', rows: investigationsRows, valueInput: 'RAW' },
    { name: 'Approvals', rows: approvalsRows, valueInput: 'RAW' },
    { name: 'Audit_Logs', rows: auditLogsRows, valueInput: 'RAW' },
    { name: 'Documents', rows: documentsRows, valueInput: 'RAW' },
    { name: 'SupplyChain_Events', rows: eventsRows, valueInput: 'RAW' },
  ];

  const batchOps = [];
  for (const tab of tabs) {
    const numRows = tab.rows.length;
    const numCols = tab.rows[0].length;
    const endCol = columnLetter(numCols);
    if (includeClearOps) {
      batchOps.push({
        op: 'clear',
        range: `${tab.name}!A1:${endCol}${Math.max(clearRowLimit, numRows + 50)}`,
      });
    }
    batchOps.push({
      op: 'write',
      range: `${tab.name}!A1:${endCol}${numRows}`,
      data: tab.rows,
      value_input: tab.valueInput,
    });
  }

  return {
    syncedAt: syncedAtIso,
    counts: {
      products: products.length,
      batches: batches.length,
      incidents: incidents.length,
      investigations: investigations.length,
      approvals: approvals.length,
      auditLogs: auditLogs.length,
      documents: documents.length,
      events: events.length,
    },
    tabs,
    batchOps,
  };
}

/**
 * Push the latest MongoDB governance snapshot to an optional Google Apps Script Web App URL.
 * Completely silent no-op when GOOGLE_SHEETS_WEBHOOK_URL is not configured.
 * Never throws or rolls back authoritative MongoDB state on webhook failure.
 */
export async function dispatchGovernanceSheetWebhook({
  reason = 'MANUAL_SYNC',
  entityType = null,
  entityId = null,
  models = defaultModels(),
  envOverride = null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const env = envOverride || getEnv();
  const webhookUrl = String(env.GOOGLE_SHEETS_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    return {
      synced: false,
      skipped: true,
      reason: 'GOOGLE_SHEETS_WEBHOOK_URL not configured',
    };
  }

  if (typeof fetchImpl !== 'function') {
    return {
      synced: false,
      skipped: false,
      reason: 'Global fetch is unavailable',
    };
  }

  try {
    const workbook = await buildGovernanceWorkbook({ models });
    const headers = {
      'Content-Type': 'application/json',
    };
    if (env.GOOGLE_SHEETS_WEBHOOK_SECRET) {
      headers['x-recallpilot-webhook-secret'] = env.GOOGLE_SHEETS_WEBHOOK_SECRET;
    }

    const payload = {
      source: 'RecallPilot-AI',
      mode: 'ONE_WAY_MIRROR',
      reason,
      entityType,
      entityId,
      syncedAt: workbook.syncedAt,
      spreadsheetId: env.GOOGLE_SHEETS_ID || '',
      secret: env.GOOGLE_SHEETS_WEBHOOK_SECRET || '',
      counts: workbook.counts,
      tabs: workbook.tabs.map((tab) => ({
        name: tab.name,
        valueInput: tab.valueInput,
        rows: tab.rows,
      })),
    };

    const response = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
    });

    if (!response.ok) {
      return {
        synced: false,
        skipped: false,
        status: response.status,
        error: `Google Sheets webhook returned HTTP ${response.status}`,
      };
    }

    return {
      synced: true,
      skipped: false,
      status: response.status,
      syncedAt: workbook.syncedAt,
      counts: workbook.counts,
    };
  } catch (error) {
    return {
      synced: false,
      skipped: false,
      error: error?.message || 'Google Sheets webhook request failed',
    };
  }
}

let pendingSyncTimer = null;
let latestScheduledMeta = null;

/**
 * Coalesced non-blocking webhook trigger invoked after MongoDB mutations.
 * Returns immediately with zero timers or DB reads unless GOOGLE_SHEETS_WEBHOOK_URL is set.
 */
export function scheduleGovernanceSheetSync({
  reason = 'STATE_CHANGE',
  entityType = null,
  entityId = null,
} = {}) {
  let webhookUrl = '';
  try {
    webhookUrl = String(getEnv().GOOGLE_SHEETS_WEBHOOK_URL || '').trim();
  } catch {
    webhookUrl = '';
  }

  if (!webhookUrl) {
    return { scheduled: false, skipped: true };
  }

  latestScheduledMeta = { reason, entityType, entityId };
  if (pendingSyncTimer) {
    clearTimeout(pendingSyncTimer);
  }

  pendingSyncTimer = setTimeout(() => {
    const meta = latestScheduledMeta || { reason };
    pendingSyncTimer = null;
    latestScheduledMeta = null;
    dispatchGovernanceSheetWebhook(meta).catch(() => {});
  }, 300);

  if (typeof pendingSyncTimer.unref === 'function') {
    pendingSyncTimer.unref();
  }

  return { scheduled: true, skipped: false };
}
