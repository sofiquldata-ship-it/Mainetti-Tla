import React, { useState } from 'react';
import {
  AlertTriangle,
  Database,
  FlaskConical,
  Loader2,
  RefreshCw,
  Server,
  Terminal,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';

interface SqlConnectionGateProps {
  children: React.ReactNode;
}

export const SqlConnectionGate: React.FC<SqlConnectionGateProps> = ({ children }) => {
  const { dbStatus, dbError, sqlHealth, retrySqlConnection, enterDevPreviewSandbox } = useErp();
  const [retrying, setRetrying] = useState(false);
  const [enteringSandbox, setEnteringSandbox] = useState(false);

  const isDevMode = import.meta.env.DEV;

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
              DEV PREVIEW SANDBOX: Testing with in-memory sample data (not persisted to SQL Server
              or browser storage; disabled in production).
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
              Connecting to Microsoft SQL Server Express...
            </h1>
            <p className="text-xs text-[#64748B]">
              Verifying live database connectivity and loading ERP records via REST API.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const errorCode = sqlHealth?.errorCode || 'UNREACHABLE';
  const targetServer = sqlHealth?.server || 'localhost\\SQLEXPRESS';
  const targetDb = sqlHealth?.database || 'MainettiTlaErp';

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
              This ERP stores all business data exclusively in Microsoft SQL Server Express. Browser
              storage and production mock data fallbacks are disabled.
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
                Enable <strong>TCP/IP</strong> in SQL Server Configuration Manager and verify your
                local <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono-tabular">.env</code>{' '}
                file sets{' '}
                <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono-tabular">
                  DB_SERVER, DB_INSTANCE / DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
                </code>
                .
              </li>
              <li>
                If this is a fresh installation, run scripts{' '}
                <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono-tabular">
                  /database/01_create_database_and_schema.sql
                </code>{' '}
                through{' '}
                <code className="rounded bg-[#F1F5F9] px-1 py-0.5 font-mono-tabular">
                  05_stored_procedures.sql
                </code>{' '}
                in SSMS.
              </li>
            </ol>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#64748B]">
              See <code className="font-mono-tabular">/database/LOCAL_SQL_SERVER_SETUP.md</code> for
              step-by-step setup instructions.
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
