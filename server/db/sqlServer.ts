import sql from 'mssql';

export type SqlErrorCode = 'NOT_CONFIGURED' | 'UNREACHABLE' | 'SCHEMA_MISSING';

export interface SqlConnectionStatus {
  configured: boolean;
  connected: boolean;
  storageMode: 'sqlserver';
  server: string;
  database: string;
  message: string;
  errorCode?: SqlErrorCode;
}

let poolPromise: Promise<sql.ConnectionPool> | null = null;
let activePool: sql.ConnectionPool | null = null;

function parseBool(val: string | undefined, defaultValue: boolean): boolean {
  if (val === undefined || val.trim() === '') return defaultValue;
  return val.trim().toLowerCase() === 'true' || val.trim().toLowerCase() === '1';
}

export function getSqlTargetLabels(): { server: string; database: string } {
  const serverLabel = (process.env.DB_SERVER || 'localhost').trim();
  const instanceLabel = (process.env.DB_INSTANCE || '').trim();
  const fullServer = instanceLabel ? `${serverLabel}\\${instanceLabel}` : serverLabel;
  const database = (process.env.DB_NAME || 'MainettiTlaErp').trim();
  return { server: fullServer, database };
}

export function isSqlServerConfigured(): boolean {
  const server = (process.env.DB_SERVER || '').trim();
  const database = (process.env.DB_NAME || '').trim();
  const user = (process.env.DB_USER || '').trim();
  const password = (process.env.DB_PASSWORD || '').trim();
  return Boolean(server && database && user && password);
}

function buildSqlConfig(): sql.config {
  const server = (process.env.DB_SERVER || 'localhost').trim();
  const instanceName = (process.env.DB_INSTANCE || '').trim();
  const portRaw = (process.env.DB_PORT || '').trim();
  const port = portRaw ? Number.parseInt(portRaw, 10) : undefined;
  const database = (process.env.DB_NAME || 'MainettiTlaErp').trim();
  const user = (process.env.DB_USER || '').trim();
  const password = (process.env.DB_PASSWORD || '').trim();
  const encrypt = parseBool(process.env.DB_ENCRYPT, false);
  const trustServerCertificate = parseBool(process.env.DB_TRUST_SERVER_CERTIFICATE, true);

  const options: sql.IOptions = {
    encrypt,
    trustServerCertificate,
    enableArithAbort: true,
  };

  // When a static TCP port (e.g. 1433) is provided, mssql connects directly via port.
  // Otherwise, if DB_INSTANCE (e.g. SQLEXPRESS) is provided, SQL Browser resolves the dynamic port.
  const config: sql.config = {
    server,
    database,
    user,
    password,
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
  } else if (instanceName) {
    options.instanceName = instanceName;
  }

  return config;
}

export async function getSqlPool(): Promise<sql.ConnectionPool> {
  if (!isSqlServerConfigured()) {
    const err = new Error(
      'Microsoft SQL Server Express is not configured. Set DB_SERVER, DB_NAME, DB_USER, and DB_PASSWORD in .env.'
    ) as Error & { code?: string };
    err.code = 'NOT_CONFIGURED';
    throw err;
  }

  if (activePool && activePool.connected) {
    return activePool;
  }

  if (!poolPromise) {
    const config = buildSqlConfig();
    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .then((pool) => {
        activePool = pool;
        pool.on('error', (poolErr) => {
          console.error('[Mainetti ERP SQL Pool Error]', poolErr);
          activePool = null;
          poolPromise = null;
        });
        return pool;
      })
      .catch((err) => {
        activePool = null;
        poolPromise = null;
        throw err;
      });
  }

  return poolPromise;
}

export async function checkSqlHealth(): Promise<SqlConnectionStatus & { tableCount: number }> {
  const { server, database } = getSqlTargetLabels();

  if (!isSqlServerConfigured()) {
    return {
      configured: false,
      connected: false,
      storageMode: 'sqlserver',
      server,
      database,
      tableCount: 0,
      errorCode: 'NOT_CONFIGURED',
      message:
        'Microsoft SQL Server Express credentials are not configured in server .env (DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD).',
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

    if (tableCount === 0) {
      return {
        configured: true,
        connected: false,
        storageMode: 'sqlserver',
        server,
        database,
        tableCount: 0,
        errorCode: 'SCHEMA_MISSING',
        message:
          'Connected to SQL Server Express, but ERP tables in schema [erp] were not found. Run scripts 01–05 in /database/.',
      };
    }

    return {
      configured: true,
      connected: true,
      storageMode: 'sqlserver',
      server,
      database,
      tableCount,
      message: `Connected to Microsoft SQL Server Express (${tableCount} ERP tables ready).`,
    };
  } catch (err) {
    console.error('[Mainetti ERP SQL HealthCheck Error]', err);
    return {
      configured: true,
      connected: false,
      storageMode: 'sqlserver',
      server,
      database,
      tableCount: 0,
      errorCode: 'UNREACHABLE',
      message:
        'Unable to connect to Microsoft SQL Server Express. Verify the SQL Server Express service is running, TCP/IP is enabled, and .env credentials are valid.',
    };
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
  }
}

export { sql };
