import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FlaskConical,
  Loader2,
  RefreshCw,
  Server,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  fetchLocalDbConfig,
  saveAndAutoMigrateDbConfig,
  type LocalDbConfigInfo,
} from '../../services/sqlApiClient';
import { FORM_INPUT_CLS, FORM_LABEL_CLS } from '../../utils/uiStyles';

interface SqlConnectionGateProps {
  children: React.ReactNode;
}

export const SqlConnectionGate: React.FC<SqlConnectionGateProps> = ({ children }) => {
  const { dbStatus, dbError, sqlHealth, retrySqlConnection, enterDevPreviewSandbox } = useErp();
  const [retrying, setRetrying] = useState(false);
  const [enteringSandbox, setEnteringSandbox] = useState(false);
  const [localConfigInfo, setLocalConfigInfo] = useState<LocalDbConfigInfo | null>(null);
  const [showSetupForm, setShowSetupForm] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);

  const [dbServer, setDbServer] = useState('localhost');
  const [dbInstance, setDbInstance] = useState('SQLEXPRESS');
  const [dbPort, setDbPort] = useState('1433');
  const [dbName, setDbName] = useState('MainettiTlaErp');
  const [dbUser, setDbUser] = useState('sa');
  const [dbPassword, setDbPassword] = useState('');

  const isDevMode = import.meta.env.DEV;

  useEffect(() => {
    if (dbStatus !== 'error') return;
    let active = true;
    void fetchLocalDbConfig().then((info) => {
      if (!active || !info) return;
      setLocalConfigInfo(info);
      setDbServer(info.server || 'localhost');
      setDbInstance(info.instance || '');
      setDbPort(info.port || '1433');
      setDbName(info.database || 'MainettiTlaErp');
      setDbUser(info.user || 'sa');
      if (info.localMode && !info.configured) {
        setShowSetupForm(true);
      }
    });
    return () => {
      active = false;
    };
  }, [dbStatus]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retrySqlConnection();
    } finally {
      setRetrying(false);
    }
  };

  const handleEnterSandbox = async () => {
    if (!isDevMode) return;
    setEnteringSandbox(true);
    try {
      await enterDevPreviewSandbox();
    } finally {
      setEnteringSandbox(false);
    }
  };

  const handleSaveLocalConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    setConfigSuccess(null);
    setSavingConfig(true);
    try {
      const res = await saveAndAutoMigrateDbConfig({
        server: dbServer,
        instance: dbInstance,
        port: dbPort,
        database: dbName,
        user: dbUser,
        password: dbPassword,
        encrypt: false,
        trustServerCertificate: true,
      });
      if (!res.ok) {
        setConfigError(res.error || 'Could not connect to SQL Server Express.');
        return;
      }
      setConfigSuccess('Connected & auto-migrated SQL Server Express. Loading ERP...');
      await retrySqlConnection();
    } finally {
      setSavingConfig(false);
    }
  };

  if (dbStatus === 'connected') {
    return <>{children}</>;
  }

  if (isDevMode && dbStatus === 'preview-sandbox') {
    return (
      <div className="min-h-[100dvh] w-full flex flex-col">
        <div className="no-print bg-[#FEF3C7] border-b border-[#F59E0B] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#92400E]">
          <div className="inline-flex items-center gap-1.5 font-semibold min-w-0">
            <FlaskConical className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
            <span className="truncate">
              DEV PREVIEW SANDBOX: Testing with in-memory sample data (not persisted to SQL Server;
              disabled in production).
            </span>
          </div>
          <button
            type="button"
            disabled={retrying}
            onClick={handleRetry}
            className="inline-flex items-center gap-1 rounded-md border border-[#D97706] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#92400E] hover:bg-[#FFFBEB] disabled:opacity-60 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'Checking...' : 'Connect SQL Server'}</span>
          </button>
        </div>
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    );
  }

  if (dbStatus === 'connecting') {
    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FFF1F2] text-[#9E1B32]">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#9E1B32]">
              Mainetti TLA Supply Chain ERP
            </p>
            <h1 className="text-base font-bold text-[#0F172A]">
              Connecting &amp; Verifying SQL Server Schema...
            </h1>
            <p className="text-xs text-[#64748B]">
              Checking SQL Server connection, running automatic schema updates, and loading ERP
              records.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const errorCode = sqlHealth?.errorCode || 'UNREACHABLE';
  const targetServer = sqlHealth?.server || 'localhost\\SQLEXPRESS';
  const targetDb = sqlHealth?.database || 'MainettiTlaErp';
  const canEditLocalConfig = Boolean(localConfigInfo?.localMode);

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-[#FECACA] bg-white shadow-sm overflow-hidden">
        <div className="bg-[#FEF2F2] border-b border-[#FECACA] px-5 py-4 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DC2626] text-white">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-[#991B1B]">
                Microsoft SQL Server Express Connection Required
              </h1>
              <span className="inline-flex items-center rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#991B1B] font-mono-tabular">
                {errorCode}
              </span>
            </div>
            <p className="text-xs text-[#7F1D1D] mt-1">
              This ERP stores all business data in Microsoft SQL Server Express and auto-updates
              tables, views, and procedures on startup.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <Server className="h-3.5 w-3.5 text-[#9E1B32]" />
                <span>Target Instance:</span>
                <span className="font-mono-tabular text-[#1E293B]">{targetServer}</span>
              </div>
              <div className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <Database className="h-3.5 w-3.5 text-[#9E1B32]" />
                <span>Database:</span>
                <span className="font-mono-tabular text-[#1E293B]">{targetDb}</span>
              </div>
            </div>
            <p className="text-[#B91C1C] font-medium leading-relaxed">
              {dbError || sqlHealth?.message || 'Unable to connect to Microsoft SQL Server Express.'}
            </p>
          </div>

          {canEditLocalConfig && (
            <div className="rounded-xl border border-[#CBD5E1] bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSetupForm((v) => !v)}
                className="w-full px-4 py-3 bg-[#F8FAFC] flex items-center justify-between gap-2 text-left hover:bg-[#F1F5F9] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-bold text-[#0F172A]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#9E1B32]" />
                  <span>
                    Configure Local SQL Server Connection (Saves Outside App Folder for Git Updates)
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-[#9E1B32]">
                  {showSetupForm ? 'Hide' : 'Open Setup'}
                </span>
              </button>

              {showSetupForm && (
                <form onSubmit={handleSaveLocalConfig} className="p-4 border-t border-[#E2E8F0] space-y-3">
                  <p className="text-[11px] text-[#475569] leading-relaxed">
                    Enter your existing local SQL Server Express database details once. The app will
                    connect directly to your existing{' '}
                    <strong className="text-[#0F172A]">{dbName || 'MainettiTlaErp'}</strong>{' '}
                    database (without creating a new database) and automatically update any missing
                    tables, columns, views, or stored procedures on startup. Your connection is also
                    saved to{' '}
                    <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono-tabular">
                      {localConfigInfo?.machineConfigPath || 'user profile config'}
                    </code>{' '}
                    so replacing code from Git will never break it.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className={FORM_LABEL_CLS}>Server / Host</label>
                      <input
                        type="text"
                        required
                        value={dbServer}
                        onChange={(e) => setDbServer(e.target.value)}
                        placeholder="localhost"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Instance Name</label>
                      <input
                        type="text"
                        value={dbInstance}
                        onChange={(e) => setDbInstance(e.target.value)}
                        placeholder="SQLEXPRESS"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>TCP Port</label>
                      <input
                        type="text"
                        value={dbPort}
                        onChange={(e) => setDbPort(e.target.value)}
                        placeholder="1433"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>Database Name</label>
                      <input
                        type="text"
                        required
                        value={dbName}
                        onChange={(e) => setDbName(e.target.value)}
                        placeholder="MainettiTlaErp"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>SQL Username</label>
                      <input
                        type="text"
                        required
                        value={dbUser}
                        onChange={(e) => setDbUser(e.target.value)}
                        placeholder="sa"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                    <div>
                      <label className={FORM_LABEL_CLS}>
                        SQL Password {localConfigInfo?.hasPassword ? '(leave blank to keep)' : '*'}
                      </label>
                      <input
                        type="password"
                        required={!localConfigInfo?.hasPassword}
                        value={dbPassword}
                        onChange={(e) => setDbPassword(e.target.value)}
                        placeholder="Enter SQL password"
                        className={FORM_INPUT_CLS}
                      />
                    </div>
                  </div>

                  {configError && (
                    <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[11px] font-medium text-[#B91C1C]">
                      {configError}
                    </div>
                  )}
                  {configSuccess && (
                    <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-[11px] font-semibold text-[#065F46] flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{configSuccess}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#047857] px-4 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {savingConfig ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Database className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {savingConfig
                          ? 'Connecting & Updating Schema...'
                          : 'Connect to Existing DB & Save'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-[#0F172A]">
              <Terminal className="h-3.5 w-3.5 text-[#9E1B32]" />
              <span>Checklist to Restore Connection</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[#334155] leading-relaxed">
              <li>
                Ensure <strong>SQL Server (SQLEXPRESS)</strong> and <strong>SQL Server Browser</strong>{' '}
                services are running in Windows Services.
              </li>
              <li>
                Enable <strong>TCP/IP</strong> (Port 1433) in SQL Server Configuration Manager and
                use <strong>SQL Server and Windows Authentication mode</strong>.
              </li>
              <li>
                No manual SSMS queries needed — once connected to your existing database, the
                server automatically adds any new tables, columns, views, and stored procedures
                without creating a new database or touching existing data.
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#64748B]">
              See <code className="font-mono-tabular">/database/LOCAL_SQL_SERVER_SETUP.md</code> for
              full local PC &amp; Git update instructions.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isDevMode && (
                <button
                  type="button"
                  disabled={enteringSandbox || retrying}
                  onClick={handleEnterSandbox}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#1E293B] hover:bg-[#F1F5F9] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[#B45309]" />
                  <span>
                    {enteringSandbox
                      ? 'Loading Preview...'
                      : 'Open Dev Preview (In-Memory Sample Data)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={retrying || enteringSandbox}
                onClick={handleRetry}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#9E1B32] px-4 text-xs font-semibold text-white hover:bg-[#7D1527] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
                <span>{retrying ? 'Checking SQL Server...' : 'Retry SQL Server Connection'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
