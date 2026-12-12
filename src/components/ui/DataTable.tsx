import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, GripVertical, Search, X } from 'lucide-react';
import { useArrangeUiContext } from '../../context/ArrangeUiContext';

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  widthClass?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string;
  tableId?: string;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  filterToolbar?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T) => string;
  compact?: boolean;
  onReorderColumns?: (fromKey: string, toKey: string) => void;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  tableId,
  searchPlaceholder = 'Search records...',
  searchFilter,
  filterToolbar,
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search query or filter.',
  emptyAction,
  defaultSortKey,
  defaultSortDir = 'desc',
  onRowClick,
  rowClassName,
  compact = false,
  onReorderColumns,
}: DataTableProps<T>) {
  const { activeModule, arrangeMode, getOrder, reorder, nudge } = useArrangeUiContext();
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey || null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [dragColKey, setDragColKey] = useState<string | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<string | null>(null);

  const defaultColKeys = useMemo(() => columns.map((c) => c.key), [columns]);
  const resolvedTableId = useMemo(
    () => `${activeModule}:table:${tableId || defaultColKeys.join('|')}`,
    [activeModule, tableId, defaultColKeys]
  );

  const orderedColumns = useMemo(() => {
    if (onReorderColumns) return columns;
    const order = getOrder(resolvedTableId, defaultColKeys);
    const colMap = new Map(columns.map((c) => [c.key, c]));
    return order.map((k) => colMap.get(k)).filter((c): c is DataColumn<T> => Boolean(c));
  }, [columns, onReorderColumns, getOrder, resolvedTableId, defaultColKeys]);

  const handleReorderCol = (fromKey: string, toKey: string) => {
    if (onReorderColumns) {
      onReorderColumns(fromKey, toKey);
    } else {
      reorder(resolvedTableId, defaultColKeys, fromKey, toKey);
    }
  };

  const handleNudgeCol = (key: string, dir: -1 | 1) => {
    if (onReorderColumns) {
      const idx = columns.findIndex((c) => c.key === key);
      const targetIdx = idx + dir;
      if (idx !== -1 && targetIdx >= 0 && targetIdx < columns.length) {
        onReorderColumns(key, columns[targetIdx].key);
      }
    } else {
      nudge(resolvedTableId, defaultColKeys, key, dir);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchFilter) return data;
    return data.filter((row) => searchFilter(row, q));
  }, [data, query, searchFilter]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = orderedColumns.find((c) => c.key === sortKey);
    if (!col || !col.sortValue) return filtered;
    const getter = col.sortValue;
    return [...filtered].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      const sa = String(va).toLowerCase();
      const sb = String(vb).toLowerCase();
      if (sa < sb) return sortDir === 'asc' ? -1 : 1;
      if (sa > sb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, orderedColumns, sortKey, sortDir]);

  const handleSort = (key: string, sortable: boolean) => {
    if (!sortable) return;
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  return (
    <div
      className={`w-full min-w-0 bg-white border border-[#E5E7EB] overflow-hidden ${
        compact ? 'rounded-lg' : 'rounded-xl'
      }`}
    >
      {(searchFilter || filterToolbar) && (
        <div
          className={`flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 border-b border-[#E5E7EB] bg-white ${
            compact ? 'px-3 py-2' : 'px-3 sm:px-4 py-2.5 sm:py-3'
          }`}
        >
          {searchFilter && (
            <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-10 sm:h-8.5 pl-9 pr-8 text-sm sm:text-xs rounded-lg border border-[#94A3B8] bg-white text-[#0F172A] placeholder:text-[#64748B] shadow-[0_1px_2px_rgba(15,23,42,0.08)] hover:border-[#64748B] focus:outline-none focus:border-[#9E1B32] focus:ring-2 focus:ring-[#9E1B32]/20 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#64748B] hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {filterToolbar}
            <span className="text-xs font-medium text-[#64748B] tabular-nums px-1 ml-auto sm:ml-0 whitespace-nowrap">
              {sorted.length} {sorted.length === 1 ? 'record' : 'records'}
            </span>
          </div>
        </div>
      )}

      <div className="w-full max-w-full overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="bg-[#F9EBEE] border-b border-[#F3C5CD]">
              {orderedColumns.map((col, idx) => {
                const sortable = Boolean(col.sortValue);
                const isActive = sortKey === col.key;
                const alignCls =
                  col.align === 'right'
                    ? 'text-right justify-end'
                    : col.align === 'center'
                    ? 'text-center justify-center'
                    : 'text-left justify-start';

                const isDragOver = Boolean(
                  dragColKey && dragOverColKey === col.key && dragColKey !== col.key
                );

                return (
                  <th
                    key={col.key}
                    draggable
                    onDragStart={(e) => {
                      setDragColKey(col.key);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', col.key);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverColKey !== col.key) setDragOverColKey(col.key);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const fromKey = dragColKey || e.dataTransfer.getData('text/plain');
                      if (fromKey && fromKey !== col.key) {
                        handleReorderCol(fromKey, col.key);
                      }
                      setDragColKey(null);
                      setDragOverColKey(null);
                    }}
                    onDragEnd={() => {
                      setDragColKey(null);
                      setDragOverColKey(null);
                    }}
                    onClick={() => {
                      if (!arrangeMode) handleSort(col.key, sortable);
                    }}
                    title={sortable ? `Sort by ${col.header} (or drag to reorder)` : 'Drag column header to reorder'}
                    className={`group/col px-3.5 ${
                      compact ? 'py-2' : 'py-2.5'
                    } text-[11px] font-bold uppercase tracking-wider text-[#9E1B32] whitespace-nowrap select-none cursor-grab active:cursor-grabbing ${
                      sortable && !arrangeMode
                        ? 'hover:bg-[#F5E0E4]'
                        : 'hover:bg-[#F5E0E4]/70'
                    } ${isDragOver ? 'ring-2 ring-inset ring-[#9E1B32] bg-[#F3DCE0]' : ''} ${
                      col.widthClass || ''
                    }`}
                  >
                    <div className={`inline-flex items-center gap-1 w-full ${alignCls}`}>
                      <GripVertical
                        className={`h-3 w-3 shrink-0 cursor-grab transition-all ${
                          arrangeMode
                            ? 'text-[#9E1B32] w-3 opacity-100'
                            : 'text-[#9E1B32]/50 w-0 opacity-0 group-hover/col:w-3 group-hover/col:opacity-75'
                        }`}
                      />
                      <span>{col.header}</span>
                      {arrangeMode && (
                        <span
                          className="inline-flex items-center gap-0.5 ml-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleNudgeCol(col.key, -1)}
                            className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#9E1B32] hover:bg-[#FFF1F2] disabled:opacity-30"
                            title="Move Column Left"
                          >
                            <ArrowLeft className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedColumns.length - 1}
                            onClick={() => handleNudgeCol(col.key, 1)}
                            className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#9E1B32] hover:bg-[#FFF1F2] disabled:opacity-30"
                            title="Move Column Right"
                          >
                            <ArrowRight className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      )}
                      {sortable && !arrangeMode && (
                        <span
                          className={`inline-flex transition-opacity ${
                            isActive ? 'text-[#9E1B32] opacity-100' : 'text-[#9E1B32]/60 opacity-40 group-hover/col:opacity-100'
                          }`}
                        >
                          {isActive ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="h-3 w-3" />
                            ) : (
                              <ArrowDown className="h-3 w-3" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3" />
                          )}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={orderedColumns.length} className="px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-[#0F172A]">{emptyTitle}</p>
                  <p className="mt-1 text-xs text-[#64748B]">{emptyDescription}</p>
                  {emptyAction && <div className="mt-4">{emptyAction}</div>}
                </td>
              </tr>
            ) : (
              sorted.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors hover:bg-[#F8FAFC] ${
                    onRowClick ? 'cursor-pointer' : ''
                  } ${rowClassName ? rowClassName(row) : ''}`}
                >
                  {orderedColumns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-3.5 ${
                        compact ? 'py-2' : 'py-2.5'
                      } text-[13px] text-[#0F172A] align-middle ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
