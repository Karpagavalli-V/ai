import { z } from 'zod';

export const InvestigationReportSchema = z.object({
  incidentId: z.string().nullable().default(null),
  batchId: z.string().min(1),
  investigationStatus: z
    .enum(['COMPLETED', 'INSUFFICIENT_EVIDENCE', 'MAX_ITERATIONS_REACHED', 'TIMED_OUT', 'FAILED'])
    .default('COMPLETED'),
  identifiedProduct: z
    .object({
      productId: z.string().nullable().default(null),
      productName: z.string().nullable().default(null),
      category: z.string().nullable().default(null),
      manufacturerId: z.string().nullable().default(null),
      manufacturerName: z.string().nullable().default(null),
      gtin: z.string().nullable().default(null),
    })
    .default({}),
  batchInformation: z
    .object({
      batchId: z.string().default(''),
      manufacturingDate: z.string().nullable().default(null),
      expiryDate: z.string().nullable().default(null),
      productionQuantity: z.number().nullable().default(null),
      unit: z.string().nullable().default(null),
      currentStatus: z.string().nullable().default(null),
    })
    .default({}),
  lifecycleSummary: z.string().default('No lifecycle summary generated.'),
  affectedOrganizations: z
    .array(
      z.object({
        organizationName: z.string(),
        role: z.string().default('Supply-Chain Participant'),
        location: z.string().nullable().default(null),
        evidenceRefs: z.array(z.string()).default([]),
      })
    )
    .default([]),
  verifiedDocuments: z
    .array(
      z.object({
        documentId: z.string(),
        documentType: z.string().default('UNKNOWN'),
        fileName: z.string().default(''),
        summary: z.string().default(''),
      })
    )
    .default([]),
  missingDocuments: z
    .array(
      z.object({
        documentId: z.string().nullable().default(null),
        documentType: z.string().default('UNKNOWN'),
        fileName: z.string().default(''),
        impact: z.string().default(''),
      })
    )
    .default([]),
  discrepancies: z
    .array(
      z.object({
        title: z.string(),
        classification: z
          .enum(['CONFIRMED_DISCREPANCY', 'UNVERIFIED_RISK', 'DATA_INTEGRITY_WARNING'])
          .default('CONFIRMED_DISCREPANCY'),
        details: z.string(),
        evidenceRefs: z.array(z.string()).default([]),
      })
    )
    .default([]),
  riskAssessment: z
    .object({
      overallRiskLevel: z
        .enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNKNOWN'])
        .default('UNKNOWN'),
      confirmedFacts: z.array(z.string()).default([]),
      unverifiedRisks: z.array(z.string()).default([]),
      rationale: z.string().default(''),
    })
    .default({}),
  findings: z
    .array(
      z.object({
        findingId: z.string().default('FND-1'),
        category: z.string().default('General'),
        statement: z.string(),
        evidenceRefs: z.array(z.string()).default([]),
        confidence: z.enum(['CONFIRMED', 'UNVERIFIED']).default('CONFIRMED'),
      })
    )
    .default([]),
  recommendations: z
    .array(
      z.object({
        priority: z.enum(['IMMEDIATE', 'HIGH', 'MEDIUM', 'LOW']).default('MEDIUM'),
        action: z.string(),
        rationale: z.string().default(''),
        requiresHumanApproval: z.boolean().default(true),
      })
    )
    .default([]),
  evidenceReferences: z.array(z.string()).default([]),
  executedToolCalls: z
    .array(
      z.object({
        toolName: z.string(),
        arguments: z.record(z.any()).default({}),
        status: z.string(),
      })
    )
    .default([]),
  limitations: z.array(z.string()).default([]),
});

export function buildGroundedToolCalls(executionState) {
  return (executionState?.toolCalls || []).map((call) => ({
    toolName: call.toolName,
    arguments: call.arguments || {},
    status: call.status,
  }));
}

function toIsoOrNull(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function inferRoleFromEventType(eventType = '') {
  switch (String(eventType).toUpperCase()) {
    case 'MANUFACTURED':
    case 'MANUFACTURING':
    case 'QUALITY_INSPECTION':
      return 'Manufacturer / QA';
    case 'WAREHOUSE_INTAKE':
    case 'SHIPMENT_DISPATCHED':
      return 'Warehouse / Logistics';
    case 'DISTRIBUTOR_RECEIVED':
      return 'Distributor';
    case 'RETAILER_DELIVERED':
      return 'Retailer';
    case 'QUARANTINE_PLACED':
    case 'QUARANTINED':
    case 'HOLD':
    case 'DISCREPANCY_FLAGGED':
      return 'Compliance / Control';
    default:
      return 'Supply-Chain Participant';
  }
}

function summarizeVerifiedDocumentData(doc) {
  const extracted = doc?.extractedData || {};
  const parts = [];
  if (extracted.certificateNumber) parts.push(`Cert ${extracted.certificateNumber}`);
  if (extracted.invoiceNumber) parts.push(`Invoice ${extracted.invoiceNumber}`);
  if (extracted.packingSlipId) parts.push(`Packing Slip ${extracted.packingSlipId}`);
  if (extracted.billedQuantity != null) parts.push(`billed qty ${extracted.billedQuantity}`);
  if (extracted.totalUnits != null) parts.push(`total units ${extracted.totalUnits}`);
  if (extracted.batchQuantityVerified != null) {
    parts.push(`verified qty ${extracted.batchQuantityVerified}`);
  }
  if (extracted.moisturePercent != null) parts.push(`moisture ${extracted.moisturePercent}%`);
  if (extracted.hmfMgPerKg != null) parts.push(`HMF ${extracted.hmfMgPerKg} mg/kg`);

  return parts.length > 0
    ? `Verified (${parts.join(', ')}).`
    : `Verified document record (${doc.documentType}).`;
}

function extractBatchAndProduct(successfulCalls, fallbackBatchId, fallbackIncidentId) {
  let latestBatch = null;
  let latestProduct = null;
  let fallbackTraceOrShip = null;
  const incidentMap = new Map();

  for (const call of successfulCalls) {
    if (call.output?.found !== true || !call.output?.data) continue;
    const data = call.output.data;

    if (call.toolName === 'getBatchDetails') {
      latestBatch = data;
      for (const inc of data.linkedIncidents || []) {
        if (inc?.incidentId) {
          incidentMap.set(inc.incidentId, inc);
        }
      }
    } else if (call.toolName === 'getProductDetails') {
      latestProduct = data;
    } else if (call.toolName === 'traceBatchJourney' || call.toolName === 'getShipmentRecords') {
      fallbackTraceOrShip = data;
    }
  }

  const summaryProd = latestBatch?.productSummary || null;
  const identifiedProduct = {
    productId: latestProduct?.productId ?? summaryProd?.productId ?? latestBatch?.productId ?? null,
    productName: latestProduct?.productName ?? summaryProd?.productName ?? null,
    category: latestProduct?.category ?? summaryProd?.category ?? null,
    manufacturerId: latestProduct?.manufacturerId ?? summaryProd?.manufacturerId ?? null,
    manufacturerName: latestProduct?.manufacturerName ?? summaryProd?.manufacturerName ?? null,
    gtin: latestProduct?.gtin ?? summaryProd?.gtin ?? null,
  };

  const batchInformation = {
    batchId: latestBatch?.batchId || fallbackTraceOrShip?.batchId || fallbackBatchId,
    manufacturingDate: toIsoOrNull(latestBatch?.manufacturingDate),
    expiryDate: toIsoOrNull(latestBatch?.expiryDate),
    productionQuantity:
      latestBatch?.productionQuantity ?? fallbackTraceOrShip?.productionQuantity ?? null,
    unit: latestBatch?.unit ?? fallbackTraceOrShip?.unit ?? null,
    currentStatus: latestBatch?.currentStatus ?? fallbackTraceOrShip?.currentStatus ?? null,
  };

  const linkedIncidents = Array.from(incidentMap.values());
  const resolvedIncidentId = fallbackIncidentId || linkedIncidents[0]?.incidentId || null;

  return {
    resolvedIncidentId,
    identifiedProduct,
    batchInformation,
    linkedIncidents,
    hasBatchOrProductRecord: Boolean(latestBatch || latestProduct),
  };
}

function extractTimelineAndOrganizations(successfulCalls) {
  const eventMap = new Map();

  for (const call of successfulCalls) {
    const data = call.output?.data;
    if (!data) continue;

    const candidateEvents = [];
    if (call.toolName === 'traceBatchJourney' && Array.isArray(data.events)) {
      candidateEvents.push(...data.events);
    } else if (call.toolName === 'getShipmentRecords') {
      candidateEvents.push(
        ...(Array.isArray(data.shipmentDispatches)
          ? data.shipmentDispatches.map((e) => ({ ...e, eventType: 'SHIPMENT_DISPATCHED' }))
          : []),
        ...(Array.isArray(data.distributorReceipts)
          ? data.distributorReceipts.map((e) => ({ ...e, eventType: 'DISTRIBUTOR_RECEIVED' }))
          : []),
        ...(Array.isArray(data.retailerDeliveries)
          ? data.retailerDeliveries.map((e) => ({ ...e, eventType: 'RETAILER_DELIVERED' }))
          : [])
      );
    }

    for (const evt of candidateEvents) {
      if (!evt?.eventId) continue;
      if (!eventMap.has(evt.eventId) || call.toolName === 'traceBatchJourney') {
        eventMap.set(evt.eventId, evt);
      }
    }
  }

  const events = Array.from(eventMap.values()).sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    if (ta !== tb) return ta - tb;
    return String(a.eventId).localeCompare(String(b.eventId));
  });

  const orgMap = new Map();
  for (const evt of events) {
    if (!evt.organizationName) continue;
    const role = inferRoleFromEventType(evt.eventType);
    const key = `${evt.organizationName}::${role}`;
    if (!orgMap.has(key)) {
      orgMap.set(key, {
        organizationName: evt.organizationName,
        role,
        location: evt.location || null,
        evidenceRefs: new Set(),
      });
    }
    const entry = orgMap.get(key);
    entry.evidenceRefs.add(evt.eventId);
    if (evt.referenceId) {
      entry.evidenceRefs.add(evt.referenceId);
    }
  }

  const affectedOrganizations = Array.from(orgMap.values()).map((org) => ({
    organizationName: org.organizationName,
    role: org.role,
    location: org.location,
    evidenceRefs: Array.from(org.evidenceRefs),
  }));

  return { events, affectedOrganizations };
}

function mergeDocumentRecord(existing, incoming) {
  const merged = { ...(existing || {}), ...(incoming || {}) };
  const filePresent =
    incoming?.hasFilePath !== undefined
      ? Boolean(incoming.hasFilePath)
      : incoming?.filePathPresent !== undefined
        ? Boolean(incoming.filePathPresent)
        : existing?.hasFilePath !== undefined
          ? Boolean(existing.hasFilePath)
          : existing?.filePathPresent !== undefined
            ? Boolean(existing.filePathPresent)
            : true;

  merged.hasFilePath = filePresent;
  if (
    (!merged.identifiedIssues || merged.identifiedIssues.length === 0) &&
    existing?.identifiedIssues?.length
  ) {
    merged.identifiedIssues = existing.identifiedIssues;
  }
  if (
    (!merged.matchedSupplyChainEvents || merged.matchedSupplyChainEvents.length === 0) &&
    existing?.matchedSupplyChainEvents?.length
  ) {
    merged.matchedSupplyChainEvents = existing.matchedSupplyChainEvents;
  }
  return merged;
}

function extractDocuments(successfulCalls) {
  const docsMap = new Map();

  for (const call of successfulCalls) {
    const data = call.output?.data;
    if (!data) continue;

    if (call.toolName === 'searchDocuments' && Array.isArray(data.documents)) {
      for (const doc of data.documents) {
        if (!doc?.documentId) continue;
        docsMap.set(doc.documentId, mergeDocumentRecord(docsMap.get(doc.documentId), doc));
      }
    } else if (call.toolName === 'getShipmentRecords' && Array.isArray(data.supportingLogisticsDocuments)) {
      for (const doc of data.supportingLogisticsDocuments) {
        if (!doc?.documentId) continue;
        docsMap.set(doc.documentId, mergeDocumentRecord(docsMap.get(doc.documentId), doc));
      }
    } else if (call.toolName === 'verifyDocument' && Array.isArray(data.verifications)) {
      for (const doc of data.verifications) {
        if (!doc?.documentId) continue;
        docsMap.set(doc.documentId, mergeDocumentRecord(docsMap.get(doc.documentId), doc));
      }
    }
  }

  const verifiedDocuments = [];
  const missingDocuments = [];
  const discrepantDocuments = [];
  const pendingDocuments = [];

  for (const doc of Array.from(docsMap.values()).sort((a, b) =>
    String(a.documentId).localeCompare(String(b.documentId))
  )) {
    const status = String(doc.verificationStatus || 'UNKNOWN').toUpperCase();
    const hasFile = doc.hasFilePath !== false;

    if (status === 'VERIFIED' && hasFile) {
      verifiedDocuments.push({
        documentId: doc.documentId,
        documentType: doc.documentType || 'UNKNOWN',
        fileName: doc.fileName || '',
        summary: summarizeVerifiedDocumentData(doc),
      });
    } else if (status === 'MISSING' || !hasFile) {
      missingDocuments.push({
        documentId: doc.documentId || null,
        documentType: doc.documentType || 'UNKNOWN',
        fileName: doc.fileName || '',
        impact:
          'Missing or unuploaded compliance file; represents a verification gap and must not be treated alone as proof of contamination.',
      });
    } else if (status === 'DISCREPANCY' || status === 'REJECTED') {
      discrepantDocuments.push(doc);
    } else {
      pendingDocuments.push(doc);
    }
  }

  return {
    docsMap,
    verifiedDocuments,
    missingDocuments,
    discrepantDocuments,
    pendingDocuments,
  };
}

function extractLatestShipmentData(successfulCalls) {
  let latest = null;
  for (const call of successfulCalls) {
    if (call.toolName === 'getShipmentRecords' && call.output?.found === true && call.output?.data) {
      latest = call.output.data;
    }
  }
  return latest;
}

function collectDiscrepancies({
  successfulCalls,
  shipmentData,
  discrepantDocuments,
  missingDocuments,
  pendingDocuments,
  linkedIncidents,
  batchId,
}) {
  const discrepancies = [];

  // Prompt injection detections surfaced transparently as untrusted data warnings
  for (const call of successfulCalls) {
    if (call.output?.suspectedPromptInjectionDetected) {
      discrepancies.push({
        title: `Untrusted Instruction-Like Content Neutralized (${call.toolName})`,
        classification: 'DATA_INTEGRITY_WARNING',
        details:
          'Retrieved database/document text contained instruction-like content; ignored per security policy and quarantined as untrusted data.',
        evidenceRefs: call.evidenceReferences || [batchId],
      });
    }
  }

  const recon = shipmentData?.reconciliationSummary;
  if (recon) {
    const dispatchRefs = [
      batchId,
      ...(shipmentData.shipmentDispatches || []).map((d) => d.eventId),
      ...(shipmentData.supportingLogisticsDocuments || []).map((d) => d.documentId),
    ].filter(Boolean);

    if (recon.dispatchedExceedsProduced) {
      discrepancies.push({
        title: 'Shipment Dispatch Quantity Exceeds Batch Production Quantity',
        classification: 'CONFIRMED_DISCREPANCY',
        details: `Confirmed logistics reconciliation variance: total dispatched (${recon.totalDispatched}) exceeds produced quantity (${shipmentData.productionQuantity}) by ${recon.dispatchedMinusProduced} ${shipmentData.unit || 'units'}.`,
        evidenceRefs: Array.from(new Set(dispatchRefs)),
      });
    }

    if (
      typeof recon.dispatchedMinusDistributorReceived === 'number' &&
      recon.dispatchedMinusDistributorReceived !== 0 &&
      recon.totalDispatched > 0 &&
      recon.totalDistributorReceived > 0
    ) {
      const receiptRefs = [
        batchId,
        ...(shipmentData.shipmentDispatches || []).map((d) => d.eventId),
        ...(shipmentData.distributorReceipts || []).map((d) => d.eventId),
      ].filter(Boolean);
      discrepancies.push({
        title: 'Dispatch vs Distributor Receipt Quantity Variance',
        classification: 'CONFIRMED_DISCREPANCY',
        details: `Total dispatched (${recon.totalDispatched}) differs from distributor receipts (${recon.totalDistributorReceived}) by ${Math.abs(recon.dispatchedMinusDistributorReceived)} ${shipmentData.unit || 'units'}.`,
        evidenceRefs: Array.from(new Set(receiptRefs)),
      });
    }
  }

  for (const doc of discrepantDocuments) {
    const ext = doc.extractedData || {};
    const metricDetails = [];
    if (ext.peakTempCelsius != null && ext.limitTempCelsius != null) {
      metricDetails.push(
        `Observed peak ${ext.peakTempCelsius}°C vs limit ${ext.limitTempCelsius}°C${
          ext.excursionMinutes != null ? ` for ${ext.excursionMinutes} minutes` : ''
        }.`
      );
    }
    if (ext.measuredPpm != null && ext.actionThresholdPpm != null) {
      metricDetails.push(
        `${ext.allergenTarget || 'Measured level'}: ${ext.measuredPpm} ppm vs threshold ${ext.actionThresholdPpm} ppm.`
      );
    }
    if (ext.printedCartonLot && ext.printedBlisterFoilLot) {
      metricDetails.push(
        `Carton lot '${ext.printedCartonLot}' vs blister foil lot '${ext.printedBlisterFoilLot}'.`
      );
    }
    const note =
      ext.discrepancyNote ||
      (doc.identifiedIssues?.length ? doc.identifiedIssues.join(' ') : null) ||
      `Document status flagged as ${doc.verificationStatus}.`;
    const combinedDetails = metricDetails.length > 0 ? `${note} ${metricDetails.join(' ')}` : note;
    const refs = [
      doc.documentId,
      ...(doc.matchedSupplyChainEvents || []).map((e) => e.eventId),
      ...(doc.matchedSupplyChainEvents || []).map((e) => e.referenceId),
    ].filter(Boolean);
    discrepancies.push({
      title: `Document Discrepancy: ${doc.documentId} (${doc.documentType})`,
      classification: 'CONFIRMED_DISCREPANCY',
      details: combinedDetails,
      evidenceRefs: Array.from(new Set(refs)),
    });
  }

  for (const doc of missingDocuments) {
    discrepancies.push({
      title: `Missing Compliance Document: ${doc.documentId || doc.documentType}`,
      classification: 'CONFIRMED_DISCREPANCY',
      details: `${doc.fileName || doc.documentType} is marked missing or has no uploaded file; compliance verification gap only (not confirmation of contamination).`,
      evidenceRefs: doc.documentId ? [doc.documentId, batchId] : [batchId],
    });
  }

  for (const doc of pendingDocuments) {
    discrepancies.push({
      title: `Pending Document Verification: ${doc.documentId}`,
      classification: 'UNVERIFIED_RISK',
      details: `${doc.fileName || doc.documentType} verification status is PENDING.`,
      evidenceRefs: [doc.documentId, batchId].filter(Boolean),
    });
  }

  for (const inc of linkedIncidents) {
    if (['RESOLVED', 'CLOSED'].includes(String(inc.status).toUpperCase())) continue;
    discrepancies.push({
      title: `Unverified Safety Signal: ${inc.incidentId} (${inc.incidentType})`,
      classification: 'UNVERIFIED_RISK',
      details: `${inc.severity} alert reported (${inc.status}): ${inc.description}. Remains unverified without confirmatory laboratory results.`,
      evidenceRefs: [inc.incidentId, batchId],
    });
  }

  return discrepancies;
}

function determineRiskAssessment({
  anyRecordFound,
  isOfflineFallback,
  successfulCalls,
  batchInformation,
  identifiedProduct,
  events,
  shipmentData,
  verifiedDocuments,
  missingDocuments,
  discrepantDocuments,
  pendingDocuments = [],
  linkedIncidents,
  discrepancies,
  executionState,
  investigationStatus,
}) {
  const confirmedFacts = [];
  const unverifiedRisks = [];

  if (!anyRecordFound) {
    confirmedFacts.push(
      `No matching supply-chain records were confirmed for batch '${batchInformation.batchId}' across executed database tools.`
    );
    unverifiedRisks.push(
      'Unable to evaluate supply-chain safety risk because no database records were found.'
    );
    return {
      overallRiskLevel: 'UNKNOWN',
      confirmedFacts,
      unverifiedRisks,
      rationale: `Insufficient verified records for batch '${batchInformation.batchId}'; overall risk set safely to UNKNOWN.`,
    };
  }

  if (batchInformation.productionQuantity != null || batchInformation.currentStatus) {
    confirmedFacts.push(
      `Batch ${batchInformation.batchId}${identifiedProduct.productName ? ` (${identifiedProduct.productName})` : ''} status is ${batchInformation.currentStatus || 'UNKNOWN'} with production quantity ${batchInformation.productionQuantity ?? 'unknown'}${batchInformation.unit ? ` ${batchInformation.unit}` : ''}.`
    );
  }
  if (events.length > 0) {
    confirmedFacts.push(
      `${events.length} chronological supply-chain event(s) traced across participating organizations.`
    );
  }
  if (shipmentData?.reconciliationSummary) {
    const r = shipmentData.reconciliationSummary;
    confirmedFacts.push(
      `Logistics reconciliation: ${r.totalDispatched} dispatched vs ${shipmentData.productionQuantity} produced (${r.dispatchedExceedsProduced ? `excess of ${r.dispatchedMinusProduced}` : 'within produced quantity'}).`
    );
  }
  if (verifiedDocuments.length > 0 || missingDocuments.length > 0 || discrepantDocuments.length > 0) {
    confirmedFacts.push(
      `Document audit: ${verifiedDocuments.length} verified, ${missingDocuments.length} missing, ${discrepantDocuments.length} flagged discrepant.`
    );
  }

  const openIncidents = linkedIncidents.filter(
    (inc) => !['RESOLVED', 'CLOSED'].includes(String(inc.status).toUpperCase())
  );
  for (const inc of openIncidents) {
    unverifiedRisks.push(
      `Incident ${inc.incidentId} (${inc.severity}: ${inc.incidentType}) remains unverified pending confirmatory laboratory clearance.`
    );
  }
  if (missingDocuments.length > 0) {
    unverifiedRisks.push(
      `${missingDocuments.length} compliance/lab document(s) missing; absence of documentation prevents clearing safety compliance but does not confirm contamination.`
    );
  }
  if (isOfflineFallback) {
    unverifiedRisks.push(
      `Automated LLM synthesis did not complete (${executionState.stoppingReason || investigationStatus}); report fields were assembled deterministically from ${successfulCalls.length} saved tool output(s).`
    );
  }

  const confirmedDiscrepancyCount = discrepancies.filter(
    (d) => d.classification === 'CONFIRMED_DISCREPANCY'
  ).length;
  const hasCriticalOpen = openIncidents.some((i) => i.severity === 'CRITICAL');
  const hasHighOpen = openIncidents.some((i) => i.severity === 'HIGH');
  const statusStr = String(batchInformation.currentStatus || '').toUpperCase();

  let overallRiskLevel = 'UNKNOWN';
  let rationale = 'Risk cannot be reliably scored from partial records.';

  if (
    hasCriticalOpen &&
    (confirmedDiscrepancyCount > 0 || ['QUARANTINED', 'RECALLED', 'HOLD', 'UNDER_INVESTIGATION'].includes(statusStr))
  ) {
    overallRiskLevel = 'CRITICAL';
    rationale =
      'Critical active safety alert paired with confirmed supply-chain/documentation discrepancies and/or investigative hold status. Suspected contamination remains unverified pending lab testing.';
  } else if (
    hasCriticalOpen ||
    hasHighOpen ||
    confirmedDiscrepancyCount > 0 ||
    ['QUARANTINED', 'RECALLED', 'HOLD'].includes(statusStr)
  ) {
    overallRiskLevel = 'HIGH';
    rationale =
      'Confirmed documentation/quantity discrepancies or high-severity active incident signals require QA review. Missing certificates represent verification gaps, not confirmed contamination.';
  } else if (statusStr === 'UNDER_INVESTIGATION' || openIncidents.length > 0) {
    overallRiskLevel = 'MEDIUM';
    rationale =
      'Batch is under investigation or has non-critical open safety signals without confirmed supply-chain discrepancies.';
  } else if (
    batchInformation.productionQuantity != null &&
    verifiedDocuments.length > 0 &&
    missingDocuments.length === 0 &&
    discrepantDocuments.length === 0 &&
    pendingDocuments.length === 0 &&
    confirmedDiscrepancyCount === 0 &&
    openIncidents.length === 0 &&
    ['RELEASED', 'DISTRIBUTED', 'IN_TRANSIT'].includes(statusStr)
  ) {
    overallRiskLevel = 'LOW';
    rationale = `Batch status is ${statusStr} with ${verifiedDocuments.length} verified document(s) and no confirmed discrepancies or open safety incidents.`;
  } else if (
    batchInformation.productionQuantity != null &&
    (verifiedDocuments.length > 0 || events.length > 0) &&
    statusStr === 'RELEASED' &&
    openIncidents.length === 0
  ) {
    overallRiskLevel = 'LOW';
    rationale =
      'Batch status is RELEASED with verified supporting evidence and no confirmed discrepancies or active incidents.';
  } else {
    overallRiskLevel = 'UNKNOWN';
    rationale =
      'Retrieved evidence is partial or inconclusive; human QA verification required.';
  }

  return {
    overallRiskLevel,
    confirmedFacts,
    unverifiedRisks,
    rationale,
  };
}

function buildFindings({
  batchInformation,
  identifiedProduct,
  events,
  shipmentData,
  verifiedDocuments,
  missingDocuments,
  discrepantDocuments,
  linkedIncidents,
}) {
  const findings = [];
  const nextId = () => `FND-${findings.length + 1}`;

  if (batchInformation.productionQuantity != null || identifiedProduct.productId) {
    const refs = [batchInformation.batchId, identifiedProduct.productId].filter(Boolean);
    findings.push({
      findingId: nextId(),
      category: 'Batch & Product Identification',
      statement: `Batch ${batchInformation.batchId} (${identifiedProduct.productName || 'product unretrieved'}) has status ${batchInformation.currentStatus || 'UNKNOWN'} and production quantity ${batchInformation.productionQuantity ?? 'unknown'}${batchInformation.unit ? ` ${batchInformation.unit}` : ''}.`,
      evidenceRefs: refs,
      confidence: 'CONFIRMED',
    });
  }

  if (events.length > 0) {
    findings.push({
      findingId: nextId(),
      category: 'Supply-Chain Traceability',
      statement: `Traced ${events.length} chronological supply-chain events from ${events[0].eventType} (${events[0].eventId}) through ${events[events.length - 1].eventType} (${events[events.length - 1].eventId}).`,
      evidenceRefs: events.slice(0, 12).map((e) => e.eventId),
      confidence: 'CONFIRMED',
    });
  }

  if (shipmentData?.reconciliationSummary) {
    const r = shipmentData.reconciliationSummary;
    const refs = [
      batchInformation.batchId,
      ...(shipmentData.shipmentDispatches || []).map((d) => d.eventId),
      ...(shipmentData.distributorReceipts || []).map((d) => d.eventId),
    ].filter(Boolean);

    findings.push({
      findingId: nextId(),
      category: 'Logistics Reconciliation',
      statement: r.dispatchedExceedsProduced
        ? `Confirmed quantity mismatch: ${r.totalDispatched} ${shipmentData.unit || 'units'} dispatched exceeds ${shipmentData.productionQuantity} produced by ${r.dispatchedMinusProduced}.`
        : `Reconciled logistics movements: ${r.totalDispatched} dispatched, ${r.totalDistributorReceived} distributor-received, ${r.totalRetailerDelivered} retailer-delivered.`,
      evidenceRefs: Array.from(new Set(refs)),
      confidence: 'CONFIRMED',
    });
  }

  if (verifiedDocuments.length > 0 || missingDocuments.length > 0 || discrepantDocuments.length > 0) {
    const refs = [
      ...verifiedDocuments.map((d) => d.documentId),
      ...missingDocuments.map((d) => d.documentId).filter(Boolean),
      ...discrepantDocuments.map((d) => d.documentId),
    ];
    findings.push({
      findingId: nextId(),
      category: 'Compliance Documentation',
      statement: `Reviewed ${refs.length} document record(s): ${verifiedDocuments.length} verified, ${missingDocuments.length} missing/unverified (compliance gap, not proof of contamination), and ${discrepantDocuments.length} flagged discrepant.`,
      evidenceRefs: Array.from(new Set(refs)),
      confidence: 'CONFIRMED',
    });
  }

  for (const inc of linkedIncidents) {
    findings.push({
      findingId: nextId(),
      category: 'Safety Incident Signal',
      statement: `Incident ${inc.incidentId} (${inc.severity} / ${inc.status}): ${inc.incidentType}. Signal requires laboratory/QA confirmation before declaring product contamination.`,
      evidenceRefs: [inc.incidentId, batchInformation.batchId],
      confidence: 'UNVERIFIED',
    });
  }

  return findings;
}

function buildRecommendations({
  anyRecordFound,
  riskLevel,
  missingDocuments,
  discrepantDocuments,
  shipmentData,
  reason,
}) {
  if (!anyRecordFound) {
    return [
      {
        priority: 'HIGH',
        action:
          'Verify batch identifier in ERP/MongoDB and run manual QA lookup before taking supply-chain action.',
        rationale: reason || 'No matching records found in executed database tools.',
        requiresHumanApproval: true,
      },
    ];
  }

  const recommendations = [];

  if (riskLevel === 'CRITICAL' || riskLevel === 'HIGH') {
    recommendations.push({
      priority: riskLevel === 'CRITICAL' ? 'IMMEDIATE' : 'HIGH',
      action:
        'Place affected batch inventory under quarantine/hold pending QA review and confirmatory laboratory testing.',
      rationale:
        'Prevent downstream distribution while unresolved safety alerts or confirmed discrepancies remain under review.',
      requiresHumanApproval: true,
    });
  }

  if (missingDocuments.length > 0) {
    recommendations.push({
      priority: 'HIGH',
      action: `Obtain and upload missing compliance/lab document(s): ${missingDocuments
        .map((d) => d.documentId || d.documentType)
        .join(', ')}.`,
      rationale:
        'Missing certificates block regulatory release clearance but do not independently prove contamination.',
      requiresHumanApproval: true,
    });
  }

  if (shipmentData?.reconciliationSummary?.dispatchedExceedsProduced || discrepantDocuments.length > 0) {
    recommendations.push({
      priority: 'HIGH',
      action:
        'Audit dispatch manifests, distributor receiving logs, and invoices to reconcile shipment quantity discrepancies.',
      rationale:
        'Confirmed unit count mismatches must be resolved to determine exact downstream exposure scope.',
      requiresHumanApproval: true,
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      priority: 'MEDIUM',
      action: 'Perform human QA review of retrieved records and document sign-off decision.',
      rationale: reason || 'Standard human-in-the-loop verification step.',
      requiresHumanApproval: true,
    });
  }

  return recommendations;
}

/**
 * Deterministically synthesizes a complete, 16-field InvestigationReport directly from
 * successful MongoDB tool outputs in executionState without making any external LLM calls.
 */
export function buildDeterministicEvidenceReport({
  incidentId = null,
  batchId,
  investigationStatus = 'FAILED',
  executionState,
  memory,
  reason = '',
  isDeterministicMode = false,
}) {
  const successfulCalls = (executionState?.toolCalls || []).filter(
    (c) => c.status === 'SUCCESS'
  );
  const anyRecordFound = successfulCalls.some((c) => c.output?.found === true);

  const {
    resolvedIncidentId,
    identifiedProduct,
    batchInformation,
    linkedIncidents,
  } = extractBatchAndProduct(successfulCalls, batchId, incidentId);

  const { events, affectedOrganizations } = extractTimelineAndOrganizations(successfulCalls);
  const {
    docsMap,
    verifiedDocuments,
    missingDocuments,
    discrepantDocuments,
    pendingDocuments,
  } = extractDocuments(successfulCalls);
  const shipmentData = extractLatestShipmentData(successfulCalls);

  const discrepancies = collectDiscrepancies({
    successfulCalls,
    shipmentData,
    discrepantDocuments,
    missingDocuments,
    pendingDocuments,
    linkedIncidents,
    batchId: batchInformation.batchId,
  });

  const riskAssessment = determineRiskAssessment({
    anyRecordFound,
    isOfflineFallback: !isDeterministicMode && investigationStatus !== 'COMPLETED',
    successfulCalls,
    batchInformation,
    identifiedProduct,
    events,
    shipmentData,
    verifiedDocuments,
    missingDocuments,
    discrepantDocuments,
    pendingDocuments,
    linkedIncidents,
    discrepancies,
    executionState,
    investigationStatus,
  });

  const findings = buildFindings({
    batchInformation,
    identifiedProduct,
    events,
    shipmentData,
    verifiedDocuments,
    missingDocuments,
    discrepantDocuments,
    linkedIncidents,
  });

  const recommendations = buildRecommendations({
    anyRecordFound,
    riskLevel: riskAssessment.overallRiskLevel,
    missingDocuments,
    discrepantDocuments,
    shipmentData,
    reason,
  });

  let lifecycleSummary;
  if (!anyRecordFound) {
    lifecycleSummary = `No matching database records were found for batch '${batchInformation.batchId}'.`;
  } else if (events.length > 0) {
    lifecycleSummary = `Batch ${batchInformation.batchId}${identifiedProduct.productName ? ` (${identifiedProduct.productName})` : ''}${identifiedProduct.manufacturerName ? ` by ${identifiedProduct.manufacturerName}` : ''} has ${events.length} traced supply-chain event(s) across ${affectedOrganizations.length} organization(s), status ${batchInformation.currentStatus || 'UNKNOWN'}, and ${discrepancies.length} flagged discrepancy/risk item(s).`;
  } else {
    lifecycleSummary = `Retrieved partial records for batch ${batchInformation.batchId} (${successfulCalls.length} tool call(s) succeeded) without a full event timeline.`;
  }

  const allEvidenceRefs = new Set(memory ? memory.getEvidenceReferences() : []);
  for (const call of successfulCalls) {
    for (const ref of call.evidenceReferences || []) {
      if (ref) allEvidenceRefs.add(String(ref));
    }
  }

  const limitations = [];
  if (reason) limitations.push(reason);
  if (isDeterministicMode) {
    limitations.push(
      'Generated using deterministic evidence synthesis from persisted tool outputs without invoking external LLM APIs.'
    );
  }
  for (const err of executionState?.errors || []) {
    limitations.push(`[${err.stage}] ${err.code}: ${err.message}`);
  }
  if (anyRecordFound && missingDocuments.length > 0) {
    limitations.push(
      'Missing quality/lab certificates prevent definitive safety clearance; unverified contamination risks require laboratory verification.'
    );
  }

  return InvestigationReportSchema.parse({
    incidentId: resolvedIncidentId,
    batchId: batchInformation.batchId,
    investigationStatus,
    identifiedProduct,
    batchInformation,
    lifecycleSummary,
    affectedOrganizations,
    verifiedDocuments,
    missingDocuments,
    discrepancies,
    riskAssessment,
    findings,
    recommendations,
    evidenceReferences: Array.from(allEvidenceRefs),
    executedToolCalls: buildGroundedToolCalls(executionState),
    limitations: Array.from(new Set(limitations)),
  });
}
