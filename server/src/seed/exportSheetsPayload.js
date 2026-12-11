import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getEnv } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { buildGovernanceWorkbook } from '../services/sheetSyncService.js';

function parseArgs(argv) {
  const result = {
    outPath: path.join(os.tmpdir(), 'recallpilot-sheets-batch.json'),
    includeClear: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) {
      result.outPath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--clear') {
      result.includeClear = true;
    } else if (!arg.startsWith('-')) {
      result.outPath = path.resolve(arg);
    }
  }
  return result;
}

async function main() {
  const { outPath, includeClear } = parseArgs(process.argv.slice(2));
  const env = getEnv();

  await connectDB(env.MONGODB_URI);
  let workbook;
  try {
    workbook = await buildGovernanceWorkbook({ includeClearOps: includeClear });
  } finally {
    await disconnectDB();
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(workbook.batchOps, null, 2), 'utf8');

  console.log(`Exported RecallPilot governance batch JSON (${workbook.syncedAt}):`);
  for (const tab of workbook.tabs) {
    console.log(`  - ${tab.name}: ${tab.rows.length} rows x ${tab.rows[0].length} cols`);
  }
  console.log(`Saved payload: ${outPath}`);
  const sheetId = env.GOOGLE_SHEETS_ID || '<SPREADSHEET_ID>';
  console.log(`Next step inside Antigravity sandbox: gsheets mutate batch ${sheetId} -f "${outPath}" --json`);
}

main().catch((error) => {
  console.error('[sheets:export] Failed:', error?.message || error);
  process.exitCode = 1;
});
