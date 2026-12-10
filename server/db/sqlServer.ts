import sql from 'mssql';
import {
  ensureDatabaseAutoMigrated,
  getLastAutoMigrationResult,
  resetAutoMigrationState,
  type AutoMigrationResult,
} from './autoMigrate.ts';
import {
  applySqlConfigToProcessEnv,
  persistWorkingSqlConfigExternally,
  resolveEffectiveSqlEnv,
  writeMachineStoredSqlConfig,
  writeProjectEnvSqlConfig,
  type EffectiveSqlEnv,
  type StoredSqlConfig,
} from './sqlConfigStore.ts';

export type SqlErrorCode = 'NOT_CONFIGURED' | 'UNREACHABLE' | 'SCHEMA_MISSING';

export interface SqlConnectionStatus {
  configured: boolean;
  connected: boolean;
  storageMode: 'sqlserver';
  server: string;
  database: string;
  configSource?: EffectiveSqlEnv['configSource'];
  autoMigrated?: boolean;
  appliedScripts?: string[];
  message: string;
  errorCode?: SqlErrorCode;
}

let poolPromise: Promise<sql.ConnectionPool> | null = null;
let activePool: sql.ConnectionPool | null = null;
let lastConnectionKey: string | null = null;

function buildConnectionKey(cfg: StoredSqlConfig): string {
  return `${cfg.server}|${cfg.instance}|${cfg.port}|${cfg.database}|${cfg.user}`;
}

export function getSqlTargetLabels(): { server: string; database: string } {
  const envCfg = resolveEffectiveSqlEnv();
  const fullServer = envCfg.instance ? `${envCfg.server}\\${envCfg.instance}` : envCfg.server;
  return { server: fullServer, database: envCfg.database };
}

export function isSqlServerConfigured(): boolean {
  return resolveEffectiveSqlEnv().configured;
}

function buildSqlConfigFromEffective(envCfg: StoredSqlConfig): sql.config {
  const port = envCfg.port ? Number.parseInt(envCfg.port, 10) : undefined;

  const options: sql.IOptions = {
    encrypt: envCfg.encrypt,
    trustServerCertificate: envCfg.trustServerCertificate,
    enableArithAbort: true,
  };

  const config: sql.config = {
    server: envCfg.server,
    database: envCfg.database,
    user: envCfg.user,
    password: envCfg.password,
    connectionTimeout: 8000,
    requestTimeout: 30000,
    pool: {
      max: 25,
      min: 0,
      idleTimeoutMillis: 30000,
    },
    options,
  };

  if (port && Number.isFinite(port)) {
    config.port = port;
  } else if (envCfg.instance) {
    options.instanceName = envCfg.instance;
  }

  return config;
}

export async function getSqlPool(): Promise<sql.ConnectionPool> {
  const envCfg = resolveEffectiveSqlEnv();
  if (!envCfg.configured) {
    const err = new Error(
      'Microsoft SQL Server Express is not configured. Set DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD in .env or connect locally.'
    ) as Error & { code?: string };
    err.code = 'NOT_CONFIGURED';
    throw err;
  }

  const nextKey = buildConnectionKey(envCfg);
  if (activePool && activePool.connected && lastConnectionKey === nextKey) {
    return activePool;
  }

  if (activePool && lastConnectionKey !== nextKey) {
    await closeSqlPool();
  }

  if (!poolPromise) {
    const config = buildSqlConfigFromEffective(envCfg);
    poolPromise = (async () => {
      const pool = await new sql.ConnectionPool(config).connect();
      activePool = pool;
      lastConnectionKey = nextKey;

      pool.on('error', (poolErr) => {
        console.error('[Mainetti ERP SQL Pool Error]', poolErr);
        activePool = null;
        poolPromise = null;
      });

      await ensureDatabaseAutoMigrated(pool, nextKey);
      persistWorkingSqlConfigExternally(envCfg);
      return pool;
    })().catch((err) => {
      activePool = null;
      poolPromise = null;
      lastConnectionKey = null;
      throw err;
    });
  }

  return poolPromise;
}

export async function checkSqlHealth(): Promise<
  SqlConnectionStatus & { tableCount: number; migration?: AutoMigrationResult | null }
> {
  const envCfg = resolveEffectiveSqlEnv();
  const fullServer = envCfg.instance ? `${envCfg.server}\\${envCfg.instance}` : envCfg.server;
  const database = envCfg.database;

  if (!envCfg.configured) {
    return {
      configured: false,
      connected: false,
      storageMode: 'sqlserver',
      server: fullServer,
      database,
      configSource: envCfg.configSource,
      tableCount: 0,
      errorCode: 'NOT_CONFIGURED',
      message:
        'Microsoft SQL Server Express credentials are not configured yet. Configure your local SQL connection below or in .env.',
    };
  }

  try {
    const pool = await getSqlPool();
    const schemaCheck = await pool
      .request()
      .query(
        "SELECT COUNT(*) AS TableCount FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'erp' AND TABLE_TYPE = 'BASE TABLE'"
      );
    const tableCount = Number(schemaCheck.recordset[0]?.TableCount || 0);
    const migration = getLastAutoMigrationResult();

    if (tableCount === 0) {
      return {
        configured: true,
        connected: false,
        storageMode: 'sqlserver',
        server: fullServer,
        database,
        configSource: envCfg.configSource,
        tableCount: 0,
        errorCode: 'SCHEMA_MISSING',
        message:
          'Connected to SQL Server Express, but ERP schema initialization did not complete. Check SQL permissions.',
      };
    }

    return {
      configured: true,
      connected: true,
      storageMode: 'sqlserver',
      server: fullServer,
      database,
      configSource: envCfg.configSource,
      autoMigrated: Boolean(migration?.ran),
      appliedScripts: migration?.appliedScripts || [],
      migration,
      tableCount,
      message: `Connected to Microsoft SQL Server Express (${tableCount} ERP tables ready).`,
    };
  } catch (err) {
    console.error('[Mainetti ERP SQL HealthCheck Error]', err);
    return {
      configured: true,
      connected: false,
      storageMode: 'sqlserver',
      server: fullServer,
      database,
      configSource: envCfg.configSource,
      tableCount: 0,
      errorCode: 'UNREACHABLE',
      message:
        err instanceof Error && err.message
          ? `Unable to connect to Microsoft SQL Server Express: ${err.message}`
          : 'Unable to connect to Microsoft SQL Server Express. Verify the SQL Server Express service is running, TCP/IP is enabled, and credentials are valid.',
    };
  }
}

export async function testSaveAndMigrateSqlConfig(input: StoredSqlConfig): Promise<{
  ok: boolean;
  error?: string;
  health?: SqlConnectionStatus & { tableCount: number };
}> {
  const clean: StoredSqlConfig = {
    server: input.server.trim() || 'localhost',
    instance: input.instance.trim(),
    port: input.port.trim(),
    database: input.database.trim() || 'MainettiTlaErp',
    user: input.user.trim(),
    password: input.password,
    encrypt: Boolean(input.encrypt),
    trustServerCertificate: Boolean(input.trustServerCertificate),
  };

  if (!clean.user || !clean.password) {
    return { ok: false, error: 'SQL Username and Password are required.' };
  }

  const testConfig = buildSqlConfigFromEffective(clean);
  let testPool: sql.ConnectionPool | null = null;

  try {
    testPool = await new sql.ConnectionPool(testConfig).connect();
    const key = buildConnectionKey(clean);
    resetAutoMigrationState();
    await ensureDatabaseAutoMigrated(testPool, key, { force: true });
    await testPool.close();
    testPool = null;

    // Persist to BOTH local .env (in repo) AND OS user store (%LOCALAPPDATA% / ~/.mainetti-tla-erp)
    // so replacing the project folder from Git never loses the connection.
    applySqlConfigToProcessEnv(clean);
    writeMachineStoredSqlConfig(clean);
    try {
      writeProjectEnvSqlConfig(clean);
    } catch (envErr) {
      console.warn('[Mainetti ERP Config] Could not update .env file:', envErr);
    }

    await closeSqlPool();
    const health = await checkSqlHealth();
    return { ok: health.connected, health, error: health.connected ? undefined : health.message };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not connect to SQL Server with the provided credentials.',
    };
  } finally {
    if (testPool) {
      try {
        await testPool.close();
      } catch {
        // ignore
      }
    }
  }
}

export async function closeSqlPool(): Promise<void> {
  if (activePool) {
    try {
      await activePool.close();
    } catch {
      // Ignore close errors during shutdown
    }
    activePool = null;
    poolPromise = null;
    lastConnectionKey = null;
  }
}

export { sql };
