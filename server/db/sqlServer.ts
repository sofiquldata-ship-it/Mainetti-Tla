import sql from 'mssql';

export interface SqlConnectionStatus {
  configured: boolean;
  connected: boolean;
  storageMode: 'sqlserver' | 'local-fallback';
  server: string;
  database: string;
  message: string;
}

let poolPromise: Promise<sql.ConnectionPool> | null = null;
let activePool: sql.ConnectionPool | null = null;

function parseBool(val: string | undefined, defaultValue: boolean): boolean {
  if (val === undefined || val.trim() === '') return defaultValue;
  return val.trim().toLowerCase() === 'true' || val.trim() === '1';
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
      max: 10,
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
    throw new Error('SQL Server Express environment variables (DB_SERVER, DB_NAME, DB_USER, DB_PASSWORD) are not configured.');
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
        pool.on('error', () => {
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

export async function checkSqlHealth(): Promise<SqlConnectionStatus> {
  const serverLabel = (process.env.DB_SERVER || 'localhost').trim();
  const instanceLabel = (process.env.DB_INSTANCE || '').trim();
  const fullServer = instanceLabel ? `${serverLabel}\\${instanceLabel}` : serverLabel;
  const database = (process.env.DB_NAME || 'MainettiTlaErp').trim();

  if (!isSqlServerConfigured()) {
    return {
      configured: false,
      connected: false,
      storageMode: 'local-fallback',
      server: fullServer,
      database,
      message: 'SQL Server Express credentials not set in .env; running in browser localStorage mode.',
    };
  }

  try {
    const pool = await getSqlPool();
    await pool.request().query('SELECT 1 AS HealthCheck');
    return {
      configured: true,
      connected: true,
      storageMode: 'sqlserver',
      server: fullServer,
      database,
      message: 'Connected to Microsoft SQL Server Express.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach SQL Server Express.';
    return {
      configured: true,
      connected: false,
      storageMode: 'local-fallback',
      server: fullServer,
      database,
      message: msg,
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
