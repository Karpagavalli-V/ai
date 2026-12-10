import { asyncHandler } from '../middleware/errorHandler.js';
import {
  approveRequest,
  createApprovalRequest,
  executeApprovedRequest,
  getApprovalActionMetadata,
  getApprovalById,
  listApprovals,
  rejectRequest,
} from '../services/approvalService.js';

export const getActionCatalogHandler = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: getApprovalActionMetadata(),
  });
});

export const listApprovalsHandler = asyncHandler(async (req, res) => {
  const data = await listApprovals(req.query);
  res.json({
    success: true,
    count: data.length,
    data,
  });
});

export const listPendingApprovalsHandler = asyncHandler(async (req, res) => {
  const data = await listApprovals({
    ...req.query,
    status: 'PENDING',
  });
  res.json({
    success: true,
    count: data.length,
    data,
  });
});

export const getApprovalByIdHandler = asyncHandler(async (req, res) => {
  const data = await getApprovalById(req.params.id);
  res.json({
    success: true,
    data,
  });
});

export const createApprovalHandler = asyncHandler(async (req, res) => {
  const data = await createApprovalRequest({
    payload: req.body,
    actor: req.user,
  });
  res.status(201).json({
    success: true,
    data,
  });
});

export const approveRequestHandler = asyncHandler(async (req, res) => {
  const data = await approveRequest({
    approvalId: req.params.id,
    actor: req.user,
    notes: req.body.notes,
  });
  res.json({
    success: true,
    data,
  });
});

export const rejectRequestHandler = asyncHandler(async (req, res) => {
  const data = await rejectRequest({
    approvalId: req.params.id,
    actor: req.user,
    reason: req.body.reason,
  });
  res.json({
    success: true,
    data,
  });
});

export const executeApprovalHandler = asyncHandler(async (req, res) => {
  const data = await executeApprovedRequest({
    approvalId: req.params.id,
    actor: req.user,
  });
  res.json({
    success: true,
    data,
  });
});
