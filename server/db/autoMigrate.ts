import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sql from 'mssql';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AutoMigrationResult {
  ran: boolean;
  appliedScripts: string[];
  skippedScripts: string[];
  tableCount: number;
  lastError?: string;
}

const MIGRATION_SCRIPTS = [
  '02_master_tables.sql',
  '03_transaction_and_system_tables.sql',
  '04_views_and_reporting_queries.sql',
  '05_stored_procedures.sql',
] as const;

/**
 * Idempotent additive column upgrades for pre-existing databases.
 * Never drops, truncates, or modifies existing data — strictly adds missing columns.
 */
const ADDITIVE_COLUMN_UPGRADES_SQL = `
IF OBJECT_ID(N'erp.Sys_CompanySettings', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Sys_CompanySettings', N'CompanyLogoDataUri') IS NULL
    ALTER TABLE erp.Sys_CompanySettings ADD CompanyLogoDataUri NVARCHAR(MAX) NULL;
  IF COL_LENGTH(N'erp.Sys_CompanySettings', N'InvoicePrefix') IS NULL
    ALTER TABLE erp.Sys_CompanySettings ADD InvoicePrefix NVARCHAR(40) NULL;
  IF COL_LENGTH(N'erp.Sys_CompanySettings', N'ReceiptPrefix') IS NULL
    ALTER TABLE erp.Sys_CompanySettings ADD ReceiptPrefix NVARCHAR(40) NULL;
  IF COL_LENGTH(N'erp.Sys_CompanySettings', N'ExtendedConfigJson') IS NULL
    ALTER TABLE erp.Sys_CompanySettings ADD ExtendedConfigJson NVARCHAR(MAX) NULL;
END;

IF OBJECT_ID(N'erp.Sys_Users', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Sys_Users', N'Username') IS NULL
    ALTER TABLE erp.Sys_Users ADD Username NVARCHAR(80) NULL;
  IF COL_LENGTH(N'erp.Sys_Users', N'PasswordHash') IS NULL
    ALTER TABLE erp.Sys_Users ADD PasswordHash NVARCHAR(300) NULL;
  IF COL_LENGTH(N'erp.Sys_Users', N'PasswordUpdatedAt') IS NULL
    ALTER TABLE erp.Sys_Users ADD PasswordUpdatedAt NVARCHAR(50) NULL;
  IF COL_LENGTH(N'erp.Sys_Users', N'PagePermissionsJson') IS NULL
    ALTER TABLE erp.Sys_Users ADD PagePermissionsJson NVARCHAR(MAX) NULL;
END;

IF OBJECT_ID(N'erp.Master_ProductsArtworks', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'ProductName') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD ProductName NVARCHAR(250) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'ProductCategory') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD ProductCategory NVARCHAR(100) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'Material') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD Material NVARCHAR(160) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'FrontColor') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD FrontColor NVARCHAR(100) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'BackColor') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD BackColor NVARCHAR(100) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'ProductStatus') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD ProductStatus NVARCHAR(40) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'DefaultSellingPriceUsd') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD DefaultSellingPriceUsd DECIMAL(16,6) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'CreatedBy') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD CreatedBy NVARCHAR(120) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'CreatedDate') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD CreatedDate NVARCHAR(30) NULL;
  IF COL_LENGTH(N'erp.Master_ProductsArtworks', N'CustomSpecsJson') IS NULL
    ALTER TABLE erp.Master_ProductsArtworks ADD CustomSpecsJson NVARCHAR(MAX) NULL;
END;

IF OBJECT_ID(N'erp.Master_SupplierPriceBook', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'SupplierProductCode') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD SupplierProductCode NVARCHAR(120) NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'Uom') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD Uom NVARCHAR(30) NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'Width') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD Width DECIMAL(12,3) NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'Length') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD Length DECIMAL(12,3) NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'Height') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD Height DECIMAL(12,3) NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'Moq') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD Moq INT NULL;
  IF COL_LENGTH(N'erp.Master_SupplierPriceBook', N'DevelopmentStatus') IS NULL
    ALTER TABLE erp.Master_SupplierPriceBook ADD DevelopmentStatus NVARCHAR(60) NULL;
END;

IF OBJECT_ID(N'erp.Trans_CustomerPI_Header', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'DeliveryToName') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD DeliveryToName NVARCHAR(200) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'LeadTimeDays') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD LeadTimeDays INT NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'GlobalDiscountUsd') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD GlobalDiscountUsd DECIMAL(16,4) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'DocumentCost') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD DocumentCost DECIMAL(16,4) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'TransportCost') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD TransportCost DECIMAL(16,4) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'FreightCost') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD FreightCost DECIMAL(16,4) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Header', N'CreatedBy') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Header ADD CreatedBy NVARCHAR(150) NULL;
END;

IF OBJECT_ID(N'erp.Trans_CustomerPI_Lines', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'ProductType') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD ProductType NVARCHAR(120) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'ProductSize') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD ProductSize NVARCHAR(120) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'CustomerOrderRef') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD CustomerOrderRef NVARCHAR(160) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'BarcodeNo') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD BarcodeNo NVARCHAR(120) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'Unit') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD Unit NVARCHAR(30) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'DiscountPct') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD DiscountPct DECIMAL(6,2) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'TaxPct') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD TaxPct DECIMAL(6,2) NULL;
  IF COL_LENGTH(N'erp.Trans_CustomerPI_Lines', N'DeliverySchedule') IS NULL
    ALTER TABLE erp.Trans_CustomerPI_Lines ADD DeliverySchedule NVARCHAR(40) NULL;
END;

IF OBJECT_ID(N'erp.Trans_DeliveryChallan_Header', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Header', N'GatePassNo') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Header ADD GatePassNo NVARCHAR(60) NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Header', N'DeliveryToName') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Header ADD DeliveryToName NVARCHAR(200) NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Header', N'TotalPacketQty') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Header ADD TotalPacketQty INT NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Header', N'NoOfDelivery') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Header ADD NoOfDelivery NVARCHAR(30) NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Header', N'ProductCategory') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Header ADD ProductCategory NVARCHAR(120) NULL;
END;

IF OBJECT_ID(N'erp.Trans_DeliveryChallan_Lines', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Lines', N'CustomerOrderRef') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Lines ADD CustomerOrderRef NVARCHAR(160) NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Lines', N'Unit') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Lines ADD Unit NVARCHAR(30) NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Lines', N'PacketQty') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Lines ADD PacketQty INT NULL;
  IF COL_LENGTH(N'erp.Trans_DeliveryChallan_Lines', N'ReturnedQty') IS NULL
    ALTER TABLE erp.Trans_DeliveryChallan_Lines ADD ReturnedQty INT NULL;
END;

IF OBJECT_ID(N'erp.Master_Suppliers', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Master_Suppliers', N'CcEmails') IS NULL
    ALTER TABLE erp.Master_Suppliers ADD CcEmails NVARCHAR(400) NULL;
  IF COL_LENGTH(N'erp.Master_Suppliers', N'DefaultVdsMode') IS NULL
    ALTER TABLE erp.Master_Suppliers ADD DefaultVdsMode NVARCHAR(20) NULL;
  IF COL_LENGTH(N'erp.Master_Suppliers', N'DefaultTdsMode') IS NULL
    ALTER TABLE erp.Master_Suppliers ADD DefaultTdsMode NVARCHAR(20) NULL;
END;

IF OBJECT_ID(N'erp.Trans_SupplierPO_Header', N'U') IS NOT NULL
BEGIN
  IF COL_LENGTH(N'erp.Trans_SupplierPO_Header', N'VdsMode') IS NULL
    ALTER TABLE erp.Trans_SupplierPO_Header ADD VdsMode NVARCHAR(20) NULL;
  IF COL_LENGTH(N'erp.Trans_SupplierPO_Header', N'TdsMode') IS NULL
    ALTER TABLE erp.Trans_SupplierPO_Header ADD TdsMode NVARCHAR(20) NULL;
END;
`;

function resolveDatabaseDir(): string {
  const candidateA = path.resolve(__dirname, '../../database');
  if (fs.existsSync(candidateA)) return candidateA;
  const candidateB = path.resolve(process.cwd(), 'database');
  if (fs.existsSync(candidateB)) return candidateB;
  throw new Error('Could not locate /database SQL scripts directory.');
}

function splitSqlBatches(scriptContent: string): string[] {
  const rawBatches = scriptContent.split(/^\s*GO\s*(?:--.*)?$/gim);
  const batches: string[] = [];
  for (const raw of rawBatches) {
    // Strip standalone "USE [DbName];" lines so scripts execute cleanly in the configured DB_NAME
    const cleaned = raw
      .replace(/^\s*USE\s+\[?[^\]]+\]?\s*;?\s*$/gim, '')
      .trim();
    if (!cleaned) continue;
    // Skip comment-only blocks
    const withoutComments = cleaned
      .replace(/--[^\r\n]*/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    if (!withoutComments) continue;
    batches.push(cleaned);
  }
  return batches;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

let inFlightMigration: Promise<AutoMigrationResult> | null = null;
let lastSuccessfulKey: string | null = null;
let lastMigrationResult: AutoMigrationResult | null = null;

export function resetAutoMigrationState(): void {
  lastSuccessfulKey = null;
  lastMigrationResult = null;
}

export function getLastAutoMigrationResult(): AutoMigrationResult | null {
  return lastMigrationResult;
}

export async function ensureDatabaseAutoMigrated(
  pool: sql.ConnectionPool,
  connectionKey: string,
  options?: { force?: boolean }
): Promise<AutoMigrationResult> {
  if (!options?.force && lastSuccessfulKey === connectionKey && lastMigrationResult) {
    return lastMigrationResult;
  }

  if (inFlightMigration) {
    return inFlightMigration;
  }

  inFlightMigration = (async (): Promise<AutoMigrationResult> => {
    const appliedScripts: string[] = [];
    const skippedScripts: string[] = [];

    // 1. Ensure [erp] schema & migration history table exist
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM sys.schemas WHERE name = N'erp')
        EXEC(N'CREATE SCHEMA [erp]');
    `);

    await pool.request().query(`
      IF OBJECT_ID(N'erp.Sys_SchemaMigrations', N'U') IS NULL
      BEGIN
        CREATE TABLE erp.Sys_SchemaMigrations (
          MigrationKey NVARCHAR(120) NOT NULL CONSTRAINT PK_Sys_SchemaMigrations PRIMARY KEY,
          ContentHash  NVARCHAR(64)  NOT NULL,
          AppliedAtUtc DATETIME2     NOT NULL DEFAULT SYSUTCDATETIME()
        );
      END;
    `);

    // 2. Check existing table count & recorded script hashes
    const [tablesRes, ledgerRes] = await Promise.all([
      pool.request().query(`
        SELECT COUNT(*) AS TableCount
        FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA = N'erp' AND TABLE_TYPE = N'BASE TABLE'
      `),
      pool.request().query(`
        SELECT MigrationKey, ContentHash FROM erp.Sys_SchemaMigrations
      `),
    ]);

    let tableCount = Number(tablesRes.recordset[0]?.TableCount || 0);
    const recordedHashes = new Map<string, string>();
    for (const row of ledgerRes.recordset) {
      recordedHashes.set(String(row.MigrationKey), String(row.ContentHash));
    }

    const dbDir = resolveDatabaseDir();
    const forceTables = tableCount < 40;
    const columnHash = sha256(ADDITIVE_COLUMN_UPGRADES_SQL);
    let additiveColumnsApplied = false;

    const runAdditiveColumnsIfNeeded = async () => {
      if (additiveColumnsApplied) return;
      if (
        recordedHashes.get('additive-columns') !== columnHash ||
        appliedScripts.length > 0 ||
        options?.force
      ) {
        await pool.request().query(ADDITIVE_COLUMN_UPGRADES_SQL);
        await pool
          .request()
          .input('MigrationKey', sql.NVarChar(120), 'additive-columns')
          .input('ContentHash', sql.NVarChar(64), columnHash)
          .query(`
            MERGE erp.Sys_SchemaMigrations AS target
            USING (SELECT @MigrationKey AS MigrationKey) AS src
            ON target.MigrationKey = src.MigrationKey
            WHEN MATCHED THEN
              UPDATE SET ContentHash = @ContentHash, AppliedAtUtc = SYSUTCDATETIME()
            WHEN NOT MATCHED THEN
              INSERT (MigrationKey, ContentHash) VALUES (@MigrationKey, @ContentHash);
          `);
      }
      additiveColumnsApplied = true;
    };

    // 3. Automatically execute any new or updated SQL schema/view/procedure script
    for (const fileName of MIGRATION_SCRIPTS) {
      if (fileName === '04_views_and_reporting_queries.sql' || fileName === '05_stored_procedures.sql') {
        await runAdditiveColumnsIfNeeded();
      }
      const fullPath = path.join(dbDir, fileName);
      if (!fs.existsSync(fullPath)) continue;

      const content = fs.readFileSync(fullPath, 'utf8');
      const contentHash = sha256(content);
      const isTableScript =
        fileName === '02_master_tables.sql' || fileName === '03_transaction_and_system_tables.sql';
      const alreadyCurrent = recordedHashes.get(fileName) === contentHash;

      if (alreadyCurrent && !(forceTables && isTableScript) && !options?.force) {
        skippedScripts.push(fileName);
        continue;
      }

      const batches = splitSqlBatches(content);
      for (const batch of batches) {
        await pool.request().query(batch);
      }

      await pool
        .request()
        .input('MigrationKey', sql.NVarChar(120), fileName)
        .input('ContentHash', sql.NVarChar(64), contentHash)
        .query(`
          MERGE erp.Sys_SchemaMigrations AS target
          USING (SELECT @MigrationKey AS MigrationKey) AS src
          ON target.MigrationKey = src.MigrationKey
          WHEN MATCHED THEN
            UPDATE SET ContentHash = @ContentHash, AppliedAtUtc = SYSUTCDATETIME()
          WHEN NOT MATCHED THEN
            INSERT (MigrationKey, ContentHash) VALUES (@MigrationKey, @ContentHash);
        `);

      appliedScripts.push(fileName);
    }

    // 4. Ensure additive column upgrades ran even if view/procedure scripts were skipped
    await runAdditiveColumnsIfNeeded();

    const updatedCountRes = await pool.request().query(`
      SELECT COUNT(*) AS TableCount
      FROM INFORMATION_SCHEMA.TABLES
      WHERE TABLE_SCHEMA = N'erp' AND TABLE_TYPE = N'BASE TABLE'
    `);
    tableCount = Number(updatedCountRes.recordset[0]?.TableCount || tableCount);

    const result: AutoMigrationResult = {
      ran: true,
      appliedScripts,
      skippedScripts,
      tableCount,
    };

    lastSuccessfulKey = connectionKey;
    lastMigrationResult = result;

    if (appliedScripts.length > 0) {
      console.log(
        `[Mainetti ERP Auto-Migrate] Existing database synchronized automatically (${tableCount} tables ready; updated: ${appliedScripts.join(', ')}).`
      );
    }

    return result;
  })()
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[Mainetti ERP Auto-Migrate] Migration error:', err);
      const failed: AutoMigrationResult = {
        ran: false,
        appliedScripts: [],
        skippedScripts: [],
        tableCount: 0,
        lastError: message,
      };
      lastMigrationResult = failed;
      throw err;
    })
    .finally(() => {
      inFlightMigration = null;
    });

  return inFlightMigration;
}
