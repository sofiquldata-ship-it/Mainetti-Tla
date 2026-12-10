import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface DateInputProps {
  value: string; // ISO YYYY-MM-DD or ''
  onChange: (isoValue: string) => void;
  className?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  name?: string;
  min?: string;
  max?: string;
  title?: string;
  'aria-label'?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function isoToDisplay(iso?: string): string {
  const raw = (iso || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const [, y, mo, d] = m;
    return `${d.padStart(2, '0')}-${mo.padStart(2, '0')}-${y}`;
  }
  const dmy = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const [, d, mo, y] = dmy;
    return `${d.padStart(2, '0')}-${mo.padStart(2, '0')}-${y}`;
  }
  return raw;
}

function parseUserInputToIso(input: string): string | null {
  const raw = input.trim();
  if (!raw) return '';

  // dd-mm-yyyy or dd/mm/yyyy or dd.mm.yyyy
  const dmy = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // ddmmyyyy (8 digits typed continuously)
  const compact = raw.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (compact) {
    const day = Number(compact[1]);
    const month = Number(compact[2]);
    const year = Number(compact[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  // ISO YYYY-MM-DD (if pasted)
  const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function parseIsoParts(iso?: string): { year: number; month: number; day: number } | null {
  const m = (iso || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  return { year, month, day };
}

export const DateInput: React.FC<DateInputProps> = ({
  value,
  onChange,
  className = '',
  placeholder = 'dd-mm-yyyy',
  required = false,
  disabled = false,
  autoFocus = false,
  id,
  name,
  min,
  max,
  title,
  'aria-label': ariaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [text, setText] = useState<string>(() => isoToDisplay(value));
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const [openUpwards, setOpenUpwards] = useState(false);

  const initialParts = parseIsoParts(value) || parseIsoParts(getTodayIso())!;
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month); // 1..12

  // Sync external value changes into displayed dd-mm-yyyy text
  useEffect(() => {
    setText(isoToDisplay(value));
    const parts = parseIsoParts(value);
    if (parts) {
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
  }, [value]);

  // Close calendar popover on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const toggleCalendar = () => {
    if (disabled) return;
    if (!open && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const popoverW = 276;
      const popoverH = 310;
      setAlignRight(rect.left + popoverW > window.innerWidth - 12);
      setOpenUpwards(rect.bottom + popoverH > window.innerHeight - 12 && rect.top > popoverH);
      const parts = parseIsoParts(value) || parseIsoParts(getTodayIso())!;
      setViewYear(parts.year);
      setViewMonth(parts.month);
    }
    setOpen((prev) => !prev);
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let next = e.target.value;
    // Allow digits and separators only
    next = next.replace(/[^\d\-/.]/g, '');

    // Auto-insert dash when typing digits forward (dd -> dd-, dd-mm -> dd-mm-)
    if (next.length > text.length) {
      if (/^\d{2}$/.test(next)) {
        next = `${next}-`;
      } else if (/^\d{2}-\d{2}$/.test(next)) {
        next = `${next}-`;
      }
    }

    if (next.length > 10) {
      next = next.slice(0, 10);
    }

    setText(next);
    inputRef.current?.setCustomValidity('');

    if (next.trim() === '') {
      onChange('');
      return;
    }

    const parsedIso = parseUserInputToIso(next);
    if (parsedIso) {
      if (min && parsedIso < min) return;
      if (max && parsedIso > max) return;
      onChange(parsedIso);
      const parts = parseIsoParts(parsedIso);
      if (parts) {
        setViewYear(parts.year);
        setViewMonth(parts.month);
      }
    }
  };

  const handleBlur = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      if (value) onChange('');
      inputRef.current?.setCustomValidity('');
      return;
    }

    const parsedIso = parseUserInputToIso(trimmed);
    if (parsedIso) {
      if ((min && parsedIso < min) || (max && parsedIso > max)) {
        setText(isoToDisplay(value));
        return;
      }
      onChange(parsedIso);
      setText(isoToDisplay(parsedIso));
      inputRef.current?.setCustomValidity('');
    } else {
      // Revert invalid partial entry back to last valid date
      setText(isoToDisplay(value));
      inputRef.current?.setCustomValidity('');
    }
  };

  const handlePickDate = (iso: string) => {
    if (min && iso < min) return;
    if (max && iso > max) return;
    onChange(iso);
    setText(isoToDisplay(iso));
    inputRef.current?.setCustomValidity('');
    setOpen(false);
  };

  const goPrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const todayIso = getTodayIso();
  const yearOptions = useMemo(() => {
    const center = viewYear || new Date().getFullYear();
    const start = Math.min(2020, center - 5);
    const end = Math.max(2035, center + 5);
    const arr: number[] = [];
    for (let y = start; y <= end; y++) arr.push(y);
    return arr;
  }, [viewYear]);

  // Add right padding for calendar button while preserving caller's Tailwind classes
  const inputClasses = `${className} !pr-8 font-mono-tabular`;

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        required={required}
        pattern="\d{2}-\d{2}-\d{4}"
        title={title || 'Enter date in dd-mm-yyyy format'}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={text}
        onChange={handleTextChange}
        onBlur={handleBlur}
        className={inputClasses}
      />

      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        onClick={toggleCalendar}
        title="Pick date (dd-mm-yyyy)"
        aria-label="Open calendar"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1D4ED8] disabled:opacity-40 transition-colors"
      >
        <Calendar className="h-3.5 w-3.5" />
      </button>

      {open && !disabled && (
        <div
          className={`absolute z-[70] w-[268px] rounded-xl border border-[#CBD5E1] bg-white p-2.5 shadow-xl ${
            alignRight ? 'right-0' : 'left-0'
          } ${openUpwards ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
        >
          {/* Calendar Header */}
          <div className="flex items-center justify-between gap-1 pb-2 border-b border-[#F1F5F9]">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1">
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                aria-label="Select month"
                className="h-7 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#1D4ED8]"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName.slice(0, 3)}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                aria-label="Select year"
                className="h-7 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 text-xs font-semibold text-[#0F172A] font-mono-tabular focus:outline-none focus:border-[#1D4ED8]"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-0.5 pt-2 pb-1 text-center">
            {WEEKDAYS.map((wd) => (
              <span key={wd} className="text-[10px] font-bold uppercase text-[#64748B]">
                {wd}
              </span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-0.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.day || !cell.iso) {
                return <span key={`empty-${idx}`} className="h-7" />;
              }
              const isSelected = cell.iso === value;
              const isToday = cell.iso === todayIso;
              const isOutOfRange = Boolean(
                (min && cell.iso < min) || (max && cell.iso > max)
              );
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isOutOfRange}
                  onClick={() => handlePickDate(cell.iso!)}
                  className={`h-7 rounded-md text-xs font-mono-tabular transition-colors ${
                    isSelected
                      ? 'bg-[#1D4ED8] text-white font-bold shadow-xs'
                      : isToday
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] font-bold border border-[#93C5FD]'
                      : 'text-[#334155] hover:bg-[#F1F5F9]'
                  } disabled:opacity-30 disabled:cursor-not-allowed`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="mt-2 pt-2 border-t border-[#F1F5F9] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handlePickDate(todayIso)}
              className="rounded-md bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              Today ({isoToDisplay(todayIso)})
            </button>
            {!required && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setText('');
                  setOpen(false);
                }}
                className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-semibold text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#DC2626]"
              >
                <X className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
