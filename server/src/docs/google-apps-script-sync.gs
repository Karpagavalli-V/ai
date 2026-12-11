/**
 * RecallPilot AI — Optional Real-Time Google Sheets Governance Mirror
 *
 * Setup (INR 0, runs natively inside your Google Sheet):
 * 1. Open "RecallPilot AI — Live Governance Ledger" in Google Sheets.
 * 2. Click Extensions -> Apps Script.
 * 3. Paste this script into Code.gs (optionally set EXPECTED_SECRET in Script Properties
 *    matching GOOGLE_SHEETS_WEBHOOK_SECRET in server/.env).
 * 4. Click Deploy -> New deployment -> Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone (keep URL and GOOGLE_SHEETS_WEBHOOK_SECRET private!)
 * 5. Copy the Web app URL into server/.env as GOOGLE_SHEETS_WEBHOOK_URL.
 *
 * Security model:
 * - One-way MongoDB Atlas -> Google Sheets mirror only.
 * - Never triggers approvals, rejections, executions, or MongoDB writes.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Missing request body' });
    }

    var payload = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var expectedSecret = props.getProperty('RECALLPILOT_WEBHOOK_SECRET') || '';
    if (expectedSecret && payload.secret !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Unauthorized webhook secret' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tabs = payload.tabs || [];

    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      if (!tab || !tab.name || !tab.rows || !tab.rows.length) continue;

      var sheet = ss.getSheetByName(tab.name);
      if (!sheet) {
        sheet = ss.insertSheet(tab.name);
      }

      var rows = tab.rows;
      var numRows = rows.length;
      var numCols = rows[0].length;

      // Preserve formatting while clearing stale trailing rows cleanly
      sheet.clearContents();
      var range = sheet.getRange(1, 1, numRows, numCols);

      if (tab.valueInput === 'USER_ENTERED') {
        range.setValues(rows);
      } else {
        // Store IDs and GTINs as literal strings/numbers cleanly
        range.setValues(rows);
      }
    }

    return jsonResponse({
      ok: true,
      syncedAt: payload.syncedAt || new Date().toISOString(),
      reason: payload.reason || 'WEBHOOK',
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
