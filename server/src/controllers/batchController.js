import { asyncHandler } from '../middleware/errorHandler.js';
import {
  getBatchById,
  getBatchEvents,
  listBatches,
} from '../services/batchService.js';

export const getBatches = asyncHandler(async (req, res) => {
  const { search, status, productId } = req.query;
  const batches = await listBatches({ search, status, productId });

  res.status(200).json({
    success: true,
    count: batches.length,
    data: batches,
  });
});

export const getBatchDetails = asyncHandler(async (req, res) => {
  const batch = await getBatchById(req.params.batchId);

  res.status(200).json({
    success: true,
    data: batch,
  });
});

export const getBatchSupplyChainEvents = asyncHandler(async (req, res) => {
  const events = await getBatchEvents(req.params.batchId);

  res.status(200).json({
    success: true,
    batchId: req.params.batchId.trim().toUpperCase(),
    count: events.length,
    data: events,
  });
});
