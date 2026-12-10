import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getAuditLogById, listAuditLogs } from '../services/auditService.js';

export const listAuditLogsHandler = asyncHandler(async (req, res) => {
  const result = await listAuditLogs(req.query);
  res.json({
    success: true,
    count: result.items.length,
    total: result.total,
    page: result.page,
    limit: result.limit,
    totalPages: result.totalPages,
    summary: result.summary,
    filteredSummary: result.filteredSummary,
    data: result.items,
  });
});

export const getAuditLogByIdHandler = asyncHandler(async (req, res) => {
  const data = await getAuditLogById(req.params.id);
  res.json({
    success: true,
    data,
  });
});

export function rejectAuditMutationHandler(req, _res, next) {
  next(
    new AppError(
      `Audit logs are append-only compliance records and cannot be modified via ${req.method} ${req.originalUrl}.`,
      405,
      'AUDIT_LOGS_READ_ONLY'
    )
  );
}
