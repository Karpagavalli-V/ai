import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import {
  buildGovernanceWorkbook,
  dispatchGovernanceSheetWebhook,
  getSheetIntegrationStatus,
  workbookTabToCsv,
} from '../services/sheetSyncService.js';

export const getGovernanceWorkbookHandler = asyncHandler(async (_req, res) => {
  const [workbook, integration] = await Promise.all([
    buildGovernanceWorkbook(),
    Promise.resolve(getSheetIntegrationStatus()),
  ]);

  const formattedTabs = workbook.tabs.map((tab) => {
    const rowsToUse = tab.displayRows || tab.rows || [];
    if (tab.name === 'Overview') {
      const headers = rowsToUse[3] || [];
      const dataRows = rowsToUse.slice(4);
      return {
        name: tab.name,
        headers,
        rows: dataRows,
        rawRows: rowsToUse,
        rowCount: dataRows.length,
        colCount: headers.length,
        valueInput: tab.valueInput,
      };
    }

    const [headers = [], ...dataRows] = rowsToUse;
    return {
      name: tab.name,
      headers,
      rows: dataRows,
      rawRows: rowsToUse,
      rowCount: dataRows.length,
      colCount: headers.length,
      valueInput: tab.valueInput,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      syncedAt: workbook.syncedAt,
      counts: workbook.counts,
      integration,
      tabs: formattedTabs,
    },
  });
});

export const exportGovernanceTabCsvHandler = asyncHandler(async (req, res) => {
  const requestedTab = String(req.query.tab || 'Overview');
  const workbook = await buildGovernanceWorkbook();
  const matchedTab = workbook.tabs.find((t) => t.name === requestedTab);

  if (!matchedTab) {
    throw new AppError(`Unknown governance sheet tab '${requestedTab}'.`, 400, 'INVALID_SHEET_TAB');
  }

  const csvContent = workbookTabToCsv(matchedTab, { preferDisplay: true });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeTabSlug = matchedTab.name.replace(/[^A-Za-z0-9_-]/g, '_');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="RecallPilot_${safeTabSlug}_${dateStamp}.csv"`
  );
  res.status(200).send(csvContent);
});

export const syncGovernanceWebhookHandler = asyncHandler(async (req, res) => {
  const integration = getSheetIntegrationStatus();
  if (!integration.webhookConfigured) {
    throw new AppError(
      'Real-time Google Sheets webhook push is not configured. Set GOOGLE_SHEETS_WEBHOOK_URL in server/.env or sync via npm run sheets:export.',
      400,
      'WEBHOOK_NOT_CONFIGURED',
      { integration }
    );
  }

  const result = await dispatchGovernanceSheetWebhook({
    reason: 'MANUAL_UI_SYNC',
    entityType: 'GovernanceLedger',
    entityId: req.user?.actorId || 'operator',
  });

  if (!result.synced) {
    throw new AppError(
      result.error || 'Google Sheets webhook push failed.',
      502,
      'WEBHOOK_SYNC_FAILED',
      result
    );
  }

  res.status(200).json({
    success: true,
    message: 'Google Sheet refreshed via configured webhook.',
    data: result,
  });
});
