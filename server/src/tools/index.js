import { getBatchDetailsTool } from './getBatchDetails.js';
import { getProductDetailsTool } from './getProductDetails.js';
import { getShipmentRecordsTool } from './getShipmentRecords.js';
import { searchDocumentsTool } from './searchDocuments.js';
import { traceBatchJourneyTool } from './traceBatchJourney.js';
import { verifyDocumentTool } from './verifyDocument.js';

export const INVESTIGATION_TOOLS = [
  getBatchDetailsTool,
  getProductDetailsTool,
  traceBatchJourneyTool,
  getShipmentRecordsTool,
  searchDocumentsTool,
  verifyDocumentTool,
];
