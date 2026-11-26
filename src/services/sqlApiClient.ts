import { ErpDatabaseState } from '../types/erp';

export interface SqlHealthResponse {
  ok: boolean;
  configured: boolean;
  connected: boolean;
  storageMode: 'sqlserver' | 'local-fallback';
  server: string;
  database: string;
  message: string;
  tableCount: number;
}

export interface SqlTableSummaryRow {
  TableName: string;
  TotalRows: number;
}

export async function fetchSqlHealth(): Promise<SqlHealthResponse | null> {
  try {
    const res = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as SqlHealthResponse;
  } catch {
    return null;
  }
}

export async function fetchFullStateFromSql(): Promise<{
  connected: boolean;
  empty: boolean;
  state: ErpDatabaseState | null;
  error?: string;
}> {
  try {
    const res = await fetch('/api/erp/state', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      return { connected: false, empty: false, state: null, error: errData.error };
    }
    const data = (await res.json()) as {
      ok: boolean;
      empty: boolean;
      state: ErpDatabaseState | null;
    };
    return {
      connected: true,
      empty: Boolean(data.empty),
      state: data.state || null,
    };
  } catch (err) {
    return {
      connected: false,
      empty: false,
      state: null,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function pushFullStateToSql(
  state: ErpDatabaseState
): Promise<{ ok: boolean; syncedAt?: string; error?: string }> {
  try {
    const res = await fetch('/api/erp/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(state),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      syncedAt?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, syncedAt: data.syncedAt };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function fetchSqlTableSummary(): Promise<{
  ok: boolean;
  data: SqlTableSummaryRow[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/erp/reports/table-summary', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      data?: SqlTableSummaryRow[];
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, data: [], error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, data: data.data || [] };
  } catch (err) {
    return {
      ok: false,
      data: [],
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
