import 'dotenv/config';
import { checkSqlHealth, closeSqlPool } from '../server/db/sqlServer.ts';

async function main() {
  console.log('[Mainetti ERP] Checking SQL Server connection & running auto-migrations...');
  const status = await checkSqlHealth();
  if (!status.connected) {
    console.error(`[Mainetti ERP] Failed (${status.errorCode || 'ERROR'}): ${status.message}`);
    process.exitCode = 1;
  } else {
    console.log(
      `[Mainetti ERP] Ready! ${status.tableCount} tables verified on ${status.server}/${status.database} (config source: ${status.configSource}).`
    );
    if (status.appliedScripts && status.appliedScripts.length > 0) {
      console.log(`[Mainetti ERP] Applied SQL updates: ${status.appliedScripts.join(', ')}`);
    } else {
      console.log('[Mainetti ERP] Database schema, views, and stored procedures are already up to date.');
    }
  }
  await closeSqlPool();
}

main().catch(async (err) => {
  console.error('[Mainetti ERP] Migration script error:', err);
  await closeSqlPool();
  process.exit(1);
});
