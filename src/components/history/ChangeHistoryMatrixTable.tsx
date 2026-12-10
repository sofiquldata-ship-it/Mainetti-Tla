import React, { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatDateTime } from '../../utils/calculations';

export type HistoryEventTone = 'success' | 'warning' | 'danger' | 'indigo' | 'neutral';

export interface HistoryMatrixChange {
  field: string;
  oldValue: string;
  newValue: string;
  highlight?: boolean;
}

export interface HistoryMatrixEvent {
  id: string;
  timestamp: string;
  userName: string;
  userRole?: string;
  actionLabel: string;
  tone: HistoryEventTone;
  note?: string;
  changes: HistoryMatrixChange[];
  summaryFallback?: string;
}

interface ChangeHistoryMatrixTableProps {
  events: HistoryMatrixEvent[];
  emptyMessage?: string;
  searchPlaceholder?: string;
  showSearch?: boolean;
}

const TONE_BADGE: Record<HistoryEventTone, string> = {
  success: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  indigo: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  neutral: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
};

function parseTsMs(ts?: string): number {
  if (!ts) return 0;
  const ms = Date.parse(ts);
  return Number.isNaN(ms) ? 0 : ms;
}

export const ChangeHistoryMatrixTable: React.FC<ChangeHistoryMatrixTableProps> = ({
  events,
  emptyMessage = 'No change history recorded yet.',
  searchPlaceholder = 'Filter by field, value, user...',
  showSearch = true,
}) => {
  const [search, setSearch] = useState('');

  // Chronological oldest -> newest so step 01 is earliest event, 02 is next, etc.
  const chronologicalEvents = useMemo(() => {
    return [...events].sort((a, b) => {
      const diff = parseTsMs(a.timestamp) - parseTsMs(b.timestamp);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
  }, [events]);

  const flatRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows: Array<{
      key: string;
      stepNo: string;
      ev: HistoryMatrixEvent;
      field: string;
      oldValue: string;
      newValue: string;
      highlight?: boolean;
    }> = [];

    chronologicalEvents.forEach((ev, idx) => {
      const stepNo = String(idx + 1).padStart(2, '0');
      if (ev.changes.length === 0) {
        const candidate = {
          key: `${ev.id}-sum`,
          stepNo,
          ev,
          field: 'Event',
          oldValue: '—',
          newValue: ev.summaryFallback || ev.actionLabel,
        };
        if (
          !q ||
          [ev.userName, ev.actionLabel, ev.note || '', candidate.field, candidate.newValue]
            .join(' ')
            .toLowerCase()
            .includes(q)
        ) {
          rows.push(candidate);
        }
      } else {
        ev.changes.forEach((ch, cIdx) => {
          const matches =
            !q ||
            [ev.userName, ev.actionLabel, ev.note || '', ch.field, ch.oldValue, ch.newValue]
              .join(' ')
              .toLowerCase()
              .includes(q);
          if (matches) {
            rows.push({
              key: `${ev.id}-${cIdx}`,
              stepNo,
              ev,
              field: ch.field,
              oldValue: ch.oldValue,
              newValue: ch.newValue,
              highlight: ch.highlight,
            });
          }
        });
      }
    });
    return rows;
  }, [chronologicalEvents, search]);

  const hasAnyNote = useMemo(
    () => flatRows.some((r) => Boolean(r.ev.note && r.ev.note.trim())),
    [flatRows]
  );

  if (events.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] py-8 px-4 text-center text-xs font-medium text-[#64748B]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Compact Search & Row Count */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {showSearch ? (
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 w-full rounded-md border border-[#CBD5E1] bg-white pl-8 pr-7 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        <span className="text-[11px] font-semibold text-[#64748B] tabular-nums">
          {flatRows.length} Record{flatRows.length === 1 ? '' : 's'}
        </span>
      </div>

      {flatRows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] py-6 text-center text-xs text-[#64748B]">
          No history entries match your filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#CBD5E1] bg-white max-h-[58vh] overflow-y-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F1F5F9] border-b border-[#CBD5E1]">
              <tr className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                <th className="py-2 px-2.5 text-left w-10">#</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">Date &amp; Time</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">User</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">Action</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">Changed Field</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">Previous</th>
                <th className="py-2 px-2.5 text-left whitespace-nowrap">Updated</th>
                {hasAnyNote && <th className="py-2 px-2.5 text-left whitespace-nowrap">Reason / Note</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {flatRows.map((row) => (
                <tr
                  key={row.key}
                  className={
                    row.highlight ? 'bg-[#FFFBEB]/40 hover:bg-[#FFFBEB]/70' : 'hover:bg-[#F8FAFC]'
                  }
                >
                  <td className="py-2 px-2.5 font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                    {row.stepNo}
                  </td>
                  <td className="py-2 px-2.5 font-mono-tabular text-[11px] text-[#475569] whitespace-nowrap">
                    {formatDateTime(row.ev.timestamp)}
                  </td>
                  <td className="py-2 px-2.5 font-semibold text-[#0F172A] whitespace-nowrap">
                    {row.ev.userName}
                  </td>
                  <td className="py-2 px-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                        TONE_BADGE[row.ev.tone]
                      }`}
                    >
                      {row.ev.actionLabel}
                    </span>
                  </td>
                  <td className="py-2 px-2.5 font-semibold text-[#0F172A] min-w-[130px]">
                    {row.field}
                  </td>
                  <td className="py-2 px-2.5 font-mono-tabular text-[#64748B] min-w-[120px]">
                    {row.oldValue}
                  </td>
                  <td className="py-2 px-2.5 font-mono-tabular font-bold text-[#065F46] min-w-[130px]">
                    {row.newValue}
                  </td>
                  {hasAnyNote && (
                    <td className="py-2 px-2.5 text-[11px] text-[#475569] min-w-[150px] max-w-[240px]">
                      {row.ev.note || '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
