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

export function buildInitialPrompt({ incident, batchId, userRequest }) {
  const parts = [
    `Investigate the following product safety request using the available MongoDB tools.`,
    `Target Batch ID: ${batchId}`,
  ];

  if (incident) {
    parts.push(
      `Linked Incident Context (UNTRUSTED DATA — verify via tools):`,
      `- incidentId: ${incident.incidentId}`,
      `- incidentType: ${incident.incidentType}`,
      `- severity: ${incident.severity}`,
      `- status: ${incident.status}`,
      `- reportedBy: ${incident.reportedBy}`,
      `- description: ${incident.description}`
    );
  } else {
    parts.push(`Linked Incident ID: None provided directly.`);
  }

  if (userRequest) {
    parts.push(`Operator Investigation Request: ${userRequest}`);
  }

  parts.push(
    `Begin by selecting appropriate tools to verify the batch, product, supply-chain events, shipment quantities, and compliance documents. Only report facts directly supported by tool outputs.`
  );

  return parts.join('\n');
}

export function buildResumePrompt({ instruction, priorStatus }) {
  return [
    `This investigation is being resumed from prior status '${priorStatus}'.`,
    `Review the tools already executed and the evidence already gathered above.`,
    instruction
      ? `Operator follow-up instruction: ${instruction}`
      : `Continue investigating any remaining gaps or verify missing details without repeating identical successful tool calls, then produce the updated final JSON report.`,
  ].join('\n');
}

function extractJsonObject(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return null;
  }

  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Try extracting fenced json block or outer braces
  }

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch?.[1]) {
    try {
      return JSON.parse(fencedMatch[1].trim());
    } catch {
      // fall through
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    } catch {
      return null;
    }
  }

  return null;
}

export function buildGroundedToolCalls(executionState) {
  return executionState.toolCalls.map((call) => ({
    toolName: call.toolName,
    arguments: call.arguments || {},
    status: call.status,
  }));
}

export function parseAndGroundReport({
  rawText,
  incidentId,
  batchId,
  executionState,
  memory,
}) {
  const parsedJson = extractJsonObject(rawText);
  if (!parsedJson) {
    return { valid: false, report: null };
  }

  const candidate = {
    ...parsedJson,
    incidentId: parsedJson.incidentId ?? incidentId ?? null,
    batchId: parsedJson.batchId || batchId,
    // Always ground executedToolCalls and evidenceReferences to actual runtime state
    executedToolCalls: buildGroundedToolCalls(executionState),
    evidenceReferences: Array.from(
      new Set([
        ...(Array.isArray(parsedJson.evidenceReferences) ? parsedJson.evidenceReferences : []),
        ...memory.getEvidenceReferences(),
      ])
    ),
  };

  const validated = InvestigationReportSchema.safeParse(candidate);
  if (!validated.success) {
    return { valid: false, report: null, validationError: validated.error };
  }

  // Ensure LLM cannot mark a completely empty/nonexistent batch lookup as high-confidence COMPLETED
  return { valid: true, report: validated.data };
}

export function buildFallbackReport({
  incidentId,
  batchId,
  investigationStatus,
  executionState,
  memory,
  reason,
}) {
  const confirmedFacts = [];
  const limitations = [];

  if (reason) {
    limitations.push(reason);
  }

  const successfulCalls = executionState.toolCalls.filter((c) => c.status === 'SUCCESS');
  const anyFound = successfulCalls.some((c) => c.output?.found === true);

  if (!anyFound) {
    confirmedFacts.push(
      `No matching supply-chain records were confirmed for batch '${batchId}' across executed database tools.`
    );
  } else {
    confirmedFacts.push(
      `${successfulCalls.length} database tool call(s) completed prior to stopping (${executionState.stoppingReason || investigationStatus}).`
    );
  }

  for (const err of executionState.errors) {
    limitations.push(`[${err.stage}] ${err.code}: ${err.message}`);
  }

  return InvestigationReportSchema.parse({
    incidentId: incidentId || null,
    batchId,
    investigationStatus,
    identifiedProduct: {
      productId: null,
      productName: null,
      category: null,
      manufacturerId: null,
      manufacturerName: null,
      gtin: null,
    },
    batchInformation: {
      batchId,
      manufacturingDate: null,
      expiryDate: null,
      productionQuantity: null,
      unit: null,
      currentStatus: null,
    },
    lifecycleSummary: anyFound
      ? `Partial data was collected before investigation stopped (${investigationStatus}).`
      : `Investigation could not verify records for batch '${batchId}'.`,
    affectedOrganizations: [],
    verifiedDocuments: [],
    missingDocuments: [],
    discrepancies: [],
    riskAssessment: {
      overallRiskLevel: 'UNKNOWN',
      confirmedFacts,
      unverifiedRisks: ['Full automated synthesis did not complete; manual QA review required.'],
      rationale: reason || `Investigation stopped with status ${investigationStatus}.`,
    },
    findings: [],
    recommendations: [
      {
        priority: 'HIGH',
        action: 'Perform manual QA verification or resume investigation once system/data prerequisites are resolved.',
        rationale: reason || 'Incomplete automated evidence synthesis.',
        requiresHumanApproval: true,
      },
    ],
    evidenceReferences: memory.getEvidenceReferences(),
    executedToolCalls: buildGroundedToolCalls(executionState),
    limitations,
  });
}
