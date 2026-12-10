import crypto from 'node:crypto';
import { AppError } from '../middleware/errorHandler.js';
import { AuditLog } from '../models/index.js';

function createAuditId() {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `AUD-${year}-${suffix}`;
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toActorSnapshot(actor) {
  if (!actor) {
    return {
      actorId: 'SYSTEM_UNAUTHENTICATED',
      actorName: 'Unauthenticated Actor',
      actorRole: 'NONE',
      actorEmail: '',
    };
  }
  return {
    actorId: actor.actorId || 'UNKNOWN',
    actorName: actor.name || actor.actorName || 'Unknown Operator',
    actorRole: actor.role || actor.actorRole || 'UNKNOWN',
    actorEmail: actor.email || actor.actorEmail || '',
  };
}

function parseDateBoundary(input, { isEnd = false } = {}) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  // For date-only strings (YYYY-MM-DD), include the full end-of-day UTC range when used as upper bound.
  if (isEnd && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const endOfDay = new Date(`${raw}T23:59:59.999Z`);
    if (Number.isNaN(endOfDay.getTime())) {
      throw new AppError(`Invalid endDate '${raw}'.`, 400, 'INVALID_DATE_FILTER');
    }
    return endOfDay;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`Invalid date filter '${raw}'.`, 400, 'INVALID_DATE_FILTER');
  }
  return parsed;
}

function formatSummaryCounts(groupedRows = []) {
  const counts = {
    totalEvents: 0,
    approvalEvents: 0,
    executionEvents: 0,
    securityEvents: 0,
  };

  for (const row of groupedRows) {
    const count = Number(row.count || 0);
    counts.totalEvents += count;
    if (row._id === 'APPROVAL') counts.approvalEvents += count;
    if (row._id === 'ACTION_EXECUTION') counts.executionEvents += count;
    if (row._id === 'SECURITY') counts.securityEvents += count;
  }

  return counts;
}

export async function recordAuditEvent({
  category,
  eventType,
  outcome = 'SUCCESS',
  actor,
  targetType,
  targetId,
  investigationId = null,
  incidentId = null,
  batchId = null,
  summary,
  metadata = {},
}) {
  const entry = await AuditLog.create({
    auditId: createAuditId(),
    category,
    eventType,
    outcome,
    actor: toActorSnapshot(actor),
    targetType,
    targetId,
    investigationId,
    incidentId,
    batchId,
    summary: String(summary || eventType).slice(0, 1000),
    metadata,
    isSynthetic: true,
    timestamp: new Date(),
  });

  return entry.toObject();
}

export async function listAuditLogs({
  category,
  eventType,
  outcome,
  actor,
  investigationId,
  batchId,
  targetId,
  search,
  startDate,
  endDate,
  from,
  to,
  page = 1,
  limit = 20,
  sortBy = 'timestamp',
  sortOrder = 'desc',
} = {}) {
  const filter = {};

  if (category) filter.category = category;
  if (eventType) filter.eventType = eventType;
  if (outcome) filter.outcome = outcome;
  if (investigationId) filter.investigationId = String(investigationId).trim();
  if (batchId) filter.batchId = String(batchId).trim();
  if (targetId) filter.targetId = String(targetId).trim();

  if (actor && String(actor).trim()) {
    const safeActor = new RegExp(escapeRegex(String(actor).trim()), 'i');
    filter.$or = [
      { 'actor.actorId': safeActor },
      { 'actor.actorName': safeActor },
      { 'actor.actorRole': safeActor },
      { 'actor.actorEmail': safeActor },
    ];
  }

  if (search && String(search).trim()) {
    const safeSearch = new RegExp(escapeRegex(String(search).trim()), 'i');
    const searchClauses = [
      { auditId: safeSearch },
      { summary: safeSearch },
      { targetId: safeSearch },
      { investigationId: safeSearch },
      { batchId: safeSearch },
      { 'actor.actorName': safeSearch },
      { 'actor.actorId': safeSearch },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const resolvedStart = parseDateBoundary(startDate || from, { isEnd: false });
  const resolvedEnd = parseDateBoundary(endDate || to, { isEnd: true });

  if (resolvedStart && resolvedEnd && resolvedStart > resolvedEnd) {
    throw new AppError(
      'startDate cannot be later than endDate.',
      400,
      'INVALID_DATE_RANGE'
    );
  }

  if (resolvedStart || resolvedEnd) {
    filter.timestamp = {};
    if (resolvedStart) filter.timestamp.$gte = resolvedStart;
    if (resolvedEnd) filter.timestamp.$lte = resolvedEnd;
  }

  const safePage = Math.max(Number(page) || 1, 1);
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const skip = (safePage - 1) * safeLimit;
  const direction = sortOrder === 'asc' ? 1 : -1;
  const allowedSortFields = new Set(['timestamp', 'category', 'eventType', 'outcome']);
  const resolvedSortField = allowedSortFields.has(sortBy) ? sortBy : 'timestamp';

  const sortSpec =
    resolvedSortField === 'timestamp'
      ? { timestamp: direction, _id: direction }
      : { [resolvedSortField]: direction, timestamp: -1, _id: -1 };

  const [items, total, overallGrouped, filteredGrouped] = await Promise.all([
    AuditLog.find(filter)
      .sort(sortSpec)
      .skip(skip)
      .limit(safeLimit)
      .select('-__v')
      .lean(),
    AuditLog.countDocuments(filter),
    AuditLog.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
    AuditLog.aggregate([{ $match: filter }, { $group: { _id: '$category', count: { $sum: 1 } } }]),
  ]);

  const totalPages = total === 0 ? 1 : Math.ceil(total / safeLimit);

  return {
    items,
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
    summary: formatSummaryCounts(overallGrouped),
    filteredSummary: formatSummaryCounts(filteredGrouped),
  };
}

export async function getAuditLogById(auditId) {
  const log = await AuditLog.findOne({ auditId }).select('-__v').lean();
  if (!log) {
    throw new AppError(
      `Audit log '${auditId}' was not found.`,
      404,
      'AUDIT_LOG_NOT_FOUND'
    );
  }
  return log;
}
