import fs from 'fs';
import os from 'os';
import path from 'path';

export interface StoredSqlConfig {
  server: string;
  instance: string;
  port: string;
  database: string;
  user: string;
  password: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
  updatedAt?: string;
}

export interface EffectiveSqlEnv extends StoredSqlConfig {
  configSource: 'env' | 'machine-store' | 'none';
  configured: boolean;
}

function parseBool(val: string | undefined, defaultValue: boolean): boolean {
  if (val === undefined || val.trim() === '') return defaultValue;
  const norm = val.trim().toLowerCase();
  return norm === 'true' || norm === '1' || norm === 'yes';
}

export function getMachineConfigDir(): string {
  const customPath = (process.env.MAINETTI_DB_CONFIG_PATH || '').trim();
  if (customPath) {
    return path.dirname(path.resolve(customPath));
  }
  if (process.platform === 'win32') {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
    return path.join(base, 'Mainetti-TLA-ERP');
  }
  return path.join(os.homedir(), '.mainetti-tla-erp');
}

export function getMachineConfigFilePath(): string {
  const customPath = (process.env.MAINETTI_DB_CONFIG_PATH || '').trim();
  if (customPath) {
    return path.resolve(customPath);
  }
  return path.join(getMachineConfigDir(), 'db.config.json');
}

export function readMachineStoredSqlConfig(): StoredSqlConfig | null {
  try {
    const filePath = getMachineConfigFilePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredSqlConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    const server = typeof parsed.server === 'string' ? parsed.server.trim() : '';
    const database = typeof parsed.database === 'string' ? parsed.database.trim() : '';
    const user = typeof parsed.user === 'string' ? parsed.user.trim() : '';
    const password = typeof parsed.password === 'string' ? parsed.password : '';
    if (!server || !database || !user || !password) return null;
    return {
      server,
      instance: typeof parsed.instance === 'string' ? parsed.instance.trim() : '',
      port: typeof parsed.port === 'string' ? parsed.port.trim() : '1433',
      database,
      user,
      password,
      encrypt: typeof parsed.encrypt === 'boolean' ? parsed.encrypt : false,
      trustServerCertificate:
        typeof parsed.trustServerCertificate === 'boolean' ? parsed.trustServerCertificate : true,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function writeMachineStoredSqlConfig(cfg: StoredSqlConfig): void {
  const dir = getMachineConfigDir();
  const filePath = getMachineConfigFilePath();
  fs.mkdirSync(dir, { recursive: true });
  const payload: StoredSqlConfig = {
    server: cfg.server.trim(),
    instance: cfg.instance.trim(),
    port: cfg.port.trim(),
    database: cfg.database.trim(),
    user: cfg.user.trim(),
    password: cfg.password,
    encrypt: Boolean(cfg.encrypt),
    trustServerCertificate: Boolean(cfg.trustServerCertificate),
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(filePath, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
  }
}

export function writeProjectEnvSqlConfig(cfg: StoredSqlConfig): void {
  const envPath = path.resolve(process.cwd(), '.env');
  const existingLines = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
    : [
        '# Mainetti TLA Operations ERP — Local Environment Configuration',
        'PORT=3000',
        'APP_URL="http://localhost:3000"',
      ];

  const updates = new Map<string, string>([
    ['DB_SERVER', cfg.server.trim()],
    ['DB_INSTANCE', cfg.instance.trim()],
    ['DB_PORT', cfg.port.trim()],
    ['DB_NAME', cfg.database.trim()],
    ['DB_USER', cfg.user.trim()],
    ['DB_PASSWORD', cfg.password],
    ['DB_ENCRYPT', String(Boolean(cfg.encrypt))],
    ['DB_TRUST_SERVER_CERTIFICATE', String(Boolean(cfg.trustServerCertificate))],
  ]);

  const seen = new Set<string>();
  const nextLines = existingLines.map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match) return line;
    const key = match[1];
    if (!updates.has(key)) return line;
    seen.add(key);
    const val = updates.get(key) || '';
    const needsQuotes = /[\s#"']/.test(val);
    const formatted = needsQuotes ? `"${val.replace(/"/g, '\\"')}"` : val;
    return `${key}=${formatted}`;
  });

  for (const [key, val] of updates.entries()) {
    if (seen.has(key)) continue;
    const needsQuotes = /[\s#"']/.test(val);
    const formatted = needsQuotes ? `"${val.replace(/"/g, '\\"')}"` : val;
    nextLines.push(`${key}=${formatted}`);
  }

  const finalContent = `${nextLines.join('\n').replace(/\n+$/, '')}\n`;
  fs.writeFileSync(envPath, finalContent, { encoding: 'utf8', mode: 0o600 });
}

export function applySqlConfigToProcessEnv(cfg: StoredSqlConfig): void {
  process.env.DB_SERVER = cfg.server.trim();
  process.env.DB_INSTANCE = cfg.instance.trim();
  process.env.DB_PORT = cfg.port.trim();
  process.env.DB_NAME = cfg.database.trim();
  process.env.DB_USER = cfg.user.trim();
  process.env.DB_PASSWORD = cfg.password;
  process.env.DB_ENCRYPT = String(Boolean(cfg.encrypt));
  process.env.DB_TRUST_SERVER_CERTIFICATE = String(Boolean(cfg.trustServerCertificate));
}

export function resolveEffectiveSqlEnv(): EffectiveSqlEnv {
  const envServer = (process.env.DB_SERVER || '').trim();
  const envInstance = (process.env.DB_INSTANCE || '').trim();
  const envPort = (process.env.DB_PORT || '').trim();
  const envDatabase = (process.env.DB_NAME || '').trim();
  const envUser = (process.env.DB_USER || '').trim();
  const envPassword = (process.env.DB_PASSWORD || '').trim();

  if (envServer && envDatabase && envUser && envPassword) {
    return {
      server: envServer,
      instance: envInstance,
      port: envPort,
      database: envDatabase,
      user: envUser,
      password: envPassword,
      encrypt: parseBool(process.env.DB_ENCRYPT, false),
      trustServerCertificate: parseBool(process.env.DB_TRUST_SERVER_CERTIFICATE, true),
      configSource: 'env',
      configured: true,
    };
  }

  const stored = readMachineStoredSqlConfig();
  if (stored) {
    applySqlConfigToProcessEnv(stored);
    return {
      ...stored,
      configSource: 'machine-store',
      configured: true,
    };
  }

  return {
    server: envServer || 'localhost',
    instance: envInstance || 'SQLEXPRESS',
    port: envPort || '1433',
    database: envDatabase || 'MainettiTlaErp',
    user: envUser,
    password: envPassword,
    encrypt: parseBool(process.env.DB_ENCRYPT, false),
    trustServerCertificate: parseBool(process.env.DB_TRUST_SERVER_CERTIFICATE, true),
    configSource: 'none',
    configured: false,
  };
}

export function persistWorkingSqlConfigExternally(cfg: StoredSqlConfig): void {
  try {
    writeMachineStoredSqlConfig(cfg);
  } catch (err) {
    console.warn('[Mainetti ERP Config] Could not cache DB config to local machine store:', err);
  }
}
