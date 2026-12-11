import { asyncHandler } from '../middleware/errorHandler.js';
import {
  getInvestigationById,
  listInvestigations,
  resumeInvestigationById,
  startInvestigation,
} from '../services/investigationService.js';

export const postInvestigation = asyncHandler(async (req, res) => {
  const investigation = await startInvestigation(req.body);

  res.status(201).json({
    success: true,
    message: `Investigation ${investigation.investigationId} finished with status ${investigation.agentStatus}`,
    data: investigation,
  });
});

export const getInvestigations = asyncHandler(async (req, res) => {
  const { status, humanDecisionStatus, batchId, incidentId } = req.query;
  const investigations = await listInvestigations({
    status,
    humanDecisionStatus,
    batchId,
    incidentId,
  });

  res.status(200).json({
    success: true,
    count: investigations.length,
    data: investigations,
  });
});

export const getInvestigationDetails = asyncHandler(async (req, res) => {
  const investigation = await getInvestigationById(req.params.id);

  res.status(200).json({
    success: true,
    data: investigation,
  });
});

export const postResumeInvestigation = asyncHandler(async (req, res) => {
  const investigation = await resumeInvestigationById(req.params.id, req.body);

  res.status(200).json({
    success: true,
    message: `Investigation ${investigation.investigationId} resumed (${investigation.agentStatus})`,
    data: investigation,
  });
});
