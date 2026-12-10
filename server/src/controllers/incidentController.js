import { asyncHandler } from '../middleware/errorHandler.js';
import { createIncident, listIncidents } from '../services/incidentService.js';

export const getIncidents = asyncHandler(async (req, res) => {
  const { status, severity, batchId } = req.query;
  const incidents = await listIncidents({ status, severity, batchId });

  res.status(200).json({
    success: true,
    count: incidents.length,
    data: incidents,
  });
});

export const postIncident = asyncHandler(async (req, res) => {
  const incident = await createIncident(req.body);

  res.status(201).json({
    success: true,
    message: 'Incident created successfully',
    data: incident,
  });
});
